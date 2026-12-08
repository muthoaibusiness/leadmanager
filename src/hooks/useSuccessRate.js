import { useMemo } from 'react';
import { ROLES } from '../lib/constants.js';
import { eq } from '../lib/leadQuery.js';
import useLeadCounts from './useLeadCounts.js';

// The status sets successRate() measures each role against. Kept here rather
// than imported from successRate.js because these are now query terms, not
// Array.filter predicates — the numerator and denominator are two counts, so
// the gauge no longer needs a single lead row in memory.
const inList = (col, vals) => `${col}.in.(${vals.join(',')})`;

// Success rate is role-specific — each role is measured on its own objective,
// as a share of every lead they handled.
//   Agent          → deals won (won ÷ total)
//   Team Lead      → closed the deal (won) out of the whole team's leads
//   Management/…   → classic win rate on resolved deals
//
// `involved` (Agent) is the superset that keeps their credit after a hand-off;
// TL and Management measure their own board scope.
function specFor(user) {
  const involved = { user, involved: true };
  const mine = { user, involved: false };
  if (user.role === ROLES.AGENT) {
    return {
      label: 'Deals won',
      num: { ...involved, extra: [eq('status', 'DEAL_CLOSED_WON')] },
      den: involved,
    };
  }
  if (user.role === ROLES.TL) {
    return { label: 'Deals won', num: { ...mine, extra: [eq('status', 'DEAL_CLOSED_WON')] }, den: mine };
  }
  return {
    label: 'Successful deals',
    num: { ...mine, extra: [eq('status', 'DEAL_CLOSED_WON')] },
    den: { ...mine, extra: [inList('status', ['DEAL_CLOSED_WON', 'DEAL_CLOSED_LOST'])] },
  };
}

// The success rate as numbers, for the gauge card and for a dashboard that shows
// it as a plain stat card. `n` / `d` are null until the server has counted them.
export default function useSuccessRate(user) {
  const spec = useMemo(() => specFor(user), [user]);
  const q = useMemo(() => ({ num: spec.num, den: spec.den }), [spec]);
  const c = useLeadCounts(q);
  const n = c.num, d = c.den;
  const pct = d ? Math.round((n || 0) / d * 100) : 0;
  return { pct, n, d, label: spec.label };
}
