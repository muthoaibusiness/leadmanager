import { useState } from 'react';
import Mi from './Mi.jsx';
import NavIcon from './NavIcon.jsx';
import SidebarGlyph from './SidebarGlyph.jsx';
import { useApp } from '../context/AppContext.jsx';
import { getHoldRequests } from '../lib/db.js';
import { kbd } from '../lib/helpers.js';
import { canSee } from '../lib/constants.js';
import { NAV_META, HIDDEN_NAV } from '../lib/navMeta.js';
import { useLayout } from '../lib/theme.js';

// Grouped, role-scoped navigation (Muthoclo admin pattern).
// Sections render a label + their visible items; a group renders a header that
// opens/closes its child pages. Visibility is driven by canSee(user, key).
const SECTIONS = [
  { label: null, keys: ['dashboard', 'companies', 'reports', 'agentperf', 'requests'] },
  { label: 'Sales Team', keys: ['leads', 'conversations', 'calendar', 'properties', 'booking'] },
  { label: 'Admin', keys: ['customers', 'inventory', 'team', 'accounts', 'aitrainer', 'fbleads', 'metacapi', 'publicproject'] },
];

// Collapsible groups. The header only opens/closes; each child is a page, and
// only the child whose key is the current view is active. The group id is not
// a view key, so the header itself can never be the active page.
const GROUPS = {
  leadsGroup: {
    ico: 'person_search', lbl: 'Leads',
    kids: [{ key: 'leads', lbl: 'Prospects' }, { key: 'pipeline', lbl: 'Pipeline' }],
  },
};

// Rows are clickable divs (the codebase's pattern), so Enter/Space are wired to
// do what a click does.
const onActivate = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

// `hideBtnRef`: the brand-row hide button, which the shell moves focus onto.
export default function Sidebar({ hideBtnRef }) {
  const { user, view, nav, sidebarOpen, setSidebarOpen, setSidebarShown, chatOk, waUnread } = useApp();
  // Groups start open; this holds the ones the user has closed.
  const [closed, setClosed] = useState({});
  // Rail, Topbar and Dock (layouts.css) show a group's pages as a flyout or inline, so there a
  // group cannot be closed; the open/closed choice belongs to the Sidebar layout only.
  const layout = useLayout();

  if (!user) return null;
  const role = user.role;

  // Conversations is gated by the chat allow-list rather than NAV_SCOPES; a
  // group shows when the user may see at least one of its pages.
  const visible = (k) => !HIDDEN_NAV.includes(k) && (GROUPS[k] ? GROUPS[k].kids.some(c => canSee(user, c.key))
    : k === 'conversations' ? chatOk : canSee(user, k));

  const pendingHolds = role === 'MANAGEMENT' ? getHoldRequests().filter(r => r.status === 'pending').length : 0;

  // A plain function, not a component declared in here: a component type made
  // anew on every render remounts every row whenever the app context changes,
  // so the rows (and an open group) would not stay stable.
  const renderItem = (k) => {
    const g = GROUPS[k];
    if (g) {
      const kids = g.kids.filter(c => canSee(user, c.key));
      const open = layout !== 'sidebar' || !closed[k];
      // Subtle "holds the current page" state; the strong one is the child's.
      const childOn = kids.some(c => c.key === view);
      const toggle = () => setClosed(c => ({ ...c, [k]: !c[k] }));
      const subId = `sb-sub-${k}`;
      return (
        <div key={k} className="sb-grpw">
          <div className={`sb-it sb-grp${childOn ? ' has-on' : ''}`} role="button" tabIndex={0} data-tip={g.lbl}
            aria-expanded={open} aria-controls={subId} onClick={toggle} onKeyDown={onActivate(toggle)}>
            <NavIcon name={g.ico} /><span className="sb-tx">{g.lbl}</span>
            <Mi className="sb-chev" aria-hidden="true">expand_more</Mi>
          </div>
          {open && (
            <div className="sb-sub" id={subId}>
              {kids.map(c => (
                <div key={c.key} className={`sb-subit${view === c.key ? ' on' : ''}`} role="button" tabIndex={0}
                  aria-current={view === c.key ? 'page' : undefined}
                  onClick={() => nav(c.key)} onKeyDown={onActivate(() => nav(c.key))}>
                  {c.lbl}
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }
    const m = NAV_META[k];
    let badge = 0;
    if (k === 'requests' && pendingHolds > 0) badge = pendingHolds;
    if (k === 'conversations' && waUnread > 0) badge = waUnread;
    return (
      <div key={k}>
        <div className={`sb-it${view === k ? ' on' : ''}`} role="button" tabIndex={0} data-tip={m.lbl}
          aria-current={view === k ? 'page' : undefined}
          onClick={() => nav(k)} onKeyDown={onActivate(() => nav(k))}>
          <NavIcon name={m.ico} /><span className="sb-tx">{m.lbl}</span>
          {badge > 0 && <span className="sb-badge">{badge}</span>}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className={`sb-ov${sidebarOpen ? ' on' : ''}`} onClick={() => setSidebarOpen(false)} />
      <aside id="app-sidebar" className={`sidebar${sidebarOpen ? ' open' : ''}`}>
        <div className="sb-brand">
          <span className="wlogo wlogo-sm">WEPRO<span className="wlogo-accent"> CRM</span></span>
          {/* macOS-style sidebar button: collapses the docked sidebar on
              desktop, closes the drawer below 1024px. */}
          <button ref={hideBtnRef} className="sb-tog" onClick={() => setSidebarShown(false)}
            aria-label="Hide sidebar" aria-controls="app-sidebar" aria-expanded="true"
            title={`Hide sidebar (${kbd('\\')})`}>
            <SidebarGlyph />
          </button>
        </div>

        <nav className="sb-nav" aria-label="Main">
          {SECTIONS.map((sec, si) => {
            const keys = sec.keys.filter(visible);
            if (!keys.length) return null;
            return (
              <div className="sb-sec" key={si}>
                {sec.label && <div className="sb-sec-lbl">{sec.label}</div>}
                {keys.map(k => renderItem(k))}
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
