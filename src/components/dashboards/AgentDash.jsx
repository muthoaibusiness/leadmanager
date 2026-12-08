import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { getDB, queryLeads } from '../../lib/db.js';
import StatCard from '../StatCard.jsx';
import KpiSheet from '../KpiSheet.jsx';
import TargetCard from './TargetCard.jsx';
import DashGreeting from './DashGreeting.jsx';
import SuccessGauge from '../SuccessGauge.jsx';
import ConversionPanel from './ConversionPanel.jsx';
import SmartTodo from './SmartTodo.jsx';
import Mi from '../Mi.jsx';
import { LoadingBlock } from '../Spinner.jsx';
import { scoreLead, periodLabel, leadDisplayStatus } from '../../lib/helpers.js';
import { PAST_CONTACT, ROLES } from '../../lib/constants.js';
import { or, and, eq, lt, KPI, forwardedToRole } from '../../lib/leadQuery.js';
import { panelConfigFor } from '../../lib/funnel.js';
import useActWindow from '../../hooks/useActWindow.js';
import useLeadCounts from '../../hooks/useLeadCounts.js';
import useIsPhone from '../../hooks/useIsPhone.js';
import { PeriodSelect, CustomRange, SecHead } from './MobileBits.jsx';

const CLOSED = ['DEAL_CLOSED_WON', 'DEAL_CLOSED_LOST', 'NOT_INTERESTED'];

// "Contacted" for the conversion rate, as a query term. agentPerf counts a lead
// as contacted when it reached CONTACTED+ or has any logged call — call_count
// includes no-answers there too, so this is the same rule, not a stricter one.
const CONTACTED_TERM = or(`status.in.(${PAST_CONTACT.join(',')})`, 'call_count.gt.0');

// Why a lead needs a touch now + its priority. 0 overdue · 1 never called · 2 due today
function queueReason(lead, touched, todayStart, todayEnd) {
  const fu = lead.nextFollowup ? new Date(lead.nextFollowup) : null;
  if (fu && fu < todayStart) return { label: 'Overdue', cls: 'iad-rs-overdue', prio: 0 };
  if (!touched) return { label: 'Never called', cls: 'iad-rs-new', prio: 1 };
  if (fu && fu >= todayStart && fu <= todayEnd) return { label: 'Due today', cls: 'iad-rs-today', prio: 2 };
  return null;
}

// The Agent's home. One agent works a lead end to end — call list and
// follow-ups first, then meetings and site visits, then the hand-off to the
// Team Lead — so this page carries both halves (it merged the old Initial
// Agent and Meeting Agent dashboards).
export default function AgentDash() {
  useActWindow(); // pull the recent-activity window; activities are not in the boot load
  const { user, dbVersion, setPanLead, nav, dateRange } = useApp();
  const [detail, setDetail] = useState(null);
  const phone = useIsPhone();
  void dbVersion; // re-render when DB changes
  const db = getDB();

  // ── KPI cards: counted on the server, listed only when clicked ──────────
  // The window the activity KPIs already follow, reused so a card and its
  // drill-down agree with the date picker.
  const win = dateRange?.range || null;
  // One opts object per card. Memoised because useLeadCounts keys its batch on
  // identity — a new object every render would recount every render.
  const cardQ = useMemo(() => {
    const base = { user, involved: true, start: win?.start, end: win?.end };
    return {
      leads: base,
      connected: { ...base, kpi: 'connected' },
      interested: { ...base, kpi: 'interested' },
      // Leads that reached a meeting. Same leads and date rule as the cards
      // above (created in the period), so Leads → Contacted → Interested →
      // Meetings Set reads as one funnel that only narrows.
      meetings: { ...base, kpi: 'meetingsSet', kpiArg: user.id },
      // Conversion = contacted ÷ sourced, the same metric the Team Lead sees in
      // Agent Performance. Two counts over the same population.
      sourced: { ...base, kpi: 'sourced', kpiArg: user.id },
      sourcedContacted: { ...base, kpi: 'sourced', kpiArg: user.id, extra: [CONTACTED_TERM] },
    };
  }, [user, win?.start, win?.end]);

  // ── Visit → customer funnel over this agent's leads (held or handed on) ──
  // Each step counts leads that EVER reached it, not leads sitting at it now:
  // a lead past Visit Scheduled still counts there, so the steps only narrow
  // (Kamrul: 13 → 11 → 4 → 2; counted by current status it read 2 → 7 → 4 → 2).
  // Evidence that survives a later status change: meeting_date is written only
  // by schedVisit, site_visit_done_date only by doneVisit, and an offer is the
  // hand-off to a Team Lead (only possible after the visit), so each later
  // step's test is part of the earlier one's.
  const pipeQ = useMemo(() => {
    const mine = { user, involved: false };
    const reached = (t) => ({ user, involved: true, extra: [t] });
    const inStatus = (list) => `status.in.(${list.join(',')})`;
    const offer = or(forwardedToRole(user.id, ROLES.TL), inStatus(['OFFER_SENT', 'NEGOTIATING', 'DEAL_CLOSED_WON']));
    const done = or(inStatus(['SITE_VISIT_DONE']), 'site_visit_done_date.not.is.null', offer);
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    return {
      sched: reached(or(inStatus(['SITE_VISIT_SCHEDULED']), 'meeting_date.not.is.null', done)),
      done: reached(done),
      tl: reached(offer),
      // Customer: won deals among these leads, so 4 offers sent with 2 closed
      // won reads Offer Sent 4, Customer 2.
      won: reached(eq('status', 'DEAL_CLOSED_WON')),
      overdue: { ...mine, extra: [eq('status', 'SITE_VISIT_SCHEDULED'), lt('meeting_date', todayStart.toISOString())] },
    };
  }, [user]);
  const pipe = useLeadCounts(pipeQ);
  const counts = useLeadCounts(cardQ);
  const contactRate = counts.sourced ? Math.round((counts.sourcedContacted || 0) / counts.sourced * 100) : 0;
  // The rate with its working shown: "12 of 20 sourced leads contacted".
  const rateVal = counts.sourced == null ? '—' : `${counts.sourcedContacted || 0} / ${counts.sourced}`;
  const rateSub = 'sourced leads contacted';
  // A card shows the count the moment it lands; until then an em dash, which
  // reads as "still counting" rather than as a real zero.
  const n = (k) => (counts[k] == null ? '—' : counts[k]);

  // -- The work queue ------------------------------------------------------
  // This page no longer downloads the agent's book. The queue is a bounded
  // QUERY: open leads that are either due (a follow-up dated today or earlier)
  // or have never been worked at all -- which is exactly what queueReason()
  // recognises. Ranking still happens here, because lead score reads the
  // activity timeline and cannot be expressed as an ORDER BY.
  //
  // The cap is generous relative to what the panel shows (8) and to the
  // follow-up table beneath it; anything past it is one click away in Leads.
  const QUEUE_FETCH = 120;
  const [queueRows, setQueueRows] = useState(null);
  useEffect(() => {
    let alive = true;
    const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
    const due = 'next_followup.lte.' + todayEnd.toISOString();
    queryLeads(
      { user, involved: false, extra: [KPI.active(), or(and('next_followup.not.is.null', due), KPI.untouched())] },
      { page: 0, size: QUEUE_FETCH, sort: 'oldest' },
    ).then(res => { if (alive && res) setQueueRows(res.rows); });
    return () => { alive = false; };
  }, [user, dbVersion]);
  const bookReady = queueRows !== null;

  // Scheduled site visits: one bounded query, split into today / upcoming below.
  const VISITS_FETCH = 100;
  const [visitRows, setVisitRows] = useState(null);
  useEffect(() => {
    let alive = true;
    queryLeads({ user, involved: false, extra: [eq('status', 'SITE_VISIT_SCHEDULED')] },
      { page: 0, size: VISITS_FETCH, sort: 'oldest' })
      .then(res => { if (alive && res) setVisitRows(res.rows); });
    return () => { alive = false; };
  }, [user, dbVersion]);

  const view = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
    const acts = db.activities || {};
    const touched = (l) =>
      (l.callCount || 0) > 0 || (l.smsCount || 0) > 0 || (l.whatsappCount || 0) > 0 ||
      (acts[l.id] || []).some(a => ['CALL', 'SMS', 'WHATSAPP', 'VISIT'].includes(a.type));

    const rows = queueRows || [];
    const active = rows.filter(l => !CLOSED.includes(l.status));

    const queue = active
      .map(l => ({ l, r: queueReason(l, touched(l), todayStart, todayEnd), score: scoreLead(l, acts[l.id]) }))
      .filter(x => x.r)
      .sort((a, b) => a.r.prio - b.r.prio || b.score - a.score || new Date(a.l.createdAt) - new Date(b.l.createdAt));

    // ── Follow-ups due today (+ overdue) — the task list ──
    const followToday = active
      .filter(l => l.nextFollowup && new Date(l.nextFollowup) <= todayEnd)
      .sort((a, b) => new Date(a.nextFollowup) - new Date(b.nextFollowup));


    // Site visits: today's, and what is coming up after today.
    const sched = visitRows || [];
    const todayVisits = sched
      .filter(l => l.meetingDate && new Date(l.meetingDate) >= todayStart && new Date(l.meetingDate) <= todayEnd)
      .sort((a, b) => new Date(a.meetingDate) - new Date(b.meetingDate));
    const upcoming = sched
      .filter(l => l.meetingDate && new Date(l.meetingDate) > todayEnd)
      .sort((a, b) => new Date(a.meetingDate) - new Date(b.meetingDate));

    return { now, todayStart, queue, active, followToday, todayVisits, upcoming };
  }, [queueRows, visitRows, db, dbVersion]); // eslint-disable-line react-hooks/exhaustive-deps -- db mutates in place; dbVersion is the change signal

  // Visit Scheduled → Visit Done → Offer Sent → Customer. Meetings set have
  // their own card (Meetings Set), so the pipeline starts at the visit.
  // `tone` tints a non-zero value the same way as the cards above.
  const STAGES = [
    { key: 'sched', label: 'Visit Scheduled' },
    { key: 'done', label: 'Visit Done', tone: 'accent' },
    { key: 'tl', label: 'Offer Sent', tone: 'accent' },
    { key: 'won', label: 'Customer', tone: 'good' },
  ];
  const stageVal = (k) => (pipe[k] == null ? '—' : pipe[k]);
  const openStage = (s) => setDetail({ title: s.label, query: pipeQ[s.key], total: pipe[s.key] });

  const QUEUE_CAP = 8;
  const shown = view.queue.slice(0, QUEUE_CAP);
  const periodSub = periodLabel(dateRange);
  const panelCfg = panelConfigFor(user.role);

  // Shared by the desktop layout and the phone layout below, so both render
  // the same thing.
  const greetSub = [
    view.queue.length > 0 ? `${view.queue.length} ${view.queue.length === 1 ? 'lead' : 'leads'} to work today` : "You're all caught up.",
    view.todayVisits.length > 0 ? `${view.todayVisits.length} ${view.todayVisits.length === 1 ? 'visit' : 'visits'} today` : '',
  ].filter(Boolean).join(' · ');

  // Visit → customer: plain cards, the same as the funnel row above.
  const pipelineBlock = (
      <div className="grid-4">
        {STAGES.map(s => (
          <StatCard key={s.key} val={stageVal(s.key)} label={s.label} tone={pipe[s.key] ? s.tone || '' : ''} onClick={() => openStage(s)} />
        ))}
      </div>
  );

  // Where leads drop off, and the last 30 days of stage events
  const conversionBlock = (
      <ConversionPanel
        leads={[]}
        activities={db.activities || {}}
        dateRange={dateRange}
        stages={panelCfg.stages}
        seriesKeys={panelCfg.seriesKeys}
        title={panelCfg.title}
      />
  );

  const todayVisitsCard = (
          <div className="iad-queue">
            <div className="iad-q-hd">
              <span className="iad-q-ttl">Today's visits</span>
              {pipe.overdue > 0 && (
                <button className="iad-q-ct ag-overdue" onClick={() => setDetail({ title: 'Overdue Visits', query: pipeQ.overdue, total: pipe.overdue })}>
                  {pipe.overdue} overdue
                </button>
              )}
            </div>
            {visitRows === null ? (
              <LoadingBlock label="Loading visits…" />
            ) : view.todayVisits.length === 0 ? (
              <div className="iad-q-empty iad-q-empty-quiet"><span>No visits scheduled today.</span></div>
            ) : (
              <div className="iad-q-list">
                {view.todayVisits.map(l => (
                  <div key={l.id} className="iad-q-row" onClick={() => setPanLead(l.id)}>
                    <div className="iad-mt-time">{new Date(l.meetingDate).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}</div>
                    <div className="iad-q-info">
                      <div className="iad-q-name">{l.name}</div>
                      <div className="iad-q-meta">{l.meetingLocation || 'Site visit'} · {l.propertyInterest || 'No project'}</div>
                    </div>
                    <a className="iad-q-call" href={`tel:${l.phone}`} title="Call" onClick={e => e.stopPropagation()}><Mi>call</Mi></a>
                  </div>
                ))}
              </div>
            )}
          </div>
  );

  const upcomingVisitsCard = (
          <div className="iad-queue">
            <div className="iad-q-hd">
              <span className="iad-q-ttl">Upcoming visits</span>
              {view.upcoming.length > 0 && <span className="iad-q-ct">{view.upcoming.length}</span>}
            </div>
            {view.upcoming.length === 0 ? (
              <div className="iad-q-empty iad-q-empty-quiet"><span>No future visits scheduled.</span></div>
            ) : (
              <div className="iad-q-list">
                {view.upcoming.slice(0, 6).map(l => (
                  <div key={l.id} className="iad-q-row" onClick={() => setPanLead(l.id)}>
                    <div className="iad-mt-time">{new Date(l.meetingDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</div>
                    <div className="iad-q-info">
                      <div className="iad-q-name">{l.name}</div>
                      <div className="iad-q-meta">{l.meetingLocation || 'Site visit'} · {leadDisplayStatus(l).label}</div>
                    </div>
                    <a className="iad-q-call" href={`tel:${l.phone}`} title="Call" onClick={e => e.stopPropagation()}><Mi>call</Mi></a>
                  </div>
                ))}
                <div className="iad-q-more" onClick={() => nav('calendar')}>Open calendar</div>
              </div>
            )}
          </div>
  );

  const sheet = <KpiSheet detail={detail} onClose={() => setDetail(null)} onLead={(id) => { setDetail(null); setPanLead(id); }} />;

  // ── Phone (<768px): the soft Home. The same counts, lists and actions as the
  // desktop layout, as cards: Today (work queue, call outcomes, target), the
  // KPI tiles, follow-ups, the call list, then pipeline, conversion, success
  // rate and visits. Every tile opens the same drill-down sheet as on desktop.
  const renderPhone = () => {
    // `tone` tints the value exactly as the desktop StatCards do.
    const tile = (label, val, sub, open, tone) => (
      <button key={label} type="button" className={`mh-card mh-tile${tone ? ' mh-tone-' + tone : ''}`} onClick={open}>
        <span className="mh-lbl">{label}</span>
        <b>{val}</b>
        {sub && <span className="mh-tile-sub">{sub}</span>}
      </button>
    );
    return (
      <div className="mh">
        <DashGreeting user={user} sub={greetSub} />

        <section className="mh-card mh-hero" aria-label="Today">
          <div className="mh-hero-top">
            <span className="mh-ttl">Overview</span>
            <PeriodSelect />
          </div>
          <CustomRange />
          <div className="mh-hero-row">
            <div className="mh-big">
              <span className="mh-lbl">Leads to work today</span>
              <span className="mh-num">{bookReady ? view.queue.length : '—'}</span>
            </div>
            {shown.length > 0 && (
              <button type="button" className="mh-btn mh-btn-lg" onClick={() => setPanLead(shown[0].l.id)}>
                <Mi aria-hidden="true">call</Mi>Start calling
              </button>
            )}
          </div>
          <TargetCard user={user} variant="soft" />
        </section>

        <div className="mh-tiles">
          {/* Funnel order: each count is every lead that REACHED the stage. */}
          {tile('Total leads', n('leads'), periodSub, () => setDetail({ title: 'Total Leads', query: cardQ.leads, total: counts.leads }))}
          {tile('Contacted', n('connected'), 'reached', () => setDetail({ title: 'Contacted', query: cardQ.connected, total: counts.connected }), counts.connected ? 'accent' : '')}
          {tile('Interested', n('interested'), 'qualified', () => setDetail({ title: 'Interested', query: cardQ.interested, total: counts.interested }), counts.interested ? 'good' : '')}
          {tile('Meetings set', n('meetings'), periodSub, () => setDetail({ title: 'Meetings Set', query: cardQ.meetings, total: counts.meetings }), counts.meetings ? 'good' : '')}
          {tile('Conversion rate', rateVal, rateSub, () => setDetail({ title: 'Conversion · sourced leads', query: cardQ.sourced, total: counts.sourced }), contactRate >= 50 ? 'good' : contactRate >= 25 ? 'accent' : '')}
        </div>

        <SmartTodo />

        <section className="mh-sec" aria-label="Meetings and visits">
          <SecHead title="Meetings & visits" />
          <div className="mh-tiles">
            {STAGES.map(s => tile(s.label, stageVal(s.key), '', () => openStage(s), pipe[s.key] ? s.tone || '' : ''))}
          </div>
        </section>
        {conversionBlock}
        <SuccessGauge user={user} />
        {todayVisitsCard}
        {upcomingVisitsCard}
      </div>
    );
  };

  if (phone) return <>{renderPhone()}{sheet}</>;

  return (
    <>
      <div className="iad-page">
      {/* Two columns from the top: the dashboard on the left, the follow-up
          to-do (then target, success rate, visits) on the right. */}
      <div className="iad-layout iad-top">
      <div className="iad-main">
      {/* Greeting */}
      <DashGreeting user={user} sub={greetSub} />

      {/* All-time totals — every lead received / actioned.
          Each value is a server-side count and each click fetches that set one
          page at a time (KpiSheet), so none of these rows are downloaded until
          somebody asks to see them. */}
      {/* Funnel order, then Conversion Rate (a ratio, not a stage). Each count
          is every lead that REACHED the stage; the pipeline below continues it. */}
      <div className="grid-4">
        <StatCard val={n('leads')} label="Total Leads" sub={periodSub} onClick={() => setDetail({ title: 'Total Leads', query: cardQ.leads, total: counts.leads })} />
        <StatCard val={n('connected')} label="Contacted" tone={counts.connected ? 'accent' : ''} sub="reached" onClick={() => setDetail({ title: 'Contacted', query: cardQ.connected, total: counts.connected })} />
        <StatCard val={n('interested')} label="Interested" tone={counts.interested ? 'good' : ''} sub="qualified" onClick={() => setDetail({ title: 'Interested', query: cardQ.interested, total: counts.interested })} />
        <StatCard val={n('meetings')} label="Meetings Set" tone={counts.meetings ? 'good' : ''} sub={periodSub} onClick={() => setDetail({ title: 'Meetings Set', query: cardQ.meetings, total: counts.meetings })} />
      </div>

      {/* Meeting → visit pipeline */}
      {pipelineBlock}

      {/* Third row: how many of the leads this agent sourced have been contacted */}
      <div className="grid-4">
        <StatCard val={rateVal} label="Conversion Rate" tone={contactRate >= 50 ? 'good' : contactRate >= 25 ? 'accent' : ''} sub={rateSub} onClick={() => setDetail({ title: 'Conversion · sourced leads', query: cardQ.sourced, total: counts.sourced })} />
      </div>

      {/* Where leads drop off, and the last 30 days of stage events */}
      {conversionBlock}

      </div>

        {/* Rail: follow-up to-do, monthly target, success rate, site visits */}
        <aside className="iad-rail">
          {/* Smart To-Do + follow-up activity, stacked top to bottom */}
          <SmartTodo rail />
          <TargetCard user={user} />
          <SuccessGauge user={user} />
          {todayVisitsCard}
          {upcomingVisitsCard}
        </aside>
      </div>

      </div>
      {sheet}
    </>
  );
}
