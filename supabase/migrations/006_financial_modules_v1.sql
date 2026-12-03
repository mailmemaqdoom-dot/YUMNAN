-- YUMNAN Phase 6, stage 3: income, assets and liabilities, savings goals, declarations and money requests, with RLS.
-- Amounts are NUMERIC(18,2). Nothing is converted between currencies: a declaration only totals items in the household's master currency.
-- Writes go through security-definer functions. Confirmed declarations are frozen: no table grants update or delete.

create table public.income_sources (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('salary','business','other')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  monthly_amount numeric(18,2) not null check (monthly_amount >= 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('property','vehicle','investment','cash_equivalent','other')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  value numeric(18,2) not null check (value >= 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('loan','card','other')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  balance numeric(18,2) not null check (balance >= 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  target_amount numeric(18,2) not null check (target_amount > 0),
  saved_amount numeric(18,2) not null default 0 check (saved_amount >= 0 and saved_amount <= target_amount),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.declarations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  monthly_income numeric(18,2) not null,
  total_assets numeric(18,2) not null,
  total_liabilities numeric(18,2) not null,
  net_worth numeric(18,2) not null,
  confirmed_by uuid not null references auth.users(id),
  confirmed_at timestamptz not null default now(),
  unique (household_id, period)
);

create table public.money_requests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  requested_by uuid not null references auth.users(id),
  amount numeric(18,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  purpose text not null check (char_length(btrim(purpose)) between 1 and 200),
  status text not null check (status in ('pending','approved','declined')),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 200),
  created_at timestamptz not null default now(),
  check ((status = 'pending') = (decided_by is null)),
  check (decided_by is null or decided_by <> requested_by)
);

alter table public.income_sources enable row level security;
alter table public.assets enable row level security;
alter table public.liabilities enable row level security;
alter table public.savings_goals enable row level security;
alter table public.declarations enable row level security;
alter table public.money_requests enable row level security;

create policy income_read_members on public.income_sources for select to authenticated using (public.is_active_member(household_id));
create policy assets_read_members on public.assets for select to authenticated using (public.is_active_member(household_id));
create policy liabilities_read_members on public.liabilities for select to authenticated using (public.is_active_member(household_id));
create policy goals_read_members on public.savings_goals for select to authenticated using (public.is_active_member(household_id));
create policy declarations_read_members on public.declarations for select to authenticated using (public.is_active_member(household_id));
create policy requests_read_members on public.money_requests for select to authenticated using (public.is_active_member(household_id));

revoke insert, update, delete on public.income_sources, public.assets, public.liabilities, public.savings_goals, public.declarations, public.money_requests from anon, authenticated;
grant select on public.income_sources, public.assets, public.liabilities, public.savings_goals, public.declarations, public.money_requests to authenticated;

-- Setup changes need editSettings. Viewers are excluded from every write.
create function public.add_income_source(p_household uuid, p_name text, p_kind text, p_currency text, p_monthly numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if not public.has_capability(p_household, 'editSettings') then raise exception 'You do not have permission to change income.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 80 then raise exception 'Give the income source a name of 1 to 80 characters.'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose the currency.'; end if;
  if p_monthly is null or p_monthly < 0 then raise exception 'Enter a monthly amount of zero or more.'; end if;
  insert into public.income_sources (household_id, name, kind, currency, monthly_amount, created_by)
  values (p_household, nm, p_kind, p_currency, round(p_monthly, 2), uid) returning id into rid;
  return rid;
end $$;

create function public.add_asset(p_household uuid, p_name text, p_kind text, p_currency text, p_value numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if not public.has_capability(p_household, 'editSettings') then raise exception 'You do not have permission to change assets.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 80 then raise exception 'Give the asset a name of 1 to 80 characters.'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose the currency.'; end if;
  if p_value is null or p_value < 0 then raise exception 'Enter a value of zero or more.'; end if;
  insert into public.assets (household_id, name, kind, currency, value, created_by)
  values (p_household, nm, p_kind, p_currency, round(p_value, 2), uid) returning id into rid;
  return rid;
end $$;

create function public.add_liability(p_household uuid, p_name text, p_kind text, p_currency text, p_balance numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if not public.has_capability(p_household, 'editSettings') then raise exception 'You do not have permission to change liabilities.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 80 then raise exception 'Give the liability a name of 1 to 80 characters.'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose the currency.'; end if;
  if p_balance is null or p_balance < 0 then raise exception 'Enter a balance of zero or more.'; end if;
  insert into public.liabilities (household_id, name, kind, currency, balance, created_by)
  values (p_household, nm, p_kind, p_currency, round(p_balance, 2), uid) returning id into rid;
  return rid;
end $$;

create function public.create_savings_goal(p_household uuid, p_name text, p_currency text, p_target numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if not public.has_capability(p_household, 'editSettings') then raise exception 'You do not have permission to create goals.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 80 then raise exception 'Give the goal a name of 1 to 80 characters.'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose the currency.'; end if;
  if p_target is null or p_target <= 0 then raise exception 'Enter a target greater than zero.'; end if;
  insert into public.savings_goals (household_id, name, currency, target_amount, created_by)
  values (p_household, nm, p_currency, round(p_target, 2), uid) returning id into rid;
  return rid;
end $$;

-- Anyone who can record money (Owner, Admin, Member) can add to a goal. The total can never pass the target.
create function public.add_to_savings_goal(p_goal uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); g record; role_t text;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  select * into g from public.savings_goals where id = p_goal;
  if not found then raise exception 'That goal was not found.'; end if;
  role_t := public.member_role(g.household_id);
  if role_t is null or role_t = 'Viewer' then raise exception 'You can view this household’s goals but not add to them.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero.'; end if;
  if g.saved_amount + round(p_amount, 2) > g.target_amount then raise exception 'That would go past the goal’s target.'; end if;
  update public.savings_goals set saved_amount = saved_amount + round(p_amount, 2) where id = p_goal;
end $$;

-- A declaration is a frozen snapshot of the household's position for one month, in the master currency.
create function public.confirm_declaration(p_household uuid, p_period text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); mc text; rid uuid; inc numeric; ass numeric; lia numeric; other int;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if not public.has_capability(p_household, 'editSettings') then raise exception 'You do not have permission to confirm the declaration.'; end if;
  if p_period is null or p_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Choose a month such as 2026-11.'; end if;
  if p_period > to_char(current_date, 'YYYY-MM') then raise exception 'A declaration cannot be for a future month.'; end if;
  select master_currency into mc from public.households where id = p_household;
  select count(*) into other from (
    select currency from public.income_sources where household_id = p_household
    union all select currency from public.assets where household_id = p_household
    union all select currency from public.liabilities where household_id = p_household) x
    where currency <> mc;
  if other > 0 then raise exception 'Some items are in another currency. Remove them or add them in % before confirming.', mc; end if;
  select coalesce(sum(monthly_amount), 0) into inc from public.income_sources where household_id = p_household;
  select coalesce(sum(value), 0) into ass from public.assets where household_id = p_household;
  select coalesce(sum(balance), 0) into lia from public.liabilities where household_id = p_household;
  insert into public.declarations (household_id, period, currency, monthly_income, total_assets, total_liabilities, net_worth, confirmed_by)
  values (p_household, p_period, mc, inc, ass, lia, ass - lia, uid) returning id into rid;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (p_household, uid, 'declaration.confirmed', 'declaration', rid::text, jsonb_build_object('period', p_period));
  return rid;
exception when unique_violation then
  raise exception 'A declaration for % is already confirmed. Confirmed declarations cannot be changed.', p_period;
end $$;

-- Any non-Viewer member can raise a money request. It waits for someone with reviewApprovals.
create function public.raise_money_request(p_household uuid, p_amount numeric, p_currency text, p_purpose text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rid uuid; role_t text; pur text := btrim(coalesce(p_purpose, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  role_t := public.member_role(p_household);
  if role_t is null or role_t = 'Viewer' then raise exception 'You can view requests but not raise one.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero.'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose the currency.'; end if;
  if char_length(pur) < 1 or char_length(pur) > 200 then raise exception 'Describe what the money is for, up to 200 characters.'; end if;
  insert into public.money_requests (household_id, requested_by, amount, currency, purpose, status)
  values (p_household, uid, round(p_amount, 2), p_currency, pur, 'pending') returning id into rid;
  return rid;
end $$;

-- Deciding needs reviewApprovals, and nobody can decide their own request.
create function public.decide_money_request(p_request uuid, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r record; note_t text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  select * into r from public.money_requests where id = p_request;
  if not found then raise exception 'That request was not found.'; end if;
  if not public.has_capability(r.household_id, 'reviewApprovals') then raise exception 'You do not have permission to decide requests.'; end if;
  if r.requested_by = uid then raise exception 'You cannot decide your own request.'; end if;
  if r.status <> 'pending' then raise exception 'This request has already been decided.'; end if;
  if p_decision not in ('approved','declined') then raise exception 'Choose approve or decline.'; end if;
  update public.money_requests set status = p_decision, decided_by = uid, decided_at = now(), decision_note = note_t where id = p_request;
end $$;

do $grants$
declare fn text;
begin
  foreach fn in array array[
    'public.add_income_source(uuid,text,text,text,numeric)',
    'public.add_asset(uuid,text,text,text,numeric)',
    'public.add_liability(uuid,text,text,text,numeric)',
    'public.create_savings_goal(uuid,text,text,numeric)',
    'public.add_to_savings_goal(uuid,numeric)',
    'public.confirm_declaration(uuid,text)',
    'public.raise_money_request(uuid,numeric,text,text)',
    'public.decide_money_request(uuid,text,text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end $grants$;
