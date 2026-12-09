-- 0079 — leads.last_activity_at: the time of the newest Activity Timeline row.
--
-- The Leads list sorted by updated_at, which moves on ANY write to the lead row
-- (a column fix, a cleanup script, a sync) even when nothing happened to the
-- lead. The list now sorts by the newest activity instead -- whoever wrote it:
-- an agent, a bot, Meta CAPI or the system. A lead with no activity at all
-- counts from its created_at, so a fresh lead does not sink to the bottom.
--
-- Kept by a trigger on activities (insert, delete, a changed timestamp or
-- lead_id), which recomputes from the table rather than trusting the new row,
-- so a deleted or back-dated row cannot leave a wrong value behind. The app
-- never writes this column. updated_at is not touched, and the followup guard
-- on leads returns early because none of its columns change.
--
-- Safe to re-run.

alter table public.leads add column if not exists last_activity_at timestamptz;

create or replace function public.lead_last_activity_sync(p_lead text)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  update public.leads l
     set last_activity_at = coalesce(
           (select max(a.timestamp) from public.activities a where a.lead_id = l.id),
           l.created_at)
   where l.id = p_lead
     and l.last_activity_at is distinct from coalesce(
           (select max(a.timestamp) from public.activities a where a.lead_id = l.id),
           l.created_at);
$$;
revoke all on function public.lead_last_activity_sync(text) from public, anon, authenticated;

create or replace function public.activities_touch_lead()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') and new.lead_id is not null then
    perform public.lead_last_activity_sync(new.lead_id);
  end if;
  if tg_op in ('DELETE', 'UPDATE') and old.lead_id is not null
     and (tg_op = 'DELETE' or old.lead_id is distinct from new.lead_id) then
    perform public.lead_last_activity_sync(old.lead_id);
  end if;
  return null;
end $$;
revoke all on function public.activities_touch_lead() from public, anon, authenticated;

drop trigger if exists trg_activities_touch_lead on public.activities;
create trigger trg_activities_touch_lead
  after insert or delete or update of timestamp, lead_id on public.activities
  for each row execute function public.activities_touch_lead();

-- A new lead starts at its creation time until its first activity lands.
create or replace function public.leads_last_activity_default()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.last_activity_at := coalesce(new.last_activity_at, new.created_at, now());
  return new;
end $$;

drop trigger if exists trg_leads_last_activity_default on public.leads;
create trigger trg_leads_last_activity_default
  before insert on public.leads
  for each row execute function public.leads_last_activity_default();

-- Backfill every lead once.
update public.leads l
   set last_activity_at = coalesce(m.at, l.created_at)
  from (select l2.id, (select max(a.timestamp) from public.activities a where a.lead_id = l2.id) at
          from public.leads l2) m
 where m.id = l.id
   and l.last_activity_at is distinct from coalesce(m.at, l.created_at);

create index if not exists leads_last_activity_idx
  on public.leads (last_activity_at desc nulls last, created_at desc);

notify pgrst, 'reload schema';
