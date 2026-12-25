/*
  A change of the level that a rule can refuse: { level, reason }. reason is null, or it tells why the editor refuses
  and the level is then the one that came in. change() returns the new level.
*/
export const planChange = (level, reason, change) => ({ level: reason === null ? change() : level, reason });
