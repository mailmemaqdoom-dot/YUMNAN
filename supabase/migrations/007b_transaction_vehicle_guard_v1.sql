-- Phase 7 integrity guard: a vehicle reference on an expense must at least be a well-formed UUID.
-- The vehicles table and its foreign key arrive in Phase 8; until then this stops free text being stored as a vehicle.

create function public.guard_transaction_details()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.details ? 'vehicle_id'
     and (jsonb_typeof(new.details->'vehicle_id') <> 'string'
          or new.details->>'vehicle_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'The vehicle reference is not valid.';
  end if;
  return new;
end $$;

revoke all on function public.guard_transaction_details() from public, anon, authenticated;

create trigger transactions_guard_details
  before insert or update of details on public.transactions
  for each row execute function public.guard_transaction_details();
