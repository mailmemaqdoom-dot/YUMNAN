-- Phase 10: household gas. LPG connections, cylinders and refills; piped gas (PNG) connections, meter readings and bills;
-- confidential consumer numbers; an audit trail. Every actual refill or bill is one expense in the ledger.
-- Gas categories are reused from the Phase 7 taxonomy: Household Utilities > LPG Cylinder and Household Utilities > Piped Gas.
-- Durations and spend are never stored: lpg_cylinder_intervals() and gas_actual_spend() derive them from the records.

-- ---------- tables ----------
create table public.lpg_connections (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 60),
  provider text check (provider is null or char_length(provider) <= 80),
  consumer_last4 text check (consumer_last4 is null or char_length(consumer_last4) <= 4),
  connection_type text not null default 'domestic' check (connection_type in ('domestic','commercial','other')),
  household_member_id uuid references public.household_members(id) on delete restrict,
  delivery_location text check (delivery_location is null or char_length(delivery_location) <= 160),
  activated_on date,
  status text not null default 'active' check (status in ('active','inactive','archived')),
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lpg_connections_id_household_key unique (id, household_id)
);

-- Consumer numbers are confidential: no client role can read this table. Only managers reveal one, through a function that logs it.
create table public.gas_account_secrets (
  connection_id uuid primary key,
  household_id uuid not null references public.households(id) on delete restrict,
  kind text not null check (kind in ('lpg','png')),
  consumer_number text not null check (char_length(consumer_number) between 4 and 40),
  updated_at timestamptz not null default now()
);

create table public.lpg_cylinders (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  connection_id uuid not null,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 60),
  size_value numeric(7,2) check (size_value is null or size_value > 0),
  size_unit text check (size_unit is null or size_unit in ('kg','lb')),
  cylinder_type text not null default 'refillable' check (cylinder_type in ('refillable','non_refillable','bulk','other')),
  gas_type text not null default 'LPG' check (gas_type in ('LPG','propane','butane','mixed','other')),
  ownership text not null default 'owned' check (ownership in ('owned','rented','provider_supplied','other')),
  status text not null default 'active' check (status in ('active','inactive','archived')),
  serial text check (serial is null or char_length(serial) <= 40),
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lpg_cylinders_size_pair check ((size_value is null) = (size_unit is null)),
  constraint lpg_cylinders_id_household_key unique (id, household_id),
  constraint lpg_cylinders_connection_fk foreign key (connection_id, household_id) references public.lpg_connections(id, household_id)
);
create index lpg_cylinders_connection_idx on public.lpg_cylinders (household_id, connection_id);

create table public.lpg_refills (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  connection_id uuid not null,
  cylinder_id uuid not null,
  transaction_id uuid not null,
  refill_on date not null,
  quantity numeric(8,3) check (quantity is null or quantity > 0),
  quantity_unit text check (quantity_unit is null or quantity_unit in ('kg','lb')),
  refill_price numeric(12,2) not null check (refill_price >= 0),
  delivery_charge numeric(12,2) not null default 0 check (delivery_charge >= 0),
  additional_charges numeric(12,2) not null default 0 check (additional_charges >= 0),
  discount numeric(12,2) not null default 0 check (discount >= 0),
  calculated_total numeric(12,2) generated always as (refill_price + delivery_charge + additional_charges - discount) stored,
  total_paid numeric(12,2) not null check (total_paid > 0),
  difference_note text check (difference_note is null or char_length(difference_note) <= 300),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  distributor text check (distributor is null or char_length(distributor) <= 80),
  payment_method text check (payment_method is null or payment_method in ('cash','upi','debit_card','credit_card','bank_transfer','other')),
  delivery_mode text not null default 'delivery' check (delivery_mode in ('delivery','collection')),
  receipt_ref text check (receipt_ref is null or char_length(receipt_ref) <= 60),
  notes text check (notes is null or char_length(notes) <= 500),
  archived boolean not null default false,
  client_key uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lpg_refills_quantity_pair check ((quantity is null) = (quantity_unit is null)),
  -- A total that differs from the calculated total must say why.
  constraint lpg_refills_total_explained check (total_paid = calculated_total or difference_note is not null),
  constraint lpg_refills_client_key unique (household_id, client_key),
  constraint lpg_refills_one_per_expense unique (transaction_id),
  constraint lpg_refills_connection_fk foreign key (connection_id, household_id) references public.lpg_connections(id, household_id),
  constraint lpg_refills_cylinder_fk foreign key (cylinder_id, household_id) references public.lpg_cylinders(id, household_id),
  constraint lpg_refills_transaction_fk foreign key (transaction_id, household_id) references public.transactions(id, household_id)
);
create index lpg_refills_cylinder_idx on public.lpg_refills (household_id, cylinder_id, refill_on);

create table public.png_connections (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 60),
  provider text check (provider is null or char_length(provider) <= 80),
  consumer_last4 text check (consumer_last4 is null or char_length(consumer_last4) <= 4),
  meter_id text check (meter_id is null or char_length(meter_id) <= 40),
  connection_on date,
  billing_frequency text not null default 'monthly' check (billing_frequency in ('monthly','bimonthly','quarterly')),
  status text not null default 'active' check (status in ('active','archived')),
  notes text check (notes is null or char_length(notes) <= 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint png_connections_id_household_key unique (id, household_id)
);

-- One row per meter reading. A reading that carries a bill also carries the payment and its one expense.
-- Consumption and the calculated bill are derived by the database, so they cannot drift from the readings.
create table public.png_readings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  connection_id uuid not null,
  read_on date not null,
  previous_reading numeric(14,3) not null check (previous_reading >= 0),
  current_reading numeric(14,3) not null check (current_reading >= 0),
  consumption numeric(14,3) generated always as (current_reading - previous_reading) stored,
  reading_unit text not null default 'scm' check (reading_unit in ('scm','m3')),
  unit_price numeric(12,4) check (unit_price is null or unit_price >= 0),
  fixed_charges numeric(12,2) not null default 0 check (fixed_charges >= 0),
  taxes numeric(12,2) not null default 0 check (taxes >= 0),
  discounts numeric(12,2) not null default 0 check (discounts >= 0),
  calculated_bill numeric(14,2) generated always as (round(coalesce(current_reading - previous_reading, 0) * coalesce(unit_price, 0), 2) + fixed_charges + taxes - discounts) stored,
  bill_amount numeric(14,2) check (bill_amount is null or bill_amount > 0),
  payment_date date,
  transaction_id uuid,
  notes text check (notes is null or char_length(notes) <= 500),
  archived boolean not null default false,
  client_key uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint png_readings_no_negative_use check (current_reading >= previous_reading),
  constraint png_readings_bill_paid check ((bill_amount is null and transaction_id is null and payment_date is null)
    or (bill_amount is not null and transaction_id is not null and payment_date is not null)),
  constraint png_readings_client_key unique (household_id, client_key),
  constraint png_readings_one_per_expense unique (transaction_id),
  constraint png_readings_connection_fk foreign key (connection_id, household_id) references public.png_connections(id, household_id),
  constraint png_readings_transaction_fk foreign key (transaction_id, household_id) references public.transactions(id, household_id)
);
create index png_readings_connection_idx on public.png_readings (household_id, connection_id, read_on);

-- Audit trail for every gas record that changes after it is created, and for every reveal of a consumer number.
create table public.gas_audit (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  entity text not null check (entity in ('lpg_connection','lpg_cylinder','lpg_refill','png_connection','png_reading')),
  entity_id uuid not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users(id) on delete set null,
  action text not null check (action in ('edited','status_changed','archived','restored','consumer_number_revealed')),
  previous jsonb not null
);
create index gas_audit_entity_idx on public.gas_audit (entity_id, changed_at);

alter table public.lpg_connections enable row level security;
alter table public.gas_account_secrets enable row level security;
alter table public.lpg_cylinders enable row level security;
alter table public.lpg_refills enable row level security;
alter table public.png_connections enable row level security;
alter table public.png_readings enable row level security;
alter table public.gas_audit enable row level security;

revoke all on public.lpg_connections, public.gas_account_secrets, public.lpg_cylinders, public.lpg_refills,
  public.png_connections, public.png_readings, public.gas_audit from public, anon, authenticated;
grant select on public.lpg_connections, public.lpg_cylinders, public.lpg_refills, public.png_connections, public.png_readings, public.gas_audit to authenticated;

create policy lpg_connections_read on public.lpg_connections for select to authenticated using (public.is_active_member(household_id));
create policy lpg_cylinders_read on public.lpg_cylinders for select to authenticated using (public.is_active_member(household_id));
create policy lpg_refills_read on public.lpg_refills for select to authenticated using (public.is_active_member(household_id));
create policy png_connections_read on public.png_connections for select to authenticated using (public.is_active_member(household_id));
create policy png_readings_read on public.png_readings for select to authenticated using (public.is_active_member(household_id));
create policy gas_audit_read on public.gas_audit for select to authenticated using (public.is_active_member(household_id));
-- gas_account_secrets has no policy and no grant: nobody reads it directly.

-- ---------- helpers ----------
-- Same rule as vehicles: Owner, Admin and Member record gas; Viewer only reads.
create function public.can_manage_gas(p_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.member_role(p_household) in ('Owner','Admin','Member'), false);
$$;
revoke all on function public.can_manage_gas(uuid) from public, anon;
grant execute on function public.can_manage_gas(uuid) to authenticated;

create function public.gas_category(p_kind text)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.id from public.categories c join public.categories p on p.id = c.parent_id
  where c.is_system and p.is_system and p.name = 'Household Utilities'
    and c.name = case p_kind when 'lpg' then 'LPG Cylinder' when 'png' then 'Piped Gas' end
$$;
revoke all on function public.gas_category(text) from public, anon, authenticated;

-- Text, date, quantity and money fields, each with a plain message. Unknown keys are refused by the callers.
create function public.gas_text(p_details jsonb, p_key text, p_label text, p_max integer)
returns text language plpgsql immutable set search_path = '' as $$
declare t text := nullif(btrim(coalesce(p_details->>p_key, '')), '');
begin
  if t is not null and char_length(t) > p_max then raise exception 'Keep the % to % characters.', p_label, p_max; end if;
  return t;
end $$;

create function public.gas_money(p_details jsonb, p_key text, p_label text, p_required boolean)
returns numeric language plpgsql immutable set search_path = '' as $$
declare v text := nullif(btrim(coalesce(p_details->>p_key, '')), '');
begin
  if v is null then
    if p_required then raise exception 'Enter the %.', p_label; end if;
    return null;
  end if;
  if v !~ '^\d{1,10}(\.\d{1,2})?$' then raise exception 'Enter the % as an amount, such as 450 or 450.50.', p_label; end if;
  return v::numeric;
end $$;

create function public.gas_date(p_details jsonb, p_key text, p_label text, p_required boolean, p_tz text)
returns date language plpgsql stable set search_path = '' as $$
declare v text := nullif(btrim(coalesce(p_details->>p_key, '')), ''); d date;
begin
  if v is null then
    if p_required then raise exception 'Choose the %.', p_label; end if;
    return null;
  end if;
  if v !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid %.', p_label; end if;
  d := v::date;
  if d > (now() at time zone coalesce(p_tz, 'UTC'))::date + 1 then raise exception 'The % cannot be in the future.', p_label; end if;
  return d;
end $$;

create function public.gas_refuse_unknown(p_details jsonb, p_allowed text[])
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object' then raise exception 'The details are not in the right form.'; end if;
  if exists (select 1 from jsonb_object_keys(p_details) k where k <> all(p_allowed)) then
    raise exception 'Some of these details are not recognised.';
  end if;
end $$;

-- ---------- connections ----------
create function public.add_lpg_connection(p_household uuid, p_details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare cid uuid; cons text; tz text; ctype text; mem uuid; act date; st text;
begin
  if not public.can_manage_gas(p_household) then raise exception 'You can view this household’s gas but not add to it.'; end if;
  perform public.gas_refuse_unknown(p_details, array['nickname','provider','consumer_number','connection_type','household_member_id','delivery_location','activated_on','notes']);
  select coalesce(timezone, 'UTC') into tz from public.households where id = p_household;
  ctype := coalesce(nullif(p_details->>'connection_type', ''), 'domestic');
  if ctype not in ('domestic','commercial','other') then raise exception 'Choose the type of connection from the list.'; end if;
  mem := nullif(p_details->>'household_member_id', '')::uuid;
  if mem is not null and not exists (select 1 from public.household_members m where m.id = mem and m.household_id = p_household and m.status = 'active') then
    raise exception 'That household member is not in this household.';
  end if;
  act := public.gas_date(p_details, 'activated_on', 'activation date', false, tz);
  cons := nullif(btrim(coalesce(p_details->>'consumer_number', '')), '');
  if cons is not null and cons !~ '^[A-Za-z0-9 /-]{4,40}$' then raise exception 'The consumer number should be 4 to 40 letters, digits, spaces or hyphens.'; end if;
  if public.gas_text(p_details, 'nickname', 'nickname', 60) is null then raise exception 'Give the connection a nickname.'; end if;

  insert into public.lpg_connections (household_id, nickname, provider, consumer_last4, connection_type, household_member_id, delivery_location,
    activated_on, notes, created_by)
  values (p_household, public.gas_text(p_details, 'nickname', 'nickname', 60), public.gas_text(p_details, 'provider', 'provider', 80),
    case when cons is null then null else right(cons, 4) end, ctype, mem,
    public.gas_text(p_details, 'delivery_location', 'delivery location', 160), act, public.gas_text(p_details, 'notes', 'notes', 500), auth.uid())
  returning id into cid;
  if cons is not null then
    insert into public.gas_account_secrets (connection_id, household_id, kind, consumer_number) values (cid, p_household, 'lpg', cons);
  end if;
  return cid;
end $$;

create function public.update_lpg_connection(p_connection uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.lpg_connections%rowtype; tz text; cons text; mem uuid; ctype text;
begin
  select * into c from public.lpg_connections where id = p_connection;
  if c.id is null then raise exception 'That connection is not in this household.'; end if;
  if not public.can_manage_gas(c.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if c.status = 'archived' then raise exception 'Restore this connection before changing it.'; end if;
  perform public.gas_refuse_unknown(p_details, array['nickname','provider','consumer_number','connection_type','household_member_id','delivery_location','activated_on','notes']);
  select coalesce(timezone, 'UTC') into tz from public.households where id = c.household_id;
  ctype := coalesce(nullif(p_details->>'connection_type', ''), c.connection_type);
  if ctype not in ('domestic','commercial','other') then raise exception 'Choose the type of connection from the list.'; end if;
  mem := case when p_details ? 'household_member_id' then nullif(p_details->>'household_member_id', '')::uuid else c.household_member_id end;
  if mem is not null and not exists (select 1 from public.household_members m where m.id = mem and m.household_id = c.household_id and m.status = 'active') then
    raise exception 'That household member is not in this household.';
  end if;
  cons := nullif(btrim(coalesce(p_details->>'consumer_number', '')), '');
  if cons is not null and cons !~ '^[A-Za-z0-9 /-]{4,40}$' then raise exception 'The consumer number should be 4 to 40 letters, digits, spaces or hyphens.'; end if;
  if public.gas_text(p_details, 'nickname', 'nickname', 60) is null and p_details ? 'nickname' then raise exception 'Give the connection a nickname.'; end if;

  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous) values (c.household_id, 'lpg_connection', c.id, auth.uid(), 'edited', to_jsonb(c));
  update public.lpg_connections set
    nickname = coalesce(public.gas_text(p_details, 'nickname', 'nickname', 60), nickname),
    provider = case when p_details ? 'provider' then public.gas_text(p_details, 'provider', 'provider', 80) else provider end,
    consumer_last4 = case when cons is not null then right(cons, 4) else consumer_last4 end,
    connection_type = ctype, household_member_id = mem,
    delivery_location = case when p_details ? 'delivery_location' then public.gas_text(p_details, 'delivery_location', 'delivery location', 160) else delivery_location end,
    activated_on = case when p_details ? 'activated_on' then public.gas_date(p_details, 'activated_on', 'activation date', false, tz) else activated_on end,
    notes = case when p_details ? 'notes' then public.gas_text(p_details, 'notes', 'notes', 500) else notes end,
    updated_at = now()
  where id = c.id;
  if cons is not null then
    insert into public.gas_account_secrets (connection_id, household_id, kind, consumer_number) values (c.id, c.household_id, 'lpg', cons)
    on conflict (connection_id) do update set consumer_number = excluded.consumer_number, updated_at = now();
  end if;
end $$;

create function public.set_lpg_connection_status(p_connection uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.lpg_connections%rowtype;
begin
  if p_status not in ('active','inactive','archived') then raise exception 'Choose a status from the list.'; end if;
  select * into c from public.lpg_connections where id = p_connection;
  if c.id is null then raise exception 'That connection is not in this household.'; end if;
  if not public.can_manage_gas(c.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if c.status = p_status then return; end if;
  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous)
  values (c.household_id, 'lpg_connection', c.id, auth.uid(), case when p_status = 'archived' then 'archived' when c.status = 'archived' then 'restored' else 'status_changed' end, to_jsonb(c));
  update public.lpg_connections set status = p_status, updated_at = now() where id = c.id;
end $$;

create function public.add_png_connection(p_household uuid, p_details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid; cons text; tz text; cd date; bf text;
begin
  if not public.can_manage_gas(p_household) then raise exception 'You can view this household’s gas but not add to it.'; end if;
  perform public.gas_refuse_unknown(p_details, array['nickname','provider','consumer_number','meter_id','connection_on','billing_frequency','notes']);
  if public.gas_text(p_details, 'nickname', 'nickname', 60) is null then raise exception 'Give the connection a nickname.'; end if;
  select coalesce(timezone, 'UTC') into tz from public.households where id = p_household;
  cd := public.gas_date(p_details, 'connection_on', 'connection date', false, tz);
  bf := coalesce(nullif(p_details->>'billing_frequency', ''), 'monthly');
  if bf not in ('monthly','bimonthly','quarterly') then raise exception 'Choose the billing frequency from the list.'; end if;
  cons := nullif(btrim(coalesce(p_details->>'consumer_number', '')), '');
  if cons is not null and cons !~ '^[A-Za-z0-9 /-]{4,40}$' then raise exception 'The consumer number should be 4 to 40 letters, digits, spaces or hyphens.'; end if;
  insert into public.png_connections (household_id, nickname, provider, consumer_last4, meter_id, connection_on, billing_frequency, notes, created_by)
  values (p_household, public.gas_text(p_details, 'nickname', 'nickname', 60), public.gas_text(p_details, 'provider', 'provider', 80),
    case when cons is null then null else right(cons, 4) end, public.gas_text(p_details, 'meter_id', 'meter id', 40), cd, bf,
    public.gas_text(p_details, 'notes', 'notes', 500), auth.uid())
  returning id into pid;
  if cons is not null then
    insert into public.gas_account_secrets (connection_id, household_id, kind, consumer_number) values (pid, p_household, 'png', cons);
  end if;
  return pid;
end $$;

create function public.update_png_connection(p_connection uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.png_connections%rowtype; tz text; cons text; bf text;
begin
  select * into c from public.png_connections where id = p_connection;
  if c.id is null then raise exception 'That piped gas connection is not in this household.'; end if;
  if not public.can_manage_gas(c.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if c.status = 'archived' then raise exception 'Restore this connection before changing it.'; end if;
  perform public.gas_refuse_unknown(p_details, array['nickname','provider','consumer_number','meter_id','connection_on','billing_frequency','notes']);
  select coalesce(timezone, 'UTC') into tz from public.households where id = c.household_id;
  bf := coalesce(nullif(p_details->>'billing_frequency', ''), c.billing_frequency);
  if bf not in ('monthly','bimonthly','quarterly') then raise exception 'Choose the billing frequency from the list.'; end if;
  cons := nullif(btrim(coalesce(p_details->>'consumer_number', '')), '');
  if cons is not null and cons !~ '^[A-Za-z0-9 /-]{4,40}$' then raise exception 'The consumer number should be 4 to 40 letters, digits, spaces or hyphens.'; end if;
  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous) values (c.household_id, 'png_connection', c.id, auth.uid(), 'edited', to_jsonb(c));
  update public.png_connections set
    nickname = coalesce(public.gas_text(p_details, 'nickname', 'nickname', 60), nickname),
    provider = case when p_details ? 'provider' then public.gas_text(p_details, 'provider', 'provider', 80) else provider end,
    consumer_last4 = case when cons is not null then right(cons, 4) else consumer_last4 end,
    meter_id = case when p_details ? 'meter_id' then public.gas_text(p_details, 'meter_id', 'meter id', 40) else meter_id end,
    connection_on = case when p_details ? 'connection_on' then public.gas_date(p_details, 'connection_on', 'connection date', false, tz) else connection_on end,
    billing_frequency = bf,
    notes = case when p_details ? 'notes' then public.gas_text(p_details, 'notes', 'notes', 500) else notes end,
    updated_at = now()
  where id = c.id;
  if cons is not null then
    insert into public.gas_account_secrets (connection_id, household_id, kind, consumer_number) values (c.id, c.household_id, 'png', cons)
    on conflict (connection_id) do update set consumer_number = excluded.consumer_number, updated_at = now();
  end if;
end $$;

create function public.set_png_connection_status(p_connection uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.png_connections%rowtype;
begin
  if p_status not in ('active','archived') then raise exception 'Choose a status from the list.'; end if;
  select * into c from public.png_connections where id = p_connection;
  if c.id is null then raise exception 'That piped gas connection is not in this household.'; end if;
  if not public.can_manage_gas(c.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if c.status = p_status then return; end if;
  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous)
  values (c.household_id, 'png_connection', c.id, auth.uid(), case when p_status = 'archived' then 'archived' else 'restored' end, to_jsonb(c));
  update public.png_connections set status = p_status, updated_at = now() where id = c.id;
end $$;

-- Managers can see a consumer number. Each reveal is written to the audit trail.
create function public.reveal_gas_consumer_number(p_kind text, p_connection uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare h uuid; num text;
begin
  if p_kind not in ('lpg','png') then raise exception 'Unknown connection type.'; end if;
  select household_id into h from public.gas_account_secrets where connection_id = p_connection and kind = p_kind;
  if h is null then raise exception 'That connection has no consumer number.'; end if;
  if not public.can_manage_gas(h) then raise exception 'You can view this household’s gas but not its consumer numbers.'; end if;
  select consumer_number into num from public.gas_account_secrets where connection_id = p_connection;
  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous)
  values (h, p_kind || '_connection', p_connection, auth.uid(), 'consumer_number_revealed', '{}'::jsonb);
  return num;
end $$;

-- ---------- cylinders ----------
create function public.add_lpg_cylinder(p_connection uuid, p_details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare cn public.lpg_connections%rowtype; cid uuid; sv numeric; su text; ct text; gt text; ow text; sr text;
begin
  select * into cn from public.lpg_connections where id = p_connection;
  if cn.id is null then raise exception 'That connection is not in this household.'; end if;
  if not public.can_manage_gas(cn.household_id) then raise exception 'You can view this household’s gas but not add to it.'; end if;
  if cn.status = 'archived' then raise exception 'This connection is archived. Restore it first.'; end if;
  perform public.gas_refuse_unknown(p_details, array['nickname','size_value','size_unit','cylinder_type','gas_type','ownership','serial','notes']);
  if public.gas_text(p_details, 'nickname', 'nickname', 60) is null then raise exception 'Give the cylinder a nickname.'; end if;
  su := nullif(p_details->>'size_unit', '');
  if nullif(btrim(coalesce(p_details->>'size_value', '')), '') is null then
    sv := null; su := null;
  else
    if btrim(p_details->>'size_value') !~ '^\d{1,5}(\.\d{1,2})?$' or (btrim(p_details->>'size_value'))::numeric <= 0 then raise exception 'Enter the cylinder size as a number greater than zero.'; end if;
    sv := (btrim(p_details->>'size_value'))::numeric;
    su := coalesce(su, 'kg');
    if su not in ('kg','lb') then raise exception 'Choose kilograms or pounds for the cylinder size.'; end if;
  end if;
  ct := coalesce(nullif(p_details->>'cylinder_type', ''), 'refillable');
  if ct not in ('refillable','non_refillable','bulk','other') then raise exception 'Choose the cylinder type from the list.'; end if;
  gt := coalesce(nullif(p_details->>'gas_type', ''), 'LPG');
  if gt not in ('LPG','propane','butane','mixed','other') then raise exception 'Choose the gas type from the list.'; end if;
  ow := coalesce(nullif(p_details->>'ownership', ''), 'owned');
  if ow not in ('owned','rented','provider_supplied','other') then raise exception 'Choose the ownership from the list.'; end if;
  insert into public.lpg_cylinders (household_id, connection_id, nickname, size_value, size_unit, cylinder_type, gas_type, ownership, serial, notes, created_by)
  values (cn.household_id, cn.id, public.gas_text(p_details, 'nickname', 'nickname', 60), sv, su, ct, gt, ow,
    public.gas_text(p_details, 'serial', 'serial number', 40), public.gas_text(p_details, 'notes', 'notes', 500), auth.uid())
  returning id into cid;
  return cid;
end $$;

create function public.update_lpg_cylinder(p_cylinder uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.lpg_cylinders%rowtype; sv numeric; su text; ct text; gt text; ow text;
begin
  select * into c from public.lpg_cylinders where id = p_cylinder;
  if c.id is null then raise exception 'That cylinder is not in this household.'; end if;
  if not public.can_manage_gas(c.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if c.status = 'archived' then raise exception 'Restore this cylinder before changing it.'; end if;
  perform public.gas_refuse_unknown(p_details, array['nickname','size_value','size_unit','cylinder_type','gas_type','ownership','serial','notes']);
  if p_details ? 'size_value' and nullif(btrim(coalesce(p_details->>'size_value', '')), '') is null then
    sv := null; su := null;
  elsif p_details ? 'size_value' then
    if btrim(p_details->>'size_value') !~ '^\d{1,5}(\.\d{1,2})?$' or (btrim(p_details->>'size_value'))::numeric <= 0 then raise exception 'Enter the cylinder size as a number greater than zero.'; end if;
    sv := (btrim(p_details->>'size_value'))::numeric;
    su := coalesce(nullif(p_details->>'size_unit', ''), coalesce(c.size_unit, 'kg'));
    if su not in ('kg','lb') then raise exception 'Choose kilograms or pounds for the cylinder size.'; end if;
  else
    sv := c.size_value; su := c.size_unit;
  end if;
  ct := coalesce(nullif(p_details->>'cylinder_type', ''), c.cylinder_type);
  if ct not in ('refillable','non_refillable','bulk','other') then raise exception 'Choose the cylinder type from the list.'; end if;
  gt := coalesce(nullif(p_details->>'gas_type', ''), c.gas_type);
  if gt not in ('LPG','propane','butane','mixed','other') then raise exception 'Choose the gas type from the list.'; end if;
  ow := coalesce(nullif(p_details->>'ownership', ''), c.ownership);
  if ow not in ('owned','rented','provider_supplied','other') then raise exception 'Choose the ownership from the list.'; end if;
  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous) values (c.household_id, 'lpg_cylinder', c.id, auth.uid(), 'edited', to_jsonb(c));
  update public.lpg_cylinders set
    nickname = coalesce(public.gas_text(p_details, 'nickname', 'nickname', 60), nickname),
    size_value = sv, size_unit = su, cylinder_type = ct, gas_type = gt, ownership = ow,
    serial = case when p_details ? 'serial' then public.gas_text(p_details, 'serial', 'serial number', 40) else serial end,
    notes = case when p_details ? 'notes' then public.gas_text(p_details, 'notes', 'notes', 500) else notes end,
    updated_at = now()
  where id = c.id;
end $$;

-- status is active, inactive or archived. Archiving keeps every refill and its expense.
create function public.set_lpg_cylinder_status(p_cylinder uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.lpg_cylinders%rowtype;
begin
  if p_status not in ('active','inactive','archived') then raise exception 'Choose a status from the list.'; end if;
  select * into c from public.lpg_cylinders where id = p_cylinder;
  if c.id is null then raise exception 'That cylinder is not in this household.'; end if;
  if not public.can_manage_gas(c.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if c.status = p_status then return; end if;
  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous)
  values (c.household_id, 'lpg_cylinder', c.id, auth.uid(), case when p_status = 'archived' then 'archived' when c.status = 'archived' then 'restored' else 'status_changed' end, to_jsonb(c));
  update public.lpg_cylinders set status = p_status, updated_at = now() where id = c.id;
end $$;

-- ---------- refills ----------
-- Validates one refill. Total paid must match the calculated total, or the difference must be explained.
create function public.clean_lpg_refill(p_details jsonb, p_tz text, p_size numeric, p_size_unit text, p_currency text, p_account_currency text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare d date; q text; qu text; price numeric; dlv numeric; add_c numeric; disc numeric; calc numeric; paid numeric; note text;
  mode text; pay text; qty numeric;
begin
  perform public.gas_refuse_unknown(p_details, array['refill_on','quantity','quantity_unit','refill_price','delivery_charge','additional_charges','discount','total_paid','difference_note','distributor','payment_method','delivery_mode','receipt_ref','notes','currency']);
  if p_currency is not null and p_currency <> p_account_currency then raise exception 'The refill currency must match the account it is paid from.'; end if;
  d := public.gas_date(p_details, 'refill_on', 'refill date', true, p_tz);

  q := nullif(btrim(coalesce(p_details->>'quantity', '')), '');
  if q is null then
    if p_size is null then raise exception 'Enter the quantity filled, or set the cylinder size first.'; end if;
    qty := null; qu := null;
  else
    if q !~ '^\d{1,6}(\.\d{1,3})?$' or q::numeric <= 0 then raise exception 'Enter the quantity filled, greater than zero, to three decimal places at most.'; end if;
    qty := q::numeric;
    qu := coalesce(nullif(p_details->>'quantity_unit', ''), p_size_unit, 'kg');
    if qu not in ('kg','lb') then raise exception 'Choose kilograms or pounds for the quantity.'; end if;
  end if;

  price := public.gas_money(p_details, 'refill_price', 'refill price', true);
  dlv := coalesce(public.gas_money(p_details, 'delivery_charge', 'delivery charge', false), 0);
  add_c := coalesce(public.gas_money(p_details, 'additional_charges', 'additional charges', false), 0);
  disc := coalesce(public.gas_money(p_details, 'discount', 'discount', false), 0);
  calc := price + dlv + add_c - disc;
  if calc < 0 then raise exception 'The discount is larger than the charges.'; end if;
  paid := public.gas_money(p_details, 'total_paid', 'total amount paid', true);
  if paid <= 0 then raise exception 'The total amount paid must be greater than zero.'; end if;
  note := public.gas_text(p_details, 'difference_note', 'explanation of the difference', 300);
  if paid <> calc and note is null then
    raise exception 'The total paid (%) differs from the calculated total (%). Explain the difference.', paid, calc;
  end if;

  mode := coalesce(nullif(p_details->>'delivery_mode', ''), 'delivery');
  if mode not in ('delivery','collection') then raise exception 'Choose delivery or collection.'; end if;
  pay := nullif(btrim(coalesce(p_details->>'payment_method', '')), '');
  if pay is not null and pay not in ('cash','upi','debit_card','credit_card','bank_transfer','other') then raise exception 'Choose a payment method from the list.'; end if;

  return jsonb_build_object(
    'refill_on', d::text, 'quantity', case when qty is null then null else qty::text end, 'quantity_unit', qu,
    'refill_price', price::text, 'delivery_charge', dlv::text, 'additional_charges', add_c::text, 'discount', disc::text,
    'total_paid', paid::text, 'difference_note', note, 'distributor', public.gas_text(p_details, 'distributor', 'distributor', 80),
    'payment_method', pay, 'delivery_mode', mode, 'receipt_ref', public.gas_text(p_details, 'receipt_ref', 'receipt reference', 60),
    'notes', public.gas_text(p_details, 'notes', 'notes', 500), 'calculated_total', calc::text);
end $$;
revoke all on function public.clean_lpg_refill(jsonb, text, numeric, text, text, text) from public, anon, authenticated;

-- Adds a refill and its expense. Either creates one expense through record_transaction, or links an existing matching expense.
create function public.add_lpg_refill(p_cylinder uuid, p_account uuid, p_transaction uuid, p_details jsonb, p_client_key uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare cy public.lpg_cylinders%rowtype; cn public.lpg_connections%rowtype; tz text; acc record; c jsonb; cat uuid; tid uuid; rid uuid;
  existing uuid; tx record; ccur text; det jsonb;
begin
  if p_client_key is null then raise exception 'The refill is missing its reference. Try again.'; end if;
  select * into cy from public.lpg_cylinders where id = p_cylinder;
  if cy.id is null then raise exception 'That cylinder is not in this household.'; end if;
  if not public.can_manage_gas(cy.household_id) then raise exception 'You can view this household’s gas but not add to it.'; end if;
  if cy.status <> 'active' then raise exception 'This cylinder is not active. Make it active before recording a refill.'; end if;
  select * into cn from public.lpg_connections where id = cy.connection_id;
  if cn.status <> 'active' then raise exception 'This connection is not active.'; end if;

  -- A repeated submission returns the original refill, so a double tap cannot double-count.
  select id into existing from public.lpg_refills where household_id = cy.household_id and client_key = p_client_key;
  if existing is not null then return existing; end if;

  select coalesce(timezone, 'UTC') into tz from public.households where id = cy.household_id;
  if p_transaction is not null then
    select * into tx from public.transactions where id = p_transaction and household_id = cy.household_id;
    if tx.id is null then raise exception 'That expense is not in this household.'; end if;
    ccur := tx.currency;
  else
    if p_account is null then raise exception 'Choose the account it was paid from.'; end if;
    select * into acc from public.accounts where id = p_account and household_id = cy.household_id;
    if acc.id is null then raise exception 'That account is not in this household.'; end if;
    ccur := acc.currency;
  end if;
  c := public.clean_lpg_refill(p_details, tz, cy.size_value, cy.size_unit, p_details->>'currency', ccur);
  cat := public.gas_category('lpg');

  if p_transaction is not null then
    if tx.kind <> 'expense' then raise exception 'Only an expense can be recorded as a gas refill.'; end if;
    if tx.category_id is distinct from cat then raise exception 'Put that expense in the LPG Cylinder category first.'; end if;
    if round(tx.amount, 2) <> (c->>'total_paid')::numeric then raise exception 'The expense amount must match the total paid.'; end if;
    if exists (select 1 from public.lpg_refills where transaction_id = p_transaction)
       or exists (select 1 from public.png_readings where transaction_id = p_transaction)
       or exists (select 1 from public.fuel_records where transaction_id = p_transaction)
       or exists (select 1 from public.maintenance_records where transaction_id = p_transaction)
       or exists (select 1 from public.vehicle_expenses where transaction_id = p_transaction) then
      raise exception 'That expense is already linked to another record.';
    end if;
    tid := tx.id;
  else
    det := jsonb_build_object('gas_connection', cn.id::text, 'refill_date', c->>'refill_on',
      'refill_price', c->>'refill_price', 'delivery_charge', c->>'delivery_charge');
    if c->>'quantity_unit' = 'kg' then det := det || jsonb_build_object('cylinder_kg', c->>'quantity'); end if;
    tid := public.record_transaction(cy.household_id, acc.id, cat, 'expense', (c->>'total_paid')::numeric, (c->>'refill_on')::date,
      null, c->>'payment_method', c->>'distributor', null, false, det, null);
  end if;

  insert into public.lpg_refills (household_id, connection_id, cylinder_id, transaction_id, refill_on, quantity, quantity_unit,
    refill_price, delivery_charge, additional_charges, discount, total_paid, difference_note, currency, distributor, payment_method,
    delivery_mode, receipt_ref, notes, client_key, created_by)
  values (cy.household_id, cn.id, cy.id, tid, (c->>'refill_on')::date, (c->>'quantity')::numeric, c->>'quantity_unit',
    (c->>'refill_price')::numeric, (c->>'delivery_charge')::numeric, (c->>'additional_charges')::numeric, (c->>'discount')::numeric,
    (c->>'total_paid')::numeric, c->>'difference_note', ccur, c->>'distributor', c->>'payment_method', c->>'delivery_mode',
    c->>'receipt_ref', c->>'notes', p_client_key, auth.uid())
  returning id into rid;
  return rid;
end $$;
revoke all on function public.add_lpg_refill(uuid, uuid, uuid, jsonb, uuid) from public, anon;
grant execute on function public.add_lpg_refill(uuid, uuid, uuid, jsonb, uuid) to authenticated;

-- Edits a refill and keeps its expense consistent. The previous values are kept in the audit trail.
create function public.update_lpg_refill(p_refill uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.lpg_refills%rowtype; cy public.lpg_cylinders%rowtype; tz text; c jsonb; cur_acc text; det jsonb;
begin
  select * into r from public.lpg_refills where id = p_refill;
  if r.id is null then raise exception 'That refill is not in this household.'; end if;
  if not public.can_manage_gas(r.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if r.archived then raise exception 'Restore this refill before changing it.'; end if;
  select * into cy from public.lpg_cylinders where id = r.cylinder_id;
  select coalesce(timezone, 'UTC') into tz from public.households where id = r.household_id;
  c := public.clean_lpg_refill(p_details, tz, cy.size_value, cy.size_unit, p_details->>'currency', r.currency);

  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous) values (r.household_id, 'lpg_refill', r.id, auth.uid(), 'edited', to_jsonb(r));
  update public.lpg_refills set
    refill_on = (c->>'refill_on')::date, quantity = (c->>'quantity')::numeric, quantity_unit = c->>'quantity_unit',
    refill_price = (c->>'refill_price')::numeric, delivery_charge = (c->>'delivery_charge')::numeric,
    additional_charges = (c->>'additional_charges')::numeric, discount = (c->>'discount')::numeric,
    total_paid = (c->>'total_paid')::numeric, difference_note = c->>'difference_note', distributor = c->>'distributor',
    payment_method = c->>'payment_method', delivery_mode = c->>'delivery_mode', receipt_ref = c->>'receipt_ref',
    notes = c->>'notes', updated_at = now()
  where id = r.id;

  -- The linked expense follows the refill: same amount, date, merchant and payment method.
  det := jsonb_build_object('gas_connection', r.connection_id::text, 'refill_date', c->>'refill_on',
    'refill_price', c->>'refill_price', 'delivery_charge', c->>'delivery_charge');
  if c->>'quantity_unit' = 'kg' then det := det || jsonb_build_object('cylinder_kg', c->>'quantity'); end if;
  update public.transactions t set
    amount = (c->>'total_paid')::numeric, occurred_on = (c->>'refill_on')::date, merchant = coalesce(c->>'distributor', t.merchant),
    payment_method = coalesce(c->>'payment_method', t.payment_method), details = det
  where t.id = r.transaction_id and t.household_id = r.household_id;
end $$;
revoke all on function public.update_lpg_refill(uuid, jsonb) from public, anon;
grant execute on function public.update_lpg_refill(uuid, jsonb) to authenticated;

-- Archiving removes a refill from durations, price history and gas analytics. Its expense stays in the ledger.
create function public.set_lpg_refill_archived(p_refill uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.lpg_refills%rowtype;
begin
  select * into r from public.lpg_refills where id = p_refill;
  if r.id is null then raise exception 'That refill is not in this household.'; end if;
  if not public.can_manage_gas(r.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if r.archived = p_archived then return; end if;
  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous)
  values (r.household_id, 'lpg_refill', r.id, auth.uid(), case when p_archived then 'archived' else 'restored' end, to_jsonb(r));
  update public.lpg_refills set archived = p_archived, updated_at = now() where id = r.id;
end $$;
revoke all on function public.set_lpg_refill_archived(uuid, boolean) from public, anon;
grant execute on function public.set_lpg_refill_archived(uuid, boolean) to authenticated;

-- ---------- piped gas readings and bills ----------
-- Readings must form a chain: each reading starts where the previous one ended, and no reading may overlap a neighbour.
create function public.check_png_chain(p_connection uuid, p_household uuid, p_read_on date, p_previous numeric, p_current numeric, p_self uuid)
returns void language plpgsql stable set search_path = '' as $$
declare pr record; nx record;
begin
  if exists (select 1 from public.png_readings r where r.connection_id = p_connection and not r.archived and r.read_on = p_read_on
             and r.id is distinct from p_self) then
    raise exception 'A reading already exists for that date.';
  end if;
  select read_on, current_reading into pr from public.png_readings r
    where r.connection_id = p_connection and not r.archived and r.read_on < p_read_on and r.id is distinct from p_self
    order by r.read_on desc limit 1;
  if pr.read_on is not null and pr.current_reading <> p_previous then
    raise exception 'The previous reading must be the last reading before this date (%).', pr.current_reading;
  end if;
  select read_on, previous_reading into nx from public.png_readings r
    where r.connection_id = p_connection and not r.archived and r.read_on > p_read_on and r.id is distinct from p_self
    order by r.read_on asc limit 1;
  if nx.read_on is not null and p_current > nx.previous_reading then
    raise exception 'This reading overlaps the reading on %. Check the figures.', nx.read_on;
  end if;
end $$;
revoke all on function public.check_png_chain(uuid, uuid, date, numeric, numeric, uuid) from public, anon, authenticated;

create function public.clean_png_reading(p_details jsonb, p_tz text, p_connection_on date)
returns jsonb language plpgsql stable set search_path = '' as $$
declare d date; prev numeric; cur numeric; unit text; up numeric; fx numeric; tx numeric; dsc numeric; bill numeric; pdate date; nt text;
begin
  perform public.gas_refuse_unknown(p_details, array['read_on','previous_reading','current_reading','reading_unit','unit_price','fixed_charges','taxes','discounts','bill_amount','payment_date','notes']);
  d := public.gas_date(p_details, 'read_on', 'reading date', true, p_tz);
  if p_connection_on is not null and d < p_connection_on then raise exception 'The reading is before the connection date.'; end if;
  if btrim(coalesce(p_details->>'previous_reading', '')) !~ '^\d{1,11}(\.\d{1,3})?$' then raise exception 'Enter the previous meter reading.'; end if;
  if btrim(coalesce(p_details->>'current_reading', '')) !~ '^\d{1,11}(\.\d{1,3})?$' then raise exception 'Enter the current meter reading.'; end if;
  prev := btrim(p_details->>'previous_reading')::numeric;
  cur := btrim(p_details->>'current_reading')::numeric;
  if cur < prev then raise exception 'The current reading is lower than the previous one. Negative consumption is not allowed.'; end if;
  unit := coalesce(nullif(p_details->>'reading_unit', ''), 'scm');
  if unit not in ('scm','m3') then raise exception 'Choose the unit of the meter reading.'; end if;
  up := public.gas_money(p_details, 'unit_price', 'price per unit', false);
  fx := coalesce(public.gas_money(p_details, 'fixed_charges', 'fixed charges', false), 0);
  tx := coalesce(public.gas_money(p_details, 'taxes', 'taxes', false), 0);
  dsc := coalesce(public.gas_money(p_details, 'discounts', 'discounts', false), 0);
  bill := public.gas_money(p_details, 'bill_amount', 'bill amount', false);
  pdate := public.gas_date(p_details, 'payment_date', 'payment date', false, p_tz);
  if bill is not null and pdate is null then raise exception 'Enter the date the bill was paid.'; end if;
  if bill is null and pdate is not null then raise exception 'Enter the bill amount that was paid on that date.'; end if;
  nt := public.gas_text(p_details, 'notes', 'notes', 500);
  return jsonb_build_object('read_on', d::text, 'previous_reading', prev::text, 'current_reading', cur::text, 'reading_unit', unit,
    'unit_price', up::text, 'fixed_charges', fx::text, 'taxes', tx::text, 'discounts', dsc::text, 'bill_amount', bill::text,
    'payment_date', pdate::text, 'notes', nt);
end $$;
revoke all on function public.clean_png_reading(jsonb, text, date) from public, anon, authenticated;

-- Adds a meter reading. A reading with a bill also creates its one expense in Household Utilities > Piped Gas.
create function public.add_png_reading(p_connection uuid, p_account uuid, p_details jsonb, p_client_key uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pc public.png_connections%rowtype; tz text; acc record; c jsonb; tid uuid; rid uuid; existing uuid;
begin
  if p_client_key is null then raise exception 'The reading is missing its reference. Try again.'; end if;
  select * into pc from public.png_connections where id = p_connection;
  if pc.id is null then raise exception 'That piped gas connection is not in this household.'; end if;
  if not public.can_manage_gas(pc.household_id) then raise exception 'You can view this household’s gas but not add to it.'; end if;
  if pc.status = 'archived' then raise exception 'This connection is archived. Restore it first.'; end if;
  select id into existing from public.png_readings where household_id = pc.household_id and client_key = p_client_key;
  if existing is not null then return existing; end if;
  select coalesce(timezone, 'UTC') into tz from public.households where id = pc.household_id;
  c := public.clean_png_reading(p_details, tz, pc.connection_on);
  perform public.check_png_chain(pc.id, pc.household_id, (c->>'read_on')::date, (c->>'previous_reading')::numeric, (c->>'current_reading')::numeric, null);

  if c->>'bill_amount' is not null then
    if p_account is null then raise exception 'Choose the account the bill was paid from.'; end if;
    select * into acc from public.accounts where id = p_account and household_id = pc.household_id;
    if acc.id is null then raise exception 'That account is not in this household.'; end if;
    tid := public.record_transaction(pc.household_id, acc.id, public.gas_category('png'), 'expense', (c->>'bill_amount')::numeric,
      (c->>'payment_date')::date, null, null, pc.provider, null, false, '{}'::jsonb, null);
  end if;

  insert into public.png_readings (household_id, connection_id, read_on, previous_reading, current_reading, reading_unit, unit_price,
    fixed_charges, taxes, discounts, bill_amount, payment_date, transaction_id, notes, client_key, created_by)
  values (pc.household_id, pc.id, (c->>'read_on')::date, (c->>'previous_reading')::numeric, (c->>'current_reading')::numeric,
    c->>'reading_unit', (c->>'unit_price')::numeric, (c->>'fixed_charges')::numeric, (c->>'taxes')::numeric, (c->>'discounts')::numeric,
    (c->>'bill_amount')::numeric, (c->>'payment_date')::date, tid, c->>'notes', p_client_key, auth.uid())
  returning id into rid;
  return rid;
end $$;
revoke all on function public.add_png_reading(uuid, uuid, jsonb, uuid) from public, anon;
grant execute on function public.add_png_reading(uuid, uuid, jsonb, uuid) to authenticated;

-- Edits a reading. Its bill can be added, changed or removed only while no other record depends on it.
create function public.update_png_reading(p_reading uuid, p_account uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.png_readings%rowtype; pc public.png_connections%rowtype; tz text; c jsonb; tid uuid; acc record;
begin
  select * into r from public.png_readings where id = p_reading;
  if r.id is null then raise exception 'That reading is not in this household.'; end if;
  if not public.can_manage_gas(r.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if r.archived then raise exception 'Restore this reading before changing it.'; end if;
  select * into pc from public.png_connections where id = r.connection_id;
  select coalesce(timezone, 'UTC') into tz from public.households where id = r.household_id;
  c := public.clean_png_reading(p_details, tz, pc.connection_on);
  perform public.check_png_chain(pc.id, pc.household_id, (c->>'read_on')::date, (c->>'previous_reading')::numeric, (c->>'current_reading')::numeric, r.id);

  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous) values (r.household_id, 'png_reading', r.id, auth.uid(), 'edited', to_jsonb(r));
  tid := r.transaction_id;
  if c->>'bill_amount' is not null then
    if tid is null then
      if p_account is null then raise exception 'Choose the account the bill was paid from.'; end if;
      select * into acc from public.accounts where id = p_account and household_id = r.household_id;
      if acc.id is null then raise exception 'That account is not in this household.'; end if;
      tid := public.record_transaction(r.household_id, acc.id, public.gas_category('png'), 'expense', (c->>'bill_amount')::numeric,
        (c->>'payment_date')::date, null, null, pc.provider, null, false, '{}'::jsonb, null);
    else
      update public.transactions t set amount = (c->>'bill_amount')::numeric, occurred_on = (c->>'payment_date')::date
      where t.id = tid and t.household_id = r.household_id;
    end if;
  elsif tid is not null then
    -- A bill removed from a reading removes its expense only when that expense has no other link; the original transaction is kept otherwise.
    raise exception 'The bill for this reading is already in the ledger. Archive the reading instead of removing its bill.';
  end if;

  update public.png_readings set
    read_on = (c->>'read_on')::date, previous_reading = (c->>'previous_reading')::numeric, current_reading = (c->>'current_reading')::numeric,
    reading_unit = c->>'reading_unit', unit_price = (c->>'unit_price')::numeric, fixed_charges = (c->>'fixed_charges')::numeric,
    taxes = (c->>'taxes')::numeric, discounts = (c->>'discounts')::numeric, bill_amount = (c->>'bill_amount')::numeric,
    payment_date = (c->>'payment_date')::date, transaction_id = tid, notes = c->>'notes', updated_at = now()
  where id = r.id;
end $$;
revoke all on function public.update_png_reading(uuid, uuid, jsonb) from public, anon;
grant execute on function public.update_png_reading(uuid, uuid, jsonb) to authenticated;

create function public.set_png_reading_archived(p_reading uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.png_readings%rowtype;
begin
  select * into r from public.png_readings where id = p_reading;
  if r.id is null then raise exception 'That reading is not in this household.'; end if;
  if not public.can_manage_gas(r.household_id) then raise exception 'You can view this household’s gas but not change it.'; end if;
  if r.archived = p_archived then return; end if;
  insert into public.gas_audit (household_id, entity, entity_id, changed_by, action, previous)
  values (r.household_id, 'png_reading', r.id, auth.uid(), case when p_archived then 'archived' else 'restored' end, to_jsonb(r));
  update public.png_readings set archived = p_archived, updated_at = now() where id = r.id;
end $$;
revoke all on function public.set_png_reading_archived(uuid, boolean) from public, anon;
grant execute on function public.set_png_reading_archived(uuid, boolean) to authenticated;

-- ---------- derived figures ----------
-- Cylinder usage periods: each refill starts a period that ends at the next refill of the same physical cylinder.
-- Archived refills are left out. Statuses: measured, same_day (two refills on one day), open (no later refill yet).
create function public.lpg_cylinder_intervals(p_household uuid, p_cylinder uuid)
returns table (start_id uuid, end_id uuid, start_on date, end_on date, days integer, start_total numeric,
  quantity numeric, quantity_unit text, currency text, daily_cost numeric, status text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_active_member(p_household) then raise exception 'You are not a member of this household.'; end if;
  if not exists (select 1 from public.lpg_cylinders where id = p_cylinder and household_id = p_household) then
    raise exception 'That cylinder is not in this household.';
  end if;
  return query
  select x.rid, x.nid, x.ron, x.non, (x.non - x.ron)::integer, x.tp, x.q, x.qu, x.cur,
    case when x.non > x.ron then round(x.tp / (x.non - x.ron), 2) end,
    case when x.non is null then 'open' when x.non = x.ron then 'same_day' else 'measured' end
  from (
    select r.id as rid, lead(r.id) over w as nid, r.refill_on as ron, lead(r.refill_on) over w as non, r.total_paid as tp,
      coalesce(r.quantity, cy.size_value) as q, coalesce(r.quantity_unit, cy.size_unit) as qu, r.currency::text as cur,
      r.created_at as rc
    from public.lpg_refills r join public.lpg_cylinders cy on cy.id = r.cylinder_id and cy.household_id = r.household_id
    where r.household_id = p_household and r.cylinder_id = p_cylinder and not r.archived
    window w as (order by r.refill_on, r.created_at, r.id)
  ) x
  order by x.ron, x.rid;
end $$;
revoke all on function public.lpg_cylinder_intervals(uuid, uuid) from public, anon;
grant execute on function public.lpg_cylinder_intervals(uuid, uuid) to authenticated;

-- Actual gas spend: the amounts of the linked expenses, by kind and currency. Archived records are left out.
create function public.gas_actual_spend(p_household uuid, p_from date, p_to date)
returns table (kind text, currency text, amount numeric, entries bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_active_member(p_household) then raise exception 'You are not a member of this household.'; end if;
  return query
  select 'lpg'::text, t.currency::text, sum(t.amount), count(*)
  from public.lpg_refills r join public.transactions t on t.id = r.transaction_id and t.household_id = r.household_id
  where r.household_id = p_household and not r.archived and t.occurred_on between p_from and p_to
  group by t.currency
  union all
  select 'png'::text, t.currency::text, sum(t.amount), count(*)
  from public.png_readings r join public.transactions t on t.id = r.transaction_id and t.household_id = r.household_id
  where r.household_id = p_household and not r.archived and t.occurred_on between p_from and p_to
  group by t.currency;
end $$;
revoke all on function public.gas_actual_spend(uuid, date, date) from public, anon;
grant execute on function public.gas_actual_spend(uuid, date, date) to authenticated;
