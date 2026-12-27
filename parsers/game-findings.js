/*
  A finding of a check of a level: { category, severity, text, ref }. ref is the entity to show for it, as
  { kind, index }, or null. An error is a fault that the editor made. A warning is a fact that can break the level
  in the game. An information is a fact of the game files that is normal there.
*/
export const SEVERITY_ERROR = "error";
export const SEVERITY_WARNING = "warning";
export const SEVERITY_INFO = "info";

export const finding = (category, severity, text, ref = null) => ({ category, severity, text, ref });
