-- Migration 012 tests: execute rights on the ten gas SECURITY DEFINER write and reveal functions.
-- Checks the catalog privileges, then confirms an anonymous call and a non-member reveal are refused.
-- Runs in one transaction and rolls back. A passing run ends with "checks passed" and keeps no data.
do $t$
declare
  fn text;
  fns text[] := array[
    'public.add_lpg_connection(uuid,jsonb)', 'public.update_lpg_connection(uuid,jsonb)',
    'public.set_lpg_connection_status(uuid,text)', 'public.add_png_connection(uuid,jsonb)',
    'public.update_png_connection(uuid,jsonb)', 'public.set_png_connection_status(uuid,text)',
    'public.reveal_gas_consumer_number(text,uuid)', 'public.add_lpg_cylinder(uuid,jsonb)',
    'public.update_lpg_cylinder(uuid,jsonb)', 'public.set_lpg_cylinder_status(uuid,text)'];
  checks int := 0; a uuid := gen_random_uuid(); h1 uuid; con1 uuid; denied boolean;
  ea text := 'gas.grant.owner@example.test';
begin
  -- 1. Catalog: anon and PUBLIC have no execute; authenticated has it.
  foreach fn in array fns loop
    if has_function_privilege('anon', fn, 'EXECUTE') then raise exception 'FAIL anon can execute %', fn; end if;
    if has_function_privilege('public', fn, 'EXECUTE') then raise exception 'FAIL PUBLIC can execute %', fn; end if;
    if not has_function_privilege('authenticated', fn, 'EXECUTE') then raise exception 'FAIL authenticated cannot execute %', fn; end if;
    checks := checks + 3;
  end loop;

  -- 2. Behaviour: an anonymous call is refused by the privilege check.
  insert into auth.users (id, email, email_confirmed_at, aud, role, raw_user_meta_data, instance_id, encrypted_password, created_at, updated_at)
    values (a, ea, now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now());
  perform set_config('request.jwt.claims', json_build_object('sub', a::text, 'email', ea, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  h1 := public.create_household('Grant Home', 'INR', 'IN', 'Asia/Kolkata');
  con1 := public.add_lpg_connection(h1, '{"nickname":"Kitchen LPG","consumer_number":"1234567890"}'::jsonb);
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);

  begin
    execute 'set local role anon';
    perform public.add_lpg_connection(h1, '{"nickname":"Anon"}'::jsonb);
    denied := false;
  exception when others then denied := true;
  end;
  execute 'reset role';
  if not denied then raise exception 'FAIL anonymous add_lpg_connection was not refused'; end if;
  checks := checks + 1;

  -- 3. Behaviour: a user with no membership cannot reveal the consumer number.
  insert into auth.users (id, email, email_confirmed_at, aud, role, raw_user_meta_data, instance_id, encrypted_password, created_at, updated_at)
    values (gen_random_uuid(), 'gas.grant.outsider@example.test', now(), 'authenticated', 'authenticated', '{}', '00000000-0000-0000-0000-000000000000', '', now(), now());
  perform set_config('request.jwt.claims', json_build_object('sub', (select id::text from auth.users where email = 'gas.grant.outsider@example.test'), 'email', 'gas.grant.outsider@example.test', 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.reveal_gas_consumer_number('lpg', con1);
    denied := false;
  exception when others then denied := true;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  if not denied then raise exception 'FAIL non-member revealed a consumer number'; end if;
  checks := checks + 1;

  raise exception 'Gas grants test run complete: % checks passed. Nothing was kept.', checks;
end
$t$;
