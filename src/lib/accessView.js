import { ROLES, FEATURE_KEYS, DATA_KEYS, HIDDEN_VIEWS, FEATURE_LABELS, defaultFeatures, canSee, normRole } from './constants.js';

// How an account reads on the Users & Accounts page. There is no visible role there: everyone
// in a team is an Agent, and what sets people apart is the extra access switched on for them.
// The stored role still decides scope underneath (a Team Lead sees the whole team), so that
// shows as the "Whole team" switch rather than as a title.

// "Agent" for everyone in a team (Team Lead, Meeting Agent and Executive included); "Admin" for Management.
export const typeLabel = (u) => (u && normRole(u.role) === ROLES.MGMT ? 'Admin' : 'Agent');

// What is switched on beyond what the account's own role gives by default, as short labels, "Whole
// team" first. An Executive starts from nothing, so all of its access counts as extra; a Team Lead's
// own defaults (Team, Reports, Performance) are what "Whole team" stands for, so they are not repeated.
export function extraAccess(u) {
  if (!u) return [];
  const role = normRole(u.role);
  if (role === ROLES.MGMT) return [];
  const base = new Set(role === ROLES.EXEC ? [] : defaultFeatures(role));
  const out = role === ROLES.TL ? ['Whole team'] : [];
  FEATURE_KEYS.forEach(k => {
    if (DATA_KEYS.includes(k) || HIDDEN_VIEWS.has(k) || base.has(k) || !canSee(u, k)) return;
    out.push(FEATURE_LABELS[k] || k);
  });
  return out;
}
