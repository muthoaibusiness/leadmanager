-- ============================================================================
-- WEPRO CRM — a Meta-WhatsApp prelead is marked forwarded once the number becomes a lead
--
-- wa-meta-webhook files every new Meta number in public.preleads (WA = 'Meta').
-- When someone presses "Add to CRM as lead" in Chats, the lead row is inserted;
-- this trigger then flags the matching prelead forwarded, so preleads holds
-- only the numbers that are still not leads. Only WA = 'Meta' rows are touched:
-- the Eyad / Dubai bots own their own rows and their forwarded flag.
--
-- Run in: Supabase Dashboard → SQL Editor → New query → Run.
-- ============================================================================

create or replace function public.preleads_mark_forwarded_meta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p text := regexp_replace(coalesce(new.phone, ''), '\D', '', 'g');
begin
  if length(p) >= 8 then
    update public.preleads set forwarded = true
    where "WA" = 'Meta' and forwarded is not true and right(phone, 9) = right(p, 9);
  end if;
  return new;
end;
$$;

drop trigger if exists leads_mark_meta_prelead on public.leads;
create trigger leads_mark_meta_prelead
after insert on public.leads
for each row execute function public.preleads_mark_forwarded_meta();
