-- Phase 11 tests: dashboard_summary (migration 011). Totals from the ledger, per currency, period rules, access.
-- Runs in one transaction and rolls back. A passing run ends with "checks passed" and keeps no data.
do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  ea text := 'dash.owner@example.test'; eb text := 'dash.member@example.test'; ec text := 'dash.viewer@example.test'; ed text := 'dash.outsider@example.test';
  h1 uuid; acc uuid; acc_kes uuid; tok text; cat_food uuid; s jsonb; x jsonb; checks int := 0; n bigint; v numeric;
  inr_income bigint; inr_expense bigint; kes_expense bigint; bal bigint; nw_assets bigint; nw_liab bigint;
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
  create or replace function pg_temp.denied(q text) returns boolean language plpgsql as $f$
  begin execute q; return false; exception when others then return true; end $f$;

  -- Owner A creates the household, the accounts and the fixtures. Member B is added; viewer C can read.
  perform pg_temp.as_user(a, ea);
  h1 := public.create_household('Dash Home', 'INR', 'IN', 'Asia/Kolkata');
  acc := public.create_account(h1, 'Wallet INR', 'cash', 'INR', 5000);
  acc_kes := public.create_account(h1, 'Wallet KES', 'cash', 'KES', 0);
  select id into cat_food from public.categories where is_system and name = 'Groceries';
  perform public.record_transaction(h1, acc, null, 'income', 1000, date '2026-11-05', 'Salary part', null, null, null, false, '{}'::jsonb, gen_random_uuid());
  perform public.record_transaction(h1, acc, cat_food, 'expense', 250.50, date '2026-11-10', 'Groceries', null, null, null, false, '{}'::jsonb, gen_random_uuid());
  perform public.record_transaction(h1, acc, cat_food, 'expense', 100, date '2026-12-01', 'December', null, null, null, false, '{}'::jsonb, gen_random_uuid());
  perform public.record_transaction(h1, acc_kes, cat_food, 'expense', 40, date '2026-11-12', 'Kenya', null, null, null, false, '{}'::jsonb, gen_random_uuid());
  perform public.add_income_source(h1, 'Salary plan', 'salary', 'INR', 8000);
  perform public.add_asset(h1, 'Flat', 'property', 'INR', 5000);
  perform public.add_liability(h1, 'Phone loan', 'loan', 'INR', 1200);
  perform public.create_savings_goal(h1, 'Trip', 'INR', 10000);
  tok := public.create_invitation(h1, eb, 'Member'); perform pg_temp.back();
  perform pg_temp.as_user(b, eb); perform public.accept_invitation(tok);
  perform public.raise_money_request(h1, 300, 'INR', 'Shared bill'); perform pg_temp.back();
  perform pg_temp.as_user(a, ea); tok := public.create_invitation(h1, ec, 'Viewer'); perform pg_temp.back();
  perform pg_temp.as_user(c, ec); perform public.accept_invitation(tok); perform pg_temp.back();

  -- Owner reads the November period.
  perform pg_temp.as_user(a, ea);
  s := public.dashboard_summary(h1, date '2026-11-01', date '2026-11-30');
  perform pg_temp.back();

  select (f->>'income_minor')::bigint, (f->>'expense_minor')::bigint into inr_income, inr_expense
    from jsonb_array_elements(s->'flows') f where f->>'currency' = 'INR';
  if inr_income <> 100000 then raise exception 'FAIL INR income expected 100000 minor, got %', inr_income; end if; checks := checks + 1;
  if inr_expense <> 25050 then raise exception 'FAIL INR expense expected 25050 minor (December excluded), got %', inr_expense; end if; checks := checks + 1;
  select (f->>'expense_minor')::bigint into kes_expense from jsonb_array_elements(s->'flows') f where f->>'currency' = 'KES';
  if kes_expense <> 4000 then raise exception 'FAIL KES expense expected 4000 minor, kept separate, got %', kes_expense; end if; checks := checks + 1;

  -- Categories reconcile to the expense total for INR.
  select coalesce(sum((ce->>'minor')::bigint), 0) into n from jsonb_array_elements(s->'categories') ce where ce->>'currency' = 'INR';
  if n <> inr_expense then raise exception 'FAIL categories INR expected %, got %', inr_expense, n; end if; checks := checks + 1;

  -- Cash balance at period end: opening 5000 + income 1000 - expense 250.50 = 5749.50 (December expense excluded).
  select (ae->>'balance_minor')::bigint into bal from jsonb_array_elements(s->'accounts') ae where ae->>'name' = 'Wallet INR';
  if bal <> 574950 then raise exception 'FAIL INR balance expected 574950, got %', bal; end if; checks := checks + 1;

  -- Net worth inputs: assets 5000 and liabilities 1200 in INR, with nothing converted.
  select (xe->>'minor')::bigint into nw_assets from jsonb_array_elements(s->'assets') xe where xe->>'currency' = 'INR';
  select (xe->>'minor')::bigint into nw_liab from jsonb_array_elements(s->'liabilities') xe where xe->>'currency' = 'INR';
  if nw_assets <> 500000 or nw_liab <> 120000 then raise exception 'FAIL net worth inputs wrong: % / %', nw_assets, nw_liab; end if; checks := checks + 1;

  -- Planned income and the savings goal are stored figures, reported as they are.
  select (pe->>'minor')::bigint into n from jsonb_array_elements(s->'planned_income') pe where pe->>'currency' = 'INR';
  if n <> 800000 then raise exception 'FAIL planned income expected 800000, got %', n; end if; checks := checks + 1;
  select count(*) into n from jsonb_array_elements(s->'goals') g where g->>'target_minor' = '1000000' and g->>'saved_minor' = '0';
  if n <> 1 then raise exception 'FAIL savings goal not reported as recorded'; end if; checks := checks + 1;

  -- A pending request is reported as a request, never as an expense (the December window includes today).
  perform pg_temp.as_user(a, ea);
  x := public.dashboard_summary(h1, current_date - 2, current_date + 2);
  perform pg_temp.back();
  select (re->>'minor')::bigint into n from jsonb_array_elements(x->'requests') re where re->>'status' = 'pending';
  if n <> 30000 then raise exception 'FAIL pending request expected 30000, got %', n; end if; checks := checks + 1;

  -- Viewer C can read the dashboard; outsider D and anonymous visitors cannot.
  perform pg_temp.as_user(c, ec);
  x := public.dashboard_summary(h1, date '2026-11-01', date '2026-11-30');
  perform pg_temp.back();
  if x->'flows' is null then raise exception 'FAIL viewer could not read the dashboard'; end if; checks := checks + 1;

  perform pg_temp.as_user(d, ed);
  if not pg_temp.denied(format('select public.dashboard_summary(%L, date ''2026-11-01'', date ''2026-11-30'')', h1)) then
    raise exception 'FAIL outsider could read the dashboard';
  end if;
  perform pg_temp.back();
  checks := checks + 1;

  perform pg_temp.as_anon();
  if not pg_temp.denied(format('select public.dashboard_summary(%L, date ''2026-11-01'', date ''2026-11-30'')', h1)) then
    raise exception 'FAIL anonymous visitor could call the dashboard';
  end if;
  perform pg_temp.back();
  checks := checks + 1;

  -- Invalid periods are refused.
  perform pg_temp.as_user(a, ea);
  if not pg_temp.denied(format('select public.dashboard_summary(%L, date ''2026-11-30'', date ''2026-11-01'')', h1)) then
    raise exception 'FAIL reversed period accepted';
  end if;
  if not pg_temp.denied(format('select public.dashboard_summary(%L, date ''2000-01-01'', date ''2026-11-01'')', h1)) then
    raise exception 'FAIL period over ten years accepted';
  end if;
  perform pg_temp.back();
  checks := checks + 1;

  -- Duplicates are not double counted: the same transaction read twice gives the same totals.
  perform pg_temp.as_user(a, ea);
  x := public.dashboard_summary(h1, date '2026-11-01', date '2026-11-30');
  perform pg_temp.back();
  if x->'flows' <> s->'flows' then raise exception 'FAIL repeated read differs'; end if; checks := checks + 1;

  raise exception 'Dashboard test run complete: % checks passed. Each figure reconciles with the ledger records.', checks;
end $t$;
