-- RLS and function tests for income, assets and liabilities, savings goals, declarations and money requests (migration 006).
-- Runs in one transaction and rolls back. A passing run ends with "checks passed" and keeps no data.
do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid(); e uuid := gen_random_uuid();
  h1 uuid; h2 uuid; tok text; bm uuid; em uuid; cm uuid; goal uuid; req uuid; req2 uuid; decl uuid; n bigint; checks int := 0;
  ea text := 'mod.owner@example.test'; eb text := 'mod.member@example.test'; ec text := 'mod.viewer@example.test'; ed text := 'mod.outsider@example.test'; ee text := 'mod.approver@example.test';
  per text := to_char(current_date - interval '1 month', 'YYYY-MM');
begin
  insert into auth.users (id, email, email_confirmed_at, aud, role, raw_user_meta_data, instance_id, encrypted_password, created_at, updated_at) values
    (a, ea, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (b, eb, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (c, ec, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (d, ed, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (e, ee, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now());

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

  -- H1 (INR): owner A, member B, approver E (member with reviewApprovals), viewer C.
  perform pg_temp.as_user(a, ea);
  h1 := public.create_household('Modules Home', 'INR', 'IN', 'Asia/Kolkata');
  perform public.add_income_source(h1, 'Salary', 'salary', 'INR', 80000);
  perform public.add_asset(h1, 'Flat', 'property', 'INR', 5000000);
  perform public.add_liability(h1, 'Home loan', 'loan', 'INR', 2000000);
  perform public.create_savings_goal(h1, 'Trip', 'INR', 1000);
  tok := public.create_invitation(h1, eb, 'Member'); perform pg_temp.back();
  perform pg_temp.as_user(b, eb); perform public.accept_invitation(tok); perform pg_temp.back();
  select id into bm from public.household_members where household_id = h1 and user_id = b;
  perform pg_temp.as_user(a, ea); tok := public.create_invitation(h1, ee, 'Member'); perform pg_temp.back();
  perform pg_temp.as_user(e, ee); perform public.accept_invitation(tok); perform pg_temp.back();
  select id into em from public.household_members where household_id = h1 and user_id = e;
  perform pg_temp.as_user(a, ea); perform public.set_member_permission(em, 'reviewApprovals', true); perform pg_temp.back();
  perform pg_temp.as_user(a, ea); tok := public.create_invitation(h1, ec, 'Viewer'); perform pg_temp.back();
  perform pg_temp.as_user(c, ec); perform public.accept_invitation(tok); perform pg_temp.back();
  select id into cm from public.household_members where household_id = h1 and user_id = c;

  -- Setup rules: members without editSettings cannot change setup; the owner can.
  perform pg_temp.as_user(b, eb);
  if not pg_temp.denied(format('select public.add_asset(%L,%L,%L,%L,%s)', h1, 'Sneaky', 'other', 'INR', 1)) then raise exception 'FAIL member changed assets without permission'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.confirm_declaration(%L,%L)', h1, per)) then raise exception 'FAIL member confirmed a declaration'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Declarations: one snapshot per month, totals computed by the database, frozen afterwards.
  perform pg_temp.as_user(a, ea);
  decl := public.confirm_declaration(h1, per);
  n := pg_temp.cnt(format('select id from public.declarations where id = %L and monthly_income = 80000 and total_assets = 5000000 and total_liabilities = 2000000 and net_worth = 3000000', decl));
  if n <> 1 then raise exception 'FAIL declaration totals are wrong'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.confirm_declaration(%L,%L)', h1, per)) then raise exception 'FAIL same month confirmed twice'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.confirm_declaration(%L,%L)', h1, to_char(current_date + interval '1 month', 'YYYY-MM'))) then raise exception 'FAIL future month confirmed'; end if; checks := checks + 1;
  if not pg_temp.denied(format('update public.declarations set net_worth = 1 where id = %L', decl)) then raise exception 'FAIL confirmed declaration edited'; end if; checks := checks + 1;
  if not pg_temp.denied(format('delete from public.declarations where id = %L', decl)) then raise exception 'FAIL confirmed declaration deleted'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- A second household with a USD item cannot confirm until the item is out of the master currency.
  perform pg_temp.as_user(d, ed);
  h2 := public.create_household('Currency Home', 'INR', 'IN', 'Asia/Kolkata');
  perform public.add_asset(h2, 'US stock', 'investment', 'USD', 1000);
  if not pg_temp.denied(format('select public.confirm_declaration(%L,%L)', h2, per)) then raise exception 'FAIL item in another currency did not block confirmation'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Savings goal: members add, viewers cannot, the total never passes the target.
  perform pg_temp.as_user(a, ea);
  select id into goal from public.savings_goals where household_id = h1;
  perform pg_temp.back();
  perform pg_temp.as_user(b, eb);
  perform public.add_to_savings_goal(goal, 300);
  if not pg_temp.denied(format('select public.add_to_savings_goal(%L,%s)', goal, 800)) then raise exception 'FAIL goal went past its target'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(c, ec);
  if not pg_temp.denied(format('select public.add_to_savings_goal(%L,%s)', goal, 10)) then raise exception 'FAIL viewer added to a goal'; end if; checks := checks + 1;
  perform pg_temp.back();
  n := pg_temp.cnt(format('select id from public.savings_goals where id = %L and saved_amount = 300', goal)); if n <> 1 then raise exception 'FAIL goal total wrong'; end if; checks := checks + 1;

  -- Money requests: members raise, viewers cannot, the approver decides, nobody decides their own, decisions are final.
  perform pg_temp.as_user(b, eb);
  req := public.raise_money_request(h1, 450, 'INR', 'School fees top-up');
  if not pg_temp.denied(format('select public.decide_money_request(%L,%L,%L)', req, 'approved', 'self')) then raise exception 'FAIL member decided a request without permission'; end if; checks := checks + 1;
  if not pg_temp.denied(format('insert into public.money_requests (household_id, requested_by, amount, currency, purpose, status) values (%L,%L,%s,%L,%L,%L)', h1, b, 1, 'INR', 'direct', 'pending')) then raise exception 'FAIL direct request insert allowed'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.raise_money_request(%L,%s,%L,%L)', h1, 0, 'INR', 'zero')) then raise exception 'FAIL zero request accepted'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(c, ec);
  if not pg_temp.denied(format('select public.raise_money_request(%L,%s,%L,%L)', h1, 10, 'INR', 'viewer')) then raise exception 'FAIL viewer raised a request'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(e, ee);
  req2 := public.raise_money_request(h1, 60, 'INR', 'Groceries');
  if not pg_temp.denied(format('select public.decide_money_request(%L,%L,%L)', req2, 'approved', 'mine')) then raise exception 'FAIL approver decided their own request'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(e, ee);
  perform public.decide_money_request(req, 'approved', 'Fees are due this term');
  if not pg_temp.denied(format('select public.decide_money_request(%L,%L,%L)', req, 'declined', 'changed mind')) then raise exception 'FAIL decided request was changed'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.money_requests where id = %L and status = %L and decided_by = %L', req, 'approved', e)); if n <> 1 then raise exception 'FAIL approval not recorded'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Outsiders and anonymous visitors see none of H1's money.
  perform pg_temp.as_user(d, ed);
  n := pg_temp.cnt(format('select id from public.money_requests where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 requests'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.declarations where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 declarations'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.assets where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 assets'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_anon();
  n := pg_temp.cnt('select id from public.money_requests'); if n <> 0 then raise exception 'FAIL anonymous reads requests'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Viewers can read the money, not change it.
  perform pg_temp.as_user(c, ec);
  n := pg_temp.cnt(format('select id from public.money_requests where household_id = %L', h1)); if n < 1 then raise exception 'FAIL viewer cannot read requests'; end if; checks := checks + 1;
  perform pg_temp.back();

  raise exception 'Module RLS test run complete: % checks passed. Transaction rolled back, no test data kept.', checks;
end $t$;
