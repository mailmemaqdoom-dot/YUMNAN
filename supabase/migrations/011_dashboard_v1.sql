-- Phase 11: unified household dashboard. One read-only function returns every figure the dashboard shows,
-- computed from the underlying records. Nothing is stored: no totals, balances or insights are written.
--
-- Calculation rules (the design the JavaScript and the tests rely on):
--   * The ledger (transactions) is the only source of actual income and expense. Every amount is returned
--     in minor units (integer paise/cents) per currency. No currency is converted; there is no FX table.
--   * Periods are calendar days in the household timezone, inclusive of both ends, on transactions.occurred_on.
--   * Income = transactions of kind 'income' (received). Expense = transactions of kind 'expense' (paid).
--   * Categories come from category_totals (each expense counted once). Operating costs = expenses outside
--     'Savings & Investments'. Savings by category are reported separately, not as spending.
--   * Cash balance per account = opening_balance + ledger income - ledger expense up to the period end, using
--     only transactions in the account's own currency. Mismatched-currency rows are counted, not added.
--   * Net worth = assets - liabilities, per currency. Vehicle loans are not in liabilities, so they are not counted twice.
--   * Savings goals report the stored saved_amount (a counter). It is labelled as recorded, not derived from the ledger.
--   * Planned income = sum of income_sources.monthly_amount per currency. It is a plan, never an actual figure.
--   * Money requests are settlements, not expenses. Approved amounts are reported on their own.
--   * Gas: LPG and PNG totals come from gas_actual_spend, kept separate. Gas quantities are never mixed with meter units.
--   * Vehicle spend = linked ledger transactions only (fuel records and vehicle expenses), so each rupee/shilling is counted once.
--   * Access: any active member of the household may read (same rule as category_totals and gas_actual_spend).
--     The function only reads; it grants no write capability.

create function public.dashboard_summary(p_household uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  tz text;
  today date;
  span_days integer;
  flows jsonb; cats jsonb; accts jsonb; assets jsonb; liabs jsonb; goals jsonb;
  planned jsonb; reqs jsonb; gas jsonb; vspend jsonb; rems jsonb; decl jsonb;
begin
  if not public.is_active_member(p_household) then raise exception 'You are not a member of this household.'; end if;
  if p_from is null or p_to is null then raise exception 'Choose the start and end of the period.'; end if;
  if p_from > p_to then raise exception 'The start of the period must be on or before the end.'; end if;
  span_days := p_to - p_from;
  if span_days > 3660 then raise exception 'Choose a period of ten years or less.'; end if;

  select coalesce(h.timezone, 'UTC') into tz from public.households h where h.id = p_household;
  today := (now() at time zone tz)::date;

  -- Income and expense per currency inside the period.
  select coalesce(jsonb_agg(jsonb_build_object(
           'currency', s.currency,
           'income_minor', s.income_minor, 'expense_minor', s.expense_minor,
           'income_count', s.income_count, 'expense_count', s.expense_count) order by s.currency), '[]'::jsonb)
    into flows
  from (
    select t.currency,
           coalesce(sum(round(t.amount * 100)::bigint) filter (where t.kind = 'income'), 0)::bigint as income_minor,
           coalesce(sum(round(t.amount * 100)::bigint) filter (where t.kind = 'expense'), 0)::bigint as expense_minor,
           count(*) filter (where t.kind = 'income') as income_count,
           count(*) filter (where t.kind = 'expense') as expense_count
    from public.transactions t
    where t.household_id = p_household and t.occurred_on between p_from and p_to
    group by t.currency
  ) s;

  -- Expense by category (each expense counted once; savings flagged).
  select coalesce(jsonb_agg(jsonb_build_object(
           'main', c.main_name, 'sub', c.sub_name, 'currency', c.currency,
           'minor', round(c.total * 100)::bigint, 'consumption', c.is_consumption)
         order by c.currency, c.main_name, c.sub_name nulls first), '[]'::jsonb)
    into cats
  from public.category_totals(p_household, p_from, p_to) c;

  -- Accounts: balance as at the end of the period, computed from the ledger.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'name', a.name, 'kind', a.kind, 'currency', a.currency, 'archived', a.archived,
           'opening_minor', round(a.opening_balance * 100)::bigint,
           'balance_minor', round((a.opening_balance + coalesce((
               select sum(case when t.kind = 'income' then t.amount else -t.amount end)
               from public.transactions t
               where t.account_id = a.id and t.currency = a.currency and t.occurred_on <= p_to), 0)) * 100)::bigint,
           'mismatched_rows', (select count(*) from public.transactions t
               where t.account_id = a.id and t.currency <> a.currency and t.occurred_on <= p_to))
         order by a.archived, a.name), '[]'::jsonb)
    into accts
  from public.accounts a where a.household_id = p_household;

  -- Assets and liabilities by currency and kind.
  select coalesce(jsonb_agg(jsonb_build_object('currency', s.currency, 'kind', s.kind, 'minor', s.minor, 'count', s.n)
           order by s.currency, s.kind), '[]'::jsonb)
    into assets
  from (select x.currency, x.kind, round(sum(x.value) * 100)::bigint as minor, count(*) as n
        from public.assets x where x.household_id = p_household group by x.currency, x.kind) s;

  select coalesce(jsonb_agg(jsonb_build_object('currency', s.currency, 'kind', s.kind, 'minor', s.minor, 'count', s.n)
           order by s.currency, s.kind), '[]'::jsonb)
    into liabs
  from (select x.currency, x.kind, round(sum(x.balance) * 100)::bigint as minor, count(*) as n
        from public.liabilities x where x.household_id = p_household group by x.currency, x.kind) s;

  -- Savings goals: the recorded saved amount (a counter), not derived from the ledger.
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'currency', g.currency,
           'target_minor', round(g.target_amount * 100)::bigint, 'saved_minor', round(g.saved_amount * 100)::bigint)
         order by g.name), '[]'::jsonb)
    into goals
  from public.savings_goals g where g.household_id = p_household;

  -- Planned monthly income (a plan, never an actual figure).
  select coalesce(jsonb_agg(jsonb_build_object('currency', s.currency, 'minor', s.minor, 'count', s.n)
           order by s.currency), '[]'::jsonb)
    into planned
  from (select x.currency, round(sum(x.monthly_amount) * 100)::bigint as minor, count(*) as n
        from public.income_sources x where x.household_id = p_household group by x.currency) s;

  -- Money requests raised in the period (by the household's local date). Approval is a settlement, not an expense.
  select coalesce(jsonb_agg(jsonb_build_object('status', s.status, 'currency', s.currency, 'minor', s.minor, 'count', s.n)
           order by s.status, s.currency), '[]'::jsonb)
    into reqs
  from (select r.status, r.currency, round(sum(r.amount) * 100)::bigint as minor, count(*) as n
        from public.money_requests r
        where r.household_id = p_household
          and (r.created_at at time zone tz)::date between p_from and p_to
        group by r.status, r.currency) s;

  -- Gas, kept separate by kind (lpg / png). Amounts only; quantities are not summed across units.
  select coalesce(jsonb_agg(jsonb_build_object('kind', g.kind, 'currency', g.currency,
           'minor', round(g.amount * 100)::bigint, 'entries', g.entries)
         order by g.kind, g.currency), '[]'::jsonb)
    into gas
  from public.gas_actual_spend(p_household, p_from, p_to) g;

  -- Vehicle spend: linked ledger transactions only, split by source. Fuel records and vehicle expenses never overlap.
  select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'currency', s.currency,
           'minor', s.minor, 'entries', s.n) order by s.source, s.currency), '[]'::jsonb)
    into vspend
  from (
    select 'fuel'::text as source, t.currency, sum(round(t.amount * 100))::bigint as minor, count(*) as n
    from public.fuel_records f
    join public.transactions t on t.id = f.transaction_id and t.household_id = f.household_id
    where f.household_id = p_household and not f.archived and t.occurred_on between p_from and p_to
    group by t.currency
    union all
    select 'other'::text, t.currency, sum(round(t.amount * 100))::bigint, count(*)
    from public.vehicle_expenses v
    join public.transactions t on t.id = v.transaction_id and t.household_id = v.household_id
    where v.household_id = p_household and not v.archived and t.occurred_on between p_from and p_to
    group by t.currency
  ) s;

  -- Open service reminders (not completed, not archived) with the vehicle's latest recorded odometer.
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'vehicle_id', r.vehicle_id,
           'vehicle', v.name, 'due_on', r.due_on, 'due_odometer', r.due_odometer,
           'lead_days', r.lead_days, 'lead_km', r.lead_km,
           'current_odometer', (select max(x.odometer) from public.fuel_records x
                                where x.vehicle_id = r.vehicle_id and x.household_id = p_household))
         order by r.due_on nulls last, r.title), '[]'::jsonb)
    into rems
  from public.service_reminders r
  join public.vehicles v on v.id = r.vehicle_id and v.household_id = r.household_id
  where r.household_id = p_household and not r.archived and r.completed_on is null and not v.archived;

  -- Latest confirmed declaration (net worth as recorded at confirmation) and whether this month has one.
  select jsonb_build_object(
           'latest_period', (select d.period from public.declarations d where d.household_id = p_household order by d.period desc limit 1),
           'current_month_confirmed', exists (select 1 from public.declarations d
                                              where d.household_id = p_household and d.period = to_char(today, 'YYYY-MM')))
    into decl;

  return jsonb_build_object(
    'today', today,
    'timezone', tz,
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'flows', flows,
    'categories', cats,
    'accounts', accts,
    'assets', assets,
    'liabilities', liabs,
    'goals', goals,
    'planned_income', planned,
    'requests', reqs,
    'gas', gas,
    'vehicle_spend', vspend,
    'reminders', rems,
    'declarations', decl
  );
end $$;

revoke execute on function public.dashboard_summary(uuid, date, date) from public, anon;
grant execute on function public.dashboard_summary(uuid, date, date) to authenticated;
