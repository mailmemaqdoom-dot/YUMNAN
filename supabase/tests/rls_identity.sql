-- RLS and security tests for the identity layer. Run in the Supabase SQL editor or with execute_sql.
-- The whole block runs in one transaction and rolls back: no test data is kept.

do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  e uuid := gen_random_uuid(); f uuid := gen_random_uuid();
  h1 uuid; h2 uuid; tok text; tokc text; n bigint; checks int := 0;
  am uuid; bm uuid; cm uuid;
  ea text := 'owner.a@example.test'; eb text := 'member.b@example.test'; ec text := 'viewer.c@example.test';
  ed text := 'owner.d@example.test'; ee text := 'unverified.e@example.test'; ef text := 'stranger.f@example.test';
  exp_tok text := 'expired-token-for-test-only';
begin
  insert into auth.users (id, email, email_confirmed_at, aud, role, raw_user_meta_data, instance_id, encrypted_password, created_at, updated_at) values
    (a, ea, now(), 'authenticated', 'authenticated', '{"display_name":"Owner A"}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (b, eb, now(), 'authenticated', 'authenticated', '{"display_name":"Member B"}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (c, ec, now(), 'authenticated', 'authenticated', '{"display_name":"Viewer C"}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (d, ed, now(), 'authenticated', 'authenticated', '{"display_name":"Owner D"}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (e, ee, null, 'authenticated', 'authenticated', '{"display_name":"Unverified E"}', '00000000-0000-0000-0000-000000000000', '', now(), now()),
    (f, ef, now(), 'authenticated', 'authenticated', '{"display_name":"Stranger F"}', '00000000-0000-0000-0000-000000000000', '', now(), now());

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

  perform pg_temp.as_user(a, ea);
  h1 := public.create_household('Maple Court', 'INR', 'IN', 'Asia/Kolkata');
  perform pg_temp.as_user(d, ed);
  h2 := public.create_household('Sharma Flat', 'INR', 'IN', 'Asia/Kolkata');
  perform pg_temp.back();

  perform pg_temp.as_user(b, eb);
  n := pg_temp.cnt('select id from public.households'); if n <> 0 then raise exception 'FAIL B sees % households before joining', n; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_anon();
  n := pg_temp.cnt('select id from public.households'); if n <> 0 then raise exception 'FAIL anon sees households'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_household(%L,%L,null,null)', 'x', 'INR')) then raise exception 'FAIL anon created a household'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_user(a, ea);
  n := pg_temp.cnt('select id from public.households'); if n <> 1 then raise exception 'FAIL owner sees % households, expected 1', n; end if; checks := checks + 1;
  tok := public.create_invitation(h1, eb, 'Member');
  if char_length(tok) <> 64 then raise exception 'FAIL invitation token length'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_invitation(%L,%L,%L)', h2, eb, 'Member')) then raise exception 'FAIL owner A invited into H2'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_invitation(%L,%L,%L)', h1, 'x@example.test', 'Owner')) then raise exception 'FAIL invited an Owner'; end if; checks := checks + 1;
  perform pg_temp.back();

  n := pg_temp.cnt(format('select id from public.household_invitations where token_hash = %L', tok));
  if n <> 0 then raise exception 'FAIL invitation token stored in plain text'; end if; checks := checks + 1;

  perform pg_temp.as_user(b, eb);
  n := pg_temp.cnt('select id from public.household_invitations'); if n <> 0 then raise exception 'FAIL invitee can read invitations'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.accept_invitation(%L)', 'not-the-token')) then raise exception 'FAIL accepted with a wrong token'; end if; checks := checks + 1;
  if not pg_temp.denied(format('insert into public.households (name, master_currency, created_by) values (%L,%L,%L)', 'Hijack', 'INR', b)) then raise exception 'FAIL direct household insert'; end if; checks := checks + 1;
  if not pg_temp.denied(format('insert into public.household_members (household_id, user_id, role) values (%L,%L,%L)', h1, b, 'Owner')) then raise exception 'FAIL self-insert as Owner'; end if; checks := checks + 1;
  perform public.accept_invitation(tok);
  n := pg_temp.cnt('select id from public.households'); if n <> 1 then raise exception 'FAIL B does not see H1 after accepting'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.accept_invitation(%L)', tok)) then raise exception 'FAIL invitation accepted twice'; end if; checks := checks + 1;
  perform pg_temp.back();
  select id into bm from public.household_members where household_id = h1 and user_id = b;
  select id into am from public.household_members where household_id = h1 and user_id = a;

  perform pg_temp.as_user(b, eb);
  if not pg_temp.denied(format('select public.change_member_role(%L,%L)', bm, 'Admin')) then raise exception 'FAIL Member promoted self'; end if; checks := checks + 1;
  if not pg_temp.denied(format('update public.household_members set role = %L where id = %L', 'Owner', bm)) then raise exception 'FAIL Member wrote own role directly'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.set_member_permission(%L,%L,%L)', bm, 'invite', true)) then raise exception 'FAIL Member granted self a permission'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_invitation(%L,%L,%L)', h1, 'x@example.test', 'Viewer')) then raise exception 'FAIL Member invited without permission'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.remove_member(%L)', am)) then raise exception 'FAIL Member removed the Owner'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.update_household(%L,%L,%L)', h1, 'Renamed', null)) then raise exception 'FAIL Member renamed household'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_user(a, ea);
  perform public.set_member_permission(bm, 'invite', true);
  perform pg_temp.back();
  perform pg_temp.as_user(b, eb);
  tokc := public.create_invitation(h1, ec, 'Viewer');
  if not pg_temp.denied(format('select public.set_member_permission(%L,%L,%L)', bm, 'editSettings', true)) then raise exception 'FAIL invite capability allowed a permission grant'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_user(c, ec);
  perform public.accept_invitation(tokc);
  n := pg_temp.cnt('select id from public.households'); if n <> 1 then raise exception 'FAIL Viewer cannot see household'; end if; checks := checks + 1;
  n := pg_temp.cnt('select id from public.audit_logs'); if n <> 0 then raise exception 'FAIL Viewer can read the audit trail (%)', n; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.create_invitation(%L,%L,%L)', h1, 'x@example.test', 'Viewer')) then raise exception 'FAIL Viewer invited'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.update_household(%L,%L,%L)', h1, 'Renamed', null)) then raise exception 'FAIL Viewer renamed household'; end if; checks := checks + 1;
  perform pg_temp.back();
  select id into cm from public.household_members where household_id = h1 and user_id = c;

  perform pg_temp.as_user(a, ea);
  perform public.change_member_role(bm, 'Admin');
  if not pg_temp.denied(format('select public.change_member_role(%L,%L)', am, 'Member')) then raise exception 'FAIL Owner demoted via function'; end if; checks := checks + 1;
  if not pg_temp.denied(format('update public.household_members set role = %L where id = %L', 'Admin', am)) then raise exception 'FAIL owner row changed directly'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(b, eb);
  if not pg_temp.denied(format('select public.change_member_role(%L,%L)', cm, 'Admin')) then raise exception 'FAIL Admin appointed an Admin'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.change_member_role(%L,%L)', cm, 'Member')) then raise exception 'FAIL Admin changed a role without manageMembers'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.set_member_permission(%L,%L,%L)', cm, 'invite', true)) then raise exception 'FAIL Admin granted permissions'; end if; checks := checks + 1;
  if not pg_temp.denied(format('select public.remove_member(%L)', am)) then raise exception 'FAIL Admin removed the Owner'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(a, ea);
  perform public.set_member_permission(bm, 'manageMembers', true);
  perform pg_temp.back();
  perform pg_temp.as_user(b, eb);
  perform public.change_member_role(cm, 'Member');
  perform pg_temp.back();
  n := pg_temp.cnt(format('select id from public.household_members where id = %L and role = %L', cm, 'Member')); if n <> 1 then raise exception 'FAIL granted Admin role change not applied'; end if; checks := checks + 1;

  perform pg_temp.as_user(d, ed);
  n := pg_temp.cnt('select id from public.households'); if n <> 1 then raise exception 'FAIL D sees % households', n; end if; checks := checks + 1;
  n := pg_temp.cnt(format('select id from public.audit_logs where household_id = %L', h1)); if n <> 0 then raise exception 'FAIL D reads H1 audit'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(a, ea);
  n := pg_temp.cnt(format('select id from public.households where id = %L', h2)); if n <> 0 then raise exception 'FAIL A reads H2'; end if; checks := checks + 1;
  n := pg_temp.cnt('select id from public.audit_logs'); if n = 0 then raise exception 'FAIL owner cannot read audit for H1'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_user(a, ea);
  perform public.remove_member(cm);
  if not pg_temp.denied(format('select public.remove_member(%L)', am)) then raise exception 'FAIL removed the Owner'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(c, ec);
  n := pg_temp.cnt('select id from public.households'); if n <> 0 then raise exception 'FAIL removed Viewer still sees household'; end if; checks := checks + 1;
  perform pg_temp.back();

  perform pg_temp.as_user(a, ea);
  tok := public.create_invitation(h1, ee, 'Member');
  perform pg_temp.back();
  perform pg_temp.as_user(e, ee);
  if not pg_temp.denied(format('select public.accept_invitation(%L)', tok)) then raise exception 'FAIL unverified email accepted'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(a, ea);
  tok := public.create_invitation(h1, eb, 'Viewer');
  perform pg_temp.back();
  perform pg_temp.as_user(f, ef);
  if not pg_temp.denied(format('select public.accept_invitation(%L)', tok)) then raise exception 'FAIL wrong email accepted'; end if; checks := checks + 1;
  perform pg_temp.back();
  insert into public.household_invitations (household_id, invited_email, role, token_hash, invited_by, expires_at)
    values (h1, ef, 'Member', encode(sha256(convert_to(exp_tok, 'UTF8')), 'hex'), a, now() - interval '1 day');
  perform pg_temp.as_user(f, ef);
  if not pg_temp.denied(format('select public.accept_invitation(%L)', exp_tok)) then raise exception 'FAIL expired invitation accepted'; end if; checks := checks + 1;
  perform pg_temp.back();
  perform pg_temp.as_user(a, ea);
  tok := public.create_invitation(h1, ef, 'Member');
  perform public.revoke_invitation((select id from public.household_invitations where token_hash = encode(sha256(convert_to(tok, 'UTF8')), 'hex')));
  perform pg_temp.back();
  perform pg_temp.as_user(f, ef);
  if not pg_temp.denied(format('select public.accept_invitation(%L)', tok)) then raise exception 'FAIL revoked invitation accepted'; end if; checks := checks + 1;
  perform pg_temp.back();

  if not pg_temp.denied(format('update public.household_members set role = %L where id = %L', 'Admin', am)) then raise exception 'FAIL ownership moved by direct update'; end if; checks := checks + 1;
  if not pg_temp.denied(format('update public.audit_logs set action = %L', 'tampered')) then raise exception 'FAIL audit row editable'; end if; checks := checks + 1;

  raise exception 'RLS test run complete: % checks passed. Transaction rolled back, no test data kept.', checks;
end $t$;

