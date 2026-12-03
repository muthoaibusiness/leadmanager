// What an agent can send a client from Conversations › Send: six kinds of project file, picked
// by the project tagged on the lead (lead.propertyInterest). Each project keeps its own files
// under media.send (Projects › Edit project › Send to clients). A kind left empty there falls
// back to the WhatsApp bot's project list (wa_projects: brochure, photos, floor plans, video),
// then to the project's general Photos & files, so the panel works before anyone uploads.
// No React and no DOM at import time: the phone app imports src/lib too.

import { sbGet } from './supabase.js';
import { getProperties } from './db.js';
import { projectKey } from './projects.js';

export const SEND_KINDS = [
  { key: 'brochure', label: 'Brochure', icon: 'menu_book', accept: 'application/pdf,image/png,image/jpeg,image/webp' },
  { key: 'floorplan', label: 'Floor plan', icon: 'grid_view', accept: 'application/pdf,image/png,image/jpeg,image/webp' },
  { key: 'photos', label: 'Photos', icon: 'photo_library', accept: 'image/png,image/jpeg,image/webp' },
  { key: 'video', label: 'Video', icon: 'movie', accept: 'video/mp4' },
  { key: 'payment', label: 'Payment plan', icon: 'payments', accept: 'application/pdf,image/png,image/jpeg,image/webp' },
  { key: 'construction', label: 'Construction update', icon: 'construction', accept: 'application/pdf,image/png,image/jpeg,image/webp,video/mp4' },
];
export const SEND_KEYS = SEND_KINDS.map(k => k.key);

// WhatsApp's own limits: 16 MB for photos and videos, 100 MB for documents.
export const SEND_MAX_MB = { image: 16, video: 16, document: 100 };

const EXT_MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4' };
const extOf = (url) => (/\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(String(url || '')) || [])[1]?.toLowerCase() || '';

// The WhatsApp message type and mime for a file. A link with no extension (a Drive download)
// is taken as a PDF for document kinds and a JPEG for photo kinds.
export function sendTypeOf(item, kind) {
  const mime = item.mime || EXT_MIME[extOf(item.url)] || (kind === 'photos' ? 'image/jpeg' : kind === 'video' ? 'video/mp4' : 'application/pdf');
  const type = mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'document';
  return { type, mime };
}

// One file: { url, name, mime? }. Saved lists are cleaned on read, so a bad row never breaks the panel.
const clean = (list) => (Array.isArray(list) ? list : [])
  .map(x => (typeof x === 'string' ? { url: x } : x))
  .filter(x => x && typeof x.url === 'string' && /^https?:\/\//i.test(x.url.trim()))
  .map(x => ({ url: x.url.trim(), name: String(x.name || x.label || '').trim(), ...(x.mime ? { mime: x.mime } : {}) }));

// The project's own Send files, each kind an array (empty when not set).
export function projectSendFiles(project) {
  const s = project?.media?.send || {};
  return Object.fromEntries(SEND_KEYS.map(k => [k, clean(s[k])]));
}

// The project a lead is tagged with: its propertyInterest names it, matched the way the Leads
// page's project filter matches (projectKey: no "Wecon", no "Mall", case-blind).
export function projectForLead(lead, list = getProperties()) {
  const want = projectKey(lead?.propertyInterest || lead?.dealProjectName || '');
  if (!want) return null;
  return list.find(p => projectKey(p.name) === want)
    || list.find(p => { const k = projectKey(p.name); return k && (want.includes(k) || k.includes(want)); })
    || null;
}

// ── the bot's project list (wa_projects), the fallback source ────────────────
let _waProjects = null;
export async function loadWaProjects() {
  if (_waProjects) return _waProjects;
  try {
    const rows = await sbGet('wa_projects?is_active=eq.true&select=name,keywords,brochure_url,photos,floor_plans,floor_plan_labels,video_url');
    _waProjects = rows || [];
  } catch { _waProjects = []; }
  return _waProjects;
}

const norm = (s) => projectKey(s).replace(/[^a-z0-9 ]/g, '').trim();
export function matchWaProject(project, rows) {
  const name = norm(project?.name);
  if (!name || !rows?.length) return null;
  return rows.find(r => norm(r.name) === name)
    || rows.find(r => (r.keywords || []).length && r.keywords.every(k => name.includes(String(k).toLowerCase())))
    || null;
}

// Everything the Send panel offers for one project: { kind: [{ url, name, mime?, from }] }.
// `from` says where a file came from ('project' | 'bot' | 'media'), shown as a hint only.
export function sendSetFor(project, waRow = null) {
  const own = projectSendFiles(project);
  const tag = (list, from) => list.map(x => ({ ...x, from }));
  const out = Object.fromEntries(SEND_KEYS.map(k => [k, tag(own[k], 'project')]));
  const label = project?.name || 'Project';
  const fill = (k, list, from) => { if (!out[k].length && list.length) out[k] = tag(list, from); };

  if (waRow) {
    fill('brochure', clean(waRow.brochure_url ? [{ url: waRow.brochure_url, name: `${label} brochure.pdf`, mime: 'application/pdf' }] : []), 'bot');
    fill('floorplan', clean((waRow.floor_plans || []).map((u, i) => ({ url: u, name: waRow.floor_plan_labels?.[i] || `Floor plan ${i + 1}` }))), 'bot');
    fill('photos', clean((waRow.photos || []).map((u, i) => ({ url: u, name: `${label} photo ${i + 1}` }))), 'bot');
    fill('video', clean(waRow.video_url ? [{ url: waRow.video_url, name: `${label} video.mp4`, mime: 'video/mp4' }] : []), 'bot');
  }
  const m = project?.media || {};
  const docs = [...clean(m.docs), ...clean(m.links)];
  fill('brochure', docs.filter(d => /brochure/i.test(d.name)), 'media');
  fill('floorplan', docs.filter(d => /floor/i.test(d.name)), 'media');
  fill('photos', clean(m.images), 'media');
  return out;
}
