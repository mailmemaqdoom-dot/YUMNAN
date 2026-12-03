revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_active_member(uuid) from anon;
revoke execute on function public.has_capability(uuid, text) from anon;
revoke execute on function public.member_role(uuid) from anon;
