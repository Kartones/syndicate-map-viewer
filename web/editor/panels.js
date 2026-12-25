import { findHiddenReason } from "../../parsers/game-drawing.js";
import { readPosition } from "../../parsers/game-edit.js";
import { HEALTH_RANGES, describeTurn, healthName, readEntityFields, readStartHealth } from "../../parsers/game-fields.js";
import { listComputerAgentSlots } from "../../parsers/game-info.js";
import { FLAGS_OFFSET, KIND_PEDESTRIAN, KIND_VEHICLE, KIND_WEAPON } from "../../parsers/game-layout.js";
import { entityOffset } from "../../parsers/game-links.js";
import { describeGroup, describePedestrianFlags10, describePedestrianFlags11, describeSubtype } from "../../parsers/game-names.js";
import { describeVehicleState } from "../../parsers/game-vehicles.js";
import {
  checkGiveWeapon,
  checkRemoveWeapon,
  describeWeaponType,
  listCarriedWeapons,
  listWeaponSources,
} from "../../parsers/game-weapons.js";
import { directionButtonsOf } from "../hints.js";
import { describeDifficultyPanel } from "./difficulty-panel.js";
import { describeObjectivesPanel } from "./objectives-panel.js";
import { describeOrdersPanel } from "./orders-panel.js";
import { describeScriptPanel } from "./script-panel.js";
import { describeSeatPanel } from "./seat-panel.js";

/*
  What the panels of the page show for the level and the selected entity, as plain data. web/editor/panels-ui.js
  writes it to the page.
*/
const NO_LINKS = "none";
const DEFAULT_PANEL = "entity";
const REASON_NO_SOURCE = "the level has no carried weapon to copy";

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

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

// The panels that are plain data for panel-form-ui.js, by name, with the tab that shows each one
const FORM_PANELS = Object.freeze({
  seat: Object.freeze({ tab: "entity", describe: describeSeatPanel }),
  script: Object.freeze({ tab: "script", describe: describeScriptPanel }),
  objectives: Object.freeze({ tab: "objectives", describe: describeObjectivesPanel }),
  orders: Object.freeze({ tab: "orders", describe: describeOrdersPanel }),
  difficulty: Object.freeze({ tab: "difficulty", describe: describeDifficultyPanel }),
});

// Only the open panel is on the page, so only its data is built
const describeForms = (level, openPanel, context) =>
  Object.fromEntries(
    Object.entries(FORM_PANELS).map(([name, { tab, describe }]) => [name, tab === openPanel ? describe(level, context) : null])
  );

/*
  selection is the selected entity as { kind, index }, or null. animation is the animation tables of the scene, or
  null. map is the map as it is now: a tile 4 hides the entities that are in it. view is { openPanel, tileTypes,
  loaded }: the id of the panel that shows, the parsed COL01.DAT or null and the level as the editor loaded it.
    entity      null, or { title, rows, notes, direction, turn: { reason, buttons, step, max, note },
                health: { label, value, min, max, note } }. turn.reason tells why the entity does not turn, and
                health.note tells why the health is read-only. Each one is null when the change is possible.
    weapons     null, or { items: [{ index, text, removeReason }], sources: [{ subtype, text }], giveReason, note }
    forms       { seat, script, objectives, orders, difficulty }: the data of each panel of panel-form-ui.js, or
                null for a panel that does not show or has nothing to show
    openPanel   the id of the panel that shows
  A reason is null when the action is possible.
*/
export const describePanels = (level, selection, animation, map, { openPanel = DEFAULT_PANEL, tileTypes = null, loaded = level } = {}) => {
  const isPedestrian = selection?.kind === KIND_PEDESTRIAN;

  return {
    entity: selection === null ? null : describeEntity(level, selection, animation, map),
    weapons: isPedestrian ? describeWeapons(level, selection) : null,
    forms: describeForms(level, openPanel, { selection, map, animation, tileTypes, loaded }),
    openPanel,
  };
};
