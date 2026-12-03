-- Tests for the expense taxonomy, custom categories, contextual fields, archiving, idempotency and reporting (migration 007).
-- Runs in one transaction and rolls back. A passing run ends with "checks passed" and keeps no data.
do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  h1 uuid; h2 uuid; acc_inr uuid; acc_usd uuid; tok text; bm uuid; cm uuid; n bigint; checks int := 0;
  petrol uuid; groceries uuid; lpg uuid; transport uuid; maint uuid; cust_main uuid; cust_sub uuid; cust_sub2 uuid; invest uuid; tx1 uuid; tx2 uuid; tx3 uuid; t_id uuid; rec record; vid uuid;
  ea text := 'tax.owner@example.test'; eb text := 'tax.member@example.test'; ec text := 'tax.viewer@example.test'; ed text := 'tax.outsider@example.test';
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

  -- Household H1 (owner A, member B, viewer C) with an INR and a USD account.
  perform pg_temp.as_user(a, ea);
  h1 := public.create_household('Taxonomy Home', 'INR', 'IN', 'Asia/Kolkata');
  acc_inr := public.create_account(h1, 'Wallet INR', 'cash', 'INR', 0);
  acc_usd := public.create_account(h1, 'Card USD', 'card', 'USD', 0);
  tok := public.create_invitation(h1, eb, 'Member'); perform pg_temp.back();
  perform pg_temp.as_user(b, eb); perform public.accept_invitation(tok); perform pg_temp.back();
  select id into bm from public.household_members where household_id = h1 and user_id = b;
  perform pg_temp.as_user(a, ea); tok := public.create_invitation(h1, ec, 'Viewer'); perform pg_temp.back();
  perform pg_temp.as_user(c, ec); perform public.accept_invitation(tok); perform pg_temp.back();
  select id into cm from public.household_members where household_id = h1 and user_id = c;

  -- Taxonomy visibility: every member and outsider sees the shared system categories; nothing else leaks.
  perform pg_temp.as_user(d, ed);
  n := pg_temp.cnt('select id from public.categories where is_system'); if n <> 137 then raise exception 'FAIL shared taxonomy not visible (%)', n; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.categories where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL outsider sees H1 categories'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_custom_category(%L,%L,%L,%L)', h1, null, 'Sneaky', 'expense')) then raise exception 'FAIL outsider created a category'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_anon();
  n := pg_temp.cnt('select id from public.categories'); if n <> 0 then raise exception 'FAIL anonymous reads categories'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- System rows are read-only.
  perform pg_temp.as_user(a, ea);
  select id into transport from public.categories where is_system and parent_id is null and name = 'Transport';
  select id into petrol from public.categories where is_system and parent_id = transport and name = 'Petrol';
  select id into maint from public.categories where is_system and parent_id = transport and name = 'Vehicle Maintenance';
  select id into groceries from public.categories where is_system and name = 'Groceries';
  select id into lpg from public.categories where is_system and name = 'LPG Cylinder';
  select id into invest from public.categories where is_system and name = 'Mutual Funds';
  if not pg_temp.denied(format('update public.categories set name = %L where id = %L', 'Hacked', petrol)) then raise exception 'FAIL system category edited directly'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.rename_custom_category(%L,%L)', petrol, 'Renamed')) then raise exception 'FAIL system category renamed'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.set_custom_category_archived(%L,%L)', petrol, true)) then raise exception 'FAIL system category archived'; end if; checks := checks + 1;

  -- Custom categories: main, subcategory, duplicates, depth, rename, archive.
  cust_main := public.create_custom_category(h1, null, 'Pets', 'expense');
  cust_sub := public.create_custom_category(h1, cust_main, 'Pet food', 'expense');
  cust_sub2 := public.create_custom_category(h1, transport, 'Car wash subscription', 'expense');
  if not pg_temp.denied(format('select public.create_custom_category(%L,%L,%L,%L)', h1, cust_main, 'pet FOOD', 'expense')) then raise exception 'FAIL duplicate name under same parent accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_custom_category(%L,%L,%L,%L)', h1, cust_sub, 'Too deep', 'expense')) then raise exception 'FAIL third level accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_custom_category(%L,%L,%L,%L)', h1, cust_main, 'Income thing', 'income')) then raise exception 'FAIL kind mismatch under expense main accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_custom_category(%L,%L,%L,%L)', h1, groceries, 'Pets', 'expense')) then raise exception 'FAIL subcategory accepted as parent'; end if; checks := checks + 1;
  perform public.rename_custom_category(cust_sub, 'Pet supplies');
  if not pg_temp.denied(format('select public.set_custom_category_archived(%L,%L)', cust_main, true)) then raise exception 'FAIL archived a main with active subcategories'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Contextual fields: fuel and LPG accept their own fields; other categories reject them.
  perform pg_temp.as_user(b, eb);
  tx1 := public.record_transaction(h1, acc_inr, petrol, 'expense', 1, current_date, null, 'cash', null, 'Pump near office', false,
    jsonb_build_object('odometer_km', 48210, 'fuel_type', 'petrol', 'quantity_litres', 3.2, 'unit_price', 104.5, 'fuel_station', 'HP Gas Pump', 'refill_type', 'partial'), null);
  select amount, payment_method, description, details->>'refill_type' as rt into rec from public.transactions where id = tx1;
  if rec.amount <> 1.00 or rec.payment_method <> 'cash' or rec.rt <> 'partial' then raise exception 'FAIL ₹1 fuel entry or its fields not stored'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L,null,null,null,false,%L::jsonb,null)', h1, acc_inr, petrol, 'expense', 500, current_date, null, '{"unexpected_key":"x"}')) then raise exception 'FAIL unknown detail key accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L,null,null,null,false,%L::jsonb,null)', h1, acc_inr, groceries, 'expense', 500, current_date, null, '{"odometer_km":1}')) then raise exception 'FAIL fuel field accepted on groceries'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L,null,null,null,false,%L::jsonb,null)', h1, acc_inr, petrol, 'expense', 500, current_date, null, '{"refill_type":"half"}')) then raise exception 'FAIL invalid refill type accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L,null,null,null,false,%L::jsonb,null)', h1, acc_inr, petrol, 'expense', 500, current_date, null, '{"fuel_station":{"nested":true}}')) then raise exception 'FAIL nested detail accepted'; end if; checks := checks + 1;
  tx2 := public.record_transaction(h1, acc_inr, lpg, 'expense', 1150, current_date, null, 'upi', 'Bharat Gas', null, true, jsonb_build_object('cylinder_kg', 14.2, 'refill_price', 1100, 'delivery_charge', 50), null);
  n := pg_temp.cnt(format('select id from public.transactions where id = %L and recurring and merchant = %L', tx2, 'Bharat Gas')); if n <> 1 then raise exception 'FAIL recurring or merchant not stored'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L,null,null,null,false,%L::jsonb,null)', h1, acc_inr, maint, 'expense', 300, current_date, null, '{"vehicle_id":"not-a-uuid"}')) then raise exception 'FAIL free-text vehicle reference accepted'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L,null,null,null,false,%L::jsonb,null)', h1, acc_inr, maint, 'expense', 300, current_date, null, '{"vehicle_id":"6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b"}')) then raise exception 'FAIL vehicle reference to a vehicle that does not exist was accepted'; end if; checks := checks + 1;
  vid := public.create_vehicle(h1, '{"name":"Test car","vehicle_type":"car","registration_number":"KA01TEST1"}'::jsonb);
  tx1 := public.record_transaction(h1, acc_inr, maint, 'expense', 300, current_date, null, null, null, null, false, jsonb_build_object('vehicle_id', vid), null);
  if tx1 is null then raise exception 'FAIL well-formed vehicle reference rejected'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc_inr, transport, 'expense', 100, current_date, null)) then raise exception 'FAIL main category accepted for a transaction'; end if; checks := checks + 1;
  tx3 := public.record_transaction(h1, acc_inr, groceries, 'expense', 220, current_date, 'Weekly', 'upi', 'Local shop', null, false, '{}'::jsonb, 'cafe0000-0000-0000-0000-00000000aaaa');
  -- Duplicate prevention: the same client key returns the original record.
  t_id := public.record_transaction(h1, acc_inr, groceries, 'expense', 220, current_date, 'Weekly', 'upi', 'Local shop', null, false, '{}'::jsonb, 'cafe0000-0000-0000-0000-00000000aaaa');
  if t_id <> tx3 then raise exception 'FAIL repeat submission created a second record'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.transactions where household_id = %L and client_key = %L', h1, 'cafe0000-0000-0000-0000-00000000aaaa')); if n <> 1 then raise exception 'FAIL duplicate transaction'; end if; checks := checks + 1;
  -- Savings contributions recorded as a transaction are reported but not counted as consumption.
  tx1 := public.record_transaction(h1, acc_usd, invest, 'expense', 200, current_date, 'SIP', 'bank_transfer', null, null, true, '{}'::jsonb, null);
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc_inr, groceries, 'income', 10, current_date, null)) then raise exception 'FAIL expense category used for income'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Viewers and members without editSettings cannot change the taxonomy.
  perform pg_temp.as_user(c, ec);
  if not pg_temp.denied(format('select public.create_custom_category(%L,%L,%L,%L)', h1, null, 'Viewer thing', 'expense')) then raise exception 'FAIL viewer created a category'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc_inr, groceries, 'expense', 10, current_date, null)) then raise exception 'FAIL viewer recorded a transaction'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(b, eb);
  if not pg_temp.denied(format('select public.create_custom_category(%L,%L,%L,%L)', h1, null, 'Member thing', 'expense')) then raise exception 'FAIL member without permission created a category'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Archiving keeps history; archived categories cannot be chosen; reports still count them.
  perform pg_temp.as_user(a, ea);
  perform public.set_custom_category_archived(cust_sub, true);
  if not pg_temp.denied(format('select public.record_transaction(%L,%L,%L,%L,%s,%L,%L)', h1, acc_inr, cust_sub, 'expense', 10, current_date, null)) then raise exception 'FAIL archived category chosen'; end if; checks := checks + 1;
  perform public.set_custom_category_archived(cust_sub, false);
  perform public.rename_custom_category(cust_sub, 'Pet care');
  n := pg_temp.cnt(format('select id from public.categories where id = %L and name = %L', cust_sub, 'Pet care')); if n <> 1 then raise exception 'FAIL rename not saved'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select main_name, sub_name from public.category_totals(%L,%L,%L) where sub_name = %L', h1, current_date - 1, current_date, 'Pet care')); if n <> 0 then raise exception 'FAIL report counted a category with no transactions'; end if; checks := checks + 1;
  -- Totals reconcile with the transaction records, separate by currency, and keep Savings out of consumption.
  select coalesce(sum(total), 0) into n from public.category_totals(h1, current_date - 1, current_date) where currency = 'INR' and is_consumption;
  if n <> 1 + 1150 + 220 + 300 then raise exception 'FAIL INR consumption does not reconcile with the records (%)', n; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select 1 from public.category_totals(%L,%L,%L) where currency = %L and total = 200 and not is_consumption', h1, current_date - 1, current_date, 'USD'));
  if n <> 1 then raise exception 'FAIL savings counted as consumption or currencies mixed'; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select 1 from public.transactions where id = %L and category_id = %L', tx2, lpg)); if n <> 1 then raise exception 'FAIL historical link lost'; end if; checks := checks + 1;
  perform pg_temp.back();

  -- Outsiders get no report rows for H1.
  perform pg_temp.as_user(d, ed);
  n := pg_temp.cnt(format('select 1 from public.category_totals(%L,%L,%L)', h1, current_date - 1, current_date)); if n <> 0 then raise exception 'FAIL outsider sees H1 totals'; end if; checks := checks + 1;
  perform pg_temp.back();

  raise exception 'Taxonomy test run complete: % checks passed. Transaction rolled back, no test data kept.', checks;
end $t$;
