
-- Household operations. Each function checks the caller on the server; none trusts a role sent by the browser.

create function public.create_household(p_name text, p_currency text, p_country text, p_timezone text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); hid uuid; name_t text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if char_length(name_t) < 1 or char_length(name_t) > 80 then raise exception 'Give the household a name of 1 to 80 characters.'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose the household currency.'; end if;
  insert into public.profiles (id) values (uid) on conflict (id) do nothing;
  insert into public.households (name, master_currency, country_code, timezone, created_by)
  values (name_t, p_currency, nullif(p_country, ''), nullif(p_timezone, ''), uid) returning id into hid;
  insert into public.household_members (household_id, user_id, role) values (hid, uid, 'Owner');
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (hid, uid, 'household.created', 'household', hid::text, jsonb_build_object('currency', p_currency));
  return hid;
end $$;

create function public.update_household(p_household uuid, p_name text, p_timezone text)
returns void language plpgsql security definer set search_path = '' as $$
declare name_t text := btrim(coalesce(p_name, ''));
begin
  if not public.has_capability(p_household, 'editSettings') then raise exception 'Your role can’t change household details.'; end if;
  if char_length(name_t) < 1 or char_length(name_t) > 80 then raise exception 'Give the household a name of 1 to 80 characters.'; end if;
  update public.households set name = name_t, timezone = nullif(p_timezone, '') where id = p_household;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (p_household, auth.uid(), 'household.updated', 'household', p_household::text, jsonb_build_object('name', name_t));
end $$;

-- Returns the invitation token once. Only its hash is stored, so the database can’t reveal a usable token later.
create function public.create_invitation(p_household uuid, p_email text, p_role text)
returns text language plpgsql security definer set search_path = '' as $$
declare email_t text := lower(btrim(coalesce(p_email, ''))); token text; inv_id uuid;
begin
  if not public.has_capability(p_household, 'invite') then raise exception 'Your role can’t send invitations.'; end if;
  if p_role not in ('Admin','Member','Viewer') then raise exception 'Invite as Admin, Member or Viewer. The Owner role can’t be given this way.'; end if;
  if p_role = 'Admin' and public.member_role(p_household) <> 'Owner' then raise exception 'Only the Owner can invite an Admin.'; end if;
  if email_t !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(email_t) > 254 then raise exception 'Enter a valid email address.'; end if;
  token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.household_invitations (household_id, invited_email, role, token_hash, invited_by, expires_at)
  values (p_household, email_t, p_role, encode(sha256(convert_to(token, 'UTF8')), 'hex'), auth.uid(), now() + interval '14 days')
  returning id into inv_id;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (p_household, auth.uid(), 'invitation.created', 'invitation', inv_id::text, jsonb_build_object('role', p_role));
  return token;
end $$;

-- Accepting requires a verified email that matches the invitation. Nothing about the household is shown before this.
create function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); inv public.household_invitations; me_email text; hid uuid;
begin
  if uid is null then raise exception 'Sign in to accept this invitation.'; end if;
  select * into inv from public.household_invitations where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if not found or inv.revoked_at is not null or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'This invitation isn’t valid any more.';
  end if;
  select lower(u.email) into me_email from auth.users u where u.id = uid and u.email_confirmed_at is not null;
  if me_email is null or me_email <> inv.invited_email then
    raise exception 'Sign in with the email address this invitation was sent to, and confirm it.';
  end if;
  if exists (select 1 from public.household_members where household_id = inv.household_id and user_id = uid and status = 'active') then
    raise exception 'You are already a member of this household.';
  end if;
  insert into public.profiles (id) values (uid) on conflict (id) do nothing;
  insert into public.household_members (household_id, user_id, role) values (inv.household_id, uid, inv.role)
  on conflict (household_id, user_id) do update set role = excluded.role, status = 'active', left_at = null;
  update public.household_invitations set accepted_at = now(), accepted_by = uid where id = inv.id;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (inv.household_id, uid, 'member.joined', 'member', uid::text, jsonb_build_object('role', inv.role));
  return inv.household_id;
end $$;

create function public.revoke_invitation(p_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare inv public.household_invitations;
begin
  select * into inv from public.household_invitations where id = p_invitation;
  if not found then raise exception 'That invitation isn’t in this household.'; end if;
  if not public.has_capability(inv.household_id, 'invite') then raise exception 'Your role can’t change invitations.'; end if;
  update public.household_invitations set revoked_at = now() where id = p_invitation and revoked_at is null and accepted_at is null;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (inv.household_id, auth.uid(), 'invitation.revoked', 'invitation', p_invitation::text, '{}'::jsonb);
end $$;

-- Role changes. The Owner may set Admin, Member or Viewer. An Admin with manageMembers may move Members and Viewers only.
create function public.change_member_role(p_member uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare tgt public.household_members; actor_role text;
begin
  select * into tgt from public.household_members where id = p_member;
  if not found then raise exception 'That person isn’t in this household.'; end if;
  if tgt.role = 'Owner' then raise exception 'The Owner’s role changes only through an ownership transfer.'; end if;
  if p_role not in ('Admin','Member','Viewer') then raise exception 'Choose Admin, Member or Viewer.'; end if;
  actor_role := public.member_role(tgt.household_id);
  if actor_role = 'Owner' then null;
  elsif actor_role = 'Admin' and public.has_capability(tgt.household_id, 'manageMembers') and tgt.role in ('Member','Viewer') and p_role in ('Member','Viewer') then null;
  else raise exception 'Your role can’t change this person’s role.'; end if;
  update public.household_members set role = p_role where id = p_member;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (tgt.household_id, auth.uid(), 'member.role_changed', 'member', p_member::text, jsonb_build_object('from', tgt.role, 'to', p_role));
end $$;

-- Owner only. Grants apply to Admins and Members; Viewers never get capabilities.
create function public.set_member_permission(p_member uuid, p_capability text, p_granted boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare tgt public.household_members;
begin
  select * into tgt from public.household_members where id = p_member;
  if not found then raise exception 'That person isn’t in this household.'; end if;
  if public.member_role(tgt.household_id) <> 'Owner' then raise exception 'Only the Owner changes permissions.'; end if;
  if tgt.role = 'Owner' or tgt.role = 'Viewer' then raise exception 'Permissions apply to Admins and Members.'; end if;
  insert into public.member_permissions (member_id, capability, granted, granted_by, granted_at)
  values (p_member, p_capability, p_granted, auth.uid(), now())
  on conflict (member_id, capability) do update set granted = excluded.granted, granted_by = excluded.granted_by, granted_at = excluded.granted_at;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (tgt.household_id, auth.uid(), 'permission.changed', 'member', p_member::text, jsonb_build_object('capability', p_capability, 'granted', p_granted));
end $$;

create function public.remove_member(p_member uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare tgt public.household_members; actor_role text;
begin
  select * into tgt from public.household_members where id = p_member and status = 'active';
  if not found then raise exception 'That person isn’t an active member.'; end if;
  if tgt.role = 'Owner' then raise exception 'The Owner can’t be removed.'; end if;
  actor_role := public.member_role(tgt.household_id);
  if actor_role = 'Owner' then null;
  elsif actor_role = 'Admin' and public.has_capability(tgt.household_id, 'manageMembers') and tgt.role in ('Member','Viewer') then null;
  else raise exception 'Your role can’t remove this person.'; end if;
  update public.household_members set status = 'removed', left_at = now() where id = p_member;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (tgt.household_id, auth.uid(), 'member.removed', 'member', p_member::text, '{}'::jsonb);
end $$;

create function public.leave_household(p_household uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me public.household_members;
begin
  select * into me from public.household_members where household_id = p_household and user_id = auth.uid() and status = 'active';
  if not found then raise exception 'You are not a member of this household.'; end if;
  if me.role = 'Owner' then raise exception 'The Owner can’t leave. Transfer ownership first (not yet available).'; end if;
  update public.household_members set status = 'left', left_at = now() where id = me.id;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (p_household, auth.uid(), 'member.left', 'member', me.id::text, '{}'::jsonb);
end $$;

-- Lock the functions down: signed-in users may call them; anonymous visitors may not.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.create_household(text, text, text, text) to authenticated;
grant execute on function public.update_household(uuid, text, text) to authenticated;
grant execute on function public.create_invitation(uuid, text, text) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
grant execute on function public.change_member_role(uuid, text) to authenticated;
grant execute on function public.set_member_permission(uuid, text, boolean) to authenticated;
grant execute on function public.remove_member(uuid) to authenticated;
grant execute on function public.leave_household(uuid) to authenticated;
revoke execute on function public.is_active_member(uuid), public.member_role(uuid), public.has_capability(uuid, text) from authenticated;
grant execute on function public.is_active_member(uuid), public.member_role(uuid), public.has_capability(uuid, text) to authenticated;

