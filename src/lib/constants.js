export const ROLES = {
  AGENT: 'AGENT',          // front-line agent — owns a lead from New to Site Visit Done
  MA: 'MEETING_AGENT',     // nurtures a lead toward a meeting; may self-forward a lead to itself
  TL: 'TEAM_LEAD',
  MGMT: 'MANAGEMENT',
  MASTER: 'MASTER',        // super-admin above Management — oversees all companies
  EXEC: 'EXECUTIVE',       // blank-canvas role — zero default access, admin grants features
};

// Initial Agent was merged into the single AGENT role (migration 0020).
// Meeting Agent was reintroduced as its own role — rows already carrying
// that value now read back as MEETING_AGENT again, not AGENT. Rows written
// before migration 0020 still carry INITIAL_AGENT, so that one stays
// normalized.
export const LEGACY_AGENT_ROLES = ['INITIAL_AGENT'];
export const normRole = (r) => (LEGACY_AGENT_ROLES.includes(r) ? ROLES.AGENT : r);

// Role-scoped navigation and feature grants live in one file shared with the
// Edge Functions, so the server checks the same rule the browser shows.
import { NAV_SCOPES, FEATURE_KEYS, DATA_KEYS, defaultFeatures, hasFeature, canManageUser, assignableRoles } from '../../supabase/functions/_shared/access-rules.js';
export { NAV_SCOPES, FEATURE_KEYS, DATA_KEYS, defaultFeatures, canManageUser, assignableRoles };
// Access check. If an admin has saved a custom `allowedFeatures` list on the user,
// that list fully dictates access (overrides role defaults). Otherwise fall back to
// the strict role-based NAV_SCOPES. Profile is always available (logout/account).
// isActive is not checked here: the session itself ends for an inactive account.
// HIDDEN_VIEWS are switched off for everyone, whatever the role or grant says:
// the page, its menu entries and its URL all go (App.jsx redirects home).
// AI Trainer: turned off 2026-12-08; remove it from this set to bring it back.
export const HIDDEN_VIEWS = new Set(['aitrainer']);
export const canSee = (user, key) => !!user && !HIDDEN_VIEWS.has(key) && hasFeature({ ...user, isActive: true }, key);

// Below this width the sidebar is an overlay drawer; from 1024px it is docked
// (and can be collapsed). Keep in step with the 1023px breakpoints in index.css.
export const DRAWER_MQ = '(max-width: 1023px)';

// Behavioural role — decides which dashboard and which lead-action set a user
// gets. EXECUTIVE is a blank-canvas role with no dashboard/actions of its own, so
// it operates as a front-line Agent. MEETING_AGENT works the same lead-action
// set and dashboard as AGENT too — it stays a distinct literal role (see ROLES,
// and the self-forward check in db.js) only for the one thing that needs to
// tell it apart: forwarding a lead to itself while nurturing it. Neither ever
// resolves to a supervisory role, so niether can gain TL/MGMT-only powers
// (deal-closing, transfer, delete) by accident. Every other role is itself.
export const effectiveRole = (user) => {
  if (!user) return null;
  if (user.role === ROLES.EXEC || user.role === ROLES.MA) return ROLES.AGENT;
  return normRole(user.role);
};

// Marker kept in allowedFeatures (not a nav feature): the account is the
// "Not Interested" handler. It sees only NOT_INTERESTED leads, and every lead that
// turns NOT_INTERESTED in its company is auto-transferred to it.
export const NI_ONLY = 'ni_only';
export const isNiHandler = (user) => !!user && Array.isArray(user.allowedFeatures) && user.allowedFeatures.includes(NI_ONLY);

// FEATURE_KEYS (the grantable features, in display order) is in access-rules.js.
// The checklist's starting state: the saved list, else the role's defaults
// (none for Executive).
export const initialFeatures = (u) => {
  const s = new Set(Array.isArray(u?.allowedFeatures) ? u.allowedFeatures.filter(k => FEATURE_KEYS.includes(k)) : (u?.role === ROLES.EXEC ? [] : defaultFeatures(u?.role)));
  // a list saved before the booking data grants existed: show what the role gives
  DATA_KEYS.forEach(k => { if (u && canSee(u, k)) s.add(k); else s.delete(k); });
  return s;
};
// Booking data: who sees customers and prices, and who changes a unit's status.
export const canCustomers = (user) => canSee(user, 'data_customers');
export const canPrices = (user) => canSee(user, 'data_prices');
// A closed deal's value is for the people who manage the book: an Agent (and an Executive or Meeting Agent,
// who work as one) never sees it, in the lead panel, its timeline or the pipeline.
export const canSeeDealValue = (user) => effectiveRole(user) !== ROLES.AGENT;
// "Deal WON — BDT 59.9L · …" without the amount, for the timeline an Agent reads.
export const maskDealValue = (text) => String(text || '').replace(/ — BDT [\d.,]+ ?(?:Cr|L|K|M)?/g, '');
export const canUnitStatus = (user) => canSee(user, 'data_status');
export const FEATURE_LABELS = {
  dashboard: 'Home', leads: 'Leads', add_customer: 'Add Customer', conversations: 'Chats', meta_chat: 'Meta chats', calendar: 'Calendar', meeting: 'Meeting', pipeline: 'Pipeline', properties: 'Projects', booking: 'Booking',
  reports: 'Reports', agentperf: 'Performance', perfreports: 'Performance Reports', fbleads: 'Facebook Leads', requests: 'Requests', inventory: 'Inventory', finance_approve: 'Manage all budgets', team: 'Team',
  accounts: 'Users & Accounts', relay: 'WhatsApp Relay', aitrainer: 'AI Trainer', metacapi: 'Meta CAPI', publicproject: 'Public Project', self_forward: 'Self-forward leads',
  data_customers: 'Customer data', data_prices: 'Pricing data', data_status: 'Unit status changes',
};
// What a grant does when its label alone doesn't say it.
export const FEATURE_HINTS = {
  meta_chat: 'See and reply to every Meta WhatsApp thread (the official Cloud API number), not only the ones on their own leads. The Dubai and Eyad chats stay limited to their own leads; tick Chats instead for all numbers.',
  finance_approve: 'Manage all budgets: can edit, archive and restore budgets other people created, and add corrections to finance history. Without it, Inventory users change only their own budgets.',
  self_forward: 'Can forward a lead to themselves from the lead panel, without going through a Team Lead or Management. Meeting Agents always have this; grant it to anyone else who should too.',
  publicproject: 'Admin only: manage the public, shareable project page and preview what customers see.',
  data_customers: 'See who bought or holds a unit: customer names, phones, booking and payment dates, and who documents were sent to.',
  data_prices: 'See unit prices, customer offers and deal values. Without it a unit shows its size, not its price.',
  data_status: 'Change a unit’s status directly: unhold, mark sold or landowner. Requesting a hold from Booking does not need it.',
};
// Meeting Agent always has this, role-wise — same reasoning as effectiveRole()
// folding it back to AGENT everywhere else. 'self_forward' in FEATURE_KEYS is
// the grant path for anyone else who should have it too, same as any other
// admin-toggled feature.
export const canSelfForward = (user) =>
  !!user && (user.role === ROLES.MA
    || (Array.isArray(user.allowedFeatures)
      ? user.allowedFeatures.includes('self_forward') || user.allowedFeatures.includes('add_customer')
      : NAV_SCOPES.add_customer.includes(user.role)));

// Properties catalog
export const PROPERTY_TYPES = ['Apartment', 'Duplex', 'Penthouse', 'Plot', 'Commercial', 'Villa'];
// Project type, chosen in the project catalog and stored in the property's
// existing `purpose` column (see projectTypeOf in lib/projects.js).
export const PROJECT_TYPES = ['Residential', 'Commercial'];
export const PROPERTY_STATUS = {
  AVAILABLE: 'Available',
  FEW_LEFT: 'Few Left',
  SOLD_OUT: 'Sold Out',
  UPCOMING: 'Upcoming',
};

export const SRC_LABELS = {
  META_ADS: 'Meta',
  WHATSAPP_ADS: 'WhatsApp',
  LINKEDIN: 'LinkedIn',
  WEBSITE: 'Website',
  HOTLINE: 'Hotline',
  PERSONAL: 'Personal',
  EVENT: 'Event',
  WALKING: 'Walking',
  TEAM_LEAD: 'Team Lead',
};

// Source options shown when adding a lead, by role.
export const SOURCE_OPTIONS_IA = ['EVENT', 'WALKING', 'PERSONAL', 'TEAM_LEAD'];
export const SOURCE_OPTIONS_DEFAULT = ['META_ADS', 'WHATSAPP_ADS', 'LINKEDIN', 'WEBSITE', 'HOTLINE', 'PERSONAL'];

export const STATUS_LABELS = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  INTERESTED: 'Interested',
  MEETING_SET: 'Meeting Set',
  SITE_VISIT_SCHEDULED: 'Visit Scheduled',
  SITE_VISIT_DONE: 'Visit Done',
  // The agent forwarded the lead to a Team Lead with an offer (fwdLead).
  OFFER_SENT: 'Offer Sent',
  NEGOTIATING: 'Negotiating',
  DEAL_CLOSED_WON: 'Deal Won',
  DEAL_CLOSED_LOST: 'Deal Lost',
  NOT_INTERESTED: 'Not Interested',
};

// ── Lead lifecycle ladder ────────────────────────────────────────────────────
// The happy path a lead walks, in order. Everything downstream (funnels,
// "has this lead reached stage X?") derives from this one array so the stage
// vocabulary lives in exactly one place.
export const STATUS_FLOW = [
  'NEW', 'CONTACTED', 'INTERESTED', 'MEETING_SET',
  'SITE_VISIT_SCHEDULED', 'SITE_VISIT_DONE', 'OFFER_SENT', 'NEGOTIATING', 'DEAL_CLOSED_WON',
];

// Statuses that mean a lead reached `from` or went past it. DEAL_CLOSED_LOST is
// appended because a lost deal still walked the ladder to get there — it is not
// on STATUS_FLOW since it's an exit, not a rung.
// NOT_INTERESTED is deliberately absent: it's reachable straight from NEW (an
// agent disqualifies, or logNoAnswer auto-disqualifies after 7 unanswered
// calls), so it proves nothing about how far the lead actually got.
export const reachedFrom = (from) =>
  [...STATUS_FLOW.slice(STATUS_FLOW.indexOf(from)), 'DEAL_CLOSED_LOST'];

export const PAST_CONTACT = reachedFrom('CONTACTED');
export const PAST_QUALIFY = reachedFrom('INTERESTED');
export const REACHED_MEETING = reachedFrom('MEETING_SET');

// Both ways a lead can die. Distinct from the ladder above.
export const CLOSED_LOST = ['DEAL_CLOSED_LOST', 'NOT_INTERESTED'];

export const AVC = ['#2563EB', '#0891B2', '#7C3AED', '#D97706', '#DC2626', '#059669', '#0F172A', '#9333EA'];

export const NOTIF_ICO = {
  ASSIGNED: 'person_add',
  FORWARDED: 'forward_to_inbox',
  VISIT_SCHED: 'calendar_month',
  VISIT_DONE: 'location_on',
  DEAL_WON: 'emoji_events',
  DEAL_LOST: 'thumb_down',
  NEW_USER: 'person',
  HOLD_REQUEST: 'pan_tool',
  HOLD_APPROVED: 'check_circle',
  HOLD_REJECTED: 'cancel',
};

export const NOTIF_CLR = {
  ASSIGNED: '#2563EB',
  FORWARDED: '#2563EB',
  VISIT_SCHED: '#2563EB',
  VISIT_DONE: '#16A34A',
  DEAL_WON: '#16A34A',
  DEAL_LOST: '#DC2626',
  NEW_USER: '#2563EB',
  HOLD_REQUEST: '#F0A92B',
  HOLD_APPROVED: '#16A34A',
  HOLD_REJECTED: '#DC2626',
};

// Offer prices are PER SQUARE FOOT — pipelineValue is totalSft × clientOffer.
// A five-digit ceiling is what keeps a total deal price out of a per-SFT field:
// one lead was forwarded at 27,000,000/sft × 2850 sft and put 7,695 Cr into the
// Team Lead's pipeline on its own. No real rate reaches six digits.
export const OFFER_MAX = 99999;
