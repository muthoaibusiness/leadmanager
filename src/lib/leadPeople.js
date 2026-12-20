// Everyone who has worked a lead: earlier owners in hand-off order, the current
// owner last. Ids only, so a list can look them all up in one go (useUsersLite).
export function peopleIds(l) {
  return [...new Set([...(l?.previousAssignees || []), l?.assignedTo].filter(Boolean))];
}
