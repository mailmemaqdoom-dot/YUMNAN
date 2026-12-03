-- RLS and function tests for the financial core (migration 005). Runs in one transaction and rolls back.
-- Run with execute_sql or the SQL editor. A passing run ends with "checks passed" and keeps no data.
do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  h1 uuid; h2 uuid; acc1 uuid; acc_other uuid; cat_exp uuid; cat_inc uuid; tx uuid; tok text; bm uuid; cm uuid; n bigint; checks int := 0; cur text;
  ea text := 'fin.owner@example.test'; eb text := 'fin.member@example.test'; ec text := 'fin.viewer@example.test'; ed text := 'fin.outsider@example.test';
begin
  insert into auth.users (id, email, email_confirmed_at, aud, role, raw_user_meta_data, instance_id, encrypted_password, created_at, updated_at) values
    (a, ea, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (b, eb, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (c, ec, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (d, ed, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now());

  create or replace function pg_temp.as_user(u uuid, em text) returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u::text, 'email', em, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  end $f$;
  create or replace function pg_temp.as_anon() returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
  end $f$;
  create or replace function pg_temp.back() returns void language plpgsql as $f$
  begin
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
  end $f$;
  create or replace function pg_temp.cnt(q text) returns bigint language plpgsql as $f$
  declare n bigint; begin execute 'select count(*) from (' || q || ') x' into n; return n; end $f$;
  create or replace function pg_temp.denied(q text) returns boolean language plpgsql as $f$
  begin execute q; return false; exception when others then return true; end $f$;

  -- Households: H1 owned by A (with B as Member and C as Viewer), H2 owned by D.
  perform pg_temp.as_user(a, ea);
  h1 := public.create_household('Fin Test Home', 'INR', 'IN', 'Asia/Kolkata');
  acc1 := public.create_account(h1, 'HDFC Savings', 'bank', 'INR', 5000);
  cat_exp := public.create_category(h1, 'Groceries', 'expense');
  cat_inc := public.create_category(h1, 'Salary', 'income');
  n := pg_temp.cnt(format('select id from public.audit_logs where household_id = %L and action = %L', h1, 'account.created')); if n < 1 then raise exception 'FAIL no audit row for account creation'; end if; checks := checks + 1;
  tok := public.create_invitation(h1, eb, 'Member');
  perform pg_temp.back();
  perform pg_temp.as_user(b, eb);
  perform public.accept_invitation(tok);
  perform pg_temp.back();
  select id into bm from public.household_members where household_id = h1 and user_id = b;
  perform pg_temp.as_user(a, ea);
  tok := public.create_invitation(h1, ec, 'Viewer');
  perform pg_temp.back();
  perform pg_temp.as_user(c, ec);
  perform public.accept_invitation(tok);
  perform pg_temp.back();
  select id into cm from public.household_members where household_id = h1 and user_id = c;

  perform pg_temp.as_user(d, ed);
  h2 := public.create_household('Outsider Home', 'INR', 'IN', 'Asia/Kolkata');
  acc_other := public.create_account(h2, 'Other bank', 'bank', 'GBP', 0);
  perform pg_temp.back();

  -- Member records money; Viewer cannot.
  perform pg_temp.as_user(b, eb);
  tx := public.record_transaction(h1, acc1, cat_exp, 'expense', 250.50, current_date, 'Vegetables');
  select currency into cur from public.transactions where id = tx;
  if cur <> 'INR' then raise exception 'FAIL currency not taken from the account (%)', cur; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc1, cat_exp, 'expense', -5, current_date, 'x')) then raise exception 'FAIL negative amount accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc1, cat_inc, 'expense', 10, current_date, 'x')) then raise exception 'FAIL category of the wrong kind accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc1, null, 'expense', 10, current_date + 5, 'x')) then raise exception 'FAIL future date accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc_other, null, 'expense', 10, current_date, 'x')) then raise exception 'FAIL account from another household accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_account(%L,%L,%L,%L,%s)', h1, 'Sneaky', 'bank', 'INR', 0)) then raise exception 'FAIL Member created an account without permission'; end if; checks := checks + 1;
  if not pg_temp.denied(format('insert into public.transactions (household_id, account_id, kind, amount, currency, occurred_on, recorded_by) values (%L,%L,%L,%s,%L,%L,%L)', h1, acc1, 'expense', 1, 'INR', current_date, b)) then raise exception 'FAIL direct transaction insert allowed'; end if; checks := checks + 1;
  if not pg_temp.denied(format('update public.transactions set amount = 1 where id = %L', tx)) then raise exception 'FAIL direct update allowed'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_user(c, ec);
  n := pg_temp.cnt(format('select id from public.transactions where household_id = %L', h1)); if n <> 1 then raise exception 'FAIL Viewer cannot read household transactions (%)', n; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc1, null, 'expense', 10, current_date, 'x')) then raise exception 'FAIL Viewer recorded a transaction'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_category(%L,%L,%L)', h1, 'Nope', 'expense')) then raise exception 'FAIL Viewer changed categories'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Outsider sees none of H1's money, and H2's money only to D.
  perform pg_temp.as_user(d, ed);
  n := pg_temp.cnt(format('select id from public.accounts where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 accounts'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.transactions where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 transactions'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc1, null, 'expense', 10, current_date, 'x')) then raise exception 'FAIL outsider recorded in H1'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Anonymous visitors see nothing and cannot write.
  perform pg_temp.as_anon();
  n := pg_temp.cnt('select id from public.transactions'); if n <> 0 then raise exception 'FAIL anonymous reads transactions'; end if; checks := checks + 1;
  n := pg_temp.cnt('select id from public.accounts'); if n <> 0 then raise exception 'FAIL anonymous reads accounts'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc1, null, 'expense', 10, current_date, 'x')) then raise exception 'FAIL anonymous recorded a transaction'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Owner grants editSettings to the Member; the Member can then manage accounts.
  perform pg_temp.as_user(a, ea);
  perform public.set_member_permission(bm, 'editSettings', true);
  perform pg_temp.back();
  perform pg_temp.as_user(b, eb);
  perform public.create_account(h1, 'Cash wallet', 'cash', 'INR', 0);
  perform pg_temp.back();

  -- The Owner sees the transaction recorded by the Member, with the account currency.
  perform pg_temp.as_user(a, ea);
  n := pg_temp.cnt(format('select id from public.transactions where household_id = %L and currency = %L', h1, 'INR')); if n <> 1 then raise exception 'FAIL owner cannot see the member transaction'; end if; checks := checks + 1;
  perform pg_temp.back();

  raise exception 'Financial RLS test run complete: % checks passed. Transaction rolled back, no test data kept.', checks;
end $t$;
