-- Phase 9 tests: fuel records, full-tank mileage intervals, expense integrity and RLS (migration 009).
-- Runs in one transaction and rolls back. A passing run ends with "checks passed" and keeps no data.
do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  ea text := 'fuel.owner@example.test'; eb text := 'fuel.member@example.test'; ec text := 'fuel.viewer@example.test'; ed text := 'fuel.outsider@example.test';
  h1 uuid; acc uuid; tok text; v1 uuid; v2 uuid; f1 uuid; f2 uuid; f3 uuid; f4 uuid; f5 uuid; e1 uuid; e2 uuid; e3 uuid;
  k1 uuid := gen_random_uuid(); tx1 uuid; cat_food uuid; cat_petrol uuid; food_tx uuid; n bigint; m bigint; checks int := 0; sumtx numeric; sumfuel numeric;
  mi numeric; st text; cnt_before bigint; hist bigint;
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
  create or replace function pg_temp.fd(occ text, odo integer, kind text, qty text, price text, total text, full_fill boolean) returns text
    language sql as $f$
    select jsonb_build_object('occurred_at', occ, 'odometer', odo::text, 'fuel_kind', kind, 'quantity', qty, 'unit_price', price,
      'total_amount', total, 'is_full', full_fill::text)::text
  $f$;

  -- Household: owner A, member B, viewer C. Outsider D has no access.
  perform pg_temp.as_user(a, ea);
  h1 := public.create_household('Fuel Home', 'INR', 'IN', 'Asia/Kolkata');
  acc := public.create_account(h1, 'Wallet INR', 'cash', 'INR', 500000);
  tok := public.create_invitation(h1, eb, 'Member'); perform pg_temp.back();
  perform pg_temp.as_user(b, eb); perform public.accept_invitation(tok); perform pg_temp.back();
  perform pg_temp.as_user(a, ea); tok := public.create_invitation(h1, ec, 'Viewer'); perform pg_temp.back();
  perform pg_temp.as_user(c, ec); perform public.accept_invitation(tok); perform pg_temp.back();
  select id into cat_food from public.categories where is_system and name = 'Groceries';
  select id into cat_petrol from public.categories where is_system and name = 'Petrol';

  perform pg_temp.as_user(a, ea);
  v1 := public.create_vehicle(h1, '{"name":"Family car","vehicle_type":"car","fuel_type":"petrol","odometer_unit":"km","current_odometer":"48000"}'::jsonb);
  v2 := public.create_vehicle(h1, '{"name":"Electric scooter","vehicle_type":"scooter","fuel_type":"electric","battery_kwh":"2.5"}'::jsonb);

  -- Mileage fixture for v1 (petrol): full 48000 -> partial 48300 -> full 48500 -> full 48800 -> partial 49000.
  f1 := public.add_fuel_record(v1, acc, null, pg_temp.fd('2026-10-01T09:00', 48000, 'petrol', '40', '100', '4000', true)::jsonb, k1);
  f2 := public.add_fuel_record(v1, acc, null, pg_temp.fd('2026-10-05T09:00', 48300, 'petrol', '20', '100', '2000', false)::jsonb, gen_random_uuid());
  f3 := public.add_fuel_record(v1, acc, null, pg_temp.fd('2026-10-10T09:00', 48500, 'petrol', '15', '100', '1500', true)::jsonb, gen_random_uuid());
  f4 := public.add_fuel_record(v1, acc, null, pg_temp.fd('2026-10-20T09:00', 48800, 'petrol', '30', '100', '3000', true)::jsonb, gen_random_uuid());
  f5 := public.add_fuel_record(v1, acc, null, pg_temp.fd('2026-11-02T09:00', 49000, 'petrol', '10', '100', '1000', false)::jsonb, gen_random_uuid());
  select transaction_id into tx1 from public.fuel_records where id = f1;
  n := pg_temp.cnt(format('select id from public.fuel_records where vehicle_id = %L', v1)); if n <> 5 then raise exception 'FAIL expected 5 petrol records, found %', n; end if; checks := checks + 1;

  -- Full-tank method: F1->F3 covers 500 km on 35 L (F2 + F3), F3->F4 covers 300 km on 30 L, then 10 L open.
  select count(*) into n from public.vehicle_fuel_intervals(h1, v1) where status = 'measured';
  if n <> 2 then raise exception 'FAIL expected 2 measured intervals, found %', n; end if; checks := checks + 1;
  select mileage into mi from public.vehicle_fuel_intervals(h1, v1) where status = 'measured' order by start_on limit 1;
  if mi <> 14.29 then raise exception 'FAIL first interval mileage expected 14.29, got %', mi; end if; checks := checks + 1;
  select mileage into mi from public.vehicle_fuel_intervals(h1, v1) where status = 'measured' order by start_on desc limit 1;
  if mi <> 10.00 then raise exception 'FAIL second interval mileage expected 10.00, got %', mi; end if; checks := checks + 1;
  select quantity into mi from public.vehicle_fuel_intervals(h1, v1) where status = 'open';
  if mi <> 10 then raise exception 'FAIL open fuel expected 10 L, got %', mi; end if; checks := checks + 1;
  select distance into n from public.vehicle_fuel_intervals(h1, v1) where status = 'measured' order by start_on limit 1;
  if n <> 500 then raise exception 'FAIL first interval distance expected 500, got %', n; end if; checks := checks + 1;

  -- Electric: a lower reading is reported as invalid and gets no mileage.
  e1 := public.add_fuel_record(v2, acc, null, pg_temp.fd('2026-10-01T09:00', 1000, 'electric', '10', '8', '80', true)::jsonb, gen_random_uuid());
  e2 := public.add_fuel_record(v2, acc, null, pg_temp.fd('2026-10-06T09:00', 1100, 'electric', '5', '8', '40', true)::jsonb, gen_random_uuid());
  e3 := public.add_fuel_record(v2, acc, null, pg_temp.fd('2026-10-09T09:00', 1050, 'electric', '5', '8', '40', true)::jsonb, gen_random_uuid());
  select mileage into mi from public.vehicle_fuel_intervals(h1, v2) where status = 'measured';
  if mi <> 20.00 then raise exception 'FAIL electric mileage expected 20.00 km/kWh, got %', mi; end if; checks := checks + 1;
  select status into st from public.vehicle_fuel_intervals(h1, v2) where status <> 'measured' limit 1;
  if st <> 'invalid_odometer' then raise exception 'FAIL lower reading should be flagged, got %', st; end if; checks := checks + 1;
  if (select mileage from public.vehicle_fuel_intervals(h1, v2) where status = 'invalid_odometer') is not null then raise exception 'FAIL invalid interval has mileage'; end if; checks := checks + 1;

  -- Unit and type rules: a petrol vehicle cannot take CNG, an electric vehicle cannot take petrol.
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,null,%L::jsonb,%L)', v1, acc, pg_temp.fd('2026-10-12T09:00', 48900, 'cng', '5', '50', '250', true), gen_random_uuid())) then raise exception 'FAIL CNG accepted for petrol vehicle'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,null,%L::jsonb,%L)', v2, acc, pg_temp.fd('2026-10-12T09:00', 1200, 'petrol', '5', '100', '500', true), gen_random_uuid())) then raise exception 'FAIL petrol accepted for electric vehicle'; end if; checks := checks + 1;

  -- Money rules: total must match quantity times price, future dates and zero quantities are refused.
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,null,%L::jsonb,%L)', v1, acc, pg_temp.fd('2026-10-12T09:00', 48900, 'petrol', '10', '100', '2000', true), gen_random_uuid())) then raise exception 'FAIL mismatched total accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,null,%L::jsonb,%L)', v1, acc, pg_temp.fd('2999-01-01T09:00', 48900, 'petrol', '10', '100', '1000', true), gen_random_uuid())) then raise exception 'FAIL future fill accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,null,%L::jsonb,%L)', v1, acc, pg_temp.fd('2026-10-12T09:00', 48900, 'petrol', '0', '100', '0', true), gen_random_uuid())) then raise exception 'FAIL zero quantity accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,null,%L::jsonb,%L)', v1, acc, pg_temp.fd('2026-10-12T09:00', 48900, 'petrol', '1.0001', '100', '100', true), gen_random_uuid())) then raise exception 'FAIL four decimal quantity accepted'; end if; checks := checks + 1;

  -- Duplicate submission: the same reference returns the original record and adds nothing.
  cnt_before := pg_temp.cnt(format('select id from public.fuel_records where household_id = %L', h1));
  if public.add_fuel_record(v1, acc, null, pg_temp.fd('2026-10-01T09:00', 48000, 'petrol', '40', '100', '4000', true)::jsonb, k1) <> f1 then raise exception 'FAIL duplicate submission did not return original'; end if; checks := checks + 1;
  if pg_temp.cnt(format('select id from public.fuel_records where household_id = %L', h1)) <> cnt_before then raise exception 'FAIL duplicate submission added a record'; end if; checks := checks + 1;

  -- Financial integrity: one expense per fuel record, in the matching fuel category, with the same amount.
  n := pg_temp.cnt(format('select r.id from public.fuel_records r join public.transactions t on t.id = r.transaction_id and t.household_id = r.household_id
                           where r.vehicle_id = %L and t.kind = %L and t.category_id = %L and t.amount = r.total_amount', v1, 'expense', cat_petrol));
  if n <> 5 then raise exception 'FAIL expected 5 matching fuel expenses, found %', n; end if; checks := checks + 1;
  select coalesce(sum(total_amount), 0) into sumfuel from public.fuel_records where vehicle_id = v1;
  select coalesce(sum(t.amount), 0) into sumtx from public.transactions t join public.fuel_records r on r.transaction_id = t.id where r.vehicle_id = v1;
  if sumfuel <> sumtx or sumfuel <> 11500 then raise exception 'FAIL fuel spend % does not match expenses %', sumfuel, sumtx; end if; checks := checks + 1;

  -- A fuel record cannot take an expense in another category, nor be linked to a transaction already in use.
  food_tx := public.record_transaction(h1, acc, cat_food, 'expense', 50, current_date, null, null, null, null, false, '{}'::jsonb, gen_random_uuid());
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,%L,%L::jsonb,%L)', v1, null, food_tx, pg_temp.fd('2026-10-12T09:00', 48900, 'petrol', '10', '100', '1000', true), gen_random_uuid())) then raise exception 'FAIL grocery expense linked as fuel'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.link_vehicle_expense(%L,%L,%L)', v1, food_tx, 'fuel')) then raise exception 'FAIL fuel role accepted for a vehicle expense'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,%L,%L::jsonb,%L)', v1, null, tx1, pg_temp.fd('2026-10-12T09:00', 48900, 'petrol', '10', '100', '1000', true), gen_random_uuid())) then raise exception 'FAIL a fuel expense was linked twice'; end if; checks := checks + 1;

  -- Editing keeps the expense in step and writes history.
  perform public.update_fuel_record(f5, pg_temp.fd('2026-11-02T09:00', 49000, 'petrol', '10', '120', '1200', false)::jsonb);
  if (select amount from public.transactions where id = (select transaction_id from public.fuel_records where id = f5)) <> 1200 then raise exception 'FAIL edit did not update the linked expense'; end if; checks := checks + 1;
  hist := pg_temp.cnt(format('select id from public.fuel_record_history where fuel_record_id = %L', f5));
  if hist <> 1 then raise exception 'FAIL edit history expected 1, found %', hist; end if; checks := checks + 1;

  -- Archiving removes the record from mileage but keeps the expense in household spending.
  cnt_before := pg_temp.cnt(format('select id from public.transactions where household_id = %L', h1));
  perform public.set_fuel_record_archived(f5, true);
  if (select count(*) from public.vehicle_fuel_intervals(h1, v1) where status = 'open') <> 0 then raise exception 'FAIL archived fuel still counted as open fuel'; end if; checks := checks + 1;
  if pg_temp.cnt(format('select id from public.transactions where household_id = %L', h1)) <> cnt_before then raise exception 'FAIL archiving removed the expense'; end if; checks := checks + 1;
  perform public.set_fuel_record_archived(f5, false);

  -- Access: viewers read, outsiders see nothing, nobody writes directly, and viewers cannot record fuel.
  perform pg_temp.as_user(c, ec);
  if pg_temp.cnt(format('select id from public.fuel_records where household_id = %L', h1)) < 5 then raise exception 'FAIL viewer cannot read fuel records'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,null,%L::jsonb,%L)', v1, acc, pg_temp.fd('2026-10-12T09:00', 48900, 'petrol', '10', '100', '1000', true), gen_random_uuid())) then raise exception 'FAIL viewer recorded fuel'; end if; checks := checks + 1;
  if not pg_temp.denied(format('update public.fuel_records set odometer = 1 where id = %L', f1)) then raise exception 'FAIL direct fuel update allowed'; end if; checks := checks + 1;
  if not pg_temp.denied(format('insert into public.fuel_records (household_id, vehicle_id, transaction_id) values (%L,%L,%L)', h1, v1, food_tx)) then raise exception 'FAIL direct fuel insert allowed'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_user(d, ed);
  if pg_temp.cnt(format('select id from public.fuel_records where household_id = %L', h1)) <> 0 then raise exception 'FAIL outsider can read fuel records'; end if; checks := checks + 1;
  if pg_temp.cnt(format('select id from public.fuel_record_history where household_id = %L', h1)) <> 0 then raise exception 'FAIL outsider can read fuel history'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select * from public.vehicle_fuel_intervals(%L,%L)', h1, v1)) then raise exception 'FAIL outsider ran mileage for another household'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_fuel_record(%L,%L,null,%L::jsonb,%L)', v1, acc, pg_temp.fd('2026-10-12T09:00', 48900, 'petrol', '10', '100', '1000', true), gen_random_uuid())) then raise exception 'FAIL outsider recorded fuel'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_anon();
  if not pg_temp.denied(format('select count(*) from public.fuel_records')) then raise exception 'FAIL anonymous user can read fuel records'; end if; checks := checks + 1;
  perform pg_temp.back();

  raise exception 'Fuel test run complete: % checks passed. Nothing was kept.', checks;
end
$t$;
