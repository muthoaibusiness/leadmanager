import { useEffect, useState } from 'react';
import { ensureUsersLite } from '../lib/db.js';

// Looks up the accounts in `ids` that this device does not hold (an Agent's
// snapshot has only their own row) and re-renders once they arrive. Ask once for
// everything on screen, from the list, not once per row.
export default function useUsersLite(ids) {
  const [, bump] = useState(0);
  const key = [...new Set((ids || []).filter(Boolean))].sort().join(',');
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    ensureUsersLite(key.split(',')).then(changed => { if (alive && changed) bump(n => n + 1); });
    return () => { alive = false; };
  }, [key]);
}
