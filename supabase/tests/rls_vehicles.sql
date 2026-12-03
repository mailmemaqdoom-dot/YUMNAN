-- Phase 8 tests: vehicles, documents, maintenance, reminders and links to transactions (migration 008).
-- Runs in one transaction and rolls back. A passing run ends with "checks passed" and keeps no data.
do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  h1 uuid; h2 uuid; acc uuid; acc_usd uuid; tok text; n bigint; num numeric; checks int := 0; jsv text;
  v1 uuid; v2 uuid; v3 uuid; v_other uuid; d1 uuid; m1 uuid; m2 uuid; m3 uuid; m4 uuid;
  tx uuid; tx2 uuid; tx3 uuid; inc_tx uuid; ins_tx uuid; rid uuid; rid2 uuid; cat_vm uuid; cat_food uuid;
  cnt_before bigint;
  ea text := 'veh.owner@example.test'; eb text := 'veh.member@example.test'; ec text := 'veh.viewer@example.test'; ed text := 'veh.outsider@example.test';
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

  -- Household H1: owner A, member B, viewer C. Outsider D has no access.
  perform pg_temp.as_user(a, ea);
  h1 := public.create_household('Vehicle Home', 'INR', 'IN', 'Asia/Kolkata');
  acc := public.create_account(h1, 'Wallet INR', 'cash', 'INR', 100000);
  acc_usd := public.create_account(h1, 'Card USD', 'card', 'USD', 0);
  tok := public.create_invitation(h1, eb, 'Member'); perform pg_temp.back();
  perform pg_temp.as_user(b, eb); perform public.accept_invitation(tok); perform pg_temp.back();
  perform pg_temp.as_user(a, ea); tok := public.create_invitation(h1, ec, 'Viewer'); perform pg_temp.back();
  perform pg_temp.as_user(c, ec); perform public.accept_invitation(tok); perform pg_temp.back();
  select id into cat_vm from public.categories where is_system and name = 'Vehicle Maintenance';
  select id into cat_food from public.categories where is_system and name = 'Groceries';

  -- Registration: normalised, flexible about optional fields, progressive.
  perform pg_temp.as_user(a, ea);
  v1 := public.create_vehicle(h1, '{"name":"Family car","vehicle_type":"car","registration_number":" ka 01 ab 1234 ","fuel_type":"petrol","odometer_unit":"km","current_odometer":"48000","purchase_price":"850000.50","purchase_condition":"used","transmission":"automatic","engine_cc":"1498","ownership":"financed","loan_outstanding":"420000","loan_emi":"9800"}'::jsonb);
  n := pg_temp.cnt(format('select id from public.vehicles where id = %L and registration_number = %L and currency = %L and current_odometer = 48000 and purchase_price = 850000.50', v1, 'KA01AB1234', 'INR'));
  if n <> 1 then raise exception 'FAIL vehicle not saved with normalised registration and amounts'; end if; checks := checks + 1;
  v2 := public.create_vehicle(h1, '{"name":"Electric scooter","vehicle_type":"scooter","fuel_type":"electric","battery_kwh":"2.5"}'::jsonb);
  v3 := public.create_vehicle(h1, '{"name":"Bicycle","vehicle_type":"bicycle"}'::jsonb);
  n := pg_temp.cnt(format('select id from public.vehicles where household_id = %L', h1)); if n <> 3 then raise exception 'FAIL expected three vehicles, found %', n; end if; checks := checks + 1;

  -- Duplicate active registration refused; reusable once archived.
  if not pg_temp.denied(format('select public.create_vehicle(%L,%L::jsonb)', h1, '{"name":"Clone","vehicle_type":"car","registration_number":"KA01AB1234"}')) then raise exception 'FAIL duplicate registration accepted'; end if; checks := checks + 1;

  -- Validation: each of these must be refused.
  foreach jsv in array array[
    '{"vehicle_type":"car"}',
    '{"name":"X","vehicle_type":"spaceship"}',
    '{"name":"X","vehicle_type":"car","colour":"red"}',
    '{"name":"X","vehicle_type":"car","purchase_date":"2999-01-01"}',
    '{"name":"X","vehicle_type":"car","purchase_price":"10.555"}',
    '{"name":"X","vehicle_type":"car","owner_member_id":"00000000-0000-0000-0000-000000000001"}',
    '{"name":"X","vehicle_type":"car","manufacture_year":"1800"}',
    '{"name":"X","vehicle_type":"car","battery_kwh":"0"}',
    '{"name":"X","vehicle_type":"car","engine_cc":"12abc"}',
    '{"name":"X","vehicle_type":"car","fuel_type":"hydrogen"}',
    '{"name":"X","vehicle_type":"car","registration_number":"AB"}'
  ] loop
    if not pg_temp.denied(format('select public.create_vehicle(%L,%L::jsonb)', h1, jsv)) then raise exception 'FAIL invalid vehicle accepted: %', jsv; end if;
    checks := checks + 1;
  end loop;

  -- Editing and archiving. Archiving hides a vehicle but changes nothing else.
  perform public.update_vehicle(v2, '{"name":"Electric scooter","vehicle_type":"scooter","fuel_type":"electric","battery_kwh":"2.5","insurance_expires":"2027-06-30","notes":"Charger in the hall"}'::jsonb);
  n := pg_temp.cnt(format('select id from public.vehicles where id = %L and insurance_expires = date %L and notes = %L', v2, '2027-06-30', 'Charger in the hall'));
  if n <> 1 then raise exception 'FAIL vehicle edit not saved'; end if; checks := checks + 1;
  perform public.set_vehicle_archived(v3, true);
  if not pg_temp.denied(format('select public.update_vehicle(%L,%L::jsonb)', v3, '{"name":"Bicycle 2","vehicle_type":"bicycle"}')) then raise exception 'FAIL archived vehicle edited'; end if; checks := checks + 1;
  perform public.set_vehicle_archived(v3, false);
  -- Direct writes are refused for everyone, including owners.
  if not pg_temp.denied(format('insert into public.vehicles (household_id, name, vehicle_type, currency) values (%L,%L,%L,%L)', h1, 'Sneaky', 'car', 'INR')) then raise exception 'FAIL direct vehicle insert allowed'; end if; checks := checks + 1;
  if not pg_temp.denied(format('update public.vehicles set name = %L where id = %L', 'Hacked', v1)) then raise exception 'FAIL direct vehicle update allowed'; end if; checks := checks + 1;
  if not pg_temp.denied(format('delete from public.vehicles where id = %L', v3)) then raise exception 'FAIL direct vehicle delete allowed'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Documents: metadata only, dates checked.
  perform pg_temp.as_user(a, ea);
  d1 := public.add_vehicle_document(v1, '{"doc_type":"insurance","title":"Policy 2026","issued_on":"2026-01-10","expires_on":"2027-01-09","notes":"Comprehensive"}'::jsonb);
  if not pg_temp.denied(format('select public.add_vehicle_document(%L,%L::jsonb)', v1, '{"doc_type":"puc","title":"PUC","issued_on":"2026-05-01","expires_on":"2026-04-01"}')) then raise exception 'FAIL expiry before issue accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_vehicle_document(%L,%L::jsonb)', v1, '{"doc_type":"passport","title":"Nope"}')) then raise exception 'FAIL unknown document type accepted'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(c, ec);
  if not pg_temp.denied(format('select public.add_vehicle_document(%L,%L::jsonb)', v1, '{"doc_type":"other","title":"Viewer doc"}')) then raise exception 'FAIL viewer added a document'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Maintenance: total computed by the database; odometer moves forward only.
  perform pg_temp.as_user(a, ea);
  m1 := public.add_maintenance_record(v1, '{"category":"periodic_service","service_on":"2026-08-01","odometer":"49500","provider":"City Motors","labour_cost":"1200","parts_cost":"800.50","other_charges":"49.5","payment_method":"upi","next_service_on":"2027-02-01","next_service_odometer":"54500"}'::jsonb);
  n := pg_temp.cnt(format('select id from public.maintenance_records where id = %L and total_amount = 2050.00 and currency = %L', m1, 'INR'));
  if n <> 1 then raise exception 'FAIL maintenance total is not 2050.00'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.vehicles where id = %L and current_odometer = 49500', v1));
  if n <> 1 then raise exception 'FAIL odometer did not move forward from the service'; end if; checks := checks + 1;
  m2 := public.add_maintenance_record(v1, '{"category":"washing_detailing","service_on":"2026-09-10"}'::jsonb);
  perform public.update_maintenance_record(m2, '{"category":"washing_detailing","service_on":"2026-09-10","labour_cost":"300","description":"Full wash"}'::jsonb);
  n := pg_temp.cnt(format('select id from public.maintenance_records where id = %L and total_amount = 300.00', m2)); if n <> 1 then raise exception 'FAIL updated total wrong'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_maintenance_record(%L,%L::jsonb)', v1, '{"category":"spaceship","service_on":"2026-09-10"}')) then raise exception 'FAIL unknown maintenance type accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_maintenance_record(%L,%L::jsonb)', v1, '{"category":"other","service_on":"2026-09-10","next_service_on":"2026-09-01"}')) then raise exception 'FAIL next service before this service accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_maintenance_record(%L,%L::jsonb)', v1, '{"category":"other","service_on":"2026-09-10","labour_cost":"12.345"}')) then raise exception 'FAIL three-decimal cost accepted'; end if; checks := checks + 1;

  -- Linking an existing expense: exact match only, never a second expense.
  tx := public.record_transaction(h1, acc, cat_vm, 'expense', 2050.00, date '2026-08-01', null, 'upi', 'City Motors', null, false, '{}'::jsonb, null);
  tx2 := public.record_transaction(h1, acc, cat_vm, 'expense', 2000, date '2026-08-01', null, 'upi', null, null, false, '{}'::jsonb, null);
  if not pg_temp.denied(format('select public.link_maintenance_expense(%L,%L)', m1, tx2)) then raise exception 'FAIL mismatched expense linked'; end if; checks := checks + 1;
  cnt_before := pg_temp.cnt(format('select id from public.transactions where household_id = %L', h1));
  perform public.link_maintenance_expense(m1, tx);
  n := pg_temp.cnt(format('select id from public.transactions where household_id = %L', h1));
  if n <> cnt_before then raise exception 'FAIL linking created or removed an expense'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.maintenance_records where id = %L and transaction_id = %L', m1, tx)); if n <> 1 then raise exception 'FAIL link not stored'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.link_maintenance_expense(%L,%L)', m1, tx2)) then raise exception 'FAIL second expense linked to one record'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.update_maintenance_record(%L,%L::jsonb)', m1, '{"category":"periodic_service","service_on":"2026-08-01","labour_cost":"1300","parts_cost":"800.50","other_charges":"49.5"}')) then raise exception 'FAIL linked total changed without the expense'; end if; checks := checks + 1;
  perform public.update_maintenance_record(m1, '{"category":"periodic_service","service_on":"2026-08-01","odometer":"49500","provider":"City Motors","labour_cost":"1200","parts_cost":"800.50","other_charges":"49.5","description":"Oil and filter"}'::jsonb);
  perform public.unlink_maintenance_expense(m1);
  n := pg_temp.cnt(format('select id from public.transactions where id = %L', tx)); if n <> 1 then raise exception 'FAIL unlinking removed the expense'; end if; checks := checks + 1;
  perform public.link_maintenance_expense(m1, tx);

  -- Vehicle expenses (insurance, tolls and so on) point at existing expenses only.
  ins_tx := public.record_transaction(h1, acc, cat_food, 'expense', 3500, date '2026-07-01', null, 'bank_transfer', 'Insurer', null, true, '{}'::jsonb, null);
  inc_tx := public.record_transaction(h1, acc, null, 'income', 500, date '2026-07-02', null, null, null, null, false, '{}'::jsonb, null);
  if not pg_temp.denied(format('select public.link_vehicle_expense(%L,%L,%L)', v1, tx, 'insurance')) then raise exception 'FAIL maintenance expense linked twice'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.link_vehicle_expense(%L,%L,%L)', v1, inc_tx, 'insurance')) then raise exception 'FAIL income linked as a vehicle expense'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.link_vehicle_expense(%L,%L,%L)', v1, ins_tx, 'spaceship')) then raise exception 'FAIL unknown vehicle expense kind accepted'; end if; checks := checks + 1;
  perform public.link_vehicle_expense(v1, ins_tx, 'insurance');
  if not pg_temp.denied(format('select public.link_vehicle_expense(%L,%L,%L)', v1, ins_tx, 'parking')) then raise exception 'FAIL same expense linked twice'; end if; checks := checks + 1;

  -- Creating an expense from a service record: exactly one expense, linked.
  m3 := public.add_maintenance_record(v2, '{"category":"battery","service_on":"2026-10-02","parts_cost":"500"}'::jsonb);
  cnt_before := pg_temp.cnt(format('select id from public.transactions where household_id = %L', h1));
  tx3 := public.create_maintenance_expense(m3, acc, cat_vm, gen_random_uuid());
  n := pg_temp.cnt(format('select id from public.transactions where household_id = %L', h1));
  if n <> cnt_before + 1 then raise exception 'FAIL creating from a service record made % expenses, expected one', n - cnt_before; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select t.id from public.transactions t where t.id = %L and t.amount = 500.00 and t.kind = %L', tx3, 'expense')); if n <> 1 then raise exception 'FAIL created expense has the wrong amount'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.maintenance_records where id = %L and transaction_id = %L', m3, tx3)); if n <> 1 then raise exception 'FAIL created expense not linked'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_maintenance_expense(%L,%L,%L,%L)', m3, acc, cat_vm, gen_random_uuid())) then raise exception 'FAIL second expense created from one record'; end if; checks := checks + 1;
  m4 := public.add_maintenance_record(v2, '{"category":"tyre_rotation","service_on":"2026-10-03","labour_cost":"100"}'::jsonb);
  if not pg_temp.denied(format('select public.create_maintenance_expense(%L,%L,%L,%L)', m4, acc_usd, cat_vm, gen_random_uuid())) then raise exception 'FAIL expense created in a different currency'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Totals: maintenance and linked vehicle expenses are reported separately, each counted once.
  perform pg_temp.as_user(a, ea);
  select coalesce(sum(t.total), 0) into num from public.vehicle_cost_totals(h1) t where t.vehicle_id = v1 and t.source = 'maintenance' and t.currency = 'INR';
  if num <> 2350.00 then raise exception 'FAIL maintenance total for the car is % (expected 2350.00)', num; end if; checks := checks + 1;
  select coalesce(sum(t.total), 0) into num from public.vehicle_cost_totals(h1) t where t.vehicle_id = v1 and t.source = 'linked';
  if num <> 3500.00 then raise exception 'FAIL linked vehicle expenses total is % (expected 3500.00)', num; end if; checks := checks + 1;
  select coalesce(sum(t.total), 0) into num from public.vehicle_cost_totals(h1) t where t.vehicle_id = v2 and t.source = 'maintenance';
  if num <> 600.00 then raise exception 'FAIL scooter maintenance total is % (expected 600.00)', num; end if; checks := checks + 1;
  perform public.set_maintenance_archived(m2, true);
  select coalesce(sum(t.total), 0) into num from public.vehicle_cost_totals(h1) t where t.vehicle_id = v1 and t.source = 'maintenance';
  if num <> 2050.00 then raise exception 'FAIL archived record still counted: %', num; end if; checks := checks + 1;
  perform public.set_maintenance_archived(m2, false);

  -- Reminders: date-based and odometer-based; completion records the work and can link the service record.
  rid := public.add_service_reminder(v1, '{"reminder_type":"oil_change","title":"Oil change","due_odometer":"52000","lead_km":"500"}'::jsonb);
  rid2 := public.add_service_reminder(v1, '{"reminder_type":"service","title":"Annual service","due_on":"2027-08-01","lead_days":"45"}'::jsonb);
  if not pg_temp.denied(format('select public.add_service_reminder(%L,%L::jsonb)', v1, '{"reminder_type":"custom","title":"Nothing due"}')) then raise exception 'FAIL reminder without a due date or reading accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_service_reminder(%L,%L::jsonb)', v1, '{"reminder_type":"fuel","title":"Bad type","due_on":"2027-01-01"}')) then raise exception 'FAIL unknown reminder type accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.complete_service_reminder(%L,%L,%L,%L)', rid, '2999-01-01', null, null)) then raise exception 'FAIL reminder completed in the future'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.complete_service_reminder(%L,%L,%L,%L)', rid2, '2026-11-01', null, m3)) then raise exception 'FAIL service record from another vehicle linked to a reminder'; end if; checks := checks + 1;
  perform public.complete_service_reminder(rid, date '2026-11-20', 49600, m1);
  n := pg_temp.cnt(format('select id from public.service_reminders where id = %L and completed_on = date %L and maintenance_id = %L', rid, '2026-11-20', m1)); if n <> 1 then raise exception 'FAIL reminder completion not stored'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.vehicles where id = %L and current_odometer = 49600', v1)); if n <> 1 then raise exception 'FAIL completion reading did not update the odometer'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.complete_service_reminder(%L,%L,%L,%L)', rid, '2026-11-21', null, null)) then raise exception 'FAIL reminder completed twice'; end if; checks := checks + 1;
  perform public.set_service_reminder_archived(rid2, true);
  n := pg_temp.cnt(format('select id from public.service_reminders where id = %L and archived', rid2)); if n <> 1 then raise exception 'FAIL reminder not archived'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- A transaction can only point at a vehicle in its own household.
  perform pg_temp.as_user(d, ed);
  h2 := public.create_household('Other Home', 'INR', 'IN', 'Asia/Kolkata');
  v_other := public.create_vehicle(h2, '{"name":"Other car","vehicle_type":"car"}'::jsonb);
  perform pg_temp.back();
  perform pg_temp.as_user(a, ea);
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L,null,null,null,false,%L::jsonb,null)', h1, acc, cat_vm, 'expense', 10, current_date, null, jsonb_build_object('vehicle_id', v_other)::text)) then raise exception 'FAIL vehicle of another household accepted'; end if; checks := checks + 1;
  perform public.record_transaction(h1, acc, cat_vm, 'expense', 10, current_date, null, null, null, null, false, jsonb_build_object('vehicle_id', v1), null);
  checks := checks + 1;

  -- Archiving a vehicle keeps its records and linked expenses; it blocks new entries.
  perform public.set_vehicle_archived(v2, true);
  n := pg_temp.cnt(format('select id from public.maintenance_records where id = %L and transaction_id = %L', m3, tx3)); if n <> 1 then raise exception 'FAIL archiving the vehicle removed its service link'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.transactions where id = %L', tx3)); if n <> 1 then raise exception 'FAIL archiving the vehicle removed an expense'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_maintenance_record(%L,%L::jsonb)', v2, '{"category":"other","service_on":"2026-11-01"}')) then raise exception 'FAIL archived vehicle accepted a service record'; end if; checks := checks + 1;
  perform public.set_vehicle_archived(v2, false);
  perform pg_temp.back();

  -- Viewers read but cannot write.
  perform pg_temp.as_user(c, ec);
  n := pg_temp.cnt(format('select id from public.maintenance_records where household_id = %L', h1)); if n < 1 then raise exception 'FAIL viewer cannot read service records'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_maintenance_record(%L,%L::jsonb)', v1, '{"category":"other","service_on":"2026-09-01"}')) then raise exception 'FAIL viewer added a service record'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_service_reminder(%L,%L::jsonb)', v1, '{"reminder_type":"custom","title":"Viewer","due_on":"2027-01-01"}')) then raise exception 'FAIL viewer added a reminder'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Outsiders and anonymous visitors see nothing from H1.
  perform pg_temp.as_user(d, ed);
  n := pg_temp.cnt(format('select id from public.vehicles where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 vehicles'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.maintenance_records where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 service records'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.vehicle_documents where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 documents'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.service_reminders where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 reminders'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.vehicle_expenses where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 vehicle expenses'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select vehicle_id from public.vehicle_cost_totals(%L)', h1)); if n <> 0 then raise exception 'FAIL outsider reads H1 totals'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_service_reminder(%L,%L::jsonb)', v1, '{"reminder_type":"custom","title":"Outsider","due_on":"2027-01-01"}')) then raise exception 'FAIL outsider added a reminder to H1'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.add_maintenance_record(%L,%L::jsonb)', v1, '{"category":"other","service_on":"2026-09-01"}')) then raise exception 'FAIL outsider added a service record to H1'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_anon();
  if not pg_temp.denied('select id from public.vehicles') then raise exception 'FAIL anonymous reads vehicles'; end if; checks := checks + 1;
  perform pg_temp.back();

  raise exception 'Vehicle test run complete: % checks passed. Transaction rolled back, no test data kept.', checks;
end $t$;
