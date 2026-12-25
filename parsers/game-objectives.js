import { assert } from "../utils/assert.js";
import { REASON_UNUSED } from "./game-edit.js";
import {
  LINK_SIZE,
  OBJECTIVES,
  OBJECTIVE_POSITION_OFFSET,
  OBJECTIVE_STATUS_OFFSET,
  OBJECTIVE_TYPE_OFFSET,
} from "./game-layout.js";
import { entityOffset, entityRefAt, isUsed, readLink, readUint16, writeLink } from "./game-links.js";

/*
  The objectives of a level (see doc/input-files.md). What the 60 level files show:
  - The list ends at the first entry with the type 0. The files have 110 objectives, 5 at most in one file.
  - The game reads 8 entries (see game-layout.js). The status is 0 and the entries 5, 6 and 7 are 0 in each file.
  - The types 1, 2 and 3 name a pedestrian, the type 5 a weapon and the types 14 and 15 a vehicle.
    The type 16 has a position in entity units and no link. The types 10 and 11 have no target.
*/
const END_TYPE = 0;
const UINT16_RANGE = 0x10000;

/*
  The types that the code of the game handles, as [name, rule]: the rule tells when the game completes the
  objective (see "How the game decides that a mission ends" in doc/level-file-research.md). The names of the types
  2 and 5 come from the game files, and the others from the code.
*/
const OBJECTIVE_TYPES = Object.freeze({
  1: ["persuade a pedestrian", "Complete when the leader of the target is an agent of the squad. The mission fails if the target is dead."],
  2: ["kill a pedestrian", "Complete when the target is dead."],
  3: ["protect a pedestrian", "Never complete by this type. A script step of type 11 ends the mission. The mission fails if the target is dead."],
  5: ["get a weapon", "Complete when the owner of the weapon is an agent of the squad."],
  10: ["eliminate the police", "Complete when no police officer in the slots 8 and up is alive."],
  11: ["eliminate the agents of the computer players", "Complete when each agent of a computer player is dead or persuaded."],
  14: ["destroy a vehicle", "Complete when the vehicle is destroyed."],
  15: ["use a vehicle", "Complete when the driver of the vehicle is an agent of the squad. The mission fails if the vehicle is destroyed."],
  16: [
    "go to a place",
    "Complete when each living agent of the squad is within 3 tiles of the position. The game checks it only when each earlier objective is complete.",
  ],
});
const RULE_NO_HANDLER = "The game code has no handler for this type, so it never completes.";

const REASON_NOT_AN_OBJECTIVE = "it is not an objective of the level";
const REASON_NO_ENTITY = "the objective has no entity as its target";
const REASON_SAME = "it is the target already";

export const objectiveName = (type) => OBJECTIVE_TYPES[type]?.[0] ?? `type ${type}`;

/*
  When the game completes an objective of the type, as one or two short sentences
*/
export const objectiveRule = (type) => OBJECTIVE_TYPES[type]?.[1] ?? RULE_NO_HANDLER;

const entryOffset = (index) => OBJECTIVES.offset + index * OBJECTIVES.entrySize;

const readType = (bytes, index) => readUint16(bytes, entryOffset(index) + OBJECTIVE_TYPE_OFFSET);

const readStatus = (bytes, index) => {
  const offset = entryOffset(index) + OBJECTIVE_STATUS_OFFSET;

  return readUint16(bytes, offset) + readUint16(bytes, offset + LINK_SIZE) * UINT16_RANGE;
};

const readObjectivePosition = (bytes, index) => {
  const [tileI, tileJ, tileK] = [0, 1, 2].map((axis) =>
    readUint16(bytes, entryOffset(index) + OBJECTIVE_POSITION_OFFSET + axis * LINK_SIZE)
  );

  return tileI === 0 && tileJ === 0 && tileK === 0 ? null : { tileI, tileJ, tileK };
};

const readObjective = (bytes, index) => {
  const type = readType(bytes, index);

  return {
    index,
    status: readStatus(bytes, index),
    type,
    name: objectiveName(type),
    target: entityRefAt(readLink(bytes, entryOffset(index) + OBJECTIVES.linkOffset)),
    position: readObjectivePosition(bytes, index),
  };
};

const countObjectives = (bytes) => {
  const end = Array.from({ length: OBJECTIVES.count }, (_, index) => index).find((index) => readType(bytes, index) === END_TYPE);

  return end ?? OBJECTIVES.count;
};

/*
  The objectives of the level, in order: [{ index, status, type, name, target, position }].
  status is 0, or 1 when the game completed the objective. target is the entity that the link names, as
  { kind, index }, or null. position is { tileI, tileJ, tileK } in entity units, or null when the three numbers are 0.
*/
export const parseObjectives = (bytes) =>
  Array.from({ length: countObjectives(bytes) }, (_, index) => readObjective(bytes, index));

const isSameRef = (a, b) => a.kind === b.kind && a.index === b.index;

const checkNewTarget = (bytes, target, ref) => {
  if (!isUsed(bytes, entityOffset(ref))) {
    return REASON_UNUSED;
  }

  if (ref.kind !== target.kind) {
    return `the target of the objective is a ${target.kind}`;
  }

  return isSameRef(ref, target) ? REASON_SAME : null;
};

/*
  Returns the reason why the entity ref cannot become the target of the objective, or null when it can.
  The new target must be of the kind of the old one: no game file shows what a type does with a different kind.
*/
export const checkRetarget = (bytes, index, ref) => {
  const objective = parseObjectives(bytes)[index];

  if (objective === undefined) {
    return REASON_NOT_AN_OBJECTIVE;
  }

  return objective.target === null ? REASON_NO_ENTITY : checkNewTarget(bytes, objective.target, ref);
};

/*
  Returns new level bytes where the objective names the entity ref: it writes the link only.
  The edit must pass checkRetarget.
*/
export const setObjectiveTarget = (bytes, index, ref) => {
  const reason = checkRetarget(bytes, index, ref);

  assert(reason === null, `Cannot set the target of objective ${index}: ${reason}`);

  const changed = bytes.slice();

  writeLink(changed, entryOffset(index) + OBJECTIVES.linkOffset, entityOffset(ref));

  return changed;
};
