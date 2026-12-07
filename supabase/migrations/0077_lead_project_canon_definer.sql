-- 0077: let the leads_project_canon trigger run for app writes.
--
-- 0072 revoked EXECUTE on public.lead_project_canon(text, text) from anon and
-- authenticated, but the trigger function that calls it ran with the caller's
-- rights. Every app insert into leads (Add New Lead) and every app update of
-- property_interest / deal_project_* then failed with
-- "permission denied for function lead_project_canon" (HTTP 403), shown in the
-- app as "Could not save customer — check your connection".
--
-- The trigger now runs as its owner, so it can call the helper while the
-- helper itself stays uncallable over the REST API. search_path is already ''
-- and every reference is schema-qualified.

begin;

alter function public.leads_project_canon() security definer;
alter function public.leads_project_canon() set search_path = '';
revoke all on function public.leads_project_canon() from public, anon, authenticated;

commit;
