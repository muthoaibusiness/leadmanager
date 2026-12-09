import { useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { getDB } from '../../lib/db.js';
import DashGreeting from './DashGreeting.jsx';
import Mi from '../Mi.jsx';
import useIsPhone from '../../hooks/useIsPhone.js';
import { SecHead } from './MobileBits.jsx';
import KpiRow from './KpiRow.jsx';
import ContactTracker from './ContactTracker.jsx';
import LeadSourcesCard from './LeadSourcesCard.jsx';
import { PeriodSelect } from '../ui/metric-controls.jsx';
import { CONTACT_PERIODS } from '../../lib/contactPerf.js';
import useActWindow from '../../hooks/useActWindow.js';
import useLeadBook from '../../hooks/useLeadBook.js';

// Phone Home › Performance Overview: one period for both its cards, named by
// its span ("24 hours", "7 days", …).
const OVERVIEW_PERIODS = CONTACT_PERIODS.map(p => ({ label: p.span, period: p }));

export default function ManagementDash() {
  useLeadBook(); // this view reduces over every lead; leads are not in the boot load
  useActWindow(); // pull the recent-activity window; activities are not in the boot load
  const { user } = useApp();
  const phone = useIsPhone();
  const [perfPeriod, setPerfPeriod] = useState(CONTACT_PERIODS[0]); // phone: Performance Overview
  const db = getDB();
  // company sandbox — management only sees their own tenant
  const cid = user.companyId;
  // tolerate missing companyId (unsynced/legacy rows) so data never disappears
  const sameCo = (x) => !cid || !x || x === cid;
  const coLeads = db.leads.filter(l => sameCo(l.companyId));
  // ── Phone (<768px): the soft Home. Same data as below, laid out as cards:
  // summary, contacts, sources and projects. Desktop and tablet keep the layout further down.
  if (phone) {
    const todayLine = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

    return (
      <div className="mh">
        <DashGreeting user={user} sub={todayLine} />
        <KpiRow variant="hero" />

        {/* Performance Overview: Prospects contacted | Lead sources, side by side */}
        <section className="mh-sec" aria-label="Performance overview">
          <SecHead title="Performance Overview">
            <PeriodSelect value={perfPeriod.span} options={OVERVIEW_PERIODS} onChange={o => setPerfPeriod(o.period)} />
          </SecHead>
          <div className="mh-pair">
            <ContactTracker variant="soft" period={perfPeriod} />
            <LeadSourcesCard leads={coLeads} variant="soft" period={perfPeriod} />
          </div>
        </section>

      </div>
    );
  }

  return (
    <>
      <DashGreeting user={user} />

      {/* KPI row — total value, customers, win rate (shared with every dashboard) */}
      <KpiRow />

      <div className="sec-hd"><div className="sec-t"><Mi>bar_chart</Mi>Performance Reports</div></div>
      {/* Two columns, row by row: contacts | sources, then sales | revenue.
          Phones stack them in this same order. */}
      <div className="rep-grid" style={{ marginBottom: '20px' }}>
        <ContactTracker />
        <LeadSourcesCard leads={coLeads} />
      </div>


    </>
  );
}
