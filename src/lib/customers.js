// Customers (admin page): every unit that has a buyer or a holder, across all
// projects, read from the project catalogue. A unit's customer lives on the unit
// itself (variants[].units[]): clientName/clientPhone and its sales sheet row
// (`sheet`, see projects.js) with the salesperson and the money. The page shows
// the customer, contact, unit, total value and salesperson; the dates and
// payments are kept on the row for the record. No React, no DOM: the phone app
// imports this file too.
import { patchPropertyChecked } from './db.js';
import { sbGetPropertyRow } from './supabase.js';
import { unitSize, toProject } from './projects.js';

// One row per unit with a customer. `projects` are toProject() shapes (projects.js).
export function customerRows(projects) {
  const rows = [];
  for (const p of projects || []) {
    for (const v of p.variants || []) {
      for (const u of v.units || []) {
        const s = u.sheet || {};
        const name = u.clientName || s.name || '';
        if (!name || (u.status !== 'sold' && u.status !== 'hold')) continue;
        rows.push({
          key: `${p.id}:${u.id}`, projectId: p.id, project: p.name || '', variantId: v.id, type: v.name || '',
          unitId: u.id, status: u.status, name,
          phone: u.clientPhone || s.phone || '', phone2: s.phone2 || '',
          size: unitSize(u, v) || 0,
          totalValue: Number(s.totalValue) || 0,
          soldBy: s.soldBy || '', soldById: s.soldById || null,
          sheet: s,
        });
      }
    }
  }
  return rows;
}

// Sorting: the columns the page can sort on, each a value to compare.
const coll = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const SORT_VAL = {
  name: (r) => r.name, project: (r) => r.project, unit: (r) => r.unitId, size: (r) => r.size,
  totalValue: (r) => r.totalValue, soldBy: (r) => r.soldBy, status: (r) => r.status,
};
export const SORT_KEYS = Object.keys(SORT_VAL);
export function sortCustomers(rows, key = 'project', dir = 'asc') {
  const val = SORT_VAL[key] || SORT_VAL.project;
  const sign = dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = val(a), y = val(b);
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : coll.compare(String(x || ''), String(y || ''));
    // ties: project, then unit, so the order is stable page to page
    return sign * c || coll.compare(a.project, b.project) || coll.compare(a.unitId, b.unitId);
  });
}

export function filterCustomers(rows, { projectId = '', status = '', q = '' } = {}) {
  const needle = String(q).trim().toLowerCase();
  return rows.filter(r => (!projectId || r.projectId === projectId) && (!status || r.status === status)
    && (!needle || [r.name, r.phone, r.phone2, r.unitId, r.soldBy, r.project].join(' ').toLowerCase().includes(needle)));
}

// The sales sheet fields an admin enters. Numbers are stored as numbers, dates as
// YYYY-MM-DD; the phone numbers without a leading '+'.
export const SALE_MONEY = ['rate', 'price', 'utility', 'totalValue', 'received', 'dues', 'paidPct', 'dpDues', 'dpCurrent', 'prevInst', 'curInst', 'totalDue'];
const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const phone = (v) => String(v || '').trim().replace(/^\+/, '');

// Record (or correct) a unit's sale: the unit becomes sold to `form.name`, and its
// sales sheet row is merged with what was entered. The project is read fresh from
// the cloud and only its units are written back (a hold or sale placed elsewhere
// meanwhile is kept), and the save only counts once the cloud has it.
// Resolves { ok } or { ok: false, error }.
// `form`: { projectId, unitId, name, phone, phone2, soldBy, soldById, size,
//           bookingDate, paymentDate, ...SALE_MONEY }
export async function saveUnitSale(form, user) {
  if (!form.projectId) return { ok: false, error: 'Pick a project.' };
  if (!form.unitId) return { ok: false, error: 'Pick a unit.' };
  const name = String(form.name || '').trim();
  if (!name) return { ok: false, error: 'Enter the customer name.' };
  const got = await sbGetPropertyRow(form.projectId);
  if (!got.ok) return { ok: false, error: got.error };
  if (!got.row) return { ok: false, error: 'This project no longer exists.' };
  const p = toProject(got.row);
  const vt = p.variants.find(v => (v.units || []).some(u => u.id === form.unitId));
  if (!vt) return { ok: false, error: `Unit ${form.unitId} is no longer in this project.` };
  const size = num(form.size);
  const variants = p.variants.map(v => (v !== vt ? v : {
    ...v,
    units: v.units.map(u => {
      if (u.id !== form.unitId) return u;
      const sheet = { ...(u.sheet || {}) };
      sheet.name = name;
      sheet.phone = phone(form.phone);
      if (form.phone2 || sheet.phone2) sheet.phone2 = phone(form.phone2);
      sheet.soldBy = String(form.soldBy || '').trim();
      sheet.soldById = form.soldById || null;
      if (size > 0) sheet.size = size;
      sheet.bookingDate = form.bookingDate || '';
      sheet.paymentDate = form.paymentDate || '';
      for (const k of SALE_MONEY) sheet[k] = num(form[k]);
      sheet.updatedBy = user?.name || '';
      sheet.updatedAt = new Date().toISOString();
      if (!sheet.source) sheet.source = 'Customers page';
      return {
        ...u, ...(size > 0 ? { size } : {}), ...(num(form.price) > 0 ? { price: num(form.price) } : {}),
        status: 'sold', clientName: name, clientPhone: sheet.phone,
        bookingDate: sheet.bookingDate, paymentDate: sheet.paymentDate, holdUntil: null, sheet,
      };
    }),
  }));
  // The flat `units` mirror (legacy views), as setUnitStatus keeps it.
  const units = (p.units || []).map(u => (u.no === form.unitId ? { ...u, status: 'sold', clientName: name, holdUntil: null } : u));
  return patchPropertyChecked(p.id, { variants, units });
}
