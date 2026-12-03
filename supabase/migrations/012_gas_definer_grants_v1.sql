-- 012: Gas write and reveal functions (SECURITY DEFINER) were executable by PUBLIC, which includes anon.
-- Migration 010 created them without revoking the default PUBLIC execute right.
-- Each function already refuses callers who are not active members with gas rights
-- (can_manage_gas uses auth.uid()), so anonymous calls were refused in the body. This migration removes
-- the anonymous and PUBLIC execute right (defence in depth) and keeps authenticated execute.
-- No function body, policy, table or data is changed.

revoke all on function public.add_lpg_connection(uuid, jsonb) from public, anon;
grant execute on function public.add_lpg_connection(uuid, jsonb) to authenticated;

revoke all on function public.update_lpg_connection(uuid, jsonb) from public, anon;
grant execute on function public.update_lpg_connection(uuid, jsonb) to authenticated;

revoke all on function public.set_lpg_connection_status(uuid, text) from public, anon;
grant execute on function public.set_lpg_connection_status(uuid, text) to authenticated;

revoke all on function public.add_png_connection(uuid, jsonb) from public, anon;
grant execute on function public.add_png_connection(uuid, jsonb) to authenticated;

revoke all on function public.update_png_connection(uuid, jsonb) from public, anon;
grant execute on function public.update_png_connection(uuid, jsonb) to authenticated;

revoke all on function public.set_png_connection_status(uuid, text) from public, anon;
grant execute on function public.set_png_connection_status(uuid, text) to authenticated;

revoke all on function public.reveal_gas_consumer_number(text, uuid) from public, anon;
grant execute on function public.reveal_gas_consumer_number(text, uuid) to authenticated;

revoke all on function public.add_lpg_cylinder(uuid, jsonb) from public, anon;
grant execute on function public.add_lpg_cylinder(uuid, jsonb) to authenticated;

revoke all on function public.update_lpg_cylinder(uuid, jsonb) from public, anon;
grant execute on function public.update_lpg_cylinder(uuid, jsonb) to authenticated;

revoke all on function public.set_lpg_cylinder_status(uuid, text) from public, anon;
grant execute on function public.set_lpg_cylinder_status(uuid, text) to authenticated;
