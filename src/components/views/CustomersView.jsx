import { useId, useState } from 'react';
import Mi from '../Mi.jsx';
import { useApp } from '../../context/AppContext.jsx';
import useNavState from '../../hooks/useNavState.js';
import usePage from '../../hooks/usePage.js';
import useDiscardGuard from '../../hooks/useDiscardGuard.js';
import Pager from '../booking/Pager.jsx';
import UserHover from '../UserHover.jsx';
import { planProjects } from '../../lib/projects.js';
import { getDB } from '../../lib/db.js';
import { customerRows, filterCustomers, sortCustomers, saveUnitSale, SALE_MONEY } from '../../lib/customers.js';
import './CustomersView.css';

// Customers (Admin › Customers, Management only): every unit's buyer or holder in
// every project, from the units themselves (lib/customers.js). Filter by project and
// status, search, sort by any column, 25 a page. Add customer / a row's Edit record a
// sale on a unit: who bought it, who sold it, and the sale's figures. The table shows
// the total value only; the dates and payments are kept with the sale.

const COLS = [
  ['name', 'Customer'], ['phone', 'Contact', false], ['project', 'Project'], ['unit', 'Unit'],
  ['size', 'Size', true, 'r'], ['totalValue', 'Total value', true, 'r'], ['soldBy', 'Sold by'], ['status', 'Status'],
];
const bdt = (n) => (Number(n) ? `BDT ${Number(n).toLocaleString('en-US')}` : '—');

export default function CustomersView() {
  const { user, dbVersion } = useApp();
  void dbVersion;
  const [q, setQ] = useNavState('customers.q', '');
  const [projectId, setProjectId] = useNavState('customers.project', '');
  const [status, setStatus] = useNavState('customers.status', '');
  const [sort, setSort] = useNavState('customers.sort', { key: 'project', dir: 'asc' });
  const [edit, setEdit] = useState(null); // null | {} (new) | a row

  const projects = planProjects();
  const all = customerRows(projects);
  const rows = sortCustomers(filterCustomers(all, { projectId, status, q }), sort.key, sort.dir);
  const pg = usePage(rows, `${projectId}|${status}|${q}|${sort.key}|${sort.dir}`, 25);
  const total = rows.reduce((s, r) => s + r.totalValue, 0);

  const sortBy = (key) => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'totalValue' || key === 'size' ? 'desc' : 'asc' }));

  return (
    <div className="cu">
      <div className="cu-bar">
        <label className="cu-search">
          <Mi>search</Mi>
          <input className="finp" placeholder="Search name, phone, unit, salesperson…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search customers" />
        </label>
        <select className="finp cu-sel" value={projectId} onChange={e => setProjectId(e.target.value)} aria-label="Project">
          <option value="">All projects</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="finp cu-sel" value={status} onChange={e => setStatus(e.target.value)} aria-label="Status">
          <option value="">Sold and on hold</option>
          <option value="sold">Sold</option>
          <option value="hold">On hold</option>
        </select>
        <button type="button" className="btn btn-p" onClick={() => setEdit({ projectId })}><Mi>person_add</Mi>Add customer</button>
      </div>

      <div className="cu-k">
        <div><span>Customers</span><b>{new Set(rows.map(r => `${r.name}|${r.phone}`)).size}</b></div>
        <div><span>Units</span><b>{rows.length}</b></div>
        <div><span>Total value</span><b>{bdt(total)}</b></div>
      </div>

      {rows.length === 0 ? (
        <p className="cu-none">{all.length ? 'No customer matches these filters.' : 'No customers yet. Add one with Add customer.'}</p>
      ) : (
        <div className="cu-scroll">
          <table className="cu-t">
            <thead><tr>
              {COLS.map(([key, label, sortable = true, cls = '']) => (
                <th key={key} className={cls} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                  {sortable ? (
                    <button type="button" onClick={() => sortBy(key)}>
                      {label}<Mi>{sort.key === key ? (sort.dir === 'asc' ? 'arrow_upward' : 'arrow_downward') : 'unfold_more'}</Mi>
                    </button>
                  ) : label}
                </th>
              ))}
              <th aria-label="Edit" />
            </tr></thead>
            <tbody>
              {pg.rows.map(r => (
                <tr key={r.key}>
                  <td className="cu-name">{r.name}</td>
                  <td className="mono">{r.phone || '—'}{r.phone2 && <><br />{r.phone2}</>}</td>
                  <td>{r.project}</td>
                  <td className="mono">{r.unitId}</td>
                  <td className="mono r">{r.size ? r.size.toLocaleString('en-US') : '—'}</td>
                  <td className="mono r">{bdt(r.totalValue)}</td>
                  <td>{r.soldBy ? <UserHover id={r.soldById} name={r.soldBy} role="Salesperson" /> : <span className="cu-mu">—</span>}</td>
                  <td><span className={`cu-st st-${r.status}`}>{r.status === 'sold' ? 'Sold' : 'On hold'}</span></td>
                  <td className="r"><button type="button" className="cu-ed" onClick={() => setEdit(r)} aria-label={`Edit ${r.name}, ${r.unitId}`}><Mi>edit</Mi></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager pg={pg} />

      {edit && <CustomerForm key={edit.key || 'new'} row={edit} projects={projects} user={user} onClose={() => setEdit(null)} />}
    </div>
  );
}

// The fields of the form, from a row (edit) or empty (add).
const blank = { projectId: '', unitId: '', name: '', phone: '', phone2: '', soldById: '', soldBy: '', size: '', bookingDate: '', paymentDate: '', ...Object.fromEntries(SALE_MONEY.map(k => [k, ''])) };
function fromUnit(projectId, unitId, unit) {
  const s = unit?.sheet || {};
  const val = (v) => (v == null || v === 0 ? '' : String(v));
  return {
    ...blank, projectId, unitId,
    name: unit?.clientName || s.name || '', phone: unit?.clientPhone || s.phone || '', phone2: s.phone2 || '',
    soldById: s.soldById || '', soldBy: s.soldBy || '', size: val(unit?.size || s.size),
    bookingDate: unit?.bookingDate || s.bookingDate || '', paymentDate: unit?.paymentDate || s.paymentDate || '',
    ...Object.fromEntries(SALE_MONEY.map(k => [k, val(s[k])])),
  };
}
const findUnit = (projects, projectId, unitId) => {
  const p = projects.find(x => x.id === projectId);
  for (const v of p?.variants || []) for (const u of v.units || []) if (u.id === unitId) return u;
  return null;
};

// The sale figures, in groups of four (one row each on a computer).
const MONEY_GROUPS = [
  ['Price', ['rate', 'price', 'utility', 'totalValue']],
  ['Payments', ['received', 'paidPct', 'dues', 'totalDue']],
  ['Installments', ['dpDues', 'dpCurrent', 'prevInst', 'curInst']],
];

const MONEY_LABELS = {
  rate: 'Rate / sft', price: 'Price', utility: 'Utility', totalValue: 'Total value', received: 'Received', dues: 'Dues to handover',
  paidPct: 'Paid %', dpDues: 'DP dues (prev.)', dpCurrent: 'DP (current)', prevInst: 'Prev. installment', curInst: 'Current installment', totalDue: 'Total due now',
};

function CustomerForm({ row, projects, user, onClose }) {
  const { refreshDB, showToast } = useApp();
  const uid = useId();
  const editing = !!row.unitId;
  const [f, setF] = useState(() => (editing ? fromUnit(row.projectId, row.unitId, findUnit(projects, row.projectId, row.unitId)) : { ...blank, projectId: row.projectId || '' }));
  const [start] = useState(() => JSON.stringify(f));
  // A salesperson typed by name (not a CRM account)
  const [other, setOther] = useState(() => !!f.soldBy && !f.soldById);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e.target.value }));
  const guard = useDiscardGuard({ isOpen: true, isDirty: () => JSON.stringify(f) !== start, onClose, busy, ask: { title: 'Discard this customer?', description: 'What you entered is not saved.' } });

  const proj = projects.find(p => p.id === f.projectId);
  const units = (proj?.variants || []).flatMap(v => (v.units || []).map(u => ({ id: u.id, status: u.status || 'available', who: u.clientName || u.sheet?.name || '' })));
  const staff = (getDB().users || []).filter(u => u.isActive !== false && u.role !== 'MASTER' && (!user?.companyId || u.companyId === user.companyId))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  // Picking a unit that already has a sale loads it, so it is corrected, not overwritten blind.
  const pickUnit = (e) => {
    const unitId = e.target.value;
    const u = findUnit(projects, f.projectId, unitId);
    if (u && (u.clientName || u.sheet?.name)) {
      const loaded = fromUnit(f.projectId, unitId, u);
      setF(loaded);
      setOther(!!loaded.soldBy && !loaded.soldById);
    } else setF(x => ({ ...x, unitId, size: x.size || (u?.size ? String(u.size) : '') }));
  };
  const pickSeller = (e) => {
    const id = e.target.value;
    if (id === '__other') { setOther(true); setF(x => ({ ...x, soldById: '', soldBy: x.soldById ? '' : x.soldBy })); return; }
    setOther(false);
    const u = staff.find(s => s.id === id);
    setF(x => ({ ...x, soldById: u?.id || '', soldBy: u?.name || '' }));
  };

  const save = async () => {
    setBusy(true); setErr('');
    const res = await saveUnitSale(f, user);
    setBusy(false);
    if (!res.ok) { setErr(res.error || 'Not saved.'); return; }
    refreshDB();
    showToast(`${f.name.trim()} saved on ${f.unitId}`, 'ok');
    onClose();
  };

  return (
    <div className="mov on" {...guard.backdropProps}>
      <div className="modal cu-modal" role="dialog" aria-modal="true" aria-labelledby={`${uid}t`} {...guard.modalProps}>
        <div className="m-hd">
          <div className="m-ttl" id={`${uid}t`}>{editing ? `Edit customer · ${row.unitId}` : 'Add customer'}</div>
          <button type="button" className="m-x" onClick={guard.requestClose} aria-label="Close"><Mi>close</Mi></button>
        </div>
        <div className="m-body cu-form">
          <fieldset className="cu-sec">
            <legend><Mi>apartment</Mi>Unit</legend>
            <div className="cu-g4 cu-unit">
              <div className="fl"><label htmlFor={`${uid}p`}>Project *</label>
                <select id={`${uid}p`} className="finp" value={f.projectId} disabled={editing} onChange={e => setF(x => ({ ...x, projectId: e.target.value, unitId: '' }))}>
                  <option value="">Choose a project</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select></div>
              <div className="fl"><label htmlFor={`${uid}u`}>Unit *</label>
                <select id={`${uid}u`} className="finp" value={f.unitId} disabled={editing || !proj} onChange={pickUnit}>
                  <option value="">{proj ? 'Choose a unit' : 'Choose a project first'}</option>
                  {units.map(u => <option key={u.id} value={u.id}>{u.id}{u.status !== 'available' ? ` · ${u.status === 'sold' ? 'sold' : 'on hold'}${u.who ? ` · ${u.who}` : ''}` : ''}</option>)}
                </select></div>
              <div className="fl"><label htmlFor={`${uid}sz`}>Size (sft)</label><input id={`${uid}sz`} className="finp" type="number" min="0" value={f.size} onChange={set('size')} /></div>
            </div>
          </fieldset>

          <fieldset className="cu-sec">
            <legend><Mi>person</Mi>Customer</legend>
            <div className="cu-g4">
              <div className="fl cu-w2"><label htmlFor={`${uid}n`}>Customer name *</label><input id={`${uid}n`} className="finp" value={f.name} onChange={set('name')} /></div>
              <div className="fl"><label htmlFor={`${uid}ph`}>Phone</label><input id={`${uid}ph`} className="finp" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="01XXXXXXXXX" /></div>
              <div className="fl"><label htmlFor={`${uid}ph2`}>Second phone</label><input id={`${uid}ph2`} className="finp" inputMode="tel" value={f.phone2} onChange={set('phone2')} /></div>
            </div>
          </fieldset>

          <fieldset className="cu-sec">
            <legend><Mi>badge</Mi>Salesperson</legend>
            <div className="cu-g4">
              <div className="fl cu-w2"><label htmlFor={`${uid}sb`}>Sold by</label>
                <select id={`${uid}sb`} className="finp" value={other ? '__other' : (f.soldById || '')} onChange={pickSeller}>
                  <option value="">Not recorded</option>
                  {staff.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  <option value="__other">Someone not in the CRM…</option>
                </select></div>
              {other && (
                <div className="fl cu-w2"><label htmlFor={`${uid}sbn`}>Salesperson name</label><input id={`${uid}sbn`} className="finp" value={f.soldBy} onChange={set('soldBy')} placeholder="e.g. Mr. Zaber" /></div>
              )}
            </div>
          </fieldset>

          <fieldset className="cu-sec">
            <legend><Mi>payments</Mi>Sale figures (BDT) <small>Only the total value is shown in the CRM; the rest is kept on record.</small></legend>
            {MONEY_GROUPS.map(([title, keys]) => (
              <div key={title} className="cu-grp">
                <div className="cu-grp-t">{title}</div>
                <div className="cu-g4">
                  {keys.map(k => (
                    <div className={`fl${k === 'totalValue' ? ' cu-key' : ''}`} key={k}><label htmlFor={`${uid}${k}`}>{MONEY_LABELS[k]}</label>
                      <input id={`${uid}${k}`} className="finp" type="number" min="0" step="any" value={f[k]} onChange={set(k)} /></div>
                  ))}
                </div>
              </div>
            ))}
            <div className="cu-grp">
              <div className="cu-grp-t">Dates</div>
              <div className="cu-g4">
                <div className="fl"><label htmlFor={`${uid}bd`}>Booking date</label><input id={`${uid}bd`} className="finp" type="date" value={f.bookingDate} onChange={set('bookingDate')} /></div>
                <div className="fl"><label htmlFor={`${uid}pd`}>Payment date</label><input id={`${uid}pd`} className="finp" type="date" value={f.paymentDate} onChange={set('paymentDate')} /></div>
              </div>
            </div>
          </fieldset>
          {err && <p className="cu-err" role="alert"><Mi>error</Mi>{err}</p>}
        </div>
        <div className="m-ft">
          <button type="button" className="btn btn-g" onClick={guard.requestClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-p" onClick={save} disabled={busy || !f.projectId || !f.unitId || !f.name.trim()}>{busy ? 'Saving…' : 'Save customer'}</button>
        </div>
      </div>
    </div>
  );
}
