
-- YUMNAN Phase 6, stage 1: identity, households, membership, capabilities, invitations, audit, with RLS.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  username text unique check (username is null or username ~ '^[a-z0-9_]{3,24}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  master_currency char(3) not null check (master_currency ~ '^[A-Z]{3}$'),
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  timezone text check (timezone is null or char_length(timezone) <= 64),
  created_by uuid not null references public.profiles(id),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  role text not null check (role in ('Owner','Admin','Member','Viewer')),
  status text not null default 'active' check (status in ('active','removed','left')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, user_id)
);
-- Exactly one active Owner per household. Ownership transfer is a later, deliberate operation.
create unique index household_one_active_owner on public.household_members (household_id) where role = 'Owner' and status = 'active';
create index household_members_user_active on public.household_members (user_id) where status = 'active';

create table public.member_permissions (
  member_id uuid not null references public.household_members(id) on delete cascade,
  capability text not null check (capability in ('invite','manageMembers','editSettings','manageBudgets','managePlans','reviewApprovals','disburseRequests','moderate')),
  granted boolean not null default false,
  granted_by uuid references public.profiles(id),
  granted_at timestamptz,
  primary key (member_id, capability)
);

create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  invited_email text not null check (invited_email = lower(invited_email) and char_length(invited_email) <= 254),
  role text not null check (role in ('Admin','Member','Viewer')),
  token_hash text not null unique,
  invited_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles(id),
  revoked_at timestamptz
);
create index household_invitations_household on public.household_invitations (household_id);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  household_id uuid references public.households(id) on delete restrict,
  actor_user_id uuid references public.profiles(id),
  action text not null,
  entity text,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_household_time on public.audit_logs (household_id, created_at desc);

-- Timestamps.
create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger households_touch before update on public.households for each row execute function public.touch_updated_at();
create trigger members_touch before update on public.household_members for each row execute function public.touch_updated_at();

-- Audit rows are append-only.
create function public.audit_immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'audit_logs are append-only'; end $$;
create trigger audit_no_update before update or delete on public.audit_logs for each row execute function public.audit_immutable();

-- A member's role can change only through the controlled functions below; Owner can never be assigned or removed here.
create function public.guard_member_row() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.household_id <> old.household_id or new.user_id <> old.user_id then
    raise exception 'membership identity cannot change';
  end if;
  if (new.role = 'Owner') <> (old.role = 'Owner') then
    raise exception 'ownership cannot be assigned or removed by this operation';
  end if;
  return new;
end $$;
create trigger members_guard before update on public.household_members for each row execute function public.guard_member_row();

-- Profile row for every new account (registration is in Supabase Auth; the profile is created here, server-side).
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Permission helpers used by RLS. Security definer so they can read membership without recursing through RLS.
create function public.is_active_member(hid uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m
    where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active');
$$;
create function public.member_role(hid uuid) returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.household_members m
  where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active' limit 1;
$$;
-- Owner has every capability. Admin and Member have only the capabilities the Owner granted. Viewer has none.
create function public.has_capability(hid uuid, cap text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m
    where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active'
      and (m.role = 'Owner'
        or (m.role in ('Admin','Member') and exists (
              select 1 from public.member_permissions p
              where p.member_id = m.id and p.capability = cap and p.granted))));
$$;

-- Row level security: every table. No direct writes from the browser: all changes go through the functions below.
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.member_permissions enable row level security;
alter table public.household_invitations enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_read_self_or_shared on public.profiles for select to authenticated using (
  id = auth.uid() or exists (select 1 from public.household_members a join public.household_members b on a.household_id = b.household_id
    where a.user_id = auth.uid() and a.status = 'active' and b.user_id = profiles.id and b.status = 'active'));
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy households_read_members on public.households for select to authenticated using (public.is_active_member(id));
create policy members_read_household on public.household_members for select to authenticated using (public.is_active_member(household_id));
create policy permissions_read_members on public.member_permissions for select to authenticated using (
  exists (select 1 from public.household_members m where m.id = member_id and public.is_active_member(m.household_id)));
-- Invitations: only people who can invite see them. An invitee never sees a household before accepting.
create policy invitations_read_inviters on public.household_invitations for select to authenticated using (public.has_capability(household_id, 'invite'));
create policy audit_read_members on public.audit_logs for select to authenticated using (household_id is not null and public.is_active_member(household_id));

-- Writes are closed to the API roles directly.
revoke insert, update, delete on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.households, public.household_members, public.member_permissions, public.household_invitations, public.audit_logs to authenticated;
grant update (display_name, username) on public.profiles to authenticated;

