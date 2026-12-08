import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Avatar from './Avatar.jsx';
import { rlabel } from '../lib/helpers.js';
import { getDB } from '../lib/db.js';
import { sbGetUsersLite, rToU } from '../lib/supabase.js';
import './LeadTable.css'; // .lt-av and the .lt-agent-card popup
import './UserHover.css';

// People not in db.users (it holds only the viewer's team for a Team Lead, only
// themself for an agent), fetched once each and kept for the session.
const fetched = new Map(); // id -> user | null (no such account)
const pending = new Map(); // id -> Promise
function lookUp(id) {
  if (!pending.has(id)) {
    pending.set(id, sbGetUsersLite(`id=eq.${encodeURIComponent(id)}`)
      .then(rows => { fetched.set(id, rows?.[0] ? rToU(rows[0]) : null); })
      .catch(() => { pending.delete(id); })); // offline: try again next time
  }
  return pending.get(id);
}

// A person's photo and name; on hover or focus, a card with who they are (role,
// team, contact, status). Used for a unit's salesperson (booking). With no CRM
// account (`id` unknown or not found), it is the bare name only: no photo, no card.
export default function UserHover({ id, name: fallback = '', role = 'Agent' }) {
  const [at, setAt] = useState(null);
  const [, setLoaded] = useState(0);
  const ref = useRef(null);
  const db = getDB();
  const local = id ? (db.users || []).find(x => x.id === id) : null;
  const u = local || (id ? fetched.get(id) : null) || null;
  useEffect(() => {
    if (!id || local || fetched.has(id)) return;
    let live = true;
    lookUp(id).then(() => { if (live) setLoaded(n => n + 1); });
    return () => { live = false; };
  }, [id, local]);
  const name = u?.name || fallback;
  if (!name) return null;
  if (!u) return <span className="uh-n">{name}</span>;
  const team = (db.teams || []).find(t => t.id === u.teamId) || (db.teams || []).find(t => t.leadId === u.id);
  const show = () => {
    const r = ref.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom > 230;
    setAt({ left: Math.min(r.left, window.innerWidth - 300), top: below ? r.bottom + 6 : null, bottom: below ? null : window.innerHeight - r.top + 6 });
  };
  return (
    <span className="lt-agent uh" title={name} ref={ref} onMouseEnter={show} onMouseLeave={() => setAt(null)} onFocus={show} onBlur={() => setAt(null)} tabIndex={0}>
      {u.avatar && <Avatar name={name} avatar={u.avatar} className="lt-av lt-av-ag" />}
      <span className="uh-n">{name}</span>
      {at && createPortal(
        <div className="lt-agent-card" role="tooltip" style={{ left: at.left, top: at.top ?? undefined, bottom: at.bottom ?? undefined }}>
          <div className="lt-agent-hd">
            <Avatar name={name} avatar={u.avatar} className="lt-av lg" />
            <div><b>{name}</b><span>{rlabel(u.role) || role}</span></div>
          </div>
          <dl>
            {team && <><dt>Team</dt><dd>{team.name}</dd></>}
            {u.phone && <><dt>Phone</dt><dd>{u.phone}</dd></>}
            {u.email && <><dt>Email</dt><dd>{u.email}</dd></>}
            <dt>Status</dt><dd>{u.isActive === false ? 'Inactive' : 'Active'}</dd>
          </dl>
        </div>, document.body)}
    </span>
  );
}
