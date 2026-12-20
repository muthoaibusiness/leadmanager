import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Avatar from './Avatar.jsx';
import { getDB, userForId } from '../lib/db.js';
import { rlabel } from '../lib/helpers.js';
import { peopleIds } from '../lib/leadPeople.js';

// One head; hovering (or focusing) it opens a card with who the person is.
function PersonHead({ u }) {
  const [at, setAt] = useState(null);
  const ref = useRef(null);
  const db = getDB();
  const team = (db.teams || []).find(t => t.id === u.teamId) || (db.teams || []).find(t => t.leadId === u.id);
  const show = () => {
    const r = ref.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom > 230;
    setAt({ left: Math.max(8, Math.min(r.left + r.width / 2 - 145, window.innerWidth - 298)), top: below ? r.bottom + 8 : null, bottom: below ? null : window.innerHeight - r.top + 8 });
  };
  return (
    <span className="kpi-pp" ref={ref} tabIndex={0} onMouseEnter={show} onMouseLeave={() => setAt(null)} onFocus={show} onBlur={() => setAt(null)}>
      <Avatar name={u.name} avatar={u.avatar} className="kpi-av" />
      {at && createPortal(
        <div className="kpi-pcard" role="tooltip" style={{ left: at.left, top: at.top ?? undefined, bottom: at.bottom ?? undefined }}>
          <div className="kpi-pcard-hd">
            <Avatar name={u.name} avatar={u.avatar} className="kpi-av kpi-av-lg" />
            <div><b>{u.name}</b><span>{rlabel(u.role)}</span></div>
          </div>
          <dl>
            {team && <><dt>Team</dt><dd>{team.name}</dd></>}
            {u.phone && <><dt>Phone</dt><dd>{u.phone}</dd></>}
            {u.email && <><dt>Email</dt><dd>{u.email}</dd></>}
            <dt>Status</dt><dd>{u.isActive === false ? 'Inactive' : 'Active'}</dd>
          </dl>
        </div>, document.getElementById('app') || document.body)}
    </span>
  );
}

// The heads of everyone on the lead. Accounts not looked up yet (or deleted) are skipped.
export default function PeopleStack({ lead }) {
  const people = peopleIds(lead).map(userForId).filter(Boolean);
  if (!people.length) return null;
  return <span className="kpi-ppl">{people.map(u => <PersonHead key={u.id} u={u} />)}</span>;
}
