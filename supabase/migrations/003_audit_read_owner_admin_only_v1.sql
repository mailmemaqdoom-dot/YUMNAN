
-- The audit trail records who changed roles and invitations. Viewers and Members don’t see it.
drop policy audit_read_members on public.audit_logs;
create policy audit_read_owner_admin on public.audit_logs for select to authenticated using (
  household_id is not null and public.member_role(household_id) in ('Owner','Admin'));

