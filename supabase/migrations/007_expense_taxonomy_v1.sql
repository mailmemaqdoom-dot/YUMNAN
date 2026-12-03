-- YUMNAN Phase 7: expense taxonomy, custom categories, and contextual transaction fields.
-- Two levels are stored: main category and subcategory. Optional expense detail lives in transactions.details (validated by category).
-- System categories (is_system = true, household_id null) are shared, read-only and seeded here once.
-- Household categories are scoped to their household. Nothing is hard-deleted: archived categories stay referenced by history.

-- 1. Categories: system rows, parent links, household scoping.
drop policy if exists categories_read_members on public.categories;
drop index if exists public.categories_unique_name;

alter table public.categories alter column household_id drop not null;
alter table public.categories alter column created_by drop not null;
alter table public.categories add column parent_id uuid references public.categories(id) on delete restrict;
alter table public.categories add column is_system boolean not null default false;
alter table public.categories add column sort_order integer not null default 0;
alter table public.categories add constraint categories_scope_check check (
  (is_system and household_id is null and created_by is null) or (not is_system and household_id is not null and created_by is not null));

-- One active name per parent, per household (or per system tree). Same name may appear under different mains.
create unique index categories_unique_active on public.categories (
  coalesce(household_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
  kind,
  lower(btrim(name))) where not archived;

create policy categories_read on public.categories for select to authenticated using (is_system or public.is_active_member(household_id));

-- 2. Transactions: contextual and descriptive fields, plus an idempotency key against double submission.
alter table public.transactions add column payment_method text check (payment_method is null or payment_method in ('cash','upi','debit_card','credit_card','bank_transfer','other'));
alter table public.transactions add column merchant text check (merchant is null or char_length(merchant) <= 80);
alter table public.transactions add column description text check (description is null or char_length(description) <= 120);
alter table public.transactions add column recurring boolean not null default false;
alter table public.transactions add column details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object');
alter table public.transactions add column client_key uuid;
create unique index transactions_client_key on public.transactions (household_id, client_key) where client_key is not null;

-- 3. Seed the expense taxonomy (system rows). Names are unique within each main category.
with tree(main_name, sub_name, sort_no) as (values
  ('Food & Groceries','Groceries',1),('Food & Groceries','Vegetables',2),('Food & Groceries','Fruits',3),('Food & Groceries','Milk and Dairy',4),('Food & Groceries','Meat and Seafood',5),('Food & Groceries','Rice and Staples',6),('Food & Groceries','Ration Shop',7),('Food & Groceries','Bakery',8),('Food & Groceries','Drinking Water',9),('Food & Groceries','Other Food Purchases',10),
  ('Food Outside','Tea',1),('Food Outside','Coffee',2),('Food Outside','Breakfast',3),('Food Outside','Lunch',4),('Food Outside','Dinner',5),('Food Outside','Snacks',6),('Food Outside','Street Food',7),('Food Outside','Restaurants',8),('Food Outside','Food Delivery',9),('Food Outside','Bakery Purchases',10),
  ('Personal Care','Haircut',1),('Personal Care','Hair Care',2),('Personal Care','Shaving and Grooming',3),('Personal Care','Salon',4),('Personal Care','Cosmetics',5),('Personal Care','Toiletries',6),('Personal Care','Personal Hygiene',7),
  ('Household','Cleaning Supplies',1),('Household','Kitchen Supplies',2),('Household','Utensils',3),('Household','Furniture',4),('Household','Appliances',5),('Household','Repairs',6),('Household','Pest Control',7),('Household','Household Maintenance',8),('Household','Water Cans',9),('Household','Other Household Purchases',10),
  ('Household Utilities','Electricity',1),('Household Utilities','LPG Cylinder',2),('Household Utilities','Piped Gas',3),('Household Utilities','Water Bill',4),('Household Utilities','Internet',5),('Household Utilities','Mobile Recharge',6),('Household Utilities','Television',7),('Household Utilities','Other Utilities',8),
  ('Transport','Petrol',1),('Transport','Diesel',2),('Transport','CNG',3),('Transport','EV Charging',4),('Transport','Vehicle Maintenance',5),('Transport','Vehicle Insurance',6),('Transport','Vehicle Registration',7),('Transport','PUC',8),('Transport','Parking',9),('Transport','Toll',10),('Transport','Vehicle Washing',11),('Transport','Tyres',12),('Transport','Battery',13),('Transport','Repairs',14),('Transport','Public Transport',15),('Transport','Taxi and Auto',16),
  ('Healthcare','Doctor',1),('Healthcare','Medicines',2),('Healthcare','Medical Tests',3),('Healthcare','Hospital',4),('Healthcare','Dental',5),('Healthcare','Optical',6),('Healthcare','Health Insurance',7),
  ('Children & Education','School Fees',1),('Children & Education','Books',2),('Children & Education','Uniforms',3),('Children & Education','Stationery',4),('Children & Education','Toys',5),('Children & Education','Activities',6),('Children & Education','Tuition',7),('Children & Education','Other Education Expenses',8),
  ('Clothing & Footwear','Clothing',1),('Clothing & Footwear','Footwear',2),('Clothing & Footwear','Tailoring',3),('Clothing & Footwear','Accessories',4),('Clothing & Footwear','Laundry',5),
  ('Housing','Rent',1),('Housing','Maintenance',2),('Housing','Property Tax',3),('Housing','Repairs',4),('Housing','Plumbing',5),('Housing','Electrical Work',6),('Housing','Painting',7),
  ('Financial Commitments','Loan EMI',1),('Financial Commitments','Credit Card Interest',2),('Financial Commitments','Loan Interest',3),('Financial Commitments','Bank Charges',4),('Financial Commitments','Insurance Premium',5),('Financial Commitments','Professional Tax',6),('Financial Commitments','Other Financial Charges',7),
  ('Savings & Investments','Fixed Deposits',1),('Savings & Investments','Recurring Deposits',2),('Savings & Investments','Mutual Funds',3),('Savings & Investments','Shares',4),('Savings & Investments','Gold',5),('Savings & Investments','PPF',6),('Savings & Investments','NPS',7),('Savings & Investments','Other Investments',8),
  ('Family & Social','Gifts',1),('Family & Social','Functions',2),('Family & Social','Celebrations',3),('Family & Social','Family Support',4),('Family & Social','Donations',5),('Family & Social','Religious and Community Events',6),
  ('Entertainment & Lifestyle','Cinema',1),('Entertainment & Lifestyle','OTT',2),('Entertainment & Lifestyle','Subscriptions',3),('Entertainment & Lifestyle','Outings',4),('Entertainment & Lifestyle','Hobbies',5),('Entertainment & Lifestyle','Travel',6),
  ('Shopping','Electronics',1),('Shopping','Accessories',2),('Shopping','Online Shopping',3),('Shopping','General Shopping',4),
  ('Other','Miscellaneous',1),('Other','Custom Categories',2)
), mains as (
  select main_name, min(sort_no) as sort_no from tree group by main_name
)
insert into public.categories (id, household_id, parent_id, name, kind, archived, is_system, created_by, sort_order)
select gen_random_uuid(), null, null, m.main_name, 'expense', false, true, null, row_number() over (order by m.sort_no, m.main_name)
from mains m;

insert into public.categories (id, household_id, parent_id, name, kind, archived, is_system, created_by, sort_order)
select gen_random_uuid(), null, p.id, t.sub_name, 'expense', false, true, null, t.sort_no
from (values
  ('Food & Groceries','Groceries',1),('Food & Groceries','Vegetables',2),('Food & Groceries','Fruits',3),('Food & Groceries','Milk and Dairy',4),('Food & Groceries','Meat and Seafood',5),('Food & Groceries','Rice and Staples',6),('Food & Groceries','Ration Shop',7),('Food & Groceries','Bakery',8),('Food & Groceries','Drinking Water',9),('Food & Groceries','Other Food Purchases',10),
  ('Food Outside','Tea',1),('Food Outside','Coffee',2),('Food Outside','Breakfast',3),('Food Outside','Lunch',4),('Food Outside','Dinner',5),('Food Outside','Snacks',6),('Food Outside','Street Food',7),('Food Outside','Restaurants',8),('Food Outside','Food Delivery',9),('Food Outside','Bakery Purchases',10),
  ('Personal Care','Haircut',1),('Personal Care','Hair Care',2),('Personal Care','Shaving and Grooming',3),('Personal Care','Salon',4),('Personal Care','Cosmetics',5),('Personal Care','Toiletries',6),('Personal Care','Personal Hygiene',7),
  ('Household','Cleaning Supplies',1),('Household','Kitchen Supplies',2),('Household','Utensils',3),('Household','Furniture',4),('Household','Appliances',5),('Household','Repairs',6),('Household','Pest Control',7),('Household','Household Maintenance',8),('Household','Water Cans',9),('Household','Other Household Purchases',10),
  ('Household Utilities','Electricity',1),('Household Utilities','LPG Cylinder',2),('Household Utilities','Piped Gas',3),('Household Utilities','Water Bill',4),('Household Utilities','Internet',5),('Household Utilities','Mobile Recharge',6),('Household Utilities','Television',7),('Household Utilities','Other Utilities',8),
  ('Transport','Petrol',1),('Transport','Diesel',2),('Transport','CNG',3),('Transport','EV Charging',4),('Transport','Vehicle Maintenance',5),('Transport','Vehicle Insurance',6),('Transport','Vehicle Registration',7),('Transport','PUC',8),('Transport','Parking',9),('Transport','Toll',10),('Transport','Vehicle Washing',11),('Transport','Tyres',12),('Transport','Battery',13),('Transport','Repairs',14),('Transport','Public Transport',15),('Transport','Taxi and Auto',16),
  ('Healthcare','Doctor',1),('Healthcare','Medicines',2),('Healthcare','Medical Tests',3),('Healthcare','Hospital',4),('Healthcare','Dental',5),('Healthcare','Optical',6),('Healthcare','Health Insurance',7),
  ('Children & Education','School Fees',1),('Children & Education','Books',2),('Children & Education','Uniforms',3),('Children & Education','Stationery',4),('Children & Education','Toys',5),('Children & Education','Activities',6),('Children & Education','Tuition',7),('Children & Education','Other Education Expenses',8),
  ('Clothing & Footwear','Clothing',1),('Clothing & Footwear','Footwear',2),('Clothing & Footwear','Tailoring',3),('Clothing & Footwear','Accessories',4),('Clothing & Footwear','Laundry',5),
  ('Housing','Rent',1),('Housing','Maintenance',2),('Housing','Property Tax',3),('Housing','Repairs',4),('Housing','Plumbing',5),('Housing','Electrical Work',6),('Housing','Painting',7),
  ('Financial Commitments','Loan EMI',1),('Financial Commitments','Credit Card Interest',2),('Financial Commitments','Loan Interest',3),('Financial Commitments','Bank Charges',4),('Financial Commitments','Insurance Premium',5),('Financial Commitments','Professional Tax',6),('Financial Commitments','Other Financial Charges',7),
  ('Savings & Investments','Fixed Deposits',1),('Savings & Investments','Recurring Deposits',2),('Savings & Investments','Mutual Funds',3),('Savings & Investments','Shares',4),('Savings & Investments','Gold',5),('Savings & Investments','PPF',6),('Savings & Investments','NPS',7),('Savings & Investments','Other Investments',8),
  ('Family & Social','Gifts',1),('Family & Social','Functions',2),('Family & Social','Celebrations',3),('Family & Social','Family Support',4),('Family & Social','Donations',5),('Family & Social','Religious and Community Events',6),
  ('Entertainment & Lifestyle','Cinema',1),('Entertainment & Lifestyle','OTT',2),('Entertainment & Lifestyle','Subscriptions',3),('Entertainment & Lifestyle','Outings',4),('Entertainment & Lifestyle','Hobbies',5),('Entertainment & Lifestyle','Travel',6),
  ('Shopping','Electronics',1),('Shopping','Accessories',2),('Shopping','Online Shopping',3),('Shopping','General Shopping',4),
  ('Other','Miscellaneous',1),('Other','Custom Categories',2)
) as t(main_name, sub_name, sort_no)
join public.categories p on p.is_system and p.parent_id is null and p.name = t.main_name;

-- 4. Helper: is this category usable for a household (system or the household's own, not archived)?
create function public.category_usable(p_household uuid, p_category uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.categories c
    where c.id = p_category and not c.archived and (c.is_system or c.household_id = p_household));
$$;

-- 5. Custom categories and subcategories. Depth is limited to two levels: main, then subcategory.
create function public.create_custom_category(p_household uuid, p_parent uuid, p_name text, p_kind text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); rid uuid; nm text := btrim(coalesce(p_name, '')); par record;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if not public.has_capability(p_household, 'editSettings') then raise exception 'You do not have permission to change categories.'; end if;
  if p_kind not in ('expense','income') then raise exception 'Choose expense or income.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 60 then raise exception 'Give the category a name of 1 to 60 characters.'; end if;
  if p_parent is not null then
    select * into par from public.categories where id = p_parent and not archived and (is_system or household_id = p_household);
    if not found then raise exception 'That main category is not available in this household.'; end if;
    if par.parent_id is not null then raise exception 'Subcategories cannot have their own subcategories. Choose a main category.'; end if;
    if par.kind <> p_kind then raise exception 'That main category is for %.', par.kind; end if;
  end if;
  insert into public.categories (household_id, parent_id, name, kind, created_by, is_system)
  values (p_household, p_parent, nm, p_kind, uid, false) returning id into rid;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (p_household, uid, 'category.created', 'category', rid::text, jsonb_build_object('kind', p_kind));
  return rid;
exception when unique_violation then
  raise exception 'A category with that name already exists here.';
end $$;

create function public.rename_custom_category(p_category uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); c record; nm text := btrim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  select * into c from public.categories where id = p_category;
  if not found or c.is_system or c.household_id is null then raise exception 'Only your own categories can be renamed.'; end if;
  if not public.has_capability(c.household_id, 'editSettings') then raise exception 'You do not have permission to change categories.'; end if;
  if char_length(nm) < 1 or char_length(nm) > 60 then raise exception 'Give the category a name of 1 to 60 characters.'; end if;
  update public.categories set name = nm where id = p_category;
exception when unique_violation then
  raise exception 'A category with that name already exists here.';
end $$;

-- Archiving hides a category from new entries. History keeps its link and name. Nothing is deleted.
create function public.set_custom_category_archived(p_category uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); c record;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  select * into c from public.categories where id = p_category;
  if not found or c.is_system or c.household_id is null then raise exception 'Only your own categories can be archived or restored.'; end if;
  if not public.has_capability(c.household_id, 'editSettings') then raise exception 'You do not have permission to change categories.'; end if;
  if p_archived and exists (select 1 from public.categories ch where ch.parent_id = p_category and not ch.archived) then
    raise exception 'Archive its subcategories first.';
  end if;
  update public.categories set archived = p_archived where id = p_category;
  insert into public.audit_logs (household_id, actor_user_id, action, entity, entity_id, details)
  values (c.household_id, uid, case when p_archived then 'category.archived' else 'category.restored' end, 'category', p_category::text, '{}'::jsonb);
end $$;

-- 6. Recording: replaces the earlier seven-argument version, keeping the same rules and adding contextual fields.
drop function public.record_transaction(uuid, uuid, uuid, text, numeric, date, text);

create function public.record_transaction(
  p_household uuid, p_account uuid, p_category uuid, p_kind text, p_amount numeric, p_occurred date, p_memo text,
  p_payment_method text default null, p_merchant text default null, p_description text default null,
  p_recurring boolean default false, p_details jsonb default '{}'::jsonb, p_client_key uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tid uuid; acc record; par_name text; memo_t text := nullif(btrim(coalesce(p_memo, '')), '');
  merch text := nullif(btrim(coalesce(p_merchant, '')), ''); desc_t text := nullif(btrim(coalesce(p_description, '')), '');
  allowed text[]; role_t text; has_children boolean; cat_kind text; cat_name text; cat_parent uuid;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  role_t := public.member_role(p_household);
  if role_t is null or role_t = 'Viewer' then raise exception 'You can view this household’s money but not record to it.'; end if;

  if p_client_key is not null then
    select id into tid from public.transactions where household_id = p_household and client_key = p_client_key;
    if found then return tid; end if;
  end if;

  select * into acc from public.accounts where id = p_account and household_id = p_household;
  if not found then raise exception 'That account is not in this household.'; end if;
  if acc.archived then raise exception 'That account is archived.'; end if;

  if p_kind not in ('income','expense') then raise exception 'Choose income or expense.'; end if;
  if p_category is not null then
    select c.kind, c.name, c.parent_id into cat_kind, cat_name, cat_parent from public.categories c where c.id = p_category;
    if not found or not public.category_usable(p_household, p_category) then raise exception 'That category is not available in this household.'; end if;
    if cat_kind <> p_kind then raise exception 'That category is for %.', cat_kind; end if;
    select exists (select 1 from public.categories ch where ch.parent_id = p_category and not ch.archived) into has_children;
    if has_children then raise exception 'Choose a subcategory.'; end if;
  end if;

  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero.'; end if;
  if p_occurred is null or p_occurred > current_date + 1 then raise exception 'The date cannot be in the future.'; end if;
  if memo_t is not null and char_length(memo_t) > 200 then raise exception 'Keep the note to 200 characters.'; end if;
  if p_payment_method is not null and p_payment_method not in ('cash','upi','debit_card','credit_card','bank_transfer','other') then raise exception 'Choose a payment method from the list.'; end if;

  -- Contextual detail is allowed only where the category expects it.
  if p_details is null then p_details := '{}'::jsonb; end if;
  if jsonb_typeof(p_details) <> 'object' then raise exception 'The expense details are not in the right form.'; end if;
  if cat_parent is not null then select name into par_name from public.categories where id = cat_parent; end if;
  if par_name = 'Transport' and cat_name in ('Petrol','Diesel','CNG','EV Charging') then
    allowed := array['odometer_km','fuel_type','quantity_litres','unit_price','fuel_station','refill_type','vehicle_id'];
  elsif par_name = 'Household Utilities' and cat_name = 'LPG Cylinder' then
    allowed := array['gas_connection','cylinder_kg','refill_date','refill_price','delivery_charge'];
  elsif par_name = 'Transport' or cat_name = 'Vehicle Maintenance' then
    allowed := array['vehicle_id'];
  else
    allowed := array[]::text[];
  end if;
  if exists (select 1 from jsonb_object_keys(p_details) k where k <> all(allowed)) then raise exception 'Some of these details do not apply to this expense.'; end if;
  if exists (select 1 from jsonb_each(p_details) e where jsonb_typeof(e.value) not in ('string','number')) then raise exception 'Expense details must be text or numbers.'; end if;
  if p_details ? 'refill_type' and p_details->>'refill_type' not in ('full','partial') then raise exception 'Refill must be full or partial.'; end if;

  insert into public.transactions (household_id, account_id, category_id, kind, amount, currency, occurred_on, memo, recorded_by,
    payment_method, merchant, description, recurring, details, client_key)
  values (p_household, p_account, p_category, p_kind, round(p_amount, 2), acc.currency, p_occurred, memo_t, uid,
    p_payment_method, merch, desc_t, coalesce(p_recurring, false), p_details, p_client_key)
  returning id into tid;
  return tid;
end $$;

-- 7. Category reporting: totals by subcategory and currency. Savings & Investments is reported but not counted as consumption.
create function public.category_totals(p_household uuid, p_from date, p_to date)
returns table (main_name text, sub_name text, currency text, total numeric, is_consumption boolean)
language sql stable security definer set search_path = '' as $$
  select coalesce(p.name, c.name) as main_name,
         case when p.id is null then null else c.name end as sub_name,
         t.currency,
         sum(t.amount) as total,
         coalesce(p.name, c.name) <> 'Savings & Investments' as is_consumption
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  left join public.categories p on p.id = c.parent_id
  where t.household_id = p_household and t.kind = 'expense'
    and t.occurred_on between p_from and p_to
    and public.is_active_member(p_household)
  group by 1, 2, 3, 5
  order by 1, 2, 3;
$$;

-- 8. Grants: no direct writes; functions only.
revoke insert, update, delete on public.categories from anon, authenticated;
grant select on public.categories to authenticated;
revoke execute on function public.category_usable(uuid, uuid) from public, anon;
grant execute on function public.category_usable(uuid, uuid) to authenticated;
revoke execute on function public.create_custom_category(uuid, uuid, text, text) from public, anon;
grant execute on function public.create_custom_category(uuid, uuid, text, text) to authenticated;
revoke execute on function public.rename_custom_category(uuid, text) from public, anon;
grant execute on function public.rename_custom_category(uuid, text) to authenticated;
revoke execute on function public.set_custom_category_archived(uuid, boolean) from public, anon;
grant execute on function public.set_custom_category_archived(uuid, boolean) to authenticated;
revoke execute on function public.record_transaction(uuid, uuid, uuid, text, numeric, date, text, text, text, text, boolean, jsonb, uuid) from public, anon;
grant execute on function public.record_transaction(uuid, uuid, uuid, text, numeric, date, text, text, text, text, boolean, jsonb, uuid) to authenticated;
revoke execute on function public.category_totals(uuid, date, date) from public, anon;
grant execute on function public.category_totals(uuid, date, date) to authenticated;
