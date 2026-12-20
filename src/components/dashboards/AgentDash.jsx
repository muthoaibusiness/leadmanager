import { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { getDB } from '../../lib/db.js';
import StatCard from '../StatCard.jsx';
import KpiSheet from '../KpiSheet.jsx';
import DashGreeting from './DashGreeting.jsx';
import { RateCard } from './RateCards.jsx';
import ConversionPanel from './ConversionPanel.jsx';
import SmartTodo from './SmartTodo.jsx';
import { periodLabel } from '../../lib/helpers.js';
import { ROLES } from '../../lib/constants.js';
import { or, eq, lt, forwardedToRole } from '../../lib/leadQuery.js';
import { panelConfigFor } from '../../lib/funnel.js';
import useActWindow from '../../hooks/useActWindow.js';
import useLeadCounts from '../../hooks/useLeadCounts.js';
import useIsPhone from '../../hooks/useIsPhone.js';
import { PeriodSelect, CustomRange } from './MobileBits.jsx';

// The Agent's home. One agent works a lead end to end — call list and
// follow-ups first, then meetings and site visits, then the hand-off to the
// Team Lead — so this page carries both halves (it merged the old Initial
// Agent and Meeting Agent dashboards).
export default function AgentDash() {
  useActWindow(); // pull the recent-activity window; activities are not in the boot load
  const { user, dbVersion, setPanLead, dateRange } = useApp();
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
    // Same date rule as the cards above (leads created in the picked range), so the whole
    // funnel follows the calendar and only narrows.
    const reached = (t) => ({ user, involved: true, start: win?.start, end: win?.end, extra: [t] });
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
  }, [user, win?.start, win?.end]);
  const pipe = useLeadCounts(pipeQ);
  const counts = useLeadCounts(cardQ);
  // Conversion rate = the Interested card × 100 ÷ the Total Leads card, so it always
  // agrees with the cards beside it (same leads, same date rule, same "interested"
  // test). The sub-line shows the two numbers it was made from.
  const rateReady = counts.leads != null && counts.interested != null;
  const contactRate = counts.leads ? Math.round((counts.interested || 0) * 100 / counts.leads) : 0;
  const rateVal = rateReady ? contactRate + '%' : '—';
  // A card shows the count the moment it lands; until then an em dash, which
  // reads as "still counting" rather than as a real zero.
  const n = (k) => (counts[k] == null ? '—' : counts[k]);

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

  const periodSub = periodLabel(dateRange);
  const panelCfg = panelConfigFor(user.role);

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

  const sheet = <KpiSheet detail={detail} onClose={() => setDetail(null)} onLead={(id) => { setDetail(null); setPanLead(id); }} />;

  // ── Phone (<768px): the soft Home. The same counts and actions as the desktop
  // layout, as cards: KPI tiles, follow-ups, pipeline and conversion. Every tile
  // opens the same drill-down sheet as on desktop.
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
      <div className="mh mh-scroll">
        <DashGreeting user={user} />

        {/* No Overview card on phones (work queue, Start calling, target): only its filter, which the
            tiles below follow. */}
        <div className="mh-filter">
          <PeriodSelect />
        </div>
        <CustomRange />

        {/* One compact 3-column grid: the lead counts in funnel order (each is every lead that
            REACHED the stage), then the visit pipeline, then the conversion rate. */}
        <div className="mh-tiles mh-tiles3">
          {tile('Total leads', n('leads'), '', () => setDetail({ title: 'Total Leads', query: cardQ.leads, total: counts.leads }))}
          {tile('Contacted', n('connected'), '', () => setDetail({ title: 'Contacted', query: cardQ.connected, total: counts.connected }), counts.connected ? 'accent' : '')}
          {tile('Interested', n('interested'), '', () => setDetail({ title: 'Interested', query: cardQ.interested, total: counts.interested }), counts.interested ? 'good' : '')}
          {tile('Meetings set', n('meetings'), '', () => setDetail({ title: 'Meetings Set', query: cardQ.meetings, total: counts.meetings }), counts.meetings ? 'good' : '')}
          {STAGES.map(st => tile(st.label, stageVal(st.key), '', () => openStage(st), pipe[st.key] ? st.tone || '' : ''))}
          {tile('Conversion', rateVal, '', () => setDetail({ title: 'Interested', query: cardQ.interested, total: counts.interested }), contactRate >= 50 ? 'good' : contactRate >= 25 ? 'accent' : '')}
        </div>

        <SmartTodo />

        {conversionBlock}
      </div>
    );
  };

  if (phone) return <>{renderPhone()}{sheet}</>;

  return (
    <>
      <div className="iad-page">
      {/* Greeting, above both columns, so the To-Do card and the first row of cards start level */}
      <DashGreeting user={user} />

      {/* Two columns: the dashboard on the left, the follow-up to-do on the right. */}
      <div className="iad-layout iad-top">
      <div className="iad-main">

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
      <div className="grid-4">
        {STAGES.map(s => (
          <StatCard key={s.key} val={stageVal(s.key)} label={s.label} tone={pipe[s.key] ? s.tone || '' : ''} onClick={() => openStage(s)} />
        ))}
      </div>

      {/* The headline rate: Conversion = Interested ÷ Total Leads (two of the cards above). */}
      {/* Conversion Rate and Follow-up Activity share one row. */}
      <div className="iad-pair">
        <RateCard
          title="Conversion Rate"
          pct={rateReady ? contactRate : null} n={counts.interested} d={counts.leads}
          tone={contactRate >= 50 ? 'good' : contactRate >= 25 ? 'accent' : 'warn'}
          onClick={() => setDetail({ title: 'Interested', query: cardQ.interested, total: counts.interested })}
        />
        <SmartTodo rail part="activity" />
      </div>

      {/* Where leads drop off, and the last 30 days of stage events */}
      {conversionBlock}

      {/* Monthly target, Today's visits and Upcoming visits are hidden on the
          desktop dashboard for now (the phone layout still shows them). */}

      </div>

        {/* Rail: follow-up to-do and follow-up activity */}
        <aside className="iad-rail">
          <SmartTodo rail part="todo" />
        </aside>
      </div>

      </div>
      {sheet}
    </>
  );
}
