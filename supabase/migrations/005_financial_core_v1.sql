-- YUMNAN Phase 6, stage 2: the financial core (accounts, categories, transactions) with RLS.
-- Amounts are NUMERIC(18,2) in the account currency. Floating point is never used for money.
-- Writes go through security-definer functions that check membership and capabilities; no table is writable directly.
-- Viewers can read household money but cannot record transactions. Only Owners and granted members change accounts and categories.

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('bank','cash','wallet','card','investment','other')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  opening_balance numeric(18,2) not null default 0,
  archived boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('income','expense')),
  archived boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create unique index categories_unique_name on public.categories (household_id, kind, lower(btrim(name))) where not archived;

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  account_id uuid not null references public.accounts(id) on delete restrict,
  category_id uuid references public.categories(id) on delete restrict,
  kind text not null check (kind in ('income','expense')),
  amount numeric(18,2) not null check (amount > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  occurred_on date not null,
  memo text check (memo is null or char_length(memo) <= 200),
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index transactions_household_date on public.transactions (household_id, occurred_on desc);
create index transactions_account on public.transactions (account_id);

alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;

create policy accounts_read_members on public.accounts for select to authenticated using (public.is_active_member(household_id));
create policy categories_read_members on public.categories for select to authenticated using (public.is_active_member(household_id));
create policy transactions_read_members on public.transactions for select to authenticated using (public.is_active_member(household_id));

revoke insert, update, delete on public.accounts, public.categories, public.transactions from anon, authenticated;
grant select on public.accounts, public.categories, public.transactions to authenticated;

-- Viewers are members with no write rights. Members and Admins record money; Owners and granted members change setup.
create function public.create_account(p_household uuid, p_name text, p_kind text, p_currency text, p_opening numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); aid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if not public.has_capability(p_household, 'editSettings') then raise exception 'You do not have permission to change accounts.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 80 then raise exception 'Give the account a name of 1 to 80 characters.'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Choose the account currency.'; end if;
  if p_opening is null then p_opening := 0; end if;
  insert into public.accounts (household_id, name, kind, currency, opening_balance, created_by)
  values (p_household, nm, p_kind, p_currency, round(p_opening, 2), uid) returning id into aid;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (p_household, uid, 'account.created', 'account', aid::text, jsonb_build_object('currency', p_currency));
  return aid;
end $$;

create function public.create_category(p_household uuid, p_name text, p_kind text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); cid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if not public.has_capability(p_household, 'editSettings') then raise exception 'You do not have permission to change categories.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 60 then raise exception 'Give the category a name of 1 to 60 characters.'; end if;
  insert into public.categories (household_id, name, kind, created_by) values (p_household, nm, p_kind, uid) returning id into cid;
  return cid;
end $$;

create function public.record_transaction(p_household uuid, p_account uuid, p_category uuid, p_kind text, p_amount numeric, p_occurred date, p_memo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tid uuid; acc record; cat_kind text; memo_t text := nullif(btrim(coalesce(p_memo, '')), '');
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if public.member_role(p_household) is null or public.member_role(p_household) = 'Viewer' then
    raise exception 'You can view this household’s money but not record to it.';
  end if;
  select * into acc from public.accounts where id = p_account and household_id = p_household;
  if not found then raise exception 'That account is not in this household.'; end if;
  if acc.archived then raise exception 'That account is archived.'; end if;
  if p_category is not null then
    select kind into cat_kind from public.categories where id = p_category and household_id = p_household and not archived;
    if cat_kind is null then raise exception 'That category is not in this household.'; end if;
    if cat_kind <> p_kind then raise exception 'That category is for %.', cat_kind; end if;
  end if;
  if p_kind not in ('income','expense') then raise exception 'Choose income or expense.'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero.'; end if;
  if p_occurred is null or p_occurred > current_date + 1 then raise exception 'The date cannot be in the future.'; end if;
  if memo_t is not null and char_length(memo_t) > 200 then raise exception 'Keep the note to 200 characters.'; end if;
  insert into public.transactions (household_id, account_id, category_id, kind, amount, currency, occurred_on, memo, recorded_by)
  values (p_household, p_account, p_category, p_kind, round(p_amount, 2), acc.currency, p_occurred, memo_t, uid) returning id into tid;
  return tid;
end $$;

revoke execute on function public.create_account(uuid, text, text, text, numeric) from public, anon;
revoke execute on function public.create_category(uuid, text, text) from public, anon;
revoke execute on function public.record_transaction(uuid, uuid, uuid, text, numeric, date, text) from public, anon;
grant execute on function public.create_account(uuid, text, text, text, numeric) to authenticated;
grant execute on function public.create_category(uuid, text, text) to authenticated;
grant execute on function public.record_transaction(uuid, uuid, uuid, text, numeric, date, text) to authenticated;
