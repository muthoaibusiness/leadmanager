import { AVC, STATUS_LABELS, SRC_LABELS } from './constants.js';
import { leadHasOfferAct } from './offerRegistry.js';

export const uid = () => 'x' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
export const now_ = () => new Date().toISOString();

export function dAgo(n, h = 10) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(h, Math.floor(Math.random() * 55));
  return d.toISOString();
}

export function inMonth(day, h = 10) {
  const d = new Date();
  d.setDate(day);
  d.setHours(h, Math.floor(Math.random() * 55));
  return d.toISOString();
}

export function fmtD(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDT(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// Full date + 12-hour time with AM/PM, e.g. "25 Jun 2026, 03:51 PM".
export function fmtDateTimeAP(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' +
    d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export function fmtAgo(iso) {
  if (!iso) return '';
  const m = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (m < 60) return m + 'm ago';
  if (m < 1440) return Math.floor(m / 60) + 'h ago';
  return Math.floor(m / 1440) + 'd ago';
}

// How far a time is from now, either way: "just now", "5m ago", "3h ago",
// "2d ago", "4mo ago", or "in 20m", "in 3h", "in 2d". The lead table shows this
// and keeps the exact date and time for its tooltip.
export function fmtRel(iso, bare = false) {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return '';
  const m = Math.floor(Math.abs(ms) / 60000);
  if (m < 1) return 'just now';
  const span = m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : m < 1440 * 60 ? Math.floor(m / 1440) + 'd' : Math.floor(m / 43200) + 'mo';
  return ms > 0 ? (bare ? span : 'in ' + span) : span + ' ago';
}

// Long form of fmtAgo, for the freshness line under a KPI value: "3 hours ago"
// reads as prose where "3h ago" reads as a log entry. Anything older than a
// month becomes a date, since "47 days ago" stops being useful.
export function fmtAgoLong(iso) {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso);
  if (!Number.isFinite(ms)) return '';
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  const plural = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's') + ' ago';
  if (m < 60) return plural(m, 'minute');
  const h = Math.floor(m / 60);
  if (h < 24) return plural(h, 'hour');
  const d = Math.floor(h / 24);
  if (d <= 30) return plural(d, 'day');
  return fmtD(iso);
}

// A phone number as plain digits for display: no "+", spaces, dashes or
// brackets. Customer numbers are typed in by hand, so the same field holds
// "01678-001279", "+1 (617) 202-8574" and "01815232480". The stored value is
// not changed; this is only how it is shown.
export function phoneDigits(raw) {
  return String(raw ?? '').replace(/\D/g, '');
}

export function fmtBDT(n) {
  if (!n || n === 0) return 'BDT 0';
  if (n >= 10000000) return 'BDT ' + (n / 10000000).toFixed(2) + 'Cr';
  if (n >= 100000) return 'BDT ' + (n / 100000).toFixed(1) + 'L';
  return 'BDT ' + Number(n).toLocaleString('en-IN');
}

export function ini(name) {
  if (!name) return '?';
  const p = name.trim().split(/\s+/);
  return (p.length > 1 ? p[0][0] + p[p.length - 1][0] : name.slice(0, 2)).toUpperCase();
}

export function avc(name) {
  let h = 0;
  for (let i = 0; i < (name || '').length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  return AVC[h % AVC.length];
}

export function esc(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function progColor(pct) {
  if (pct >= 80) return '#34D399';
  if (pct >= 50) return '#F0A92B';
  return '#F87171';
}

export function actIcon(t) {
  const m = {
    CALL: 'call', MISSED_CALL: 'call_missed', SMS: 'sms', WHATSAPP: 'chat_bubble',
    VISIT: 'location_on', NOTE: 'sticky_note_2', STATUS_CHANGE: 'swap_horiz',
    FORWARDED: 'forward_to_inbox', CREATED: 'person_add', DEAL: 'handshake', OFFER: 'price_check',
    FOLLOW_UP: 'alarm', LOST_REASON: 'sentiment_dissatisfied', CART: 'shopping_cart', BOOKING: 'event_seat',
  };
  return m[t] || 'radio_button_checked';
}

export function actClr(t) {
  const m = {
    CALL: '#C8FF00', MISSED_CALL: '#F87171', SMS: '#C8FF00', WHATSAPP: '#C8FF00',
    VISIT: '#34D399', NOTE: '#9CA3AF', STATUS_CHANGE: '#9CA3AF',
    FORWARDED: '#C8FF00', CREATED: '#C8FF00', DEAL: '#34D399', OFFER: '#DDB948',
    FOLLOW_UP: '#F0A92B', LOST_REASON: '#F87171', CART: '#C8FF00', BOOKING: '#2DD4BF',
  };
  return m[t] || '#9CA3AF';
}

export function daysLeftInMonth() {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate() - n.getDate();
}

export function startOfMonth() {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function curMonth() {
  const d = new Date();
  return d.getFullYear() + '-' + (d.getMonth() + 1).toString().padStart(2, '0');
}

// Human label for the global date filter, e.g. "last 7 days" — used as a card
// sub so a filtered number always says what period it covers.
const PERIOD_LABELS = {
  today: 'today', yesterday: 'yesterday', last7: 'last 7 days', last28: 'last 28 days',
  last30: 'last 30 days', thisMonth: 'this month', lastMonth: 'last month', last90: 'last 90 days',
  qtd: 'quarter to date', thisYear: 'this year', lastYear: 'last year', allTime: 'all time', custom: 'selected range',
};
export function periodLabel(dateRange) {
  return PERIOD_LABELS[dateRange?.preset] || (dateRange?.range ? 'selected range' : 'all time');
}

export function rlabel(r) {
  const m = {
    AGENT: 'Agent',
    INITIAL_AGENT: 'Agent',   // pre-merge rows (see LEGACY_AGENT_ROLES)
    MEETING_AGENT: 'Meeting Agent',
    TEAM_LEAD: 'Team Lead',
    MANAGEMENT: 'Management',
    MASTER: 'Master Admin',
    EXECUTIVE: 'Executive',
  };
  return m[r] || r;
}

// Keyboard-shortcut hint in the platform's own notation: kbd('\\') is "⌘\" on
// Apple devices and "Ctrl+\" everywhere else.
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
export const kbd = (key) => (IS_MAC ? '⌘' : 'Ctrl+') + key;

export function slabel(s) { return STATUS_LABELS[s] || s; }
export function sclass(s) { return 's-' + (s || '').toLowerCase(); }

// Display badge for a lead — overlays a "Follow-up" state when one is scheduled
// on an early-stage lead, without touching the real workflow status.
const FU_OVERLAY = ['NEW', 'CONTACTED', 'INTERESTED'];
// Statuses an offer speaks over. Once a price is with the client, "Visit Done"
// describes how the lead GOT here, not what it is waiting on — and a Team Lead
// reading their closing list needs the second thing. NEGOTIATING is absent on
// purpose: it is further along than the offer, so it keeps its own label.
const OFFER_OVERLAY = ['MEETING_SET', 'SITE_VISIT_SCHEDULED', 'SITE_VISIT_DONE'];

// The offer is read from the lead row (leads.offer_sent_at, migration 0012)
// and, for rows written before it, from the lead's OFFER activity via the
// registry. `opts.hasOffer` overrides both, for a list whose rows are known to
// carry one — the Team Lead closing pipeline — including leads whose activity
// window has not been fetched on this screen.
export function leadDisplayStatus(lead, opts = {}) {
  const offer = opts.hasOffer !== undefined
    ? opts.hasOffer
    : (!!lead.offerSentAt || leadHasOfferAct(lead.id));
  if (offer && OFFER_OVERLAY.includes(lead.status)) {
    return { label: 'Offer Sent', cls: 's-offer_sent' };
  }
  if (lead.nextFollowup && FU_OVERLAY.includes(lead.status)) {
    return { label: 'Follow-up', cls: 's-follow_up' };
  }
  return { label: STATUS_LABELS[lead.status] || lead.status, cls: 's-' + (lead.status || '').toLowerCase() };
}
export function srclabel(s) { return SRC_LABELS[s] || s; }
export function srcclass(s) { return 'src-' + (s || '').toLowerCase(); }

export function scoreLead(lead, acts) {
  if (!lead) return 0;
  let score = 0;
  // Status progression (0–45)
  const statusPts = { NEW: 5, CONTACTED: 12, INTERESTED: 22, MEETING_SET: 32, SITE_VISIT_SCHEDULED: 38, SITE_VISIT_DONE: 45, OFFER_SENT: 45, NEGOTIATING: 45 };
  score += statusPts[lead.status] || 0;
  // Budget (0–12)
  if (lead.budget >= 10000000) score += 12;
  else if (lead.budget >= 5000000) score += 8;
  else if (lead.budget >= 1000000) score += 5;
  else if (lead.budget > 0) score += 2;
  // Call activity (awards points for calls, deducts for failed attempts)
  score += Math.min(lead.callCount || 0, 5) * 2;
  score -= Math.min(lead.noAnswerCount || 0, 5) * 2;
  // Visit done (+8)
  if (lead.visitCount > 0) score += 8;
  // Has property interest (+5)
  if (lead.propertyInterest) score += 5;
  // Priority (+6/+3)
  if ((lead.priority || '').toLowerCase().includes('high')) score += 6;
  else if ((lead.priority || '').toLowerCase().includes('med')) score += 3;
  // Follow-up set (+4)
  if (lead.nextFollowup) score += 4;
  // Recent activity within 5 days (+6)
  const lastAct = (acts || []).reduce((latest, a) => !latest || new Date(a.timestamp) > new Date(latest.timestamp) ? a : latest, null);
  if (lastAct && (Date.now() - new Date(lastAct.timestamp)) < 5 * 86400000) score += 6;
  // Has email (+2)
  if (lead.email) score += 2;
  // Lost/not interested = 0
  if (['DEAL_CLOSED_LOST', 'NOT_INTERESTED'].includes(lead.status)) return 0;

  return Math.min(Math.round(score), 99);
}

export function scoreLabel(s) {
  if (s >= 75) return { label: 'Hot', color: '#F87171', bg: 'rgba(248,113,113,.14)' };
  if (s >= 35) return { label: 'Warm', color: '#F0A92B', bg: 'rgba(240,169,43,.14)' };
  return { label: 'Cold', color: '#9CA3AF', bg: 'rgba(255,255,255,.06)' };
}

// OFFER activities store their payload as a JSON blob in `description` (see
// submitOffer in db.js). Timelines render that blob as labelled rows instead of
// raw JSON — returns null for any activity whose description is plain text.
export function parseOfferDesc(description) {
  if (typeof description !== 'string' || description.charAt(0) !== '{') return null;
  let o;
  try { o = JSON.parse(description); } catch { return null; }
  if (!o || typeof o !== 'object') return null;
  const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const rows = [];
  if (num(o.ourOffer) > 0) rows.push({ label: 'Our Offer', value: fmtBDT(o.ourOffer) + '/sft' });
  if (num(o.clientOffer) > 0) rows.push({ label: 'Client Offer', value: fmtBDT(o.clientOffer) + '/sft' });
  if (num(o.totalSft) > 0) rows.push({ label: 'Total SFT', value: Number(o.totalSft).toLocaleString('en-IN') + ' sqft' });
  if (num(o.pipelineValue) > 0) rows.push({ label: 'Pipeline Value', value: fmtBDT(o.pipelineValue), strong: true });
  const notes = typeof o.notes === 'string' ? o.notes.trim() : '';
  if (!rows.length && !notes) return null;
  return { rows, notes };
}
