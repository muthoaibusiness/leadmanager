import { shortCode } from './floorText.js';

// Booking's floor plan draws each unit as a tile at the box's own position and size. On a small
// screen, or for a small shop, a tile is too small to hold its name and its size (the "285 sft"
// is cut off, or only its first digit shows). growTiles() gives such a tile more room by
// stretching it RIGHT and DOWN into free space, and only into free space:
//   - it never overlaps another tile or a mark on the plan (lifts, stairs, ATMs ...), and keeps a
//     small gap from them;
//   - it never leaves the plan;
//   - it is anchored at its own top-left corner, so a tile never moves, it only gets bigger;
//   - it grows by at most 70% in width and 60% in height, so a drawing never looks stretched.
// What the tile can show afterwards is returned as `mode`:
//   'two'  name over size, with "sft"          'one'  name and size on one line, with "sft"
//   'num'  name and the size without "sft"     'min'  name only fits (the size stays hidden)
//
// Units: x, w are fractions of the plan's width; y, h fractions of its height. `pw` is the plan's
// width in px and `aspect` its width / height, which turns fractions into pixels so the text
// (a 9px minimum, else 1.75% of the plan's width, as in ShopBooking.css) can be measured.

const GAP = 3;          // px kept free between tiles
const MAX_W = 1.7;      // the most a tile may grow, as a multiple of its width ...
const MAX_H = 1.6;      // ... and of its height

export function growTiles(shops, { pw, aspect, marks = [] }) {
  const out = new Map();
  if (!(pw > 0) || !(aspect > 0)) return out;
  const ph = pw / aspect;

  const em = Math.max(9, 0.0175 * pw);          // the tile's font size
  const cw = 0.6 * em;                          // a monospace character
  const lh = 1.2 * em;                          // a line
  const padX = 0.012 * pw + 3, padY = 0.006 * pw + 3;

  // every obstacle, in px: [left, top, right, bottom]
  const rect = (s) => [s.x * pw, s.y * ph, (s.x + s.w) * pw, (s.y + s.h) * ph];
  const boxes = new Map(shops.map(s => [s.code, rect(s)]));
  const fixed = marks.filter(m => m.w > 0 && m.h > 0).map(m => [m.x * pw, m.y * ph, (m.x + m.w) * pw, (m.y + m.h) * ph]);

  // smallest tiles first: they are the ones that need the room
  const order = shops.filter(s => !(s.w >= 0.3 && s.shape)).sort((a, b) => a.w * a.h - b.w * b.h);

  for (const s of order) {
    const me = boxes.get(s.code);
    let [l, t, r, b] = me;
    const W0 = r - l, H0 = b - t;
    const code = shortCode(s.code).length;
    const size = s.size > 0 ? String(s.size).length : 0;
    const needW2 = Math.max((size + 4) * cw, code * cw * 1.05) + padX;
    const needH2 = 2 * lh + padY;
    const needW1 = (code + 1 + size + 4) * cw + padX;
    const needH1 = lh + padY;

    // the other tiles and the marks, as obstacles for this tile
    const others = [...fixed];
    boxes.forEach((bx, c) => { if (c !== s.code) others.push(bx); });
    const hits = (a, c) => a[0] < c[2] + GAP && a[2] > c[0] - GAP && a[1] < c[3] + GAP && a[3] > c[1] - GAP;

    if (s.size > 0 && (W0 < needW2 || H0 < needH2)) {
      // to the right: as far as the wish, the cap, the plan's edge and the nearest obstacle allow
      const wantW = Math.min(Math.max(W0, needW2), W0 * MAX_W);
      let right = Math.min(l + wantW, pw - 2);
      for (const o of others) {
        // only what sits in this tile's rows and starts to its right
        if (o[1] < b + GAP && o[3] > t - GAP && o[0] >= r - 0.5) right = Math.min(right, o[0] - GAP);
      }
      r = Math.max(r, right);
      // then down, over the tile's (new) width
      const wantH = Math.min(Math.max(H0, needH2), H0 * MAX_H);
      let bottom = Math.min(t + wantH, ph - 2);
      for (const o of others) {
        if (o[0] < r + GAP && o[2] > l - GAP && o[1] >= b - 0.5) bottom = Math.min(bottom, o[1] - GAP);
      }
      b = Math.max(b, bottom);
      // a belt-and-braces check: growth that ended up touching something is undone
      if (others.some(o => hits([l, t, r, b], o) && !hits(me, o))) { r = me[2]; b = me[3]; }
    }

    const W = r - l, H = b - t;
    let mode = 'min';
    if (W >= needW2 && H >= needH2) mode = 'two';
    else if (W >= needW1 && H >= needH1) mode = 'one';
    else if (W >= size * cw + padX && H >= needH2) mode = 'num';
    else if (W >= size * cw + padX + code * cw && H >= needH1) mode = 'one';
    boxes.set(s.code, [l, t, r, b]);
    out.set(s.code, { x: l / pw, y: t / ph, w: W / pw, h: H / ph, mode, sft: mode === 'two' || (mode === 'one' && W >= needW1) });
  }
  return out;
}
