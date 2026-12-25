import { findHiddenReason } from "../../parsers/game-drawing.js";
import { readPosition } from "../../parsers/game-edit.js";
import { HEALTH_RANGES, describeTurn, healthName, readEntityFields, readStartHealth } from "../../parsers/game-fields.js";
import { listComputerAgentSlots, readLevelInfo } from "../../parsers/game-info.js";
import { FLAGS_OFFSET, KIND_PEDESTRIAN, KIND_VEHICLE, KIND_WEAPON, UNITS_PER_LEVEL, UNITS_PER_TILE } from "../../parsers/game-layout.js";
import { entityOffset } from "../../parsers/game-links.js";
import {
  describeGroup,
  describePedestrianFlags10,
  describePedestrianFlags11,
  describeSubtype,
  describeTargets,
} from "../../parsers/game-names.js";
import { checkRetarget, objectiveRule, parseObjectives } from "../../parsers/game-objectives.js";
import { hasPosition, readScript, stepPosition, stepTypeName } from "../../parsers/game-scripts.js";
import { describeVehicleState } from "../../parsers/game-vehicles.js";
import {
  checkGiveWeapon,
  checkRemoveWeapon,
  describeWeaponType,
  listCarriedWeapons,
  listWeaponSources,
  weaponName,
} from "../../parsers/game-weapons.js";
import { NO_SELECTION_REASON, directionButtonsOf } from "../hints.js";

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

const RANGE_UNITS_PER_TILE = 256;
const RANGE_DIGITS = 1;
const VEHICLE_ORIENTATION_STEP = 64;
const LAST_VEHICLE_ORIENTATION = 192;
const LAST_ORIENTATION = 255;
const NOTE_PICTURE_TURNS = "The picture turns with the direction.";
const NOTE_PICTURE_STAYS = "The picture stays as it is: this pedestrian does not stand or walk, so the rule of the direction does not fit.";
const NOTE_COMPUTER_AGENT =
  "The setup of the level makes this pedestrian an agent of a computer player. From the game code, when the level starts the game deletes its weapons, sets its health to 16 and gives it the weapons of the setup.";

// A range of 256 is one tile
const formatRange = (range) => `${Number((range / RANGE_UNITS_PER_TILE).toFixed(RANGE_DIGITS))} tiles`;

// The state comes from the place of the subtype in its family of four (parsers/game-vehicles.js)
const listVehicleRows = ({ subtype }) => {
  const state = describeVehicleState(subtype);

  return state === null ? [] : [["State", `${state} (from the game code)`]];
};

// The table of the game program: the game sets the picture of a weapon on the ground from its subtype in each turn
const listWeaponRows = ({ subtype }) => {
  const type = describeWeaponType(subtype);

  if (type === null) {
    return [];
  }

  return [
    ["Range", `${type.range} (${formatRange(type.range)})`],
    ["Full ammunition", String(type.fullAmmunition)],
    ["Picture on the ground", `animation ${type.groundAnimation}, which the game sets in each turn`],
  ];
};

const KIND_ROWS = Object.freeze({ [KIND_VEHICLE]: listVehicleRows, [KIND_WEAPON]: listWeaponRows });

const listRows = (kind, fields) => [
  ["Type", String(fields.type)],
  ["Subtype", describeSubtype(kind, fields.subtype)],
  ...(KIND_ROWS[kind]?.(fields) ?? []),
  ...("group" in fields ? listPedestrianRows(fields) : []),
  ["Base animation", String(fields.baseAnim)],
  ["Current animation", String(fields.currentAnim)],
  ["Current frame", String(fields.currentFrame)],
  ["Links", describeLinks(fields.links)],
];

const describeTurnNote = (kind, { reason, turnsPicture }) => {
  if (reason !== null) {
    return `This ${kind} does not turn: ${reason}.`;
  }

  return turnsPicture ? NOTE_PICTURE_TURNS : NOTE_PICTURE_STAYS;
};

// The field takes the steps of the 4 directions of a vehicle, or each value of a full turn
const directionLimits = (kind) =>
  kind === KIND_VEHICLE ? { step: VEHICLE_ORIENTATION_STEP, max: LAST_VEHICLE_ORIENTATION } : { step: 1, max: LAST_ORIENTATION };

/*
  What the direction controls show: the reason why the entity does not turn (or null), the buttons of its kind,
  the limits of the field and a note
*/
const describeTurnControls = (level, ref, animation) => {
  const turn = describeTurn(level, ref, animation);

  return {
    reason: turn.reason,
    buttons: turn.reason === null ? directionButtonsOf(ref.kind) : [],
    ...directionLimits(ref.kind),
    note: describeTurnNote(ref.kind, turn),
  };
};

// The game writes the health of a vehicle in a normal state when the level starts, so the field is read-only
const describeHealth = (level, ref, value) => {
  const startHealth = readStartHealth(level, ref);
  const note =
    startHealth === null
      ? null
      : `From the game code, the game sets the health of this vehicle to ${startHealth} from its subtype when the level starts. The field is read-only.`;

  return { label: capitalize(healthName(ref.kind)), value, ...HEALTH_RANGES[ref.kind], note };
};

const isComputerAgent = (level, ref) => ref.kind === KIND_PEDESTRIAN && listComputerAgentSlots(level).includes(ref.index);

const readDrawnEntity = (level, ref) => ({ ...readPosition(level, entityOffset(ref)), flags: level[entityOffset(ref) + FLAGS_OFFSET] });

// What the game does with the entity when it loads or draws the level, as sentences
const listEntityNotes = (level, ref, map) => {
  const hiddenReason = findHiddenReason(map, readDrawnEntity(level, ref));

  return [
    ...(hiddenReason === null ? [] : [`${capitalize(hiddenReason)}.`]),
    ...(isComputerAgent(level, ref) ? [NOTE_COMPUTER_AGENT] : []),
  ];
};

const describeEntity = (level, ref, animation, map) => {
  const fields = readEntityFields(level, ref);

  return {
    title: `${capitalize(ref.kind)} ${ref.index}`,
    rows: listRows(ref.kind, fields),
    notes: listEntityNotes(level, ref, map),
    direction: fields.direction,
    turn: describeTurnControls(level, ref, animation),
    health: describeHealth(level, ref, fields.health),
  };
};

const describeAmmunition = (ammunition, fullAmmunition) =>
  fullAmmunition === null ? `ammunition ${ammunition}` : `ammunition ${ammunition}, full ${fullAmmunition}`;

const describeCarriedWeapon = (level, { index, name, ammunition, range, fullAmmunition }) => ({
  index,
  text: `Weapon ${index}: ${name}, ${describeAmmunition(ammunition, fullAmmunition)}${range === null ? "" : `, range ${formatRange(range)}`}`,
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
    note: isComputerAgent(level, ref) ? NOTE_COMPUTER_AGENT : null,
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
  rule: objectiveRule(objective.type),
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
  selection is the selected entity as { kind, index }, or null. animation is the animation tables of the scene, or
  null. map is the map as it is now: a tile 4 hides the entities that are in it.
    entity      null, or { title, rows, notes, direction, turn: { reason, buttons, step, max, note },
                health: { label, value, min, max, note } }. turn.reason tells why the entity does not turn, and
                health.note tells why the health is read-only. Each one is null when the change is possible.
    weapons     null, or { items: [{ index, text, removeReason }], sources: [{ subtype, text }], giveReason, note }
    script      null, or { lines, steps: [{ text, isCurrent }] }
    objectives  [{ index, text, rule, target, targetText, retargetReason }]
    levelInfo   [[label, value]]: the setup of the computer players and the use of the task records, read-only
  A reason is null when the action is possible.
*/
export const describePanels = (level, selection, animation, map) => {
  const isPedestrian = selection?.kind === KIND_PEDESTRIAN;

  return {
    entity: selection === null ? null : describeEntity(level, selection, animation, map),
    weapons: isPedestrian ? describeWeapons(level, selection) : null,
    script: isPedestrian ? describeScript(level, selection) : null,
    objectives: parseObjectives(level).map((objective) => describeObjective(level, selection, objective)),
    levelInfo: describeLevelInfo(level),
  };
};
