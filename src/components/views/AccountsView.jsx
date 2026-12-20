import { useState, useMemo, useEffect, useRef } from 'react';
import useNavState from '../../hooks/useNavState.js';
import Mi from '../Mi.jsx';
import Avatar from '../Avatar.jsx';
import BkSelect from '../booking/BkSelect.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { getDB, unassignDeletedUser } from '../../lib/db.js';
import { deleteAccount } from '../../lib/accessAdmin.js';
import { rlabel } from '../../lib/helpers.js';
import { ROLES, canSee } from '../../lib/constants.js';
import { useProjectToast } from '../project/projectToast.js';
import useLeadCounts from '../../hooks/useLeadCounts.js';
import useOpenUserLeads from '../../hooks/useOpenUserLeads.js';
import { eq } from '../../lib/leadQuery.js';
import AccessPanel from '../AccessPanel.jsx';
import DesignPicker from '../DesignPicker.jsx';
import '../booking/ShopBooking.css';
import '../project/AddPropertyWizard.css';
import './AccountsView.css';

// Users & Accounts: one Management page for the whole company roster, in the Booking page's look
// (see the .bk tokens in booking/ShopBooking.css). Every person is a row in one table; View opens
// their card (team stats, team mates). Access is the second tab.

const SIZES = [10, 25, 50];
// Role pill, one colour per role; Management carries the bolt.
const ROLE_TONE = { MANAGEMENT: 'mgmt', TEAM_LEAD: 'tl', AGENT: 'agent', MEETING_AGENT: 'agent', EXECUTIVE: 'exec' };
const RoleBadge = ({ role }) => (
  <span className={`acx-role t-${ROLE_TONE[role] || 'agent'}`}>
    {role === ROLES.MGMT ? <Mi aria-hidden="true">bolt</Mi> : <i aria-hidden="true" />}
    {rlabel(role)}
  </span>
);
// "1 account" / "3 accounts", never "account(s)".
const nAccounts = (n) => `${n} account${n === 1 ? '' : 's'}`;
// Team Lead first, then Agent, Executive, Management, so a team reads top-down when sorted by team.
const ROLE_ORDER = { TEAM_LEAD: 0, AGENT: 1, MEETING_AGENT: 1, EXECUTIVE: 2, MANAGEMENT: 3 };
const toggleIn = (set, id) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n; };

// The roster is ordered by team: teams A–Z, each read top-down by ROLE_ORDER.
const byName = (a, b) => (a.name || '').localeCompare(b.name || '');

export default function AccountsView() {
  const { user, dbVersion, refreshDB, openModal, setCreateUserRoles, modal, panLead, setEditUser, setDeleteUserId } = useApp();
  const db = getDB();
  const openLeads = useOpenUserLeads();
  // company sandbox: a Management admin only ever sees/manages their own company
  // (tolerate missing companyId so unsynced/legacy rows don't disappear)
  const sameCo = (x) => !user.companyId || !x || x === user.companyId;
  const coUsers = db.users.filter(u => sameCo(u.companyId) && u.role !== ROLES.MASTER);
  const teams = (db.teams || []).filter(t => sameCo(t.companyId));
  const teamById = Object.fromEntries(teams.map(t => [t.id, t]));
  const teamByLead = Object.fromEntries(teams.map(t => [t.leadId, t]));
  // A Team Lead heads a team; everyone else is stamped with one.
  const teamOf = (u) => (u.role === ROLES.TL ? teamByLead[u.id] : teamById[u.teamId]) || null;

  const [q, setQ] = useNavState('accounts.q', '');
  const [pt, setPt] = useNavState('accounts.ptab', 'list'); // phones only: the figures or the user list
  const [selected, setSelected] = useState(() => new Set());
  const [page, setPage] = useNavState('accounts.page', 0);
  const [size, setSize] = useNavState('accounts.size', 10);
  const [tab, setTab] = useNavState('accounts.tab', 'users');
  // The View card: an id, so a deleted account simply closes it.
  const [detailId, setDetailId] = useState(null);
  const viewRef = useRef(null);   // the View button that opened the card; focus goes back to it
  const toast = useProjectToast({ always: true });
  const detail = detailId ? coUsers.find(u => u.id === detailId) : null;

  const closeDetail = () => { setDetailId(null); viewRef.current?.focus(); };
  // Esc closes the card, unless a modal opened from it (Edit, Delete) is on top:
  // App's own Esc handler closes that one first.
  useEffect(() => {
    if (!detail) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || modal || panLead) return;
      setDetailId(null);
      viewRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detail, modal, panLead]);

  // ── counts ──
  const counts = useMemo(() => {
    const c = { total: coUsers.length, inactive: 0, [ROLES.TL]: 0, [ROLES.AGENT]: 0, [ROLES.MGMT]: 0 };
    coUsers.forEach(u => { c[u.role] = (c[u.role] || 0) + 1; if (u.isActive === false) c.inactive++; });
    return c;
  }, [dbVersion]); // eslint-disable-line react-hooks/exhaustive-deps -- coUsers is re-derived from db each render; dbVersion tracks it

  // Won / Active per team, shown in a Team Lead's View card. Two count
  // queries per team rather than downloading the company's leads.
  const teamKey = teams.map(t => t.id).join();
  const teamQ = useMemo(() => {
    const spec = {};
    teams.forEach(t => {
      spec['won:' + t.id] = { user, involved: true, extra: [eq('team_id', t.id), eq('status', 'DEAL_CLOSED_WON')] };
    });
    return spec;
  }, [user, teamKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const leadCounts = useLeadCounts(teamQ);
  const num = (k) => (leadCounts[k] == null ? '—' : leadCounts[k]);






  // ── roster ──
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return coUsers
      .filter(u => !term || (u.name || '').toLowerCase().includes(term) || (u.email || '').toLowerCase().includes(term) || (u.phone || '').includes(term))
      .sort((a, b) => {
        const ta = teamOf(a)?.name, tb = teamOf(b)?.name;
        if (ta !== tb) return !ta ? 1 : !tb ? -1 : ta.localeCompare(tb);
        return (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || byName(a, b);
      });
  }, [dbVersion, q]); // eslint-disable-line react-hooks/exhaustive-deps -- coUsers is re-derived from db each render; dbVersion tracks it

  const pages = Math.max(1, Math.ceil(list.length / size));
  const curPage = Math.min(page, pages - 1);
  const pageRows = list.slice(curPage * size, curPage * size + size);
  const from = list.length ? curPage * size + 1 : 0;

  // Selection spans the whole filtered list; your own row is never selectable (you can't remove yourself).
  const selectable = list.filter(u => u.id !== user.id);
  const allOn = selectable.length > 0 && selectable.every(u => selected.has(u.id));
  const toggleAll = () => setSelected(allOn ? new Set() : new Set(selectable.map(u => u.id)));
  const toggleOne = (id) => setSelected(s => toggleIn(s, id));
  const filtered = !!q.trim();
  const clearFilters = () => { setQ(''); setPage(0); };


  // One access-admin call per account; the toast counts what the server
  // actually removed and names the first refusal.
  const removeSelected = async () => {
    const ids = [...selected].filter(id => id !== user.id && coUsers.some(u => u.id === id));
    if (!ids.length) return;
    const names = ids.map(id => coUsers.find(u => u.id === id)?.name).filter(Boolean);
    if (!window.confirm(`Remove ${nAccounts(ids.length)}?\n\n${names.join(', ')}\n\nTheir leads become unassigned; a Team Lead's team is removed too. This cannot be undone.`)) return;
    let done = 0; let firstErr = '';
    for (const id of ids) {
      const r = await deleteAccount(id);
      if (r.ok) { unassignDeletedUser(id, user); done++; } else if (!firstErr) firstErr = r.error;
    }
    setSelected(new Set());
    refreshDB();
    if (done) toast.success(`${nAccounts(done)} removed`, firstErr ? `${nAccounts(ids.length - done)} not removed: ${firstErr}` : 'They can no longer sign in.');
    else toast.error('Nothing removed', firstErr);
  };

  // After every hook, so the hook order never depends on the role.
  // Same rule as the nav entry and the access-admin function (access-rules.js).
  if (!canSee(user, 'accounts')) return null;

  const setF = (fn) => (v) => { fn(v); setPage(0); };

  // The View card: contact details, then what the old team card showed, per role.
  const renderDetail = (u) => {
    const team = teamOf(u);
    const lead = team ? coUsers.find(m => m.id === team.leadId) : null;
    const members = team ? coUsers.filter(m => m.teamId === team.id && m.id !== team.leadId && [ROLES.AGENT, ROLES.EXEC].includes(m.role)) : [];
    const ag = members.filter(m => m.role === ROLES.AGENT);
    const ex = members.filter(m => m.role === ROLES.EXEC);
    const mates = [lead, ...members].filter(m => m && m.id !== u.id);
    const active = u.isActive !== false;
    const self = u.id === user.id;
    return (
      <>
        <div className="acx-dhd">
          <Avatar name={u.name} avatar={u.avatar} className="ui-av acx-av acx-av-lg" />
          <div className="acx-dhd-t">
            <h3 id="acx-dname">{u.name}{self && <span className="acx-tag">you</span>}</h3>
            <RoleBadge role={u.role} />
          </div>
          <button type="button" className="bk-close" onClick={closeDetail} aria-label="Close" autoFocus><Mi>close</Mi></button>
        </div>
        <div className="acx-dbody">
          <div className="acx-dgrid">
            <div className="acx-df"><span className="bk-cap"><Mi>mail</Mi>Email</span>{u.email ? <a href={`mailto:${u.email}`}>{u.email}</a> : '—'}</div>
            <div className="acx-df"><span className="bk-cap"><Mi>call</Mi>Phone</span>{u.phone ? <a href={`tel:${u.phone}`}>{u.phone}</a> : '—'}</div>
            <div className="acx-df"><span className="bk-cap"><Mi>groups</Mi>Team</span>{team ? team.name : '—'}</div>
            <div className="acx-df"><span className="bk-cap"><Mi>{active ? 'check_circle' : 'cancel'}</Mi>Status</span>
              <span className={`bk-pill ${active ? 's-available' : 's-sold'}`}><i className="bk-dot" />{active ? 'Active' : 'Inactive'}</span></div>
          </div>
          {u.role === ROLES.TL && team && (
            <div className="acx-dsec">
              <span className="bk-cap">Team stats</span>
              <div className="acx-dstats">
                <div><b>{ag.length}</b><span>Agents</span></div>
                {ex.length > 0 && <div><b>{ex.length}</b><span>Executive</span></div>}
                <div><b className="acx-won">{num('won:' + team.id)}</b><span>Won</span></div>
              </div>
            </div>
          )}
          <div className="acx-dsec">
            <span className="bk-cap">Team mates</span>
            {mates.length
              ? <div className="acx-mates">{mates.map(m => (
                  <button key={m.id} type="button" className="bk-chip" onClick={() => openLeads(m.id)} title={`Open ${m.name}'s leads`}>
                    <Mi>person</Mi>{m.name}<i>{rlabel(m.role)}</i>
                  </button>
                ))}</div>
              : <span className="acx-muted">{team ? 'No agents yet' : u.role === ROLES.EXEC ? 'Custom-access account · not in a team' : 'Not in a team'}</span>}
          </div>
        </div>
        <div className="acx-dft">
          <button type="button" className="bk-btn" onClick={() => { setEditUser(u); openModal('edit-agent'); }}><Mi>tune</Mi>Edit access</button>
          {!self && <button type="button" className="bk-btn acx-danger" onClick={() => { setDeleteUserId(u.id); openModal('del-user'); }}><Mi>delete</Mi>Delete</button>}
        </div>
      </>
    );
  };

  // Appearance (the company's app design) is for the admins themselves, not for an account that was only granted this page.
  const isAdmin = user.role === ROLES.MGMT || user.role === ROLES.MASTER;
  const TABS = [['users', 'Users', 'group', coUsers.length], ['access', 'Access', 'shield', null], ...(isAdmin ? [['design', 'Appearance', 'tune', null]] : [])];
  const tabBar = (
    <div className="rqx-tabs" role="tablist" aria-label="Users and access">
      {TABS.map(([k, l, ic, n]) => (
        <button key={k} type="button" role="tab" className="bk-chip" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>
          <Mi>{ic}</Mi>{l}{n != null && <i>{n}</i>}
        </button>
      ))}
    </div>
  );
  if (tab === 'access') return <div className="bk acx"><div className="rqx-wrap acx-wrap">{tabBar}<AccessPanel users={coUsers} /></div></div>;
  if (tab === 'design' && isAdmin) return <div className="bk acx"><div className="rqx-wrap acx-wrap">{tabBar}<DesignPicker /></div></div>;

  const kpis = [
    ['group', 'Total accounts', counts.total, counts.inactive ? `${counts.inactive} inactive` : 'all active'],
    ['supervisor_account', 'Team leads', counts[ROLES.TL] || 0, `${teams.length} team${teams.length === 1 ? '' : 's'}`],
    ['support_agent', 'Agents', counts[ROLES.AGENT] || 0, 'front line'],
    ['bolt', 'Management', counts[ROLES.MGMT] || 0, 'full access'],
  ];

  return (
    <div className="bk acx">
      <div className="rqx-wrap acx-wrap">
        {tabBar}
        <div className="anx-ptabs" role="tablist" aria-label="Show">
        <button type="button" role="tab" className="bk-chip" aria-selected={pt === 'stats'} aria-pressed={pt === 'stats'} onClick={() => setPt('stats')}><Mi>monitoring</Mi>Stats</button>
        <button type="button" role="tab" className="bk-chip" aria-selected={pt === 'list'} aria-pressed={pt === 'list'} onClick={() => setPt('list')}><Mi>groups</Mi>Users</button>
      </div>

        <div className={`rqi-kpis acx-kpis${pt === 'list' ? ' anx-pt-hide' : ''}`}>
          {kpis.map(([ic, l, v, s]) => (
            <div key={l} className="rqi-k"><span className="rqi-ki"><Mi>{ic}</Mi></span><span className="bk-cap">{l}</span><b>{v}</b><span className="rqi-ks">{s}</span></div>
          ))}
        </div>

        <div className={`acx-toolbar${pt === 'stats' ? ' anx-pt-hide' : ''}`}>
        <div className="rqx-bar">
          <label className="bk-search rqx-search">
            <Mi>search</Mi>
            <input value={q} onChange={e => setF(setQ)(e.target.value)} placeholder="Search name, email or phone" aria-label="Search users" />
            {q && <button type="button" className="bk-close" aria-label="Clear search" onClick={() => setF(setQ)('')}><Mi>close</Mi></button>}
          </label>
        </div>

        <div className="acx-acts">
          {selected.size > 0 ? (
            <div className="acx-sel">
              <button type="button" className="acx-chk on" onClick={() => setSelected(new Set())} title="Clear selection" aria-label="Clear selection"><Mi>check_box</Mi></button>
              <span>{selected.size} selected</span>
              <button type="button" className="bk-btn acx-danger" onClick={removeSelected}><Mi>delete</Mi>Remove</button>
            </div>
          ) : <span />}
          <div className="acx-acts-r">
            <button type="button" className="bk-btn primary" onClick={() => { setCreateUserRoles([ROLES.TL]); openModal('create-user'); }}><Mi>add</Mi>Add user</button>
          </div>
        </div>
        </div>

        <section className={`rqx-card acx-card${pt === 'stats' ? ' anx-pt-hide' : ''}`} aria-label="Users">
          {pageRows.length === 0 ? (
            <div className="bk-empty bk-empty-lg">
              <Mi>{filtered ? 'search_off' : 'group'}</Mi>
              <b>{filtered ? 'No account matches' : 'No accounts yet'}</b>
              <span>{filtered ? 'Try a different word or clear the filters.' : 'Add a team lead to start.'}</span>
              {filtered && <button type="button" className="bk-btn" onClick={clearFilters}>Clear filters</button>}
            </div>
          ) : (
            <div className="rqx-scroll">
              <table className="rqx-table acx-table">
                <thead>
                  <tr>
                    <th className="acx-c-chk">
                      <button type="button" className={`acx-chk${allOn ? ' on' : ''}`} onClick={toggleAll} role="checkbox" aria-checked={allOn} aria-label="Select all">
                        <Mi>{allOn ? 'check_box' : 'check_box_outline_blank'}</Mi>
                      </button>
                    </th>
                    <th>Name</th><th>Role</th><th>Team</th><th>Email</th><th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map(u => {
                    const team = teamOf(u);
                    const on = selected.has(u.id), self = u.id === user.id;
                    return (
                      <tr key={u.id} className={on ? 'sel' : ''}>
                        <td className="acx-c-chk">
                          {!self && (
                            <button type="button" className={`acx-chk${on ? ' on' : ''}`} onClick={() => toggleOne(u.id)} role="checkbox" aria-checked={on} aria-label={`Select ${u.name}`}>
                              <Mi>{on ? 'check_box' : 'check_box_outline_blank'}</Mi>
                            </button>
                          )}
                        </td>
                        <td>
                          <span className="acx-who">
                            <Avatar name={u.name} avatar={u.avatar} className="ui-av acx-av" />
                            <button type="button" className="acx-name" onClick={() => openLeads(u.id)} title={`Open ${u.name}'s leads`}>{u.name}</button>
                            {self && <span className="acx-tag">you</span>}
                            {u.isActive === false && <span className="acx-tag off">inactive</span>}
                          </span>
                        </td>
                        <td><RoleBadge role={u.role} /></td>
                        <td className="acx-muted">{team ? team.name : '—'}</td>
                        <td>{u.email ? <a className="acx-link" href={`mailto:${u.email}`} title={u.email}>{u.email}</a> : <span className="acx-muted">—</span>}</td>
                        <td className="acx-c-act">
                          <button type="button" className="acx-ib" title="Edit access" aria-label={`Edit ${u.name}`} onClick={() => { setEditUser(u); openModal('edit-agent'); }}><Mi>tune</Mi></button>
                          {!self && <button type="button" className="acx-ib bad" title="Delete" aria-label={`Delete ${u.name}`} onClick={() => { setDeleteUserId(u.id); openModal('del-user'); }}><Mi>delete</Mi></button>}
                          <button type="button" className="acx-ib" title="View" aria-label={`View ${u.name}`} onClick={(e) => { viewRef.current = e.currentTarget; setDetailId(u.id); }}><Mi>visibility</Mi></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="rqx-foot">
            <span className="bk-cap">{list.length ? `${from}–${from + pageRows.length - 1} of ${list.length}` : '0 accounts'}</span>
            <label className="rqx-size bk-cap">Rows
              <BkSelect label="Rows per page" value={size} onChange={v => { setSize(Number(v)); setPage(0); }} options={SIZES.map(n => ({ value: n, label: String(n) }))} />
            </label>
            <div className="rqx-pager" role="group" aria-label="Pages">
              <button type="button" className="bk-zbtn" aria-label="Previous page" disabled={curPage === 0} onClick={() => setPage(curPage - 1)}><Mi>chevron_left</Mi></button>
              <span className="bk-zbtn wide rqx-pg">{curPage + 1} / {pages}</span>
              <button type="button" className="bk-zbtn" aria-label="Next page" disabled={curPage >= pages - 1} onClick={() => setPage(curPage + 1)}><Mi>chevron_right</Mi></button>
            </div>
          </div>
        </section>
      </div>

      {detail && (
        <div className="pw-scrim" onClick={closeDetail}>
          <div className="acx-dcard" role="dialog" aria-modal="true" aria-labelledby="acx-dname" onClick={e => e.stopPropagation()}>
            {renderDetail(detail)}
          </div>
        </div>
      )}
    </div>
  );
}
