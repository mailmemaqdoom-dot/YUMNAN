-- Phase 10 tests: LPG connections, cylinders and refills, durations, actual spend, piped gas readings and bills,
-- confidentiality of consumer numbers, and RLS isolation (migration 010).
-- Runs in one transaction and rolls back. A passing run ends with "checks passed" and keeps no data.
do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  ea text := 'gas.owner@example.test'; eb text := 'gas.member@example.test'; ec text := 'gas.viewer@example.test'; ed text := 'gas.outsider@example.test';
  h1 uuid; acc uuid; tok text; con1 uuid; cyl1 uuid; cyl2 uuid; r1 uuid; r2 uuid; r3 uuid; r4 uuid; rl uuid;
  png uuid; pr1 uuid; pr2 uuid; pr3 uuid; n bigint; checks int := 0; cnt numeric; dur integer; st text; sp numeric; num text;
  cat_lpg uuid; tx_before bigint; tx_after bigint; k1 uuid := gen_random_uuid();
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

  -- Household: owner A, member B, viewer C. Outsider D has no access.
  perform pg_temp.as_user(a, ea);
  h1 := public.create_household('Gas Home', 'INR', 'IN', 'Asia/Kolkata');
  acc := public.create_account(h1, 'Wallet INR', 'cash', 'INR', 500000);
  tok := public.create_invitation(h1, eb, 'Member'); perform pg_temp.back();
  perform pg_temp.as_user(b, eb); perform public.accept_invitation(tok); perform pg_temp.back();
  perform pg_temp.as_user(a, ea); tok := public.create_invitation(h1, ec, 'Viewer'); perform pg_temp.back();
  perform pg_temp.as_user(c, ec); perform public.accept_invitation(tok); perform pg_temp.back();
  select id into cat_lpg from public.categories where is_system and name = 'LPG Cylinder';

  -- Multiple connections and cylinders, with consumer numbers kept confidential.
  perform pg_temp.as_user(a, ea);
  con1 := public.add_lpg_connection(h1, '{"nickname":"Kitchen LPG","provider":"Bharat Gas","consumer_number":"1234-5678-9012","connection_type":"domestic","activated_on":"2026-01-10"}'::jsonb);
  perform public.add_lpg_connection(h1, '{"nickname":"Shop LPG","connection_type":"commercial"}'::jsonb);
  cyl1 := public.add_lpg_cylinder(con1, '{"nickname":"Cylinder A","size_value":"14.2","size_unit":"kg","ownership":"owned"}'::jsonb);
  cyl2 := public.add_lpg_cylinder(con1, '{"nickname":"Cylinder B","ownership":"rented"}'::jsonb);
  n := pg_temp.cnt(format('select id from public.lpg_connections where household_id = %L', h1)); if n <> 2 then raise exception 'FAIL expected 2 LPG connections, found %', n; end if; checks := checks + 1;
  select count(*) into n from public.lpg_connections where household_id = h1 and consumer_last4 = '9012'; if n <> 1 then raise exception 'FAIL consumer last four not stored'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Refills for cylinder A: 2026-01-01, 2026-01-31 (30 days), 2026-03-02 (30 days). Refill prices differ, so cost per day varies.
  perform pg_temp.as_user(a, ea);
  r1 := public.add_lpg_refill(cyl1, acc, null, '{"refill_on":"2026-01-01","refill_price":"1050","total_paid":"1050","distributor":"Bharat Gas","quantity":"14.2"}'::jsonb, k1);
  r2 := public.add_lpg_refill(cyl1, acc, null, '{"refill_on":"2026-01-31","refill_price":"1100","delivery_charge":"50","total_paid":"1150","quantity":"14.2"}'::jsonb, gen_random_uuid());
  r3 := public.add_lpg_refill(cyl1, acc, null, '{"refill_on":"2026-03-02","refill_price":"1100","total_paid":"1100"}'::jsonb, gen_random_uuid());
  select count(*) into n from public.lpg_refills where household_id = h1; if n <> 3 then raise exception 'FAIL expected 3 refills, found %', n; end if; checks := checks + 1;

  -- Durations: two measured intervals of 30 and 30 days; the last refill is open. Daily cost of the cycle uses the refill that started it.
  select count(*) into n from public.lpg_cylinder_intervals(h1, cyl1) where status = 'measured'; if n <> 2 then raise exception 'FAIL expected 2 measured periods, found %', n; end if; checks := checks + 1;
  select days, daily_cost into dur, cnt from public.lpg_cylinder_intervals(h1, cyl1) where status = 'measured' order by start_on limit 1;
  if dur <> 30 or cnt <> 35.00 then raise exception 'FAIL first period expected 30 days at 35.00 a day, got % at %', dur, cnt; end if; checks := checks + 1;
  select count(*) into n from public.lpg_cylinder_intervals(h1, cyl1) where status = 'open'; if n <> 1 then raise exception 'FAIL expected one open period'; end if; checks := checks + 1;

  -- A single refill on the other cylinder shows no measured period, and an unknown size still records quantity.
  -- Unknown cylinder size: the quantity filled is still recorded, so cost per kg can be shown with a warning.
  rl := public.add_lpg_refill(cyl2, acc, null, '{"refill_on":"2026-02-10","refill_price":"900","total_paid":"900","quantity":"10","quantity_unit":"kg"}'::jsonb, gen_random_uuid());
  select count(*) into n from public.lpg_cylinder_intervals(h1, cyl2) where status = 'measured'; if n <> 0 then raise exception 'FAIL a single refill must not give a period'; end if; checks := checks + 1;
  -- Unknown cylinder size without any quantity is refused.
  if not pg_temp.denied(format('select public.add_lpg_refill(%L,%L,null,%L::jsonb,%L)', cyl2, acc, '{"refill_on":"2026-02-11","refill_price":"900","total_paid":"900"}', gen_random_uuid())) then
    raise exception 'FAIL refill without quantity or size was accepted';
  end if; checks := checks + 1;

  -- Late refill between two others splits the period; durations recalculate from the records.
  rl := public.add_lpg_refill(cyl1, acc, null, '{"refill_on":"2026-02-14","refill_price":"1080","total_paid":"1080","quantity":"14.2"}'::jsonb, gen_random_uuid());
  select count(*) into n from public.lpg_cylinder_intervals(h1, cyl1) where status = 'measured'; if n <> 3 then raise exception 'FAIL late refill should split the period, found %', n; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Duplicate submission with the same reference returns the same refill, never a second expense.
  perform pg_temp.as_user(a, ea);
  select count(*) into tx_before from public.transactions where household_id = h1;
  if public.add_lpg_refill(cyl1, acc, null, '{"refill_on":"2026-01-01","refill_price":"1050","total_paid":"1050"}'::jsonb, k1) <> r1 then raise exception 'FAIL duplicate refill was not recognised'; end if;
  select count(*) into tx_after from public.transactions where household_id = h1;
  if tx_after <> tx_before then raise exception 'FAIL duplicate refill created an expense'; end if; checks := checks + 1;

  -- Totals: the difference must be explained; the expense is the actual total paid, and category is LPG Cylinder.
  if not pg_temp.denied(format('select public.add_lpg_refill(%L,%L,null,%L::jsonb,%L)', cyl1, acc, '{"refill_on":"2026-04-01","refill_price":"1000","total_paid":"1200"}', gen_random_uuid())) then
    raise exception 'FAIL unexplained total difference was accepted';
  end if; checks := checks + 1;
  r4 := public.add_lpg_refill(cyl1, acc, null, '{"refill_on":"2026-04-01","refill_price":"1000","discount":"100","total_paid":"880","difference_note":"Cash paid at the door with a dealer discount of 20"}'::jsonb, gen_random_uuid());
  select amount, category_id into cnt, rl from public.transactions t join public.lpg_refills x on x.transaction_id = t.id where x.id = r4;
  if cnt <> 880 or rl <> cat_lpg then raise exception 'FAIL linked expense should be the total paid in the LPG category'; end if; checks := checks + 1;
  -- The refill and its expense are exactly one each.
  if (select count(*) from public.lpg_refills where transaction_id = (select transaction_id from public.lpg_refills where id = r4)) <> 1 then raise exception 'FAIL expense linked twice'; end if; checks := checks + 1;

  -- Actual spend comes from linked expenses; cylinder period estimates do not count.
  select amount into sp from public.gas_actual_spend(h1, '2026-01-01', '2026-12-31') where kind = 'lpg' and currency = 'INR';
  if sp <> 1050 + 1150 + 1100 + 900 + 1080 + 880 then raise exception 'FAIL actual LPG spend expected 6160, found %', sp; end if; checks := checks + 1;

  -- Editing a refill keeps its expense consistent, and the old values are in the audit trail.
  perform public.update_lpg_refill(r3, '{"refill_on":"2026-03-02","refill_price":"1100","total_paid":"1120","difference_note":"Price rose by 20 at delivery"}'::jsonb);
  select amount into cnt from public.transactions t join public.lpg_refills x on x.transaction_id = t.id where x.id = r3;
  if cnt <> 1120 then raise exception 'FAIL edited expense did not follow the refill'; end if; checks := checks + 1;
  if (select count(*) from public.gas_audit where entity_id = r3 and action = 'edited') <> 1 then raise exception 'FAIL edit not in audit trail'; end if; checks := checks + 1;

  -- Archiving keeps the expense in the ledger, removes the refill from durations and from LPG spend.
  perform public.set_lpg_refill_archived(r2, true);
  select count(*) into n from public.transactions where id = (select transaction_id from public.lpg_refills where id = r2); if n <> 1 then raise exception 'FAIL archive removed the original expense'; end if; checks := checks + 1;
  select amount into sp from public.gas_actual_spend(h1, '2026-01-01', '2026-12-31') where kind = 'lpg' and currency = 'INR';
  if sp <> 6160 - 1150 + 20 then raise exception 'FAIL archived refill still counted in LPG spend, got %', sp; end if; checks := checks + 1;
  perform public.set_lpg_refill_archived(r2, false);

  -- Consumer numbers: a manager can reveal one, and the reveal is logged.
  num := public.reveal_gas_consumer_number('lpg', con1);
  if num <> '1234-5678-9012' then raise exception 'FAIL manager could not reveal the consumer number'; end if; checks := checks + 1;
  if (select count(*) from public.gas_audit where action = 'consumer_number_revealed') < 1 then raise exception 'FAIL reveal not logged'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Piped gas: connection, readings chain, negative consumption refused, bill creates one Piped Gas expense.
  perform pg_temp.as_user(a, ea);
  png := public.add_png_connection(h1, '{"nickname":"Main meter","provider":"City Gas","consumer_number":"PG-55667788","meter_id":"MTR-9","connection_on":"2026-01-01","billing_frequency":"monthly"}'::jsonb);
  pr1 := public.add_png_reading(png, acc, '{"read_on":"2026-01-31","previous_reading":"100.000","current_reading":"130.500","unit_price":"30","fixed_charges":"40","taxes":"10","discounts":"0","bill_amount":"965","payment_date":"2026-02-05"}'::jsonb, gen_random_uuid());
  -- Bill with payment needs an account.
  if not pg_temp.denied(format('select public.add_png_reading(%L,null,%L::jsonb,%L)', png, '{"read_on":"2026-02-28","previous_reading":"130.500","current_reading":"150.000","bill_amount":"500","payment_date":"2026-03-03"}', gen_random_uuid())) then
    raise exception 'FAIL bill without an account was accepted';
  end if; checks := checks + 1;
  pr2 := public.add_png_reading(png, acc, '{"read_on":"2026-02-28","previous_reading":"130.500","current_reading":"150.000","unit_price":"30","fixed_charges":"40","taxes":"10","bill_amount":"625","payment_date":"2026-03-03"}'::jsonb, gen_random_uuid());
  select count(*) into n from public.png_readings where household_id = h1 and transaction_id is not null; if n <> 2 then raise exception 'FAIL expected 2 bills with expenses'; end if; checks := checks + 1;
  select consumption into cnt from public.png_readings where id = pr1; if cnt <> 30.500 then raise exception 'FAIL consumption expected 30.5, got %', cnt; end if; checks := checks + 1;
  select calculated_bill into cnt from public.png_readings where id = pr1; if cnt <> 965.00 then raise exception 'FAIL calculated bill expected 965, got %', cnt; end if; checks := checks + 1;
  -- Negative consumption is refused, and so is a reading that does not follow the previous one.
  if not pg_temp.denied(format('select public.add_png_reading(%L,null,%L::jsonb,%L)', png, '{"read_on":"2026-03-31","previous_reading":"150.000","current_reading":"140.000"}', gen_random_uuid())) then
    raise exception 'FAIL negative consumption was accepted';
  end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_png_reading(%L,null,%L::jsonb,%L)', png, '{"read_on":"2026-03-31","previous_reading":"999.000","current_reading":"1000.000"}', gen_random_uuid())) then
    raise exception 'FAIL reading that does not follow the chain was accepted';
  end if; checks := checks + 1;
  -- A reading dated before an existing one is refused when it overlaps the next reading (the chain itself is valid here).
  if not pg_temp.denied(format('select public.add_png_reading(%L,null,%L::jsonb,%L)', png, '{"read_on":"2026-02-15","previous_reading":"130.500","current_reading":"200.000"}', gen_random_uuid())) then
    raise exception 'FAIL overlapping reading was accepted';
  end if; checks := checks + 1;
  -- Editing a reading keeps the chain valid.
  perform public.update_png_reading(pr2, null, '{"read_on":"2026-02-28","previous_reading":"130.500","current_reading":"151.000","unit_price":"30","fixed_charges":"40","taxes":"10","bill_amount":"625","payment_date":"2026-03-03"}'::jsonb);
  select consumption into cnt from public.png_readings where id = pr2; if cnt <> 20.500 then raise exception 'FAIL edited consumption expected 20.5'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- RLS: the member can read and record; the viewer reads only; the outsider sees nothing.
  perform pg_temp.as_user(b, eb);
  if pg_temp.cnt(format('select id from public.lpg_refills where household_id = %L', h1)) < 1 then raise exception 'FAIL member cannot read refills'; end if; checks := checks + 1;
  rl := public.add_lpg_refill(cyl1, acc, null, '{"refill_on":"2026-04-20","refill_price":"1000","total_paid":"1000"}'::jsonb, gen_random_uuid());
  perform pg_temp.back();

  perform pg_temp.as_user(c, ec);
  if pg_temp.cnt(format('select id from public.lpg_refills where household_id = %L', h1)) < 1 then raise exception 'FAIL viewer cannot read refills'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_lpg_refill(%L,%L,null,%L::jsonb,%L)', cyl1, acc, '{"refill_on":"2026-04-21","refill_price":"1000","total_paid":"1000"}', gen_random_uuid())) then
    raise exception 'FAIL viewer recorded a refill';
  end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_png_connection(%L,%L::jsonb)', h1, '{"nickname":"Viewer meter"}')) then raise exception 'FAIL viewer added a connection'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.reveal_gas_consumer_number(%L,%L)', 'lpg', con1)) then raise exception 'FAIL viewer revealed a consumer number'; end if; checks := checks + 1;
  if not pg_temp.denied('select * from public.gas_account_secrets') then raise exception 'FAIL consumer numbers readable directly'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_user(d, ed);
  if pg_temp.cnt(format('select id from public.lpg_refills where household_id = %L', h1)) <> 0 then raise exception 'FAIL outsider can read refills'; end if; checks := checks + 1;
  if pg_temp.cnt(format('select id from public.png_readings where household_id = %L', h1)) <> 0 then raise exception 'FAIL outsider can read piped gas readings'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select * from public.lpg_cylinder_intervals(%L,%L)', h1, cyl1)) then raise exception 'FAIL outsider ran intervals for another household'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_lpg_refill(%L,%L,null,%L::jsonb,%L)', cyl1, acc, '{"refill_on":"2026-04-21","refill_price":"1000","total_paid":"1000"}', gen_random_uuid())) then
    raise exception 'FAIL outsider recorded a refill';
  end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_anon();
  if not pg_temp.denied('select count(*) from public.lpg_refills') then raise exception 'FAIL anonymous user can read refills'; end if; checks := checks + 1;
  perform pg_temp.back();

  raise exception 'Gas test run complete: % checks passed. Nothing was kept.', checks;
end
$t$;
