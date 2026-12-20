import { useState, useEffect, useRef, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from './context/AppContext.jsx';
import { getDB, getUnreadCount, markOneRead, getSession, hasSessionId, saveDBDeferred, checkFollowUpReminders, getProperties, expireHolds, migrateTenancy, mergeDB, purgeDemoSeed, dedupeLeads, reconcileDeletions, applyRealtimeEvent, clearLocalDB, cacheBelongsTo } from './lib/db.js';
import { signIn as authSignIn, restoreSession, consumeAuthRedirect, mustSetPassword, openedFromAuthLink } from './lib/auth.js';
import SetPasswordCard from './components/SetPasswordCard.jsx';
import { seedDB, SEED_PROPERTIES, DEMO_PROPERTIES } from './lib/seed.js';
import { sbLoad, sbSubscribeAll } from './lib/supabase.js';
import { hasFollowupTable } from './lib/followups.js';
import { syncCompanyDesign } from './lib/companyDesign.js';
import { waLoadSettings } from './lib/wa.js';
import { pushUnreadSummary, requestNotifyPermission } from './lib/pushNotify.js';
import { syncPush } from './lib/webPush.js';
import { onPushClick, takePushClick } from './lib/pwa.js';
import { kbd } from './lib/helpers.js';
import { ROLES, canSee, effectiveRole, DRAWER_MQ } from './lib/constants.js';
import { VIEW_TITLES, homeView } from './lib/navHistory.js';
import { matchPublicRoute, isPortfolioRoute } from './lib/publicProjects.js';
import useMediaQuery from './hooks/useMediaQuery.js';
import useIsPhone from './hooks/useIsPhone.js';
import lazyChunk from './lib/lazyChunk.js';

import Mi from './components/Mi.jsx';
import SidebarGlyph from './components/SidebarGlyph.jsx';
import RefreshButton from './components/RefreshButton.jsx';
import LoadingRadar from './components/LoadingRadar.jsx';
import Sidebar from './components/Sidebar.jsx';
import BottomNav from './components/BottomNav.jsx';
import ThemeToggle from './components/ThemeToggle.jsx';
import NotifBell from './components/NotifBell.jsx';
import UserMenu from './components/UserMenu.jsx';
import Toast from './components/Toast.jsx';
import UpdateBar from './components/UpdateBar.jsx';
import DateRangePicker from './components/DateRangePicker.jsx';
import { HeaderSearch, AiMenu } from './components/HeaderTools.jsx';
import BackButton from './components/BackButton.jsx';
import BellowsCrumb from './components/ui/bellows-crumb.jsx';
import { Menu, MenuItem } from './components/ui/menu.jsx';
import useProjectNav from './hooks/useProjectNav.js';


import { migrateProjects, projectInventory, planProjects } from './lib/projects.js';
import './components/project/AvailableUnitsTab.css';

// ── Code-split pages and overlays ───────────────────────────────────────────
// The entry chunk is the shell. Pages load when first shown; modals, the lead
// panel and the project console mount once the browser is idle after sign-in
// (or the moment one is asked for), and that idle slot also prefetches every
// page so later navigation never waits on the network.
const PAGES = {
  AgentDash: () => import('./components/dashboards/AgentDash.jsx'),
  TeamLeadDash: () => import('./components/dashboards/TeamLeadHome.jsx'),
  ManagementDash: () => import('./components/dashboards/ManagementDash.jsx'),
  MasterDash: () => import('./components/dashboards/MasterDash.jsx'),
  LeadsView: () => import('./components/views/LeadsView.jsx'),
  CalendarView: () => import('./components/views/CalendarView.jsx'),
  TeamView: () => import('./components/views/TeamView.jsx'),
  AccountsView: () => import('./components/views/AccountsView.jsx'),
  AiTrainerView: () => import('./components/views/AiTrainerView.jsx'),
  MetaCapiView: () => import('./components/views/MetaCapiView.jsx'),
  RequestsView: () => import('./components/views/RequestsView.jsx'),
  ProfileView: () => import('./components/views/ProfileView.jsx'),
  PropertiesView: () => import('./components/views/PropertiesView.jsx'),
  AvailableUnitsView: () => import('./components/project/AvailableUnitsView.jsx'),
  BookingsView: () => import('./components/views/BookingsView.jsx'),
  PipelineView: () => import('./components/views/PipelineView.jsx'),
  ClientsView: () => import('./components/views/ClientsView.jsx'),
  CustomersView: () => import('./components/views/CustomersView.jsx'),
  ReportsView: () => import('./components/views/ReportsView.jsx'),
  AnalyticsView: () => import('./components/views/AnalyticsView.jsx'),
  PerfReportsView: () => import('./components/views/PerfReportsView.jsx'),
  FbLeadsView: () => import('./components/views/FbLeadsView.jsx'),
  InventoryView: () => import('./components/views/InventoryView.jsx'),
  ConversationsView: () => import('./components/views/ConversationsView.jsx'),
  PublicProjectAdmin: () => import('./components/project/PublicProjectAdmin.jsx'),
  ShopBookingView: () => import('./components/booking/ShopBookingView.jsx'),
};
const OVERLAYS = {
  LeadPanel: () => import('./components/LeadPanel.jsx'),
  AddLeadModal: () => import('./components/modals/AddLeadModal.jsx'),
  UpgradePlanModal: () => import('./components/modals/UpgradePlanModal.jsx'),
  ForwardModal: () => import('./components/modals/ForwardModal.jsx'),
  RescheduleModal: () => import('./components/modals/RescheduleModal.jsx'),
  SchedModal: () => import('./components/modals/SchedModal.jsx'),
  DealModal: () => import('./components/modals/DealModal.jsx'),
  NoteModal: () => import('./components/modals/NoteModal.jsx'),
  CreateUserModal: () => import('./components/modals/CreateUserModal.jsx'),
  EditAgentModal: () => import('./components/modals/EditAgentModal.jsx'),
  ImportModal: () => import('./components/modals/ImportModal.jsx'),
  DuplicateModal: () => import('./components/modals/DuplicateModal.jsx'),
  TargetModal: () => import('./components/modals/TargetModal.jsx'),
  DeleteUserModal: () => import('./components/modals/DeleteUserModal.jsx'),
  CredsModal: () => import('./components/modals/CredsModal.jsx'),
  FollowUpModal: () => import('./components/modals/FollowUpModal.jsx'),
  LostModal: () => import('./components/modals/LostModal.jsx'),
  PropertyViewModal: () => import('./components/modals/PropertyViewModal.jsx'),
  ProjectConsole: () => import('./components/project/ProjectConsole.jsx'),
  FloorPlanEditor: () => import('./components/project/FloorPlanEditor.jsx'),
  PropertyFormModal: () => import('./components/modals/PropertyFormModal.jsx'),
  AddPropertyWizard: () => import('./components/project/AddPropertyWizard.jsx'),
  EditProjectModal: () => import('./components/project/EditProjectModal.jsx'),
  UnitBookingModal: () => import('./components/modals/UnitBookingModal.jsx'),
  BookingModal: () => import('./components/modals/BookingModal.jsx'),
  TransferLeadModal: () => import('./components/modals/TransferLeadModal.jsx'),
  ChatSettingsModal: () => import('./components/modals/ChatSettingsModal.jsx'),
  LeadChatModal: () => import('./components/chat/LeadChatModal.jsx'),
};

const lazyAll = (loaders) => Object.fromEntries(Object.entries(loaders).map(([k, f]) => [k, lazyChunk(f)]));

const { AgentDash, TeamLeadDash, ManagementDash, MasterDash, LeadsView, CalendarView, TeamView, AccountsView, AiTrainerView, MetaCapiView, RequestsView, ProfileView, PropertiesView, AvailableUnitsView, BookingsView, PipelineView, ClientsView, CustomersView, ReportsView, AnalyticsView, PerfReportsView, FbLeadsView, InventoryView, ConversationsView, PublicProjectAdmin, ShopBookingView } = lazyAll(PAGES);
const OVERLAY_COMPONENTS = Object.entries(lazyAll(OVERLAYS));
const LandingPage = lazyChunk(() => import('./components/LandingPage.jsx'));
const PublicProjectView = lazyChunk(() => import('./components/project/PublicProjectView.jsx'));
const PublicPortfolio = lazyChunk(() => import('./components/project/PublicPortfolio.jsx'));
const SignIn1 = lazyChunk(() => import('./components/ui/modern-stunning-sign-in.jsx').then(m => ({ default: m.SignIn1 })));
const ForgotPassword = lazyChunk(() => import('./components/ForgotPassword.jsx'));
// goey-toast brings framer-motion and sonner.
const ProjectsToaster = lazyChunk(() => import('./components/project/ProjectsToaster.jsx'));

// Modals, the lead panel and the project console. Each has its own Suspense so
// one slow chunk never holds up another, and once mounted they stay mounted
// (closed modals still render their backdrop for the open transition).
function Overlays() {
  const { user, modal, panLead, chatTarget } = useApp();
  const [mounted, setMounted] = useState(false);
  if (!mounted && (modal || panLead || chatTarget)) setMounted(true);
  useEffect(() => {
    if (mounted || !user) return;
    let idleId = 0;
    const t = setTimeout(() => {
      const go = () => {
        Object.values(PAGES).forEach(f => f().catch(() => { /* retried on first show */ }));
        setMounted(true);
      };
      if (typeof requestIdleCallback === 'function') idleId = requestIdleCallback(go, { timeout: 4000 });
      else go();
    }, 1000);
    return () => {
      clearTimeout(t);
      if (idleId && typeof cancelIdleCallback === 'function') cancelIdleCallback(idleId);
    };
  }, [mounted, user]);
  // Every overlay works on a signed-in account (they read user.role, user.id).
  // Once mounted they stay mounted, so on sign-out they must go: a modal left
  // open, or one mid-render, would otherwise crash on the null user.
  if (!mounted || !user) return null;
  return OVERLAY_COMPONENTS.map(([name, C]) => <Suspense key={name} fallback={null}><C /></Suspense>);
}

// ── Loading screen ──────────────────────────────────────────────────────────
function LoadingScreen({ visible }) {
  return (
    <div id="ld" className={visible ? '' : 'out'} style={visible ? {} : { pointerEvents: 'none' }}>
      <LoadingRadar />
    </div>
  );
}

// ── Post-login loader — radar sweep, no text ─────────────────────────────────
function PostLoginLoader() {
  return (
    <div className="pl-overlay">
      <LoadingRadar />
    </div>
  );
}

// ── Login page ─────────────────────────────────────────────────────────────
function LoginPage({ onLogin, onBack, initialError = '' }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState(initialError);
  const [loading, setLoading] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [notice, setNotice] = useState('');

  const doLogin = async () => {
    if (!email || !pw) { setErr('Enter email and password.'); return; }
    setLoading(true);
    setErr('');
    // Supabase Auth checks the password; the CRM account is the row linked to
    // the verified sign-in (auth.js). Nothing is downloaded before this.
    const { user: u, error } = await authSignIn(email, pw);
    setLoading(false);
    if (!u) { setErr(error || 'Incorrect email or password.'); return; }
    onLogin(u);
  };

  const handleKey = (e) => { if (e.key === 'Enter') doLogin(); };

  return (
    <div id="login">
      <svg className="login-bg-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" preserveAspectRatio="none">
        <polyline points="400,0 200,450 0,450" fill="none" stroke="#5EC564" strokeWidth="1.5" opacity="0.6" />
        <polygon points="1440,700 1300,900 1440,900" fill="#142B1B" opacity="0.8" />
      </svg>
      <div className="ln-left">
        <div className="ln-brand">
          <span className="brand-green">WEPRO</span><span className="brand-white">CRM</span>
        </div>
        {onBack && <button className="ln-back" onClick={onBack}><Mi>arrow_back</Mi>Back to home</button>}
        <div className="ln-tagline">
          <div className="ln-tagline-sub">REAL ESTATE</div>
          <div className="ln-tagline-main">SALES ENGINE</div>
        </div>
      </div>
      <div className="ln-right">
        <Suspense fallback={null}>{forgot ? (
          <ForgotPassword
            initialEmail={email}
            onCancel={() => setForgot(false)}
            onDone={(e) => { setForgot(false); setEmail(e); setPw(''); setErr(''); setNotice('Password changed. Sign in with the new one.'); }}
          />
        ) : (
          <SignIn1
            email={email} setEmail={setEmail}
            password={pw} setPassword={setPw}
            error={err} loading={loading} notice={notice}
            onSignIn={doLogin} onKeyDown={handleKey} onBack={onBack}
            onForgot={() => { setErr(''); setNotice(''); setForgot(true); }}
          />
        )}</Suspense>
      </div>
    </div>
  );
}

// Pages that bring their own phone header (Back, title, an action) in place of
// the header bar: both Projects tabs (which also drop the hero and bottom bar)
// and Prospects (which keeps its hero actions and the bottom bar).
const OWN_PHONE_HEADER = new Set(['properties', 'leads', 'metacapi']);

// ── Thin chrome bar ─────────────────────────────────────────────────────────
// `shown`: the sidebar is on screen. `showBtnRef`: the show button, which the
// shell moves focus onto when the sidebar hides with focus inside it.
function PageHeader({ shown, showBtnRef }) {
  const { setSidebarShown, navTrail, view, user } = useApp();
  const phone = useIsPhone();
  // Any page but the account's home: phones (CSS) hide the account, tools and bell.
  const sub = view !== homeView(user);
  // Phones: Projects, Prospects and Meta CAPI carry their own header (.fpv-ph), so this one never mounts there.
  if (phone && OWN_PHONE_HEADER.has(view)) return null;
  // Phones, every other page: the Prospects header, as is (LeadsView): Back,
  // the page name, the hero's action at the end (PageHero portals it
  // into the slot). Same markup and classes, so the same positions.
  if (phone && sub) {
    return (
      <div className="fpv-ph lv-ph">
        <div className="fpv-ph-top">
          <BackButton />
          <h1>{VIEW_TITLES[view] || view}</h1>
          <div className="hd-acts" id="hd-acts" />
        </div>
      </div>
    );
  }
  return (
    <header className={`pg-head${sub ? ' pg-head-sub' : ''}`}>
      {/* Show-sidebar button, same glyph as the sidebar's hide button: always
          there for the 768–1023px drawer, on desktop only while collapsed, and
          hidden on phones, where the bottom bar's More opens the drawer (CSS). */}
      <button ref={showBtnRef} className="ham" onClick={() => setSidebarShown(true)}
        aria-label="Show sidebar" aria-controls="app-sidebar" aria-expanded={shown}
        title={`Show sidebar (${kbd('\\')})`}>
        <SidebarGlyph />
        {/* Phones (CSS): three bars, the top right-aligned, the middle full, the bottom left-aligned */}
        <svg className="ham-bars" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
          <path d="M10 7h10M4 12h16M4 17h10" />
        </svg>
      </button>
      {/* Back (the previous page; none on home), then where this page sits:
          the breadcrumb takes all the room the controls leave. */}
      <BackButton />
      <BellowsCrumb className="hd-crumb" items={navTrail} onNavigate={(item) => item.go()} />
      {/* theme → date filter → notifications → account. Phones (CSS) hide the
          theme button and move the account to the left, after the show button.
          There, search → AI → date filter share one pill (.hd-grp); on wider
          screens the group is display: contents and search/AI are hidden. */}
      <ThemeToggle />
      {/* Phones (CSS): one rounded-square box holding AI, the bell and the
          account face; search and the date filter stay hidden there. Wider
          screens: display: contents, so each keeps its own place. */}
      <div className="hd-grp">
        <HeaderSearch />
        <AiMenu />
        <DateRangePicker />
        <NotifBell />
        <UserMenu />
      </div>
    </header>
  );
}

// ── In-body hero header (title + subtitle + actions) ────────────────────────
function PageHero() {
  const { user, view, agentFilter, teamFilter, openModal, setCreateUserRoles, leadCounts, projTab, setProjTab, planSel, pageRefresh } = useApp();
  const pnav = useProjectNav();
  const phone = useIsPhone();
  const phoneLeads = phone && (view === 'leads' || view === 'metacapi'); // pages with the Prospects header of their own
  // Phone sub-pages: the header bar names the page and holds the actions, so
  // the hero's own title and subtitle give way; the actions render into the
  // header's slot (same elements and handlers, moved).
  const phoneSub = !!user && phone && !phoneLeads && view !== homeView(user);
  // The slot is a sibling rendered before this hero, so it is in the DOM by
  // the time this renders (read, not stored: no effect, no extra render).
  const actsSlot = phoneSub ? document.getElementById('hd-acts') : null;

  // The Customers count is NOT computed here. It has to agree with the table
  // underneath it, and the table's query is built from filters this component
  // cannot see — the Team Lead's agent picker, the admin's user picker, the
  // agent's My Leads / Forwarded tab, status, project, search. LeadsView runs
  // that query, so it publishes both numbers and this only renders them.
  if (!user) return null;
  // Every dashboard now has its own greeting header — skip the generic hero.
  if (view === 'dashboard') return null;
  if (view === 'conversations') return null; // chat ships its own compact bar
  if (view === 'booking') return null; // the header's breadcrumb already names the page
  // Phones: the Projects pages' own header replaces the hero. Prospects keeps
  // its hero actions (Add Customer, Import) under its own header; the title
  // and subtitle give way to that header.
  if (phone && view === 'properties') return null;
  if (user.role === ROLES.MASTER && view === 'companies') return null;
  const db = getDB();

  const agentName = agentFilter ? db.users.find(u => u.id === agentFilter)?.name : '';
  const tlUser = teamFilter ? db.users.find(u => u.role === 'TEAM_LEAD' && u.teamId === teamFilter) : null;
  const drilled = !!(agentFilter || teamFilter);

  // title / subtitle per view. No eyebrow label above the title: the
  // breadcrumb in the header bar already says where the page sits.
  const props = getProperties();
  // units still for sale, counted from the catalog's blocks like the Projects KPIs
  const propAvail = props.reduce((s, p) => s + projectInventory(p).available, 0);
  const teamAgents = db.users.filter(u => u.role === ROLES.AGENT && u.teamId === user.teamId).length;

  // Titles come from VIEW_TITLES, which also labels the Back link to each page.
  const META = {
    dashboard: { sub: '' },
    leads: { sub: leadCounts?.total == null ? 'Counting…' : `${leadCounts.total} leads · ${leadCounts.active ?? '…'} active` },
    calendar: { sub: 'Your scheduled meetings' },
    pipeline: { sub: 'Drag deals across stages' },
    clients: { sub: '360° customer view' },
    customers: { sub: 'Every unit buyer, by project' },
    properties: { sub: `${props.length} project${props.length === 1 ? '' : 's'} · ${propAvail} unit${propAvail === 1 ? '' : 's'} available` },
    reports: { sub: 'Live sales analytics' },
    agentperf: { sub: '' },
    perfreports: { sub: '' },
    fbleads: { sub: 'Lead Ads forms → CRM' },
    bookings: { sub: 'Payments, instalments & dues' },
    team: { sub: `${teamAgents} agents` },
    accounts: { sub: '' },
    requests: { sub: '' },
    inventory: { sub: '' },
    profile: { sub: 'Manage your details & avatar' },
    companies: { sub: 'Company-wise overview' },
    metacapi: { sub: 'Lead events reported to Meta' },
  };
  for (const k in META) META[k].title = VIEW_TITLES[k];
  let { title, sub } = META[view] || { title: VIEW_TITLES[view] || view, sub: '' };
  if (user.role === ROLES.MASTER) ({ title, sub } = META.companies); // master only ever sees the company overview
  if (drilled) {
    title = agentFilter && agentName ? agentName : (tlUser?.name || 'Team') + "'s Team";
    // A drill-down is the case where the count matters most, and it is now the
    // count of exactly what is listed below.
    sub = view === 'leads' && leadCounts?.shown != null ? `${leadCounts.shown} filtered customers` : 'Filtered customers';
  }
  // Projects → Available Units: the floor plan tab of the same page.
  const unitsTab = view === 'properties' && projTab === 'units';
  if (unitsTab) {
    const plans = props.reduce((s, p) => s + (p.floorPlans || []).length, 0);
    title = 'Available Units';
    sub = `${propAvail} unit${propAvail === 1 ? '' : 's'} available · ${plans} floor plan${plans === 1 ? '' : 's'}`;
  }

  // actions
  let actions = [];
  // Customers: re-fetch the list, for every role that can open the view.
  // Meta CAPI: the same button, reloading that page's own data (pageRefresh).
  if (view === 'metacapi' && pageRefresh && !phoneLeads) actions.push(<RefreshButton key="refresh" onClick={pageRefresh.run} busy={pageRefresh.busy} label="Refresh Meta CAPI" />); // phones: in the page's own header
  if (view === 'leads' && canSee(user, 'add_customer') && !phoneLeads) { // phones: in the page's tab row
    actions.push(<button key="add-lead" className="btn btn-p" onClick={() => openModal('add-lead')}><Mi>add</Mi>Add</button>);
    actions.push(<button key="import" className="btn btn-g" onClick={() => openModal('import')}><Mi>upload</Mi>Import</button>);
  }
  // Duplicate checker button removed — dedup runs automatically on load/import.
  // Executives are created by a Team Lead, alongside Agents, so they land
  // in that Team Lead's team (access-admin puts a Team Lead's creations in its team). Management only
  // creates Team Leads, each of which starts a team of its own.
  if (view === 'team' && user.role === ROLES.TL) actions.push(<button key="add-agent" className="btn btn-p" onClick={() => { setCreateUserRoles([ROLES.AGENT]); openModal('create-user'); }}><Mi>person_add</Mi>Add Agent</button>);
  // Projects: two tabs, the list and Available Units. Management's actions sit
  // in one Manage menu: here on the list; on Available Units in its toolbar,
  // where the project and floor in view are known (AvailableUnitsView).
  // Add Property opens an unsaved draft; the project is created only when the
  // catalog's Save product succeeds (see ProjectCatalog / saveNewProject).
  if (view === 'properties') {
    actions.push(
      <div key="tabs" className="hero-tabs" role="tablist" aria-label="Projects view">
        <button type="button" role="tab" aria-selected={!unitsTab} className={unitsTab ? '' : 'on'} onClick={() => setProjTab('list')}><Mi>apartment</Mi>Projects</button>
        <button type="button" role="tab" aria-selected={unitsTab} className={`hero-units${unitsTab ? ' on' : ''}`} onClick={() => setProjTab('units')}><Mi>map</Mi><span className="hero-units-tx">Available </span>Units</button>
      </div>,
    );
  }
  if (view === 'properties' && user.role === ROLES.MGMT && !unitsTab) {
    const target = planProjects().find(p => p.id === planSel.projectId) || planProjects()[0];
    actions.push(
      <Menu key="manage" label="Manage projects" trigger={<button type="button" className="btn btn-p hero-manage"><Mi>tune</Mi>Manage<Mi className="hero-manage-chev">expand_more</Mi></button>}>
        <MenuItem icon="add_business" onSelect={pnav.addProperty}>Add property</MenuItem>
        <MenuItem icon="add_location_alt" disabled={!target} onSelect={() => pnav.addFloorPlan(target.id)} hint={target?.name}>Add floor plan</MenuItem>
      </Menu>,
    );
  }

  // The customers list: the header's breadcrumb already names the page, so the title and its count give way
  // to the buttons. A drill-down (an agent's or a team's customers) keeps its title: it says whose they are.
  // The Users and Analytics pages have no title either: the breadcrumb names them.
  const bareLeads = (view === 'leads' && !drilled) || view === 'accounts' || view === 'agentperf' || view === 'requests';
  return (
    <div className={`hero${view === 'pipeline' ? ' hero-compact' : ''}${phoneLeads || phoneSub || bareLeads ? ' hero-acts-only' : ''}`}>
      {!phoneLeads && !phoneSub && !bareLeads && <div className="hero-main">
        <h1 className="hero-title">{title}</h1>
        {sub && <div className="hero-sub">{sub}</div>}
      </div>}
      {view === 'leads' && !drilled && !phoneLeads && !phoneSub && <div className="hero-lead-tabs" id="hero-tabs" />}
      {actions.length > 0 && (phoneSub ? (actsSlot && createPortal(<>{actions}</>, actsSlot)) : <div className="hero-acts">{actions}</div>)}
    </div>
  );
}

// ── Main page body ──────────────────────────────────────────────────────────
function PageBody() {
  const { user, view, projTab } = useApp();
  if (!user) return null;

  if (user.role === ROLES.MASTER && view !== 'profile') return <MasterDash />; // master sees the company-wise overview
  if (view === 'dashboard') {
    // Executives operate as an Agent (see effectiveRole).
    const er = effectiveRole(user);
    if (er === ROLES.AGENT) return <AgentDash />;
    if (er === ROLES.TL) return <TeamLeadDash />;
    if (er === ROLES.MGMT) return <ManagementDash />;
    return null; // no dashboard resolved
  }
  if (view === 'leads') return <LeadsView />;
  if (view === 'conversations') return <ConversationsView />;
  if (view === 'calendar') return <CalendarView />;
  if (view === 'pipeline') return <PipelineView />;
  if (view === 'clients') return <ClientsView />;
  if (view === 'customers') return <CustomersView />;
  if (view === 'properties') return projTab === 'units' ? <AvailableUnitsView /> : <PropertiesView />;
  if (view === 'booking') return <ShopBookingView />;
  if (view === 'bookings') return <BookingsView />;
  if (view === 'reports') return <ReportsView />;
  if (view === 'agentperf') return <AnalyticsView />;
  if (view === 'perfreports') return <PerfReportsView />;
  if (view === 'fbleads') return <FbLeadsView />;
  if (view === 'team') return <TeamView />;
  if (view === 'accounts') return <AccountsView />;
  if (view === 'aitrainer') return <AiTrainerView />;
  if (view === 'metacapi') return <MetaCapiView />;
  if (view === 'inventory') return <InventoryView />;
  if (view === 'publicproject') return <PublicProjectAdmin />;
  if (view === 'requests') return <RequestsView />;
  if (view === 'profile') return <ProfileView />;
  return null;
}

// ── App shell ───────────────────────────────────────────────────────────────
function AppShell() {
  const { view, projTab, sidebarOpen, sidebarCollapsed, pageId } = useApp();
  const wide = view === 'pipeline' || view === 'conversations'; // kanban + chat need the full canvas
  const fit = view === 'booking' || view === 'requests'; // the floor plan is sized to the screen: the page itself never scrolls
  // Below 1024px the sidebar is a drawer over the page; from 1024px it is docked
  // and may be collapsed. `shown` is "on screen" in whichever layout applies.
  const drawer = useMediaQuery(DRAWER_MQ);
  const shown = drawer ? sidebarOpen : !sidebarCollapsed;
  const drawerOpen = drawer && sidebarOpen; // the page behind goes inert, so Tab stays in the drawer
  const hideBtnRef = useRef(null);
  const showBtnRef = useRef(null);
  const wasShown = useRef(shown);
  // The sidebar control that last took focus (null once focus moves on). A hide
  // can unmount the focused control in its own commit, which drops focus to
  // <body> with no focusout; a remembered control that is no longer connected
  // still counts as focus in the sidebar.
  const lastFocus = useRef(null);

  useEffect(() => {
    const onFocusIn = (e) => { lastFocus.current = document.getElementById('app-sidebar')?.contains(e.target) ? e.target : null; };
    // A pointer press hands focus to the browser: a hide it causes (a backdrop
    // tap, even one that unmounted the focused control first) never brings a
    // ring onto the show button.
    const onPointer = () => { lastFocus.current = null; };
    // A key press is judged from here: a control already gone before it (an
    // earlier unmount that left focus on <body>) is not "in the sidebar".
    const onKey = () => { if (!lastFocus.current?.isConnected) lastFocus.current = null; };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);

  // Keep keyboard focus on something visible as the sidebar comes and goes. An
  // opening drawer takes focus (the page behind is inert); on desktop focus
  // follows only from the show button, which disappears as the sidebar returns.
  // Hiding with focus inside the sidebar (including on a control the hide just
  // unmounted, see lastFocus) hands focus to the header's show button. Focus
  // that is not in the sidebar (or already dropped to <body> by a backdrop tap)
  // is left alone: no stray ring, and Space still scrolls.
  useEffect(() => {
    if (wasShown.current === shown) return;
    wasShown.current = shown;
    const a = document.activeElement;
    // preventScroll: the drawer is still mid-slide (off-canvas) at this point
    if (shown) {
      if (drawer || a === showBtnRef.current) hideBtnRef.current?.focus({ preventScroll: true });
    } else if (document.getElementById('app-sidebar')?.contains(a)
      || (a === document.body && lastFocus.current && !lastFocus.current.isConnected)) {
      // The header's show button (the phone menu tile too) is the drawer's opener everywhere now.
      const back = showBtnRef.current?.getClientRects().length ? showBtnRef.current : null;
      back?.focus({ preventScroll: true });
    }
  }, [shown, drawer]);

  return (
    <div id="app" className={[sidebarCollapsed && 'sb-collapsed', view === 'properties' && 'is-projects', view === 'properties' && projTab === 'units' && 'is-units'].filter(Boolean).join(' ') || undefined}>
      <Sidebar hideBtnRef={hideBtnRef} />
      <div className="page" inert={drawerOpen}>
        <PageHeader shown={shown} showBtnRef={showBtnRef} />
        <main className="pg-body"><div className={`pg-inner${wide ? ' pg-wide' : ''}${fit ? ' pg-fit' : ''}`}><PageHero /><Suspense fallback={null}><PageBody key={pageId} /></Suspense></div></main>
      </div>
      <BottomNav inert={drawerOpen} />
      {/* goey-toast host for every tab but Projects, which renders its own:
          Accounts' toasts and the form discard questions show here. */}
      {view !== 'properties' && <Suspense fallback={null}><ProjectsToaster /></Suspense>}
    </div>
  );
}

// True only when a session id is stored but the cached DB cannot resolve it
// (cleared storage, new device, or a snapshot trimmed by persistLocal's quota
// fallback) — the single boot path that has to wait on the network.
const needsBootFetch = () => hasSessionId() && !getSession();

// ── Root App ─────────────────────────────────────────────────────────────────
export default function App() {
  const { user, setUser, view, setView, replaceView, refreshDB, searchRef, panLead, setPanLead, closeModal, modal, setSearch, notifOpen, setNotifOpen, setWaSettings, chatOk, sidebarOpen, setSidebarOpen, toggleSidebar } = useApp();
  // The loader is only for the one case that genuinely has nothing to render:
  // a stored session id whose user is NOT in the local cache. An anonymous
  // visitor gets Landing/Login and a returning user gets the shell, both on the
  // very first render — no loading state, no cascade, and no network.
  const [loading, setLoading] = useState(needsBootFetch);
  const [loadVisible, setLoadVisible] = useState(needsBootFetch);
  const [showLogin, setShowLogin] = useState(false); // landing → login gate
  // A one-time link signed the account in without a password of its own yet.
  const [needPassword, setNeedPassword] = useState(mustSetPassword);
  const [linkError, setLinkError] = useState('');
  const [waCheckedFor, setWaCheckedFor] = useState(null); // account whose chat allow-list has answered
  const [entering, setEntering] = useState(false);    // brief loader after login
  const initialized = useRef(false);
  // The public routes render unauthenticated, above the login/shell gate below.
  // Bare #/p is the portfolio landing; #/p/<id> is one project's public page.
  // Neither touches the CRM store or session.
  const resolvePub = (hash) => isPortfolioRoute(hash) ? { portfolio: true } : matchPublicRoute(hash);
  const [pub, setPub] = useState(() => resolvePub(window.location.hash));
  useEffect(() => {
    const onHash = () => setPub(resolvePub(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const leavePublic = () => {
    setPub(null);
    if (user) setView(homeView(user)); // useNavHistory rewrites the hash
  };

  // Pull the cloud snapshot, reconcile it against the local cache, and run the
  // one-time migrations. Deliberately NOT on the first-paint path: the shell
  // renders from the localStorage cache and this refreshes it underneath.
  // `who` is the account to load for. The cloud read is scoped to that user's
  // company (sbLoad), so it MUST be known before fetching — passing nothing
  // falls back to the old unfiltered load, which is what MASTER gets.
  const hydrateFromCloud = async (who) => {
    const forUser = who || user || getSession();
    // The cached snapshot now holds one company's rows. Handing it to a
    // different account is a leak, not a head start: mergeDB unions local into
    // remote and mergeCloudFirst keeps local-only users/teams forever, so every
    // row of the previous tenant would survive the next login. clearSession
    // covers a deliberate sign-out; this covers a closed browser or a crash.
    if (forUser && !cacheBelongsTo(forUser.id)) clearLocalDB();
    // Load from Supabase, then MERGE with local so records created locally but
    // not yet synced (e.g. a fresh import) survive the reload instead of being
    // clobbered by the cloud snapshot. Fall back to local/seed if cloud empty.
    syncCompanyDesign(forUser); // the company's chosen design; never blocks the load
    const sbData = await sbLoad(forUser);
    const local = getDB();
    let freshDB;
    if (sbData && sbData.users && sbData.users.length) {
      freshDB = (local && local.users && local.users.length) ? mergeDB(sbData, local) : sbData;
      // MANAGEMENT and MASTER are sent the whole company's accounts, so for them the
      // cloud list is complete: a cached account it no longer lists was deleted
      // elsewhere (Supabase, another admin, another device) and must go, or it sits
      // in Accounts forever. Narrower roles get a partial list, so they keep the merge.
      if (freshDB !== sbData && (forUser?.role === 'MANAGEMENT' || forUser?.role === 'MASTER')) {
        const cloudIds = new Set(sbData.users.map(u => u.id));
        freshDB.users = freshDB.users.filter(u => cloudIds.has(u.id) || u.id === forUser.id);
      }
    } else {
      freshDB = (local.users && local.users.length) ? local : seedDB();
    }
    // sbLoad deliberately OMITS `leads` (see the note there) so mergeDB can tell
    // "the cloud was not asked" from "the cloud says none". On a cold cache the
    // merge is skipped entirely and sbData is used raw — which would leave
    // freshDB.leads undefined and take down everything downstream that iterates
    // it. checkFollowUpReminders did exactly that, and because the whole
    // hydrate is one async function, the throw silently skipped the save: the
    // users and teams it had just fetched never reached the store, which is why
    // the admin account switcher and the Users / Accounts tabs came up empty.
    if (!freshDB.leads) freshDB.leads = local.leads || [];
    if (!freshDB.notifications) freshDB.notifications = {};
    // Seed the WECON project catalog ONCE (never resurrect deleted projects)
    if (!freshDB.properties) freshDB.properties = [];
    if (!freshDB.properties.length && !localStorage.getItem('wecon_props_seeded')) {
      freshDB.properties = SEED_PROPERTIES.map(p => ({ ...p }));
    }
    localStorage.setItem('wecon_props_seeded', '1');
    // Safety net: an empty catalog always gets the 6 demo projects so the view is never blank
    if (!freshDB.properties.length) {
      freshDB.properties = DEMO_PROPERTIES.map(p => ({ ...p, units: p.units.map(u => ({ ...u })) }));
    }
    // Re-purge from the cloud any tombstoned lead that crept back (other tab/device)
    reconcileDeletions(freshDB, sbData && sbData.leads);
    // Drop legacy demo seed accounts so they don't re-sync to the cloud
    purgeDemoSeed(freshDB);
    // Remove duplicate leads (keep newest) so the app stops re-uploading dupes
    dedupeLeads(freshDB);
    // Multi-tenant backfill: ensure companies + companyId on existing data, and a master account.
    // Passing the user keeps it from inventing a 'c1' company or a master account
    // out of a snapshot that only ever contained one company — see migrateTenancy.
    migrateTenancy(freshDB, forUser);
    migrateProjects(freshDB); // backfill storefront fields (variants/media/fastClose)
    // With migration 0067 the server sends follow-up reminders, before the time;
    // the browser only makes its own while the follow-up table is missing.
    hasFollowupTable().then(ok => { if (!ok) checkFollowUpReminders(freshDB, forUser); });
    saveDBDeferred(freshDB); // in-memory now, localStorage write on an idle frame
    expireHolds(); // auto-release expired holds (saves internally if any)
    refreshDB();
  };

  // #ld fades out over `transition: opacity .4s`; unmount once that finishes.
  const revealApp = () => {
    setLoading(false);
    setTimeout(() => setLoadVisible(false), 400);
  };

  const signIn = (u) => {
    setUser(u);
    if (u.role === ROLES.MASTER) setView('companies');
    // Ask for browser push permission on login; the installed app then
    // registers this phone (no-op in a browser tab, or without permission).
    requestNotifyPermission().then(() => syncPush());
  };

  // The app's only browser push: one summary of everything still unread, sent
  // once per page load after the data is in. Individual notifications stay
  // silent — they show up in the bell.
  const summarizeUnread = (who) => {
    const u = who || user || getSession();
    if (!u) return;
    pushUnreadSummary(getUnreadCount(u.id), {
      onClick: () => setNotifOpen(true),
    });
  };

  // Reveal the app as soon as there is something to show. A returning user has
  // a warm cache and goes straight in; a first login on a new browser has no
  // data at all, so the loader stays up for the real fetch rather than for a
  // fixed timer.
  const enterApp = (u) => {
    signIn(u);
    // A cache belonging to somebody else is not a warm cache — it is the
    // previous tenant's data, and rendering from it would flash their rows.
    if (!cacheBelongsTo(u.id)) clearLocalDB();
    refreshDB();
    // "Warm" used to mean "the cache holds more than one user". Under per-account
    // scoping an agent's snapshot holds exactly ONE user — their own — so that
    // test is now always false and every login would sit behind the loader.
    // Leads are the real signal that there is something to render.
    const warm = (getDB().leads || []).length > 0;
    if (warm) {
      hydrateFromCloud(u).finally(() => summarizeUnread(u)); // refresh underneath, nothing blocks
      return;
    }
    setEntering(true);
    hydrateFromCloud(u).finally(() => { setEntering(false); summarizeUnread(u); });
  };

  // Real-time subscription, scoped to the signed-in account's company (MASTER
  // stays unfiltered). Deferred past first paint: it opens a socket across 10
  // tables and would otherwise contend with hydrateFromCloud for the connection
  // while the shell is still painting.
  useEffect(() => {
    if (!user) return;
    let unsub = null;
    let cancelled = false; // the effect can tear down before the idle callback runs
    let refreshFrame = 0;  // one re-render per frame, however many events a burst brings

    const open = () => {
      if (cancelled) return;
      unsub = sbSubscribeAll((table, type, record, oldRecord, errors) => {
        if (import.meta.env.DEV) console.log(`[Realtime] ${type} ${table}`, record || oldRecord);
        // applyRealtimeEvent re-checks the tenant client-side: the server filter
        // covers INSERT/UPDATE only, since DELETE is subscribed unfiltered.
        const changed = applyRealtimeEvent(table, type, record, oldRecord, user, errors);
        if (changed && !refreshFrame) {
          refreshFrame = requestAnimationFrame(() => { refreshFrame = 0; refreshDB(); });
          // No per-notification OS popup: new notifications land in the in-app
          // bell only. The single push is the startup unread summary below.
        }
      }, user);
    };

    if (typeof requestIdleCallback === 'function') requestIdleCallback(open, { timeout: 2000 });
    else setTimeout(open, 0);

    return () => { cancelled = true; cancelAnimationFrame(refreshFrame); if (unsub) unsub(); };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- per account: a fresh user object for the same id must not reconnect the socket

  // Auto-release expired unit holds every minute
  useEffect(() => {
    if (!user?.id) return;
    const t = setInterval(() => { if (expireHolds()) refreshDB(); }, 60000);
    return () => clearInterval(t);
  }, [user?.id, refreshDB]);

  // Keep the user on a view they're allowed to see (e.g. Executives with no
  // dashboard land on their first granted feature instead of a forbidden page).
  // Replaces the history entry, so Back never returns to the forbidden page
  // (a pasted #/view URL, or an entry from before "view as").
  useEffect(() => {
    if (!user || !view) return;
    // Conversations is granted by the chat allow-list, not by NAV_SCOPES, so it
    // has to be exempted from the role-based redirect.
    // A reload or a #/conversations link lands here before the allow-list has
    // loaded, so wait for it before judging.
    if (view === 'conversations' && (chatOk || waCheckedFor !== user.id)) return;
    if (!canSee(user, view)) replaceView(homeView(user));
  }, [user, view, chatOk, waCheckedFor, replaceView]);

  // Chat config drives both sidebar visibility and the relay URL. Load it once
  // per signed-in account; a missing table just leaves chat switched off.
  useEffect(() => {
    if (!user?.id) { setWaSettings(null); return; }
    let alive = true;
    const uid = user.id;
    waLoadSettings()
      .then(s => { if (alive) setWaSettings(s); })
      .catch(() => { if (alive) setWaSettings(null); })
      .finally(() => { if (alive) setWaCheckedFor(uid); });
    return () => { alive = false; };
  }, [user?.id, setWaSettings]);

  useEffect(() => {
    function onKey(e) {
      // Ctrl+\ (⌘\ on a Mac) shows/hides the sidebar. It types nothing, so it
      // is safe to take even while a text field has focus.
      if (user && (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '\\' || e.code === 'Backslash') && !e.repeat && !e.isComposing) {
        e.preventDefault();
        // Not while an overlay is up (modal, lead panel, notifications): the
        // sidebar would open beneath it and pull focus out from under it.
        if (!modal && !panLead && !notifOpen) toggleSidebar();
        return;
      }
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === '/' && !inInput) {
        e.preventDefault();
        searchRef?.current?.focus();
      }
      if (e.key === 'Escape') {
        if (modal) { closeModal(); return; }
        if (panLead) { setPanLead(null); return; }
        if (notifOpen) { setNotifOpen(false); return; } // Back already closes it (useNavHistory); Escape now does too
        if (sidebarOpen) { setSidebarOpen(false); return; } // the ≤1023px drawer
        if (searchRef?.current === document.activeElement) { setSearch(''); searchRef.current.blur(); }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user, modal, panLead, notifOpen, sidebarOpen, searchRef, closeModal, setPanLead, setNotifOpen, setSearch, setSidebarOpen, toggleSidebar]);

  // A tapped push notification (installed app): open its lead, or the bell when
  // it has none. The tap can arrive before sign-in has finished, so it is held
  // in pwa.js and taken here once there is a user.
  useEffect(() => {
    if (!user) return;
    const act = () => {
      const c = takePushClick();
      if (!c) return;
      if (c.id) { markOneRead(c.id, user.id); refreshDB(); }
      if (c.leadId) setPanLead(c.leadId);
      else setNotifOpen(true);
    };
    const off = onPushClick(act);
    const t = setTimeout(act, 0); // one that arrived before this effect
    return () => { off(); clearTimeout(t); };
  }, [user, setPanLead, setNotifOpen, refreshDB]);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    // A one-time recovery or invite link (#access_token=...&type=recovery):
    // it becomes the session, then the account sets its own password.
    if (openedFromAuthLink()) {
      (async () => {
        const r = await consumeAuthRedirect();
        if (r && r.user) { setNeedPassword(true); enterApp(r.user); return; }
        if (r && r.error) { setLinkError(r.error); setShowLogin(true); }
        revealApp();
      })();
      return;
    }

    // No session: Landing/Login are already on screen via the seeded state
    // above. Nothing is fetched until the user submits credentials (auth.js).
    if (!hasSessionId()) return;

    const cached = getSession(); // the signed-in account's cached row, if any
    if (cached) {
      // Warm cache: the shell is already rendering from it (AppProvider seeded
      // `user` from the same read). The token is re-verified first; a session
      // the server no longer honours (expired, revoked, account deactivated)
      // signs out instead of carrying on from the cache.
      requestNotifyPermission().then(() => syncPush());
      (async () => {
        const u = await restoreSession();
        if (u && u.offline) return; // server unreachable: keep the cached shell, the session stays
        if (!u) { clearLocalDB(); setUser(null); return; }
        if (u.id !== cached.id) { clearLocalDB(); setUser(null); return; }
        setUser(u);
        hydrateFromCloud(u).finally(() => summarizeUnread(u));
      })();
      return;
    }

    // Session present but the cache is cold (cleared storage, new device, or
    // a snapshot trimmed by persistLocal's quota fallback): the one path that
    // waits. restoreSession verifies the token and fetches the account's own
    // row, which the company-scoped load needs before it can build its filters.
    // A session the server rejects lands on the login screen.
    (async () => {
      const who = await restoreSession();
      // Offline with a cold cache: nothing to show, but the session is kept for a reload.
      if (!who || who.offline) { revealApp(); return; }
      await hydrateFromCloud(who);
      const u = getSession();
      if (u) signIn(u);
      revealApp();
      if (u) summarizeUnread(u);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- mount only: restores the session once

  // The public pages render on their own, no login, no app shell.
  if (pub) {
    const homeLabel = user ? VIEW_TITLES[homeView(user)] || 'CRM' : '';
    const exit = user ? leavePublic : null;
    if (pub.portfolio) {
      return (
        <Suspense fallback={null}>
          <PublicPortfolio homeLabel={homeLabel} onExit={exit} />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={null}>
        <PublicProjectView projectId={pub.id} homeLabel={homeLabel} onExit={exit} />
      </Suspense>
    );
  }

  return (
    <>
      {loadVisible && <LoadingScreen visible={loading} />}
      {!user && !loading && !showLogin && <Suspense fallback={null}><LandingPage onEnter={() => setShowLogin(true)} /></Suspense>}
      {!user && !loading && showLogin && <LoginPage onLogin={enterApp} onBack={() => setShowLogin(false)} initialError={linkError} />}
      {user && needPassword && (
        <div id="login"><div className="ln-right"><SetPasswordCard email={user.email} onDone={() => setNeedPassword(false)} /></div></div>
      )}
      {user && !needPassword && <AppShell />}
      {entering && <PostLoginLoader />}
      <Overlays />
      <Toast />
      <UpdateBar />
    </>
  );
}
