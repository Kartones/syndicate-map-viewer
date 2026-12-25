import { readPosition } from "../../parsers/game-edit.js";
import { HEALTH_RANGES, healthName, readEntityFields, turnsWithPicture } from "../../parsers/game-fields.js";
import { readLevelInfo } from "../../parsers/game-info.js";
import { KIND_PEDESTRIAN, KIND_WEAPON, UNITS_PER_LEVEL, UNITS_PER_TILE } from "../../parsers/game-layout.js";
import { entityOffset } from "../../parsers/game-links.js";
import {
  describeGroup,
  describePedestrianFlags10,
  describePedestrianFlags11,
  describeSubtype,
  describeTargets,
} from "../../parsers/game-names.js";
import { checkRetarget, parseObjectives } from "../../parsers/game-objectives.js";
import { hasPosition, readScript, stepPosition, stepTypeName } from "../../parsers/game-scripts.js";
import {
  checkGiveWeapon,
  checkRemoveWeapon,
  listCarriedWeapons,
  listWeaponSources,
  weaponName,
} from "../../parsers/game-weapons.js";
import { NO_SELECTION_REASON } from "../hints.js";

/*
  What the panels of the page show for the level and the selected entity, as plain data. web/editor/panels-ui.js
  writes it to the page.
*/
const NO_LINKS = "none";
const NO_TARGET = "no target";
const REASON_NO_SOURCE = "the level has no carried weapon to copy";
const LINE_REPEATS = "The script repeats from its first step.";
const LINE_NOT_SOUND = "The chain of steps does not end correctly.";
const LINE_CURRENT_OUTSIDE = "The current step is not in this chain.";

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

const describeTile = ({ tileI, tileJ }) => `tile ${Math.floor(tileI / UNITS_PER_TILE)}, ${Math.floor(tileJ / UNITS_PER_TILE)}`;

const describePlace = (position) => `${describeTile(position)}, level ${Math.floor(position.tileK / UNITS_PER_LEVEL)}`;

const describeLinks = (links) => (links.length === 0 ? NO_LINKS : links.map(({ name, target }) => `${name}: ${target}`).join(", "));

// Only a pedestrian has these fields. The editor shows the flags and does not change them.
const listPedestrianRows = ({ group, flags10, flags11 }) => [
  ["Group", describeGroup(group)],
  ["Flags (byte 10)", describePedestrianFlags10(flags10)],
  ["Flags (byte 11)", describePedestrianFlags11(flags11)],
];

const listRows = (kind, fields) => [
  ["Type", String(fields.type)],
  ["Subtype", describeSubtype(kind, fields.subtype)],
  ...("group" in fields ? listPedestrianRows(fields) : []),
  ["Base animation", String(fields.baseAnim)],
  ["Current animation", String(fields.currentAnim)],
  ["Current frame", String(fields.currentFrame)],
  ["Links", describeLinks(fields.links)],
];

const describeEntity = (level, ref, animation) => {
  const fields = readEntityFields(level, ref);

  return {
    title: `${capitalize(ref.kind)} ${ref.index}`,
    rows: listRows(ref.kind, fields),
    direction: fields.direction,
    health: { label: capitalize(healthName(ref.kind)), value: fields.health, ...HEALTH_RANGES[ref.kind] },
    turnsPicture: turnsWithPicture(level, ref, animation),
  };
};

const describeCarriedWeapon = (level, { index, name, ammunition }) => ({
  index,
  text: `Weapon ${index}: ${name}, ammunition ${ammunition}`,
  removeReason: checkRemoveWeapon(level, { kind: KIND_WEAPON, index }),
});

// The reasons that do not depend on the subtype come first in checkGiveWeapon, so the first subtype shows them
const checkGive = (level, ref, sources) =>
  sources.length === 0 ? REASON_NO_SOURCE : checkGiveWeapon(level, ref, sources[0].subtype);

const describeWeapons = (level, ref) => {
  const sources = listWeaponSources(level);

  return {
    items: listCarriedWeapons(level, ref).map((weapon) => describeCarriedWeapon(level, weapon)),
    sources: sources.map(({ subtype, name }) => ({ subtype, text: `${name} (subtype ${subtype})` })),
    giveReason: checkGive(level, ref, sources),
  };
};

const describeStep = (step, order, current) => {
  const place = hasPosition(step) ? `, x ${step.x}, z ${step.z}, level ${step.level}` : "";

  return {
    text: `${order + 1}. entry ${step.index}: type ${step.type}, ${stepTypeName(step)}${place}`,
    isCurrent: step.index === current,
  };
};

// The first point and the place of the pedestrian, so that a pedestrian that moved away from its script is easy to see
const listScriptLines = (level, ref, { start, current, isSound, steps }) => {
  const firstPoint = steps.find(hasPosition);

  return [
    `Start: entry ${start}. Current: entry ${current}.`,
    LINE_REPEATS,
    ...(firstPoint === undefined ? [] : [`First point: ${describePlace(stepPosition(firstPoint))}.`]),
    `Pedestrian: ${describePlace(readPosition(level, entityOffset(ref)))}.`,
    ...(isSound ? [] : [LINE_NOT_SOUND]),
    ...(steps.some((step) => step.index === current) ? [] : [LINE_CURRENT_OUTSIDE]),
  ];
};

const describeScript = (level, ref) => {
  const script = readScript(level, ref);

  if (script === null) {
    return null;
  }

  return {
    lines: listScriptLines(level, ref, script),
    steps: script.steps.map((step, order) => describeStep(step, order, script.current)),
  };
};

const describeTarget = ({ target, position }) => {
  if (target !== null) {
    return `${target.kind} ${target.index}`;
  }

  return position === null ? NO_TARGET : `position ${position.tileI}, ${position.tileJ}, ${position.tileK} (${describeTile(position)})`;
};

const describeObjective = (level, selection, objective) => ({
  index: objective.index,
  text: `${objective.index + 1}. type ${objective.type}, ${objective.name}`,
  target: objective.target,
  targetText: describeTarget(objective),
  retargetReason: selection === null ? NO_SELECTION_REASON : checkRetarget(level, objective.index, selection),
});

const NO_WEAPON_SUBTYPE = 0;
const LAST_EACH_TURN_VALUE = 1;

const describeGift = (isGiven) => (isGiven ? "1 (each computer agent gets one)" : "0 (no computer agent gets one)");

// The game treats 0 and 1 alike: the computer agents decide in each turn
const describeDecisionTurns = (turns) => (turns <= LAST_EACH_TURN_VALUE ? `${turns} (each turn)` : String(turns));

const describeFirstWeapon = (subtype) =>
  subtype === NO_WEAPON_SUBTYPE
    ? `${subtype} (the game selects the best weapon of the human player)`
    : `${subtype} (${weaponName(subtype)})`;

// The use of each byte comes from the code of the game (see doc/level-file-research.md)
const describeLevelInfo = (level) => {
  const info = readLevelInfo(level);

  return [
    ["Players", `${info.players} (player 0 is the human player)`],
    ["Agents of a computer player", String(info.agentsPerPlayer)],
    ["Turns between decisions", describeDecisionTurns(info.decisionTurns)],
    ["Body modifications", `${info.bodyModifications} (level 0 to 3, for the computer agents)`],
    ["Time bomb", describeGift(info.givesTimeBomb)],
    ["Persuadertron", describeGift(info.givesPersuadertron)],
    ["Targets", describeTargets(info.targets)],
    ["First weapon", describeFirstWeapon(info.weaponSubtype)],
    ["Task records in use", `${info.tasksInUse} of ${info.taskRecords}`],
  ];
};

/*
  selection is the selected entity as { kind, index }, or null. animation is the animation tables of the scene, or null.
    entity      null, or { title, rows, direction, health: { label, value, min, max }, turnsPicture }
    weapons     null, or { items: [{ index, text, removeReason }], sources: [{ subtype, text }], giveReason }
    script      null, or { lines, steps: [{ text, isCurrent }] }
    objectives  [{ index, text, target, targetText, retargetReason }]
    levelInfo   [[label, value]]: the setup of the computer players and the use of the task records, read-only
  A reason is null when the action is possible.
*/
export const describePanels = (level, selection, animation) => {
  const isPedestrian = selection?.kind === KIND_PEDESTRIAN;

  return {
    entity: selection === null ? null : describeEntity(level, selection, animation),
    weapons: isPedestrian ? describeWeapons(level, selection) : null,
    script: isPedestrian ? describeScript(level, selection) : null,
    objectives: parseObjectives(level).map((objective) => describeObjective(level, selection, objective)),
    levelInfo: describeLevelInfo(level),
  };
};
