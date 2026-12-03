-- Phase 8: household vehicles, documents, maintenance, service reminders and links to financial transactions.
-- Every table is household-scoped. Members can read; all writes go through security-definer functions that check
-- membership and role (Viewers cannot change anything). Nothing is hard-deleted: records are archived.
-- Money is numeric(14,2). A maintenance record's total is computed by the database, never typed in.

-- Composite key so child tables can prove a transaction belongs to the same household.
alter table public.transactions add constraint transactions_id_household_key unique (id, household_id);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  name text not null check (char_length(name) between 1 and 60),
  vehicle_type text not null check (vehicle_type in ('car','motorcycle','scooter','bicycle','electric_vehicle','commercial','other')),
  registration_number text check (registration_number is null or registration_number ~ '^[A-Z0-9-]{3,20}$'),
  manufacturer text check (manufacturer is null or char_length(manufacturer) <= 60),
  model text check (model is null or char_length(model) <= 60),
  variant text check (variant is null or char_length(variant) <= 60),
  manufacture_year integer check (manufacture_year is null or manufacture_year between 1950 and 2100),
  purchase_date date,
  purchase_price numeric(14,2) check (purchase_price is null or purchase_price >= 0),
  purchase_condition text check (purchase_condition is null or purchase_condition in ('new','used')),
  ownership text check (ownership is null or ownership in ('owned','financed','leased','company','other')),
  fuel_type text check (fuel_type is null or fuel_type in ('petrol','diesel','cng','lpg','electric','hybrid','other')),
  transmission text check (transmission is null or transmission in ('manual','automatic','cvt','not_applicable')),
  engine_cc integer check (engine_cc is null or engine_cc between 50 and 10000),
  battery_kwh numeric(7,2) check (battery_kwh is null or battery_kwh > 0),
  odometer_unit text not null default 'km' check (odometer_unit in ('km','mi')),
  current_odometer integer not null default 0 check (current_odometer between 0 and 9999999),
  owner_member_id uuid references public.household_members(id) on delete restrict,
  driver_member_id uuid references public.household_members(id) on delete restrict,
  currency text not null check (char_length(currency) = 3),
  loan_provider text check (loan_provider is null or char_length(loan_provider) <= 80),
  loan_outstanding numeric(14,2) check (loan_outstanding is null or loan_outstanding >= 0),
  loan_emi numeric(12,2) check (loan_emi is null or loan_emi >= 0),
  insurance_provider text check (insurance_provider is null or char_length(insurance_provider) <= 80),
  insurance_policy text check (insurance_policy is null or char_length(insurance_policy) <= 80),
  insurance_expires date,
  registration_expires date,
  puc_expires date,
  warranty_expires date,
  extended_warranty text check (extended_warranty is null or char_length(extended_warranty) <= 200),
  notes text check (notes is null or char_length(notes) <= 500),
  archived boolean not null default false,
  archived_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, household_id)
);
create unique index vehicles_registration_active on public.vehicles (household_id, registration_number)
  where registration_number is not null and not archived;
create index vehicles_household on public.vehicles (household_id);

create table public.vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  vehicle_id uuid not null,
  doc_type text not null check (doc_type in ('registration','insurance','puc','driving','warranty','service_invoice','purchase_invoice','loan','other')),
  title text not null check (char_length(title) between 1 and 120),
  issued_on date,
  expires_on date,
  notes text check (notes is null or char_length(notes) <= 500),
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vehicle_documents_vehicle_fk foreign key (vehicle_id, household_id) references public.vehicles(id, household_id) on delete restrict,
  constraint vehicle_documents_dates check (expires_on is null or issued_on is null or expires_on >= issued_on),
  unique (id, household_id)
);
create index vehicle_documents_vehicle on public.vehicle_documents (vehicle_id);

create table public.maintenance_records (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  vehicle_id uuid not null,
  category text not null check (category in ('periodic_service','engine_oil','oil_filter','air_filter','ac_service','brake_service','brake_pads','tyre_replacement','tyre_rotation','alignment_balancing','battery','suspension','clutch','electrical_repair','mechanical_repair','accident_repair','washing_detailing','inspection','other')),
  service_on date not null,
  odometer integer check (odometer is null or odometer between 0 and 9999999),
  provider text check (provider is null or char_length(provider) <= 80),
  description text check (description is null or char_length(description) <= 300),
  parts_replaced text check (parts_replaced is null or char_length(parts_replaced) <= 300),
  labour_cost numeric(12,2) not null default 0 check (labour_cost >= 0),
  parts_cost numeric(12,2) not null default 0 check (parts_cost >= 0),
  other_charges numeric(12,2) not null default 0 check (other_charges >= 0),
  total_amount numeric(14,2) generated always as (labour_cost + parts_cost + other_charges) stored,
  currency text not null check (char_length(currency) = 3),
  payment_method text check (payment_method is null or payment_method in ('cash','upi','debit_card','credit_card','bank_transfer','other')),
  warranty_text text check (warranty_text is null or char_length(warranty_text) <= 200),
  next_service_on date,
  next_service_odometer integer check (next_service_odometer is null or next_service_odometer between 0 and 9999999),
  notes text check (notes is null or char_length(notes) <= 500),
  transaction_id uuid,
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint maintenance_vehicle_fk foreign key (vehicle_id, household_id) references public.vehicles(id, household_id) on delete restrict,
  constraint maintenance_transaction_fk foreign key (transaction_id, household_id) references public.transactions(id, household_id) on delete restrict,
  unique (transaction_id),
  unique (id, household_id)
);
create index maintenance_vehicle_date on public.maintenance_records (vehicle_id, service_on desc);

create table public.service_reminders (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  vehicle_id uuid not null,
  reminder_type text not null check (reminder_type in ('service','oil_change','tyre','brake','custom')),
  title text not null check (char_length(title) between 1 and 120),
  due_on date,
  due_odometer integer check (due_odometer is null or due_odometer between 0 and 9999999),
  lead_days integer not null default 30 check (lead_days between 0 and 365),
  lead_km integer not null default 500 check (lead_km between 0 and 20000),
  completed_on date,
  completed_odometer integer check (completed_odometer is null or completed_odometer between 0 and 9999999),
  maintenance_id uuid,
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reminders_vehicle_fk foreign key (vehicle_id, household_id) references public.vehicles(id, household_id) on delete restrict,
  constraint reminders_maintenance_fk foreign key (maintenance_id, household_id) references public.maintenance_records(id, household_id) on delete restrict,
  constraint reminders_has_trigger check (due_on is not null or due_odometer is not null),
  constraint reminders_completion check (completed_on is not null or (completed_odometer is null and maintenance_id is null)),
  unique (id, household_id)
);
create index reminders_vehicle on public.service_reminders (vehicle_id);

-- Vehicle expenses that are not maintenance records (insurance, registration, parking, tolls, washing, fuel).
-- Each one points at an existing transaction, so nothing is recorded twice.
create table public.vehicle_expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete restrict,
  vehicle_id uuid not null,
  transaction_id uuid not null,
  role text not null check (role in ('insurance','registration','parking','toll','washing','fuel','other')),
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint vehicle_expenses_vehicle_fk foreign key (vehicle_id, household_id) references public.vehicles(id, household_id) on delete restrict,
  constraint vehicle_expenses_transaction_fk foreign key (transaction_id, household_id) references public.transactions(id, household_id) on delete restrict,
  unique (transaction_id)
);
create index vehicle_expenses_vehicle on public.vehicle_expenses (vehicle_id);

-- Row level security: members read their household's vehicle records. No direct writes for anyone.
alter table public.vehicles enable row level security;
alter table public.vehicle_documents enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.service_reminders enable row level security;
alter table public.vehicle_expenses enable row level security;

create policy vehicles_read on public.vehicles for select to authenticated using (public.is_active_member(household_id));
create policy vehicle_documents_read on public.vehicle_documents for select to authenticated using (public.is_active_member(household_id));
create policy maintenance_read on public.maintenance_records for select to authenticated using (public.is_active_member(household_id));
create policy service_reminders_read on public.service_reminders for select to authenticated using (public.is_active_member(household_id));
create policy vehicle_expenses_read on public.vehicle_expenses for select to authenticated using (public.is_active_member(household_id));

revoke all on public.vehicles, public.vehicle_documents, public.maintenance_records, public.service_reminders, public.vehicle_expenses from public, anon, authenticated;
grant select on public.vehicles, public.vehicle_documents, public.maintenance_records, public.service_reminders, public.vehicle_expenses to authenticated;

-- Helper: a non-Viewer active member of the household.
create function public.can_manage_vehicles(p_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.member_role(p_household) in ('Owner','Admin','Member'), false);
$$;
revoke all on function public.can_manage_vehicles(uuid) from public, anon;
grant execute on function public.can_manage_vehicles(uuid) to authenticated;

-- Validates and normalises vehicle details. Returns a jsonb of clean string values; unknown keys are refused.
create function public.clean_vehicle(p_household uuid, p_details jsonb, p_self uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  allowed text[] := array['name','vehicle_type','registration_number','manufacturer','model','variant','manufacture_year','purchase_date','purchase_price','purchase_condition','ownership','fuel_type','transmission','engine_cc','battery_kwh','odometer_unit','current_odometer','owner_member_id','driver_member_id','loan_provider','loan_outstanding','loan_emi','insurance_provider','insurance_policy','insurance_expires','registration_expires','puc_expires','warranty_expires','extended_warranty','notes'];
  out jsonb := '{}'::jsonb;
  v text; reg text; mem uuid;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object' then raise exception 'The vehicle details are not in the right form.'; end if;
  if exists (select 1 from jsonb_object_keys(p_details) k where k <> all(allowed)) then raise exception 'Some of these vehicle details are not recognised.'; end if;

  v := nullif(btrim(coalesce(p_details->>'name','')), '');
  if v is null or char_length(v) > 60 then raise exception 'Give the vehicle a name of up to 60 characters.'; end if;
  out := out || jsonb_build_object('name', v);

  v := p_details->>'vehicle_type';
  if v is null or v not in ('car','motorcycle','scooter','bicycle','electric_vehicle','commercial','other') then raise exception 'Choose a vehicle type from the list.'; end if;
  out := out || jsonb_build_object('vehicle_type', v);

  reg := upper(regexp_replace(coalesce(p_details->>'registration_number',''), '\s+', '', 'g'));
  if reg <> '' then
    if reg !~ '^[A-Z0-9-]{3,20}$' then raise exception 'The registration number may use letters, numbers and hyphens only.'; end if;
    if exists (select 1 from public.vehicles x where x.household_id = p_household and x.registration_number = reg and not x.archived and x.id is distinct from p_self) then
      raise exception 'Another active vehicle already has this registration number.';
    end if;
    out := out || jsonb_build_object('registration_number', reg);
  end if;

  foreach v in array array['manufacturer','model','variant','loan_provider','insurance_provider','insurance_policy','extended_warranty','notes'] loop
    if nullif(btrim(coalesce(p_details->>v,'')), '') is not null then
      if char_length(btrim(p_details->>v)) > (case when v = 'extended_warranty' then 200 when v = 'notes' then 500 else 80 end) then
        raise exception 'Keep % to a shorter length.', replace(v, '_', ' ');
      end if;
      out := out || jsonb_build_object(v, btrim(p_details->>v));
    end if;
  end loop;

  if nullif(p_details->>'manufacture_year','') is not null then
    if (p_details->>'manufacture_year') !~ '^\d{4}$' or (p_details->>'manufacture_year')::int not between 1950 and 2100 then raise exception 'Enter a manufacturing year such as 2021.'; end if;
    out := out || jsonb_build_object('manufacture_year', p_details->>'manufacture_year');
  end if;

  if nullif(p_details->>'purchase_date','') is not null then
    if (p_details->>'purchase_date') !~ '^\d{4}-\d{2}-\d{2}$' or (p_details->>'purchase_date')::date > current_date then raise exception 'The purchase date cannot be in the future.'; end if;
    out := out || jsonb_build_object('purchase_date', p_details->>'purchase_date');
  end if;

  foreach v in array array['purchase_price','loan_outstanding','loan_emi'] loop
    if nullif(btrim(coalesce(p_details->>v,'')), '') is not null then
      if (p_details->>v) !~ '^\d{1,12}(\.\d{1,2})?$' then raise exception 'Enter an amount such as 150000 or 150000.50.'; end if;
      out := out || jsonb_build_object(v, p_details->>v);
    end if;
  end loop;

  foreach v in array array['insurance_expires','registration_expires','puc_expires','warranty_expires'] loop
    if nullif(p_details->>v,'') is not null then
      if (p_details->>v) !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid date.'; end if;
      out := out || jsonb_build_object(v, p_details->>v);
    end if;
  end loop;

  if nullif(p_details->>'engine_cc','') is not null then
    if (p_details->>'engine_cc') !~ '^\d{2,5}$' or (p_details->>'engine_cc')::int not between 50 and 10000 then raise exception 'Enter the engine capacity in cc.'; end if;
    out := out || jsonb_build_object('engine_cc', p_details->>'engine_cc');
  end if;
  if nullif(p_details->>'battery_kwh','') is not null then
    if (p_details->>'battery_kwh') !~ '^\d{1,4}(\.\d{1,2})?$' or (p_details->>'battery_kwh')::numeric <= 0 then raise exception 'Enter the battery capacity in kWh.'; end if;
    out := out || jsonb_build_object('battery_kwh', p_details->>'battery_kwh');
  end if;

  if nullif(p_details->>'current_odometer','') is not null then
    if (p_details->>'current_odometer') !~ '^\d{1,7}$' then raise exception 'Enter the odometer reading as a whole number.'; end if;
    out := out || jsonb_build_object('current_odometer', p_details->>'current_odometer');
  end if;

  v := coalesce(nullif(p_details->>'odometer_unit',''), 'km');
  if v not in ('km','mi') then raise exception 'Choose kilometres or miles.'; end if;
  out := out || jsonb_build_object('odometer_unit', v);

  foreach v in array array['purchase_condition','ownership','fuel_type','transmission'] loop
    if nullif(p_details->>v,'') is not null then
      if (v = 'purchase_condition' and p_details->>v not in ('new','used'))
        or (v = 'ownership' and p_details->>v not in ('owned','financed','leased','company','other'))
        or (v = 'fuel_type' and p_details->>v not in ('petrol','diesel','cng','lpg','electric','hybrid','other'))
        or (v = 'transmission' and p_details->>v not in ('manual','automatic','cvt','not_applicable')) then
        raise exception 'Choose an option from the list for %.', replace(v, '_', ' ');
      end if;
      out := out || jsonb_build_object(v, p_details->>v);
    end if;
  end loop;

  foreach v in array array['owner_member_id','driver_member_id'] loop
    if nullif(p_details->>v,'') is not null then
      begin mem := (p_details->>v)::uuid; exception when others then raise exception 'Choose a household member from the list.'; end;
      if not exists (select 1 from public.household_members m where m.id = mem and m.household_id = p_household and m.status = 'active') then
        raise exception 'Choose a household member from the list.';
      end if;
      out := out || jsonb_build_object(v, mem::text);
    end if;
  end loop;

  return out;
end $$;
revoke all on function public.clean_vehicle(uuid, jsonb, uuid) from public, anon, authenticated;

create function public.create_vehicle(p_household uuid, p_details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c jsonb; cur text; vid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if not public.can_manage_vehicles(p_household) then raise exception 'You can view this household’s vehicles but not add to them.'; end if;
  c := public.clean_vehicle(p_household, p_details, null);
  select master_currency::text into cur from public.households where id = p_household;
  insert into public.vehicles (household_id, name, vehicle_type, registration_number, manufacturer, model, variant, manufacture_year,
    purchase_date, purchase_price, purchase_condition, ownership, fuel_type, transmission, engine_cc, battery_kwh, odometer_unit,
    current_odometer, owner_member_id, driver_member_id, currency, loan_provider, loan_outstanding, loan_emi, insurance_provider,
    insurance_policy, insurance_expires, registration_expires, puc_expires, warranty_expires, extended_warranty, notes, created_by)
  values (p_household, c->>'name', c->>'vehicle_type', c->>'registration_number', c->>'manufacturer', c->>'model', c->>'variant',
    (c->>'manufacture_year')::int, (c->>'purchase_date')::date, (c->>'purchase_price')::numeric, c->>'purchase_condition', c->>'ownership',
    c->>'fuel_type', c->>'transmission', (c->>'engine_cc')::int, (c->>'battery_kwh')::numeric, coalesce(c->>'odometer_unit','km'),
    coalesce((c->>'current_odometer')::int, 0), (c->>'owner_member_id')::uuid, (c->>'driver_member_id')::uuid, cur,
    c->>'loan_provider', (c->>'loan_outstanding')::numeric, (c->>'loan_emi')::numeric, c->>'insurance_provider', c->>'insurance_policy',
    (c->>'insurance_expires')::date, (c->>'registration_expires')::date, (c->>'puc_expires')::date, (c->>'warranty_expires')::date,
    c->>'extended_warranty', c->>'notes', auth.uid())
  returning id into vid;
  return vid;
end $$;

create function public.update_vehicle(p_vehicle uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid; arch boolean; c jsonb;
begin
  select household_id, archived into h, arch from public.vehicles where id = p_vehicle;
  if h is null then raise exception 'That vehicle is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not change them.'; end if;
  if arch then raise exception 'Restore this vehicle before changing it.'; end if;
  c := public.clean_vehicle(h, p_details, p_vehicle);
  update public.vehicles set
    name = c->>'name', vehicle_type = c->>'vehicle_type', registration_number = c->>'registration_number',
    manufacturer = c->>'manufacturer', model = c->>'model', variant = c->>'variant', manufacture_year = (c->>'manufacture_year')::int,
    purchase_date = (c->>'purchase_date')::date, purchase_price = (c->>'purchase_price')::numeric,
    purchase_condition = c->>'purchase_condition', ownership = c->>'ownership', fuel_type = c->>'fuel_type', transmission = c->>'transmission',
    engine_cc = (c->>'engine_cc')::int, battery_kwh = (c->>'battery_kwh')::numeric, odometer_unit = coalesce(c->>'odometer_unit','km'),
    current_odometer = coalesce((c->>'current_odometer')::int, current_odometer),
    owner_member_id = (c->>'owner_member_id')::uuid, driver_member_id = (c->>'driver_member_id')::uuid,
    loan_provider = c->>'loan_provider', loan_outstanding = (c->>'loan_outstanding')::numeric, loan_emi = (c->>'loan_emi')::numeric,
    insurance_provider = c->>'insurance_provider', insurance_policy = c->>'insurance_policy', insurance_expires = (c->>'insurance_expires')::date,
    registration_expires = (c->>'registration_expires')::date, puc_expires = (c->>'puc_expires')::date,
    warranty_expires = (c->>'warranty_expires')::date, extended_warranty = c->>'extended_warranty', notes = c->>'notes',
    updated_at = now()
  where id = p_vehicle;
end $$;

create function public.set_vehicle_archived(p_vehicle uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select household_id into h from public.vehicles where id = p_vehicle;
  if h is null then raise exception 'That vehicle is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not change them.'; end if;
  -- Archiving keeps every record and linked transaction; it only hides the vehicle from active lists.
  update public.vehicles set archived = p_archived, archived_at = case when p_archived then now() else null end, updated_at = now()
    where id = p_vehicle;
end $$;

create function public.clean_document(p_details jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare allowed text[] := array['doc_type','title','issued_on','expires_on','notes']; out jsonb := '{}'::jsonb; v text;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object' then raise exception 'The document details are not in the right form.'; end if;
  if exists (select 1 from jsonb_object_keys(p_details) k where k <> all(allowed)) then raise exception 'Some of these document details are not recognised.'; end if;
  v := p_details->>'doc_type';
  if v is null or v not in ('registration','insurance','puc','driving','warranty','service_invoice','purchase_invoice','loan','other') then raise exception 'Choose a document type from the list.'; end if;
  out := out || jsonb_build_object('doc_type', v);
  v := nullif(btrim(coalesce(p_details->>'title','')), '');
  if v is null or char_length(v) > 120 then raise exception 'Give the document a title of up to 120 characters.'; end if;
  out := out || jsonb_build_object('title', v);
  if nullif(p_details->>'issued_on','') is not null then
    if (p_details->>'issued_on') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid issue date.'; end if;
    out := out || jsonb_build_object('issued_on', p_details->>'issued_on');
  end if;
  if nullif(p_details->>'expires_on','') is not null then
    if (p_details->>'expires_on') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid expiry date.'; end if;
    out := out || jsonb_build_object('expires_on', p_details->>'expires_on');
  end if;
  if nullif(btrim(coalesce(p_details->>'notes','')), '') is not null then
    if char_length(btrim(p_details->>'notes')) > 500 then raise exception 'Keep the notes to 500 characters.'; end if;
    out := out || jsonb_build_object('notes', btrim(p_details->>'notes'));
  end if;
  if (out->>'expires_on') is not null and (out->>'issued_on') is not null and (out->>'expires_on')::date < (out->>'issued_on')::date then
    raise exception 'The expiry date cannot be before the issue date.';
  end if;
  return out;
end $$;
revoke all on function public.clean_document(jsonb) from public, anon, authenticated;

create function public.add_vehicle_document(p_vehicle uuid, p_details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid; arch boolean; c jsonb; did uuid;
begin
  select household_id, archived into h, arch from public.vehicles where id = p_vehicle;
  if h is null then raise exception 'That vehicle is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not add to them.'; end if;
  if arch then raise exception 'This vehicle is archived. Restore it first.'; end if;
  c := public.clean_document(p_details);
  insert into public.vehicle_documents (household_id, vehicle_id, doc_type, title, issued_on, expires_on, notes, created_by)
  values (h, p_vehicle, c->>'doc_type', c->>'title', (c->>'issued_on')::date, (c->>'expires_on')::date, c->>'notes', auth.uid())
  returning id into did;
  return did;
end $$;

create function public.update_vehicle_document(p_document uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid; c jsonb;
begin
  select household_id into h from public.vehicle_documents where id = p_document;
  if h is null then raise exception 'That document is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s documents but not change them.'; end if;
  c := public.clean_document(p_details);
  update public.vehicle_documents set doc_type = c->>'doc_type', title = c->>'title', issued_on = (c->>'issued_on')::date,
    expires_on = (c->>'expires_on')::date, notes = c->>'notes', updated_at = now()
  where id = p_document;
end $$;

create function public.set_vehicle_document_archived(p_document uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select household_id into h from public.vehicle_documents where id = p_document;
  if h is null then raise exception 'That document is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s documents but not change them.'; end if;
  update public.vehicle_documents set archived = p_archived, updated_at = now() where id = p_document;
end $$;

-- Maintenance: validated fields, total computed by the database.
create function public.clean_maintenance(p_vehicle_currency text, p_details jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare allowed text[] := array['category','service_on','odometer','provider','description','parts_replaced','labour_cost','parts_cost','other_charges','payment_method','warranty_text','next_service_on','next_service_odometer','notes']; out jsonb := '{}'::jsonb; v text;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object' then raise exception 'The maintenance details are not in the right form.'; end if;
  if exists (select 1 from jsonb_object_keys(p_details) k where k <> all(allowed)) then raise exception 'Some of these maintenance details are not recognised.'; end if;
  v := p_details->>'category';
  if v is null or v not in ('periodic_service','engine_oil','oil_filter','air_filter','ac_service','brake_service','brake_pads','tyre_replacement','tyre_rotation','alignment_balancing','battery','suspension','clutch','electrical_repair','mechanical_repair','accident_repair','washing_detailing','inspection','other') then
    raise exception 'Choose a maintenance type from the list.';
  end if;
  out := out || jsonb_build_object('category', v);
  if nullif(p_details->>'service_on','') is null or (p_details->>'service_on') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose the service date.'; end if;
  if (p_details->>'service_on')::date > current_date + 1 then raise exception 'The service date cannot be in the future.'; end if;
  out := out || jsonb_build_object('service_on', p_details->>'service_on');
  if nullif(p_details->>'odometer','') is not null then
    if (p_details->>'odometer') !~ '^\d{1,7}$' then raise exception 'Enter the odometer reading as a whole number.'; end if;
    out := out || jsonb_build_object('odometer', p_details->>'odometer');
  end if;
  foreach v in array array['labour_cost','parts_cost','other_charges'] loop
    if nullif(btrim(coalesce(p_details->>v,'')), '') is not null then
      if (p_details->>v) !~ '^\d{1,10}(\.\d{1,2})?$' then raise exception 'Enter costs such as 1200 or 1200.50.'; end if;
      out := out || jsonb_build_object(v, p_details->>v);
    end if;
  end loop;
  foreach v in array array['provider','description','parts_replaced','warranty_text','notes'] loop
    if nullif(btrim(coalesce(p_details->>v,'')), '') is not null then
      if char_length(btrim(p_details->>v)) > (case when v = 'notes' then 500 when v in ('description','parts_replaced') then 300 when v = 'warranty_text' then 200 else 80 end) then
        raise exception 'Keep % to a shorter length.', replace(v, '_', ' ');
      end if;
      out := out || jsonb_build_object(v, btrim(p_details->>v));
    end if;
  end loop;
  v := p_details->>'payment_method';
  if v is not null and v <> '' then
    if v not in ('cash','upi','debit_card','credit_card','bank_transfer','other') then raise exception 'Choose a payment method from the list.'; end if;
    out := out || jsonb_build_object('payment_method', v);
  end if;
  if nullif(p_details->>'next_service_on','') is not null then
    if (p_details->>'next_service_on') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid next service date.'; end if;
    if (p_details->>'next_service_on')::date < (p_details->>'service_on')::date then raise exception 'The next service date cannot be before this service.'; end if;
    out := out || jsonb_build_object('next_service_on', p_details->>'next_service_on');
  end if;
  if nullif(p_details->>'next_service_odometer','') is not null then
    if (p_details->>'next_service_odometer') !~ '^\d{1,7}$' then raise exception 'Enter the next service reading as a whole number.'; end if;
    out := out || jsonb_build_object('next_service_odometer', p_details->>'next_service_odometer');
  end if;
  return out;
end $$;
revoke all on function public.clean_maintenance(text, jsonb) from public, anon, authenticated;

create function public.add_maintenance_record(p_vehicle uuid, p_details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid; arch boolean; cur text; c jsonb; mid uuid;
begin
  select household_id, archived, currency into h, arch, cur from public.vehicles where id = p_vehicle;
  if h is null then raise exception 'That vehicle is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not add to them.'; end if;
  if arch then raise exception 'This vehicle is archived. Restore it first.'; end if;
  c := public.clean_maintenance(cur, p_details);
  insert into public.maintenance_records (household_id, vehicle_id, category, service_on, odometer, provider, description, parts_replaced,
    labour_cost, parts_cost, other_charges, currency, payment_method, warranty_text, next_service_on, next_service_odometer, notes, created_by)
  values (h, p_vehicle, c->>'category', (c->>'service_on')::date, (c->>'odometer')::int, c->>'provider', c->>'description', c->>'parts_replaced',
    coalesce((c->>'labour_cost')::numeric, 0), coalesce((c->>'parts_cost')::numeric, 0), coalesce((c->>'other_charges')::numeric, 0), cur,
    c->>'payment_method', c->>'warranty_text', (c->>'next_service_on')::date, (c->>'next_service_odometer')::int, c->>'notes', auth.uid())
  returning id into mid;
  -- The vehicle's reading only moves forward from a service record.
  if (c->>'odometer') is not null then
    update public.vehicles set current_odometer = greatest(current_odometer, (c->>'odometer')::int), updated_at = now() where id = p_vehicle;
  end if;
  return mid;
end $$;

create function public.update_maintenance_record(p_record uuid, p_details jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid; vid uuid; arch boolean; cur text; linked uuid; c jsonb; old_total numeric; new_total numeric; tx_amount numeric;
begin
  select mr.household_id, mr.vehicle_id, mr.archived, mr.currency, mr.transaction_id, mr.total_amount
    into h, vid, arch, cur, linked, old_total from public.maintenance_records mr where mr.id = p_record;
  if h is null then raise exception 'That maintenance record is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s records but not change them.'; end if;
  if arch then raise exception 'Restore this record before changing it.'; end if;
  c := public.clean_maintenance(cur, p_details);
  new_total := coalesce((c->>'labour_cost')::numeric, 0) + coalesce((c->>'parts_cost')::numeric, 0) + coalesce((c->>'other_charges')::numeric, 0);
  if linked is not null then
    select amount into tx_amount from public.transactions where id = linked;
    if new_total <> tx_amount then
      raise exception 'This record is linked to an expense of % . Unlink it first, or change the expense.', tx_amount;
    end if;
  end if;
  update public.maintenance_records set category = c->>'category', service_on = (c->>'service_on')::date,
    odometer = (c->>'odometer')::int, provider = c->>'provider', description = c->>'description', parts_replaced = c->>'parts_replaced',
    labour_cost = coalesce((c->>'labour_cost')::numeric, 0), parts_cost = coalesce((c->>'parts_cost')::numeric, 0),
    other_charges = coalesce((c->>'other_charges')::numeric, 0), payment_method = c->>'payment_method', warranty_text = c->>'warranty_text',
    next_service_on = (c->>'next_service_on')::date, next_service_odometer = (c->>'next_service_odometer')::int, notes = c->>'notes',
    updated_at = now()
  where id = p_record;
  if (c->>'odometer') is not null then
    update public.vehicles set current_odometer = greatest(current_odometer, (c->>'odometer')::int), updated_at = now() where id = vid;
  end if;
end $$;

create function public.set_maintenance_archived(p_record uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select household_id into h from public.maintenance_records where id = p_record;
  if h is null then raise exception 'That maintenance record is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s records but not change them.'; end if;
  -- The linked expense stays in the ledger whether or not the record is archived.
  update public.maintenance_records set archived = p_archived, updated_at = now() where id = p_record;
end $$;

-- Links an existing expense to a maintenance record. The amounts and currency must match exactly.
create function public.link_maintenance_expense(p_record uuid, p_transaction uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid; arch boolean; linked uuid; total numeric; cur text; tx record;
begin
  select household_id, archived, transaction_id, total_amount, currency into h, arch, linked, total, cur
    from public.maintenance_records where id = p_record;
  if h is null then raise exception 'That maintenance record is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s records but not change them.'; end if;
  if arch then raise exception 'Restore this record before linking an expense.'; end if;
  if linked is not null then raise exception 'This record already has an expense linked.'; end if;
  select * into tx from public.transactions where id = p_transaction and household_id = h;
  if not found then raise exception 'That expense is not in this household.'; end if;
  if tx.kind <> 'expense' then raise exception 'Only an expense can be linked to a service record.'; end if;
  if exists (select 1 from public.vehicle_expenses ve where ve.transaction_id = p_transaction) then
    raise exception 'That expense is already linked to a vehicle expense.';
  end if;
  if tx.amount <> total or tx.currency <> cur then
    raise exception 'The expense is % %, but the service record totals % %. They must match.', tx.currency, tx.amount, cur, total;
  end if;
  update public.maintenance_records set transaction_id = p_transaction, updated_at = now() where id = p_record;
end $$;

create function public.unlink_maintenance_expense(p_record uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select household_id into h from public.maintenance_records where id = p_record;
  if h is null then raise exception 'That maintenance record is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s records but not change them.'; end if;
  -- Only the link is removed. The expense itself is never changed or deleted.
  update public.maintenance_records set transaction_id = null, updated_at = now() where id = p_record;
end $$;

-- Creates one new expense from a service record and links it. Never creates a second expense.
create function public.create_maintenance_expense(p_record uuid, p_account uuid, p_category uuid, p_client_key uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid; arch boolean; linked uuid; total numeric; cur text; vdate date; prov text; descr text; pay text; acc_cur text; tid uuid;
begin
  select mr.household_id, mr.archived, mr.transaction_id, mr.total_amount, mr.currency, mr.service_on, mr.provider, mr.description, mr.payment_method
    into h, arch, linked, total, cur, vdate, prov, descr, pay from public.maintenance_records mr where mr.id = p_record;
  if h is null then raise exception 'That maintenance record is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s records but not change them.'; end if;
  if arch then raise exception 'Restore this record before recording an expense.'; end if;
  if linked is not null then raise exception 'This record already has an expense linked.'; end if;
  select currency into acc_cur from public.accounts where id = p_account and household_id = h;
  if acc_cur is null then raise exception 'That account is not in this household.'; end if;
  if acc_cur <> cur then raise exception 'Choose an account in % so the expense matches the service record.', cur; end if;
  tid := public.record_transaction(h, p_account, p_category, 'expense', total, vdate, null, pay, prov, descr, false, '{}'::jsonb, p_client_key);
  if exists (select 1 from public.maintenance_records where transaction_id = tid) or exists (select 1 from public.vehicle_expenses where transaction_id = tid) then
    raise exception 'That expense is already linked to another record.';
  end if;
  update public.maintenance_records set transaction_id = tid, updated_at = now() where id = p_record;
  return tid;
end $$;

-- Other vehicle expenses (insurance, registration, parking, tolls, washing, fuel) point at an existing expense.
create function public.link_vehicle_expense(p_vehicle uuid, p_transaction uuid, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid; arch boolean; tx record; lid uuid;
begin
  select household_id, archived into h, arch from public.vehicles where id = p_vehicle;
  if h is null then raise exception 'That vehicle is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not change them.'; end if;
  if arch then raise exception 'This vehicle is archived. Restore it first.'; end if;
  if p_role is null or p_role not in ('insurance','registration','parking','toll','washing','fuel','other') then raise exception 'Choose the kind of vehicle expense.'; end if;
  select * into tx from public.transactions where id = p_transaction and household_id = h;
  if not found then raise exception 'That expense is not in this household.'; end if;
  if tx.kind <> 'expense' then raise exception 'Only an expense can be linked to a vehicle.'; end if;
  if exists (select 1 from public.maintenance_records where transaction_id = p_transaction)
     or exists (select 1 from public.vehicle_expenses where transaction_id = p_transaction) then
    raise exception 'That expense is already linked to a vehicle record.';
  end if;
  insert into public.vehicle_expenses (household_id, vehicle_id, transaction_id, role, created_by)
  values (h, p_vehicle, p_transaction, p_role, auth.uid())
  returning id into lid;
  return lid;
end $$;

create function public.set_vehicle_expense_archived(p_link uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select household_id into h from public.vehicle_expenses where id = p_link;
  if h is null then raise exception 'That link is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not change them.'; end if;
  -- Only the link is archived; the expense in the ledger is untouched.
  update public.vehicle_expenses set archived = p_archived where id = p_link;
end $$;

-- Service reminders: stored date- or odometer-based service tasks. Expiry dates come from the vehicle profile.
create function public.add_service_reminder(p_vehicle uuid, p_details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare h uuid; arch boolean; t text; title_t text; dd date; dodo integer; ld integer; lk integer; rid uuid;
  allowed text[] := array['reminder_type','title','due_on','due_odometer','lead_days','lead_km'];
begin
  select household_id, archived into h, arch from public.vehicles where id = p_vehicle;
  if h is null then raise exception 'That vehicle is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s vehicles but not add to them.'; end if;
  if arch then raise exception 'This vehicle is archived. Restore it first.'; end if;
  if p_details is null or jsonb_typeof(p_details) <> 'object' then raise exception 'The reminder details are not in the right form.'; end if;
  if exists (select 1 from jsonb_object_keys(p_details) k where k <> all(allowed)) then raise exception 'Some of these reminder details are not recognised.'; end if;
  t := p_details->>'reminder_type';
  if t is null or t not in ('service','oil_change','tyre','brake','custom') then raise exception 'Choose a reminder type from the list.'; end if;
  title_t := nullif(btrim(coalesce(p_details->>'title','')), '');
  if title_t is null or char_length(title_t) > 120 then raise exception 'Give the reminder a title of up to 120 characters.'; end if;
  if nullif(p_details->>'due_on','') is not null then
    if (p_details->>'due_on') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Choose a valid due date.'; end if;
    dd := (p_details->>'due_on')::date;
  end if;
  if nullif(p_details->>'due_odometer','') is not null then
    if (p_details->>'due_odometer') !~ '^\d{1,7}$' then raise exception 'Enter the due reading as a whole number.'; end if;
    dodo := (p_details->>'due_odometer')::int;
  end if;
  if dd is null and dodo is null then raise exception 'Set a due date, a due odometer reading, or both.'; end if;
  ld := coalesce(nullif(p_details->>'lead_days','')::int, 30);
  lk := coalesce(nullif(p_details->>'lead_km','')::int, 500);
  insert into public.service_reminders (household_id, vehicle_id, reminder_type, title, due_on, due_odometer, lead_days, lead_km, created_by)
  values (h, p_vehicle, t, title_t, dd, dodo, ld, lk, auth.uid())
  returning id into rid;
  return rid;
end $$;

create function public.set_service_reminder_archived(p_reminder uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select household_id into h from public.service_reminders where id = p_reminder;
  if h is null then raise exception 'That reminder is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s reminders but not change them.'; end if;
  update public.service_reminders set archived = p_archived, updated_at = now() where id = p_reminder;
end $$;

-- Completing a reminder records when and at what reading the work was done, and can link the service record.
create function public.complete_service_reminder(p_reminder uuid, p_completed_on date, p_completed_odometer integer, p_maintenance uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare h uuid; vid uuid; arch boolean; done date;
begin
  select household_id, vehicle_id, archived, completed_on into h, vid, arch, done from public.service_reminders where id = p_reminder;
  if h is null then raise exception 'That reminder is not in this household.'; end if;
  if not public.can_manage_vehicles(h) then raise exception 'You can view this household’s reminders but not change them.'; end if;
  if arch then raise exception 'Restore this reminder first.'; end if;
  if done is not null then raise exception 'This reminder is already completed.'; end if;
  if p_completed_on is null or p_completed_on > current_date + 1 then raise exception 'Choose the date the work was done, not in the future.'; end if;
  if p_completed_odometer is not null and p_completed_odometer not between 0 and 9999999 then raise exception 'Enter the odometer reading as a whole number.'; end if;
  if p_maintenance is not null and not exists (select 1 from public.maintenance_records m where m.id = p_maintenance and m.vehicle_id = vid and m.household_id = h) then
    raise exception 'The service record must belong to the same vehicle.';
  end if;
  update public.service_reminders set completed_on = p_completed_on, completed_odometer = p_completed_odometer,
    maintenance_id = p_maintenance, updated_at = now() where id = p_reminder;
  if p_completed_odometer is not null then
    update public.vehicles set current_odometer = greatest(current_odometer, p_completed_odometer), updated_at = now() where id = vid;
  end if;
end $$;

-- Per-vehicle lifetime costs. Maintenance totals and linked vehicle expenses are separate sources, so nothing is counted twice.
create function public.vehicle_cost_totals(p_household uuid)
returns table (vehicle_id uuid, source text, currency text, total numeric)
language sql stable security definer set search_path = '' as $$
  select m.vehicle_id, 'maintenance'::text, m.currency, sum(m.total_amount)
    from public.maintenance_records m
   where m.household_id = p_household and public.is_active_member(p_household) and not m.archived
   group by m.vehicle_id, m.currency
  union all
  select ve.vehicle_id, 'linked'::text, t.currency, sum(t.amount)
    from public.vehicle_expenses ve
    join public.transactions t on t.id = ve.transaction_id
   where ve.household_id = p_household and public.is_active_member(p_household) and not ve.archived
   group by ve.vehicle_id, t.currency;
$$;

revoke all on function public.complete_service_reminder(uuid, date, integer, uuid) from public, anon;
revoke all on function public.vehicle_cost_totals(uuid) from public, anon;
grant execute on function public.complete_service_reminder(uuid, date, integer, uuid) to authenticated;
grant execute on function public.vehicle_cost_totals(uuid) to authenticated;

-- Create / update / archive functions are callable by signed-in users only.
do $$
declare f text;
begin
  foreach f in array array[
    'create_vehicle(uuid,jsonb)','update_vehicle(uuid,jsonb)','set_vehicle_archived(uuid,boolean)',
    'add_vehicle_document(uuid,jsonb)','update_vehicle_document(uuid,jsonb)','set_vehicle_document_archived(uuid,boolean)',
    'add_maintenance_record(uuid,jsonb)','update_maintenance_record(uuid,jsonb)','set_maintenance_archived(uuid,boolean)',
    'link_maintenance_expense(uuid,uuid)','unlink_maintenance_expense(uuid)','create_maintenance_expense(uuid,uuid,uuid,uuid)',
    'link_vehicle_expense(uuid,uuid,text)','set_vehicle_expense_archived(uuid,boolean)',
    'add_service_reminder(uuid,jsonb)','set_service_reminder_archived(uuid,boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Phase 7 guard, tightened: a vehicle reference must name a vehicle in the same household.
-- This replaces the format-only check from migration 007b.
create or replace function public.guard_transaction_details()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.details ? 'vehicle_id' then
    if jsonb_typeof(new.details->'vehicle_id') <> 'string'
       or new.details->>'vehicle_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'The vehicle reference is not valid.';
    end if;
    if not exists (select 1 from public.vehicles v
                    where v.id = (new.details->>'vehicle_id')::uuid and v.household_id = new.household_id) then
      raise exception 'The vehicle reference is not valid.';
    end if;
  end if;
  return new;
end $$;
