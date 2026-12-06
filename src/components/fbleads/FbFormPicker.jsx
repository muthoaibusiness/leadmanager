import { useEffect, useMemo, useState } from 'react';
import Mi from '../Mi.jsx';
import { SB_URL, SB_KEY, bearer, ensureFreshToken } from '../../lib/supabase.js';

// Add form › Find on Facebook: the Page's Lead Ads forms, read from Meta by the fb-forms
// Edge Function (the Page token stays on the server). Search by name, newest first, Active
// only unless unticked. Picking one fills the form id and, when empty, the name.
const FORMS_URL = `${SB_URL}/functions/v1/fb-forms`;

async function loadPageForms() {
  try {
    await ensureFreshToken();
    const r = await fetch(FORMS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: bearer() }, body: '{}' });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) return { ok: false, error: 'The fb-forms function is not deployed yet.' };
    return j?.ok ? { ok: true, forms: j.forms || [] } : { ok: false, error: j?.error || `HTTP ${r.status}` };
  } catch {
    return { ok: false, error: 'Could not reach the server.' };
  }
}

const fmtDate = (s) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };
const TONE = { ACTIVE: 'ok', ARCHIVED: 'mut', DELETED: 'bad', DRAFT: 'warn' };

export default function FbFormPicker({ connected = [], selected = '', onPick }) {
  const [state, setState] = useState({ loading: true, forms: [], error: '' });
  const [q, setQ] = useState('');
  const [activeOnly, setActiveOnly] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    loadPageForms().then((r) => { if (alive) setState({ loading: false, forms: r.forms || [], error: r.ok ? '' : r.error }); });
    return () => { alive = false; };
  }, [nonce]);

  const have = useMemo(() => new Set(connected.map(String)), [connected]);
  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return state.forms.filter((f) => (!activeOnly || f.status === 'ACTIVE')
      && words.every((w) => f.name.toLowerCase().includes(w) || f.id.includes(w)));
  }, [state.forms, q, activeOnly]);

  const reload = () => { setState((s) => ({ ...s, loading: true, error: '' })); setNonce((n) => n + 1); };

  return (
    <div className="fbl-fld fbp">
      <span>Find on Facebook <small>(the Page's forms, newest first)</small></span>
      <div className="fbp-bar">
        <label className="fbp-q"><Mi>search</Mi>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search form name or id" aria-label="Search Facebook forms" />
        </label>
        <label className="fbp-only"><input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />Active only</label>
        <button type="button" className="fbl-btn ghost" onClick={reload} disabled={state.loading} aria-label="Reload forms from Facebook"><Mi>refresh</Mi></button>
      </div>
      {state.loading ? <div className="fbp-note">Loading forms from Facebook…</div>
        : state.error ? <div className="fbp-note bad">{state.error} You can still paste the form id below.</div>
        : !list.length ? <div className="fbp-note">{state.forms.length ? 'No form matches.' : 'This Page has no Lead Ads forms.'}</div>
        : (
          <ul className="fbp-list">
            {list.slice(0, 50).map((f) => {
              const on = f.id === String(selected);
              const added = have.has(f.id) && !on;
              return (
                <li key={f.id}>
                  <button type="button" className={on ? 'on' : ''} disabled={added} onClick={() => onPick(f)} title={added ? 'Already added' : `Use form ${f.id}`}>
                    <span className="fbp-main"><b>{f.name || `Form ${f.id}`}</b><small>{f.id} · {fmtDate(f.created_time)}{f.leads_count != null ? ` · ${f.leads_count} leads` : ''}</small></span>
                    {added ? <span className="fbl-tag mut">Added</span> : on ? <Mi>check_circle</Mi> : <span className={`fbl-tag ${TONE[f.status] || 'mut'}`}>{f.status.toLowerCase()}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
