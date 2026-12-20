import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Mi from './Mi.jsx';
import { COMMON_COUNTRIES, allCountries, countryName, dialCode, phoneCountry, resolvePhone } from '../lib/phone.js';

// One phone row of a form: a country-code picker, then the number. The picker
// follows what is typed (+971…, 971…, 01712…), and its choice is the country
// a number typed without a code is read in first. The line below shows the
// number as it will be saved; a number that is not a known mobile is flagged
// only once the field is left, so it does not flash up mid-typing. The picker
// opens our own list (drawn over the page so a scrolling form cannot cut it off,
// with a search box when the list is long). `children` (the row's remove button)
// sits at the end of the row. `id` goes on the number input, for a <label htmlFor>.
// autoComplete off: these rows hold a customer's or a new user's number, never
// the signed-in user's own, so the browser should not fill them in.
// `countries` (optional) limits the picker to those ISO codes, in that order, with no "All countries" list.
// Where the list sits under the chip at `r`: below it, or above when the chip is near the
// bottom of the screen, at a height that fits the room there.
const placeOf = (r) => {
  const below = window.innerHeight - r.bottom - 12;
  const above = r.top - 12;
  const up = below < 260 && above > below;
  const max = Math.max(150, Math.min(340, up ? above : below));
  const w = Math.max(r.width, 250);
  const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
  return up ? { left, width: w, bottom: window.innerHeight - r.top + 6, max } : { left, width: w, top: r.bottom + 6, max };
};

export default function PhoneField({ id, text, country, onText, onCountry, placeholder, countries, children }) {
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [place, setPlace] = useState(null);
  const chip = useRef(null);
  const menu = useRef(null);
  const shown = phoneCountry(text, country);
  const num = resolvePhone(text, country);
  const sel = countries && !countries.includes(shown.iso) ? country : (shown.iso || country);
  const list = countries ? countries.map(iso => ({ iso, name: countryName(iso), dial: dialCode(iso) })) : allCountries().map(c => ({ iso: c.iso, name: c.name, dial: c.dial }));
  const common = countries ? [] : COMMON_COUNTRIES.map(iso => ({ iso, name: countryName(iso), dial: dialCode(iso) }));
  const searchable = list.length > 12;
  const ql = q.trim().toLowerCase().replace(/^\+/, '');
  const hit = (c) => !ql || c.name.toLowerCase().includes(ql) || c.iso.toLowerCase() === ql || String(c.dial).replace('+', '').startsWith(ql);
  const rows = [...(ql ? [] : common), ...list].filter(hit);

  const show = () => { if (chip.current) setPlace(placeOf(chip.current.getBoundingClientRect())); setQ(''); setOpen(true); };
  const close = () => setOpen(false);
  const pick = (iso) => { onCountry(iso); close(); };

  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (!chip.current?.contains(e.target) && !menu.current?.contains(e.target)) setOpen(false); };
    const re = (e) => { if (menu.current?.contains(e.target)) return; if (chip.current) setPlace(placeOf(chip.current.getBoundingClientRect())); };
    document.addEventListener('mousedown', away);
    window.addEventListener('scroll', re, true);
    window.addEventListener('resize', re);
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('scroll', re, true); window.removeEventListener('resize', re); };
  }, [open]);

  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); chip.current?.querySelector('button')?.focus(); } };

  return (
    <div className="ph">
      <div className="ph-row">
        <div className={`ph-cc${open ? ' open' : ''}`} ref={chip} title={shown.iso ? countryName(shown.iso) : undefined}>
          {shown.iso && <b>{shown.iso}</b>}{shown.dial}
          <Mi className="ph-cc-i" aria-hidden="true">expand_more</Mi>
          <button type="button" className="ph-cc-btn" aria-label="Country code" aria-haspopup="listbox" aria-expanded={open} onClick={() => (open ? close() : show())} onKeyDown={onKey} />
          {open && place && createPortal(
            <div className="ph-menu" ref={menu} role="listbox" aria-label="Country code" onKeyDown={onKey}
              style={{ left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.max }}>
              {searchable && (
                <div className="ph-search"><Mi aria-hidden="true">search</Mi>
                  <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search country or code" aria-label="Search country" />
                </div>
              )}
              <div className="ph-list">
                {rows.map((c, i) => (
                  <button type="button" role="option" aria-selected={c.iso === sel} key={c.iso + ':' + i} className={`ph-opt${c.iso === sel ? ' on' : ''}`} onClick={() => pick(c.iso)}>
                    <b>{c.iso}</b><span className="ph-opt-n">{c.name}</span><span className="ph-opt-d">{c.dial}</span>
                    {c.iso === sel && <Mi aria-hidden="true">check</Mi>}
                  </button>
                ))}
                {!rows.length && <div className="ph-none">No match</div>}
              </div>
            </div>,
            document.getElementById('app') || document.body
          )}
        </div>
        <input id={id} name="phone" autoComplete="off" className="fi" type="tel" inputMode="tel" placeholder={placeholder} value={text} onChange={e => onText(e.target.value)}
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} />
        {children}
      </div>
      {num?.valid && (
        <div className="ph-out"><Mi aria-hidden="true">check_circle</Mi>{num.display} · {num.country ? countryName(num.country) : 'International'}</div>
      )}
      {num && !num.valid && !typing && (
        <div className="ph-out warn"><Mi aria-hidden="true">warning</Mi>{num.display} · not a recognised mobile{num.country ? ` in ${countryName(num.country)}` : ''}, check it</div>
      )}
      {!num && !typing && text.trim() && (
        <div className="ph-out warn"><Mi aria-hidden="true">warning</Mi>Number incomplete, check the digits</div>
      )}
    </div>
  );
}
