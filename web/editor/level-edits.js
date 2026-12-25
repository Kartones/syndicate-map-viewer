import { DIFFICULTY_EDITS } from "./difficulty-edits.js";
import { OBJECTIVES_EDITS } from "./objectives-edits.js";
import { ORDERS_EDITS } from "./orders-edits.js";
import { SCRIPT_EDITS } from "./script-edits.js";
import { SEAT_EDITS } from "./seat-edits.js";

/*
  The edits of the level that the panels and the markers send, as plain data { type, ...args }. Each feature has a
  table of its edits: { verb, plan }, where plan(level, args, context) returns { level, reason, selection }.
  context is { selection, map, animation, tileTypes }.
*/
const LEVEL_EDITS = Object.freeze({ ...SEAT_EDITS, ...ORDERS_EDITS, ...DIFFICULTY_EDITS, ...OBJECTIVES_EDITS, ...SCRIPT_EDITS });
const UNKNOWN_EDIT = Object.freeze({ verb: "do this", reason: "the editor does not know this edit" });

export const listEditTypes = () => Object.keys(LEVEL_EDITS);

/*
  The result of an edit: { level, reason, verb, selection }. reason is null or tells why the editor refuses, and
  the level is then the one that came in. verb names the edit in the notice. selection is the entity to select
  after the edit, or it is not there.
*/
export const planLevelEdit = (level, { type, ...args }, context) => {
  const entry = LEVEL_EDITS[type];

  if (entry === undefined) {
    return { level, ...UNKNOWN_EDIT };
  }

  return { verb: entry.verb, ...entry.plan(level, args, context) };
};
