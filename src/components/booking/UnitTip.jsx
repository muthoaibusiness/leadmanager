import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext.jsx';
import { canCustomers, canPrices } from '../../lib/constants.js';
import { shopLabel } from '../../lib/floorText.js';
import { taka } from '../../lib/floorPlan.js';

// The pop-up that shows a unit's details while the mouse is over its tile (the
// floor plan and the building grid). The hover state is in hooks/useUnitTip.js.

const W = 252; // the pop-up's width, px

export function UnitTipView({ tip }) {
  const { user } = useApp();
  if (!tip) return null;
  const { shop: s, floorName, rect, root } = tip;
  const seePrice = canPrices(user), seeCust = canCustomers(user);
  const status = s.look?.label || s.status;
  const facts = [s.type, s.beds ? `${s.beds} bed${s.beds > 1 ? 's' : ''}` : '', s.baths ? `${s.baths} bath${s.baths > 1 ? 's' : ''}` : '', s.category, s.ownership].filter(Boolean);
  const rows = [
    ['Size', s.size ? `${Number(s.size).toLocaleString('en-IN')} sq ft` : ''],
    ['Price', seePrice && s.status === 'available' && s.price ? taka(s.price) : ''],
    ['Rate', seePrice && s.status === 'available' && s.rate > 0 ? `${taka(s.rate)} / sq ft` : ''],
    ['Customer', seeCust && s.status === 'sold' && s.clientName && s.clientName !== 'Hidden' ? s.clientName : ''],
    ['Sold by', s.status === 'sold' ? s.sale?.soldBy || '' : ''],
    ['Held by', s.status === 'hold' ? s.heldByName : ''],
  ].filter(([, v]) => v);

  // Above the tile when there is room, else below it; kept inside the window.
  const left = Math.max(8, Math.min(rect.left + rect.width / 2 - W / 2, window.innerWidth - W - 8));
  const above = rect.top > 190;
  const pos = above ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 };

  return createPortal(
    <div className={`bk-utip s-${s.status}`} role="tooltip" style={{ left, width: W, ...pos }}>
      <div className="bk-utip-h">
        <b>{shopLabel(s.code)}</b>
        <span className={`bk-utip-st s-${s.status}`}>{status}</span>
      </div>
      {floorName && <div className="bk-utip-f">{floorName}</div>}
      {facts.length > 0 && <div className="bk-utip-t">{facts.join(' · ')}</div>}
      {rows.length > 0 && (
        <dl>
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
    </div>,
    root,
  );
}
