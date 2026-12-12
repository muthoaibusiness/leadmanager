import { useState } from 'react';

// State for the unit pop-up shown while the mouse is over a tile (see
// components/booking/UnitTip.jsx, which draws it). It follows the tile, not the
// pointer, so hovering costs two state changes (enter, leave) and never
// re-renders the plan on every mouse move. Touch screens get no hover, only the
// tap that opens the unit's panel.
//
//   const { tip, bind } = useUnitTip();
//   <button {...bind(shop, floorName)}>…</button>
//   <UnitTipView tip={tip} />
const canHover = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover)').matches;

export default function useUnitTip() {
  const [tip, setTip] = useState(null);
  const bind = (shop, floorName = '') => ({
    onMouseEnter: (e) => {
      if (!canHover()) return;
      const el = e.currentTarget;
      setTip({ shop, floorName, rect: el.getBoundingClientRect(), root: el.closest('.bk') || document.body });
    },
    onMouseLeave: () => setTip(null),
    onBlur: () => setTip(null),
  });
  return { tip, bind };
}
