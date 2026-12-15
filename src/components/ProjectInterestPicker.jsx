import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Mi from './Mi.jsx';
import { getProperties } from '../lib/db.js';

// Multi-select project-interest field — works like a search box: type to filter the
// project catalog, click a match (or Enter) to add it as a tag. Stored back as a
// comma-joined string in `propertyInterest` so the rest of the app stays unchanged.
// `id` goes on the search input, for a <label htmlFor>.
// Where the list sits for a box at `r`: below it, or above it when the box is near
// the bottom of the screen, at a height that fits the room there.
const placeOf = (r) => {
  const below = window.innerHeight - r.bottom - 16;
  const above = r.top - 16;
  const up = below < 220 && above > below;
  const max = Math.max(140, Math.min(280, up ? above : below));
  return up ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + 6, max } : { left: r.left, width: r.width, top: r.bottom + 6, max };
};

export default function ProjectInterestPicker({ id, value, onChange, placeholder = 'Search projects to add…' }) {
  const tags = (value || '').split(',').map(s => s.trim()).filter(Boolean);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const menuRef = useRef(null);
  // The list is drawn on the page itself (a portal, fixed to the screen), not
  // inside the form: an Add-lead form scrolls and would cut it off at the Save
  // bar. It opens below the box, or above it when the box sits near the bottom
  // of the screen, at a height that fits. Re-measured on open, typing, scroll.
  const [place, setPlace] = useState(null);
  const measure = () => { if (ref.current) setPlace(placeOf(ref.current.getBoundingClientRect())); };
  const projects = getProperties();

  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target) && !menuRef.current?.contains(e.target)) setOpen(false); };
    const re = () => { if (ref.current) setPlace(placeOf(ref.current.getBoundingClientRect())); };
    document.addEventListener('mousedown', h);
    window.addEventListener('scroll', re, true);
    window.addEventListener('resize', re);
    return () => { document.removeEventListener('mousedown', h); window.removeEventListener('scroll', re, true); window.removeEventListener('resize', re); };
  }, [open]);

  const set = (arr) => onChange(arr.join(', '));
  const has = (n) => tags.some(t => t.toLowerCase() === n.trim().toLowerCase());
  const add = (n) => { const v = (n || '').trim(); if (!v || has(v)) { setQ(''); return; } set([...tags, v]); setQ(''); };
  const remove = (t) => set(tags.filter(x => x !== t));

  const ql = q.trim().toLowerCase();
  const matches = projects
    .filter(p => p.name && !has(p.name))
    .filter(p => !ql || (p.name + ' ' + (p.district || '') + ' ' + (p.area || '')).toLowerCase().includes(ql))
    .slice(0, 8);

  return (
    <div className="pip" ref={ref}>
      <div className={`pip-box${open ? ' open' : ''}`} onClick={() => { measure(); setOpen(true); }}>
        {tags.map(t => (
          <span key={t} className="pip-tag">
            {t}
            <button type="button" className="pip-x" onClick={(e) => { e.stopPropagation(); remove(t); }} title="Remove"><Mi>close</Mi></button>
          </span>
        ))}
        <input
          id={id}
          name="project-interest"
          className="pip-input"
          value={q}
          placeholder={tags.length ? 'Add another…' : placeholder}
          onChange={(e) => { setQ(e.target.value); measure(); setOpen(true); }}
          onFocus={() => { measure(); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); if (matches[0]) add(matches[0].name); else if (q.trim()) add(q); }
            else if (e.key === 'Backspace' && !q && tags.length) remove(tags[tags.length - 1]);
          }}
        />
      </div>

      {open && place && (matches.length > 0 || ql) && createPortal(
        <div className="pip-menu pip-fixed" ref={menuRef} style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.max }}>
          {matches.map(p => (
            <button type="button" key={p.id} className="pip-opt" onClick={() => add(p.name)}>
              <Mi>apartment</Mi>
              <span className="pip-opt-tx">
                <span className="pip-opt-n">{p.name}</span>
                {(p.area || p.district) && <span className="pip-opt-sub">{[p.area, p.district].filter(Boolean).join(' · ')}</span>}
              </span>
            </button>
          ))}
          {ql && !matches.some(p => p.name.toLowerCase() === ql) && (
            <button type="button" className="pip-opt pip-opt-add" onClick={() => add(q)}>
              <Mi>add</Mi><span>Add “{q.trim()}”</span>
            </button>
          )}
          {!matches.length && !ql && <div className="pip-empty">Type to search projects</div>}
        </div>,
        document.getElementById('app') || document.body
      )}
    </div>
  );
}
