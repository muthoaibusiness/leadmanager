-- 0078 — A follow-up closes itself once the lead has been worked after its due time.
--
-- Until now a pending follow-up only ended when somebody pressed Done / Cancel
-- (completeFollowUp / cancelFollowUp). An agent who simply called the lead, wrote
-- a note, forwarded it or logged the visit left the follow-up open, so it sat in
-- Missed Followup and "Leads to work today" for weeks after the work was done.
--
-- Rule: an activity of type CALL, NOTE, VISIT, WHATSAPP, SMS, STATUS_CHANGE or
-- FORWARDED, written by a person (user_id <> 'system') at or after the pending
-- follow-up's due_at, marks that follow-up done. An activity BEFORE the due time
-- does nothing (a note about a coming follow-up must not cancel it). FOLLOW_UP
-- rows are ignored: they are the follow-up's own bookkeeping and Prospects
-- contacted counts them (src/lib/contactPerf.js). No activity is written here.
--
-- The follow-up row goes to 'done' (done_by = the person who acted), and the
-- existing lf_sync_lead trigger (0066) then clears leads.next_followup. Nothing
-- in the app needs to change.
--
-- The second half closes the ones already overdue: the same rule applied once to
-- every pending row, with the old dates saved in bak_followup_close_0078 first.
-- Leads held by the removed account ux4nmrzkcmutjx6a0 are left alone.
-- Safe to re-run.

create or replace function public.followup_close_on_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.lead_id is null
     or new.type not in ('CALL', 'NOTE', 'VISIT', 'WHATSAPP', 'SMS', 'STATUS_CHANGE', 'FORWARDED')
     or coalesce(new.user_id, '') in ('', 'system') then
    return null;
  end if;
  update public.lead_followups
     set status = 'done', done_at = now(), done_by = new.user_id,
         outcome = 'Closed automatically: ' || lower(new.type) || ' logged after the due time'
   where lead_id = new.lead_id
     and status = 'pending'
     and due_at <= coalesce(new.timestamp, now());
  return null;
end $$;
revoke all on function public.followup_close_on_activity() from public, anon, authenticated;

drop trigger if exists trg_activities_close_followup on public.activities;
create trigger trg_activities_close_followup
  after insert on public.activities
  for each row execute function public.followup_close_on_activity();

-- ── one-off: close the overdue ones the rule would have closed ──────────────
create table if not exists public.bak_followup_close_0078 as
select f.id as followup_id, f.lead_id, f.due_at, f.owner_id, now() as saved_at
  from public.lead_followups f
  join public.leads l on l.id = f.lead_id
 where f.status = 'pending'
   and f.due_at < now()
   and l.assigned_to is distinct from 'ux4nmrzkcmutjx6a0'
   and exists (
     select 1 from public.activities a
      where a.lead_id = f.lead_id
        and a.timestamp >= f.due_at
        and a.type in ('CALL', 'NOTE', 'VISIT', 'WHATSAPP', 'SMS', 'STATUS_CHANGE', 'FORWARDED')
        and coalesce(a.user_id, '') not in ('', 'system'));

update public.lead_followups f
   set status = 'done', done_at = now(),
       done_by = (select a.user_id from public.activities a
                   where a.lead_id = f.lead_id and a.timestamp >= f.due_at
                     and a.type in ('CALL', 'NOTE', 'VISIT', 'WHATSAPP', 'SMS', 'STATUS_CHANGE', 'FORWARDED')
                     and coalesce(a.user_id, '') not in ('', 'system')
                   order by a.timestamp limit 1),
       outcome = 'Closed automatically: activity logged after the due time'
 where f.id in (select followup_id from public.bak_followup_close_0078)
   and f.status = 'pending';

notify pgrst, 'reload schema';
