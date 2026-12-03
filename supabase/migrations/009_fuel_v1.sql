-- Phase 9: fuel records, full-tank mileage intervals and vehicle fuel analytics.
-- Every fuel record is tied one-to-one to a transaction, which stays the source of truth for household spending.
-- Mileage intervals are not stored: vehicle_fuel_intervals() derives them from the fuel records every time, so they
-- can never drift from the records and recalculate automatically after an edit or an archive.

-- ---------- tables ----------
create table public.fuel_records (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  vehicle_id uuid not null,
  transaction_id uuid not null,
  occurred_at timestamptz not null,
  odometer integer check (odometer is null or odometer between 0 and 9999999),
  fuel_kind text not null check (fuel_kind in ('petrol','diesel','cng','electric')),
  quantity numeric(10,3) not null check (quantity > 0),
  quantity_unit text not null check (quantity_unit in ('L','kg','kWh')),
  unit_price numeric(12,3) not null check (unit_price > 0),
  total_amount numeric(14,2) not null check (total_amount > 0),
  currency text not null check (char_length(currency) = 3),
  station_name text check (station_name is null or char_length(station_name) <= 80),
  location text check (location is null or char_length(location) <= 120),
  payment_method text check (payment_method is null or payment_method in ('cash','upi','debit_card','credit_card','bank_transfer','other')),
  is_full boolean not null,
  starts_new_odometer boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 500),
  archived boolean not null default false,
  client_key uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fuel_units_match check (
    (fuel_kind in ('petrol','diesel') and quantity_unit = 'L')
    or (fuel_kind = 'cng' and quantity_unit = 'kg')
    or (fuel_kind = 'electric' and quantity_unit = 'kWh')),
  constraint fuel_reset_needs_reading check (not starts_new_odometer or odometer is not null),
  constraint fuel_records_client_key unique (household_id, client_key),
  constraint fuel_records_one_per_expense unique (transaction_id),
  constraint fuel_records_vehicle_fk foreign key (vehicle_id, household_id) references public.vehicles(id, household_id),
  constraint fuel_records_transaction_fk foreign key (transaction_id, household_id) references public.transactions(id, household_id)
);
create index fuel_records_vehicle_idx on public.fuel_records (household_id, vehicle_id, occurred_at);

create table public.fuel_record_history (
  id uuid primary key default gen_random_uuid(),
  fuel_record_id uuid not null references public.fuel_records(id) on delete restrict,
  household_id uuid not null references public.households(id) on delete restrict,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users(id) on delete set null,
  action text not null check (action in ('edited','archived','restored')),
  previous jsonb not null
);
create index fuel_record_history_idx on public.fuel_record_history (fuel_record_id, changed_at);

alter table public.fuel_records enable row level security;
alter table public.fuel_record_history enable row level security;
revoke all on public.fuel_records, public.fuel_record_history from public, anon, authenticated;
grant select on public.fuel_records, public.fuel_record_history to authenticated;
create policy fuel_records_read on public.fuel_records for select to authenticated using (public.is_active_member(household_id));
create policy fuel_history_read on public.fuel_record_history for select to authenticated using (public.is_active_member(household_id));

-- ---------- helpers ----------
-- The fuel category for each fuel type, from the shared Transport subcategories.
create function public.fuel_category_for(p_kind text)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.id from public.categories c join public.categories p on p.id = c.parent_id
  where c.is_system and p.is_system and p.name = 'Transport'
    and c.name = case p_kind when 'petrol' then 'Petrol' when 'diesel' then 'Diesel' when 'cng' then 'CNG' when 'electric' then 'EV Charging' end
$$;
revoke all on function public.fuel_category_for(text) from public, anon;

create function public.is_fuel_category(p_category uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.categories c join public.categories p on p.id = c.parent_id
    where c.id = p_category and c.is_system and p.is_system and p.name = 'Transport'
      and c.name in ('Petrol','Diesel','CNG','EV Charging'))
$$;
revoke all on function public.is_fuel_category(uuid) from public, anon;

-- Validates and normalises one fuel entry. Quantities are exact numerics; units follow the fuel type.
create function public.clean_fuel(p_vehicle_fuel text, p_details jsonb, p_tz text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  allowed text[] := array['occurred_at','odometer','fuel_kind','quantity','unit_price','total_amount','station_name','location','payment_method','is_full','starts_new_odometer','notes'];
  result jsonb := '{}'::jsonb;
  v text; kind text; unit text; q numeric; p numeric; t numeric; odo integer; at_ts timestamptz; reset_flag boolean; full_flag boolean;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object' then raise exception 'The fuel details are not in the right form.'; end if;
  if exists (select 1 from jsonb_object_keys(p_details) k where k <> all(allowed)) then raise exception 'Some of these fuel details are not recognised.'; end if;

  v := nullif(btrim(coalesce(p_details->>'occurred_at','')), '');
  if v is null or v !~ '^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?$' then raise exception 'Choose the date and time of the fill.'; end if;
  if length(v) = 10 then v := v || ' 12:00'; end if;
  at_ts := replace(v, 'T', ' ')::timestamp at time zone p_tz;
  if at_ts > now() + interval '1 day' then raise exception 'The fill cannot be in the future.'; end if;

  kind := p_details->>'fuel_kind';
  if kind is null or kind not in ('petrol','diesel','cng','electric') then raise exception 'Choose a fuel type from the list.'; end if;
  if p_vehicle_fuel = 'lpg' then raise exception 'Fuel records for LPG vehicles are not supported yet.'; end if;
  if p_vehicle_fuel = 'hybrid' and kind not in ('petrol','diesel','electric') then raise exception 'A hybrid takes petrol, diesel or electric charging.'; end if;
  if p_vehicle_fuel in ('petrol','diesel','cng','electric') and kind <> p_vehicle_fuel then
    raise exception 'This vehicle runs on %, so choose that fuel type.', p_vehicle_fuel;
  end if;
  unit := case kind when 'cng' then 'kg' when 'electric' then 'kWh' else 'L' end;

  v := btrim(coalesce(p_details->>'quantity', ''));
  if v !~ '^\d{1,7}(\.\d{1,3})?$' or v::numeric <= 0 then raise exception 'Enter the quantity bought, greater than zero, to three decimal places at most.'; end if;
  q := v::numeric;

  v := btrim(coalesce(p_details->>'unit_price', ''));
  if v !~ '^\d{1,9}(\.\d{1,3})?$' or v::numeric <= 0 then raise exception 'Enter the price per unit, greater than zero.'; end if;
  p := v::numeric;

  v := btrim(coalesce(p_details->>'total_amount', ''));
  if v !~ '^\d{1,12}(\.\d{1,2})?$' or v::numeric <= 0 then raise exception 'Enter the total amount paid, greater than zero.'; end if;
  t := v::numeric;

  -- Rounding in the price and quantity can differ slightly from the total paid; larger gaps are refused.
  if abs(q * p - t) > greatest(0.5, q * 0.001) then
    raise exception 'The total does not match quantity × price per unit. Check the three figures.';
  end if;

  v := nullif(btrim(coalesce(p_details->>'odometer', '')), '');
  if v is not null then
    if v !~ '^\d{1,7}$' then raise exception 'Enter the odometer reading as a whole number.'; end if;
    odo := v::integer;
  end if;

  v := p_details->>'is_full';
  if v is null or v not in ('true','false') then raise exception 'Say whether the tank was filled completely.'; end if;
  full_flag := v = 'true';

  reset_flag := coalesce(p_details->>'starts_new_odometer', 'false') = 'true';
  if reset_flag and odo is null then raise exception 'Starting a new odometer series needs the reading.'; end if;

  v := nullif(btrim(coalesce(p_details->>'payment_method', '')), '');
  if v is not null and v not in ('cash','upi','debit_card','credit_card','bank_transfer','other') then raise exception 'Choose a payment method from the list.'; end if;
  if char_length(btrim(coalesce(p_details->>'station_name',''))) > 80 then raise exception 'Keep the station name to 80 characters.'; end if;
  if char_length(btrim(coalesce(p_details->>'location',''))) > 120 then raise exception 'Keep the location to 120 characters.'; end if;
  if char_length(btrim(coalesce(p_details->>'notes',''))) > 500 then raise exception 'Keep the notes to 500 characters.'; end if;

  result := jsonb_build_object(
    'occurred_at', at_ts::text,
    'odometer', odo,
    'fuel_kind', kind,
    'quantity', q::text,
    'quantity_unit', unit,
    'unit_price', p::text,
    'total_amount', t::text,
    'station_name', nullif(btrim(coalesce(p_details->>'station_name','')), ''),
    'location', nullif(btrim(coalesce(p_details->>'location','')), ''),
    'payment_method', v,
    'is_full', full_flag,
    'starts_new_odometer', reset_flag,
    'notes', nullif(btrim(coalesce(p_details->>'notes','')), ''));
  return result;
end $$;
revoke all on function public.clean_fuel(text, jsonb, text) from public, anon, authenticated;

-- ---------- writes ----------
-- Adds a fuel record. Either creates one expense in the household ledger, or links an existing matching expense.
create function public.add_fuel_record(p_vehicle uuid, p_account uuid, p_transaction uuid, p_details jsonb, p_client_key uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  h uuid; vf text; arch boolean; tz text; c jsonb; existing uuid; tx record; acc record; tid uuid; rid uuid; cur text;
  odo integer;
begin
  if p_client_key is null then raise exception 'The fuel entry is missing its reference. Try again.'; end if;
  select household_id, fuel_type, archived into h, vf, arch from public.vehicles where id = p_vehicle;
  if h is null then raise exception 'That vehicle is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not change them.'; end if;
  if arch then raise exception 'This vehicle is archived. Restore it first.'; end if;

  -- A repeated submission with the same reference returns the original record, so a double tap cannot double-count.
  select id into existing from public.fuel_records where household_id = h and client_key = p_client_key;
  if existing is not null then return existing; end if;

  select timezone into tz from public.households where id = h;
  c := public.clean_fuel(vf, p_details, tz);

  if p_transaction is not null then
    select * into tx from public.transactions where id = p_transaction and household_id = h;
    if tx.id is null then raise exception 'That expense is not in this household.'; end if;
    if tx.kind <> 'expense' then raise exception 'Only an expense can be recorded as a fuel purchase.'; end if;
    if not public.is_fuel_category(tx.category_id) or tx.category_id is distinct from public.fuel_category_for(c->>'fuel_kind') then
      raise exception 'Put that expense in the fuel category for this fuel type first.';
    end if;
    if round(tx.amount, 2) <> (c->>'total_amount')::numeric then raise exception 'The expense amount must match this fuel total.'; end if;
    if exists (select 1 from public.fuel_records where transaction_id = p_transaction)
       or exists (select 1 from public.maintenance_records where transaction_id = p_transaction)
       or exists (select 1 from public.vehicle_expenses where transaction_id = p_transaction) then
      raise exception 'That expense is already linked to a vehicle record.';
    end if;
    tid := tx.id; cur := tx.currency;
  else
    if p_account is null then raise exception 'Choose the account it was paid from.'; end if;
    select * into acc from public.accounts where id = p_account and household_id = h;
    if acc.id is null then raise exception 'That account is not in this household.'; end if;
    cur := acc.currency;
    -- One expense is created here; record_transaction enforces the account, currency and category rules.
    tid := public.record_transaction(h, p_account, public.fuel_category_for(c->>'fuel_kind'), 'expense',
      (c->>'total_amount')::numeric, ((c->>'occurred_at')::timestamptz at time zone tz)::date, null,
      c->>'payment_method', c->>'station_name', null, false, '{}'::jsonb, p_client_key);
  end if;

  insert into public.fuel_records (household_id, vehicle_id, transaction_id, occurred_at, odometer, fuel_kind, quantity, quantity_unit,
    unit_price, total_amount, currency, station_name, location, payment_method, is_full, starts_new_odometer, notes, client_key, created_by)
  values (h, p_vehicle, tid, (c->>'occurred_at')::timestamptz, (c->>'odometer')::integer, c->>'fuel_kind', (c->>'quantity')::numeric,
    c->>'quantity_unit', (c->>'unit_price')::numeric, (c->>'total_amount')::numeric, cur, c->>'station_name', c->>'location',
    c->>'payment_method', (c->>'is_full')::boolean, (c->>'starts_new_odometer')::boolean, c->>'notes', p_client_key, auth.uid())
  returning id into rid;

  odo := (c->>'odometer')::integer;
  if odo is not null then
    if (c->>'starts_new_odometer')::boolean then
      update public.vehicles set current_odometer = odo where id = p_vehicle;
    else
      update public.vehicles set current_odometer = greatest(current_odometer, odo) where id = p_vehicle;
    end if;
  end if;
  return rid;
end $$;
revoke all on function public.add_fuel_record(uuid, uuid, uuid, jsonb, uuid) from public, anon;
grant execute on function public.add_fuel_record(uuid, uuid, uuid, jsonb, uuid) to authenticated;

-- Edits a fuel record and keeps its expense consistent. The previous values are kept in the history.
create function public.update_fuel_record(p_record uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  f public.fuel_records%rowtype; vf text; varch boolean; tz text; c jsonb; old_kind text; odo integer;
begin
  select * into f from public.fuel_records where id = p_record;
  if f.id is null then raise exception 'That fuel record is not in this household.'; end if;
  if not public.can_manage_vehicles(f.household_id) then raise exception 'You can view this household’s vehicles but not change them.'; end if;
  if f.archived then raise exception 'Restore this fuel record before changing it.'; end if;
  select fuel_type, archived into vf, varch from public.vehicles where id = f.vehicle_id;
  if varch then raise exception 'This vehicle is archived. Restore it first.'; end if;
  select timezone into tz from public.households where id = f.household_id;
  c := public.clean_fuel(vf, p_details, tz);
  old_kind := f.fuel_kind;

  insert into public.fuel_record_history (fuel_record_id, household_id, changed_by, action, previous)
  values (f.id, f.household_id, auth.uid(), 'edited', to_jsonb(f));

  update public.fuel_records set
    occurred_at = (c->>'occurred_at')::timestamptz, odometer = (c->>'odometer')::integer, fuel_kind = c->>'fuel_kind',
    quantity = (c->>'quantity')::numeric, quantity_unit = c->>'quantity_unit', unit_price = (c->>'unit_price')::numeric,
    total_amount = (c->>'total_amount')::numeric, station_name = c->>'station_name', location = c->>'location',
    payment_method = c->>'payment_method', is_full = (c->>'is_full')::boolean, starts_new_odometer = (c->>'starts_new_odometer')::boolean,
    notes = c->>'notes', updated_at = now()
  where id = f.id;

  -- The linked expense follows the record. Its category changes only when the fuel type changes and it was a fuel category.
  update public.transactions t set
    amount = (c->>'total_amount')::numeric,
    occurred_on = ((c->>'occurred_at')::timestamptz at time zone tz)::date,
    merchant = coalesce(c->>'station_name', t.merchant),
    payment_method = coalesce(c->>'payment_method', t.payment_method),
    category_id = case when public.is_fuel_category(t.category_id) and c->>'fuel_kind' <> old_kind
                       then public.fuel_category_for(c->>'fuel_kind') else t.category_id end
  where t.id = f.transaction_id and t.household_id = f.household_id;

  odo := (c->>'odometer')::integer;
  if odo is not null then
    if (c->>'starts_new_odometer')::boolean then
      update public.vehicles set current_odometer = odo where id = f.vehicle_id;
    else
      update public.vehicles set current_odometer = greatest(current_odometer, odo) where id = f.vehicle_id;
    end if;
  end if;
end $$;
revoke all on function public.update_fuel_record(uuid, jsonb) from public, anon;
grant execute on function public.update_fuel_record(uuid, jsonb) to authenticated;

-- Archiving removes a fuel record from mileage and fuel analytics. The expense stays in household spending.
create function public.set_fuel_record_archived(p_record uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare f public.fuel_records%rowtype;
begin
  select * into f from public.fuel_records where id = p_record;
  if f.id is null then raise exception 'That fuel record is not in this household.'; end if;
  if not public.can_manage_vehicles(f.household_id) then raise exception 'You can view this household’s vehicles but not change them.'; end if;
  if f.archived = p_archived then return; end if;
  insert into public.fuel_record_history (fuel_record_id, household_id, changed_by, action, previous)
  values (f.id, f.household_id, auth.uid(), case when p_archived then 'archived' else 'restored' end, to_jsonb(f));
  update public.fuel_records set archived = p_archived, updated_at = now() where id = f.id;
end $$;
revoke all on function public.set_fuel_record_archived(uuid, boolean) from public, anon;
grant execute on function public.set_fuel_record_archived(uuid, boolean) to authenticated;

-- ---------- mileage intervals ----------
-- Full-tank to full-tank intervals, per fuel type. The fill that closes an interval counts toward it; the
-- starting full tank is the baseline and is not counted. Partial fills accumulate between the two references.
-- Statuses: measured, missing_reading, invalid_odometer, invalid_quantity, open (fills since the last full tank).
create function public.vehicle_fuel_intervals(p_household uuid, p_vehicle uuid)
returns table (fuel_kind text, status text, start_id uuid, end_id uuid, start_on timestamptz, end_on timestamptz,
  start_odometer integer, end_odometer integer, distance integer, quantity numeric, quantity_unit text,
  cost numeric, currency text, mileage numeric)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  k text; r record; has_anchor boolean; a_id uuid; a_odo integer; a_at timestamptz;
  sum_q numeric; sum_c numeric; bad text; d integer; s text; last_unit text; last_cur text;
begin
  if not public.is_active_member(p_household) then raise exception 'You are not a member of this household.'; end if;
  if not exists (select 1 from public.vehicles where id = p_vehicle and household_id = p_household) then
    raise exception 'That vehicle is not in this household.';
  end if;
  for k in select distinct f.fuel_kind from public.fuel_records f
           where f.vehicle_id = p_vehicle and f.household_id = p_household and not f.archived order by 1 loop
    has_anchor := false; a_id := null; a_odo := null; a_at := null; sum_q := 0; sum_c := 0; bad := null;
    last_unit := null; last_cur := null;
    for r in select f.* from public.fuel_records f
             where f.vehicle_id = p_vehicle and f.household_id = p_household and not f.archived and f.fuel_kind = k
             order by f.occurred_at, f.created_at, f.id loop
      last_unit := r.quantity_unit; last_cur := r.currency;
      if r.starts_new_odometer then
        -- A new odometer series: a reset or replaced odometer. No interval may span it.
        has_anchor := r.is_full and r.odometer is not null;
        a_id := r.id; a_odo := r.odometer; a_at := r.occurred_at; sum_q := 0; sum_c := 0; bad := null;
        continue;
      end if;
      if not has_anchor then
        if r.is_full and r.odometer is not null then
          has_anchor := true; a_id := r.id; a_odo := r.odometer; a_at := r.occurred_at; sum_q := 0; sum_c := 0; bad := null;
        end if;
        continue;
      end if;
      sum_q := sum_q + r.quantity; sum_c := sum_c + r.total_amount;
      if r.odometer is null then bad := coalesce(bad, 'missing_reading'); end if;
      if r.is_full and r.odometer is not null then
        d := r.odometer - a_odo;
        if bad is not null then s := bad;
        elsif d <= 0 then s := 'invalid_odometer';
        elsif sum_q <= 0 then s := 'invalid_quantity';
        else s := 'measured';
        end if;
        return query select k, s, a_id, r.id, a_at, r.occurred_at, a_odo, r.odometer, d, sum_q, r.quantity_unit, sum_c, r.currency,
          case when s = 'measured' then round(d::numeric / sum_q, 2) else null end;
        a_id := r.id; a_odo := r.odometer; a_at := r.occurred_at; sum_q := 0; sum_c := 0; bad := null;
      end if;
    end loop;
    if has_anchor and sum_q > 0 then
      return query select k, 'open'::text, a_id, null::uuid, a_at, null::timestamptz, a_odo, null::integer, null::integer,
        sum_q, last_unit, sum_c, last_cur, null::numeric;
    end if;
  end loop;
end $$;
revoke all on function public.vehicle_fuel_intervals(uuid, uuid) from public, anon;
grant execute on function public.vehicle_fuel_intervals(uuid, uuid) to authenticated;

-- Vehicle expenses cannot take a fuel expense: fuel purchases are recorded in the fuel history only.
create or replace function public.link_vehicle_expense(p_vehicle uuid, p_transaction uuid, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid; arch boolean; tx record; lid uuid;
begin
  select household_id, archived into h, arch from public.vehicles where id = p_vehicle;
  if h is null then raise exception 'That vehicle is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not change them.'; end if;
  if arch then raise exception 'This vehicle is archived. Restore it first.'; end if;
  if p_role is null or p_role not in ('insurance','registration','parking','toll','washing','other') then
    raise exception 'Choose the kind of vehicle expense.';
  end if;
  select * into tx from public.transactions where id = p_transaction and household_id = h;
  if not found then raise exception 'That expense is not in this household.'; end if;
  if tx.kind <> 'expense' then raise exception 'Only an expense can be linked to a vehicle.'; end if;
  if exists (select 1 from public.maintenance_records where transaction_id = p_transaction)
     or exists (select 1 from public.vehicle_expenses where transaction_id = p_transaction)
     or exists (select 1 from public.fuel_records where transaction_id = p_transaction) then
    raise exception 'That expense is already linked to a vehicle record.';
  end if;
  insert into public.vehicle_expenses (household_id, vehicle_id, transaction_id, role, created_by)
  values (h, p_vehicle, p_transaction, p_role, auth.uid())
  returning id into lid;
  return lid;
end $$;
