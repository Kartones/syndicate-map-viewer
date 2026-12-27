import { readPosition } from "../../parsers/game-edit.js";
import { KIND_PEDESTRIAN } from "../../parsers/game-layout.js";
import { entityOffset } from "../../parsers/game-links.js";
import {
  CHECK_SETUP_RANGE,
  FIELD_DECISION_TURNS,
  FIELD_WEAPON,
  FIRST_WEAPON_SUBTYPES,
  KIND_BITS,
  KIND_FLAG,
  KIND_NUMBER,
  KIND_WEAPON_SUBTYPE,
  NO_FIRST_WEAPON,
  SETUP_FIELDS,
  TARGET_BITS,
  UNREAD_TARGET_BITS,
  checkSetupFindings,
  listPlayerAgents,
  readSetup,
} from "../../parsers/game-setup.js";
import { describeWeaponType, weaponName } from "../../parsers/game-weapon-types.js";
import { SETUP_FIELD_HINTS, targetBitHint } from "../hints/difficulty.js";
import { EDIT_SETUP_FIELD, EDIT_SETUP_TARGET_BIT } from "./difficulty-edits.js";
import {
  CONTROL_CHECKBOX,
  CONTROL_NUMBER,
  CONTROL_SELECT,
  createControl,
  createItem,
  createSection,
  toSentence,
} from "./panel-control.js";

/*
  What the Difficulty panel shows, as plain data: the 8 setup bytes of the computer players with a control for each
  one, and the pedestrians that the game makes agents of each computer player. The overlay marks these pedestrians
  with a ring in the colour of their player.
*/
const VALUE_NAME = "value";
const ID_PREFIX = "difficulty";
const LAST_EACH_TURN_VALUE = 1;
const BEST_WEAPON = "the best weapon the player has researched";
const PANEL_NOTE = "The setup of the computer players, at offset 114082 of the level file. The use of each byte comes from the game code.";
const AGENTS_NOTE =
  "From the game code, the agents of player p start at the first pedestrian of group 2 at or after slot 8p. When the level starts, the game sets their health, their weapons and their status.";
const NO_COMPUTER_PLAYER = "This level has no computer player.";
const FLAG_LABELS = Object.freeze({ timeBomb: "Each computer agent gets a time bomb", persuadertron: "Each computer agent gets a persuadertron" });
const BYTE_BITS = Object.freeze([1, 2, 4, 8, 16, 32, 64, 128]);
const NO_PLAYER_COLOR = Object.freeze({ color: Object.freeze([1, 1, 1]), name: "white" });

/*
  The colour of the rings of each player, by player number. Player 0 is the human player and has no ring.
*/
export const PLAYER_COLORS = Object.freeze([
  NO_PLAYER_COLOR,
  Object.freeze({ color: Object.freeze([0.4, 1, 0.4]), name: "green" }),
  Object.freeze({ color: Object.freeze([0.75, 0.5, 1]), name: "violet" }),
  Object.freeze({ color: Object.freeze([1, 0.55, 0.85]), name: "pink" }),
  Object.freeze({ color: Object.freeze([0.35, 0.5, 1]), name: "blue" }),
  Object.freeze({ color: Object.freeze([0.75, 0.95, 0.3]), name: "lime" }),
  Object.freeze({ color: Object.freeze([0.85, 0.85, 0.85]), name: "grey" }),
  Object.freeze({ color: Object.freeze([0.7, 0.5, 0.3]), name: "brown" }),
]);

const colorOf = (player) => PLAYER_COLORS[player] ?? NO_PLAYER_COLOR;

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

const describeWeapon = (subtype) => (subtype === NO_FIRST_WEAPON ? BEST_WEAPON : weaponName(subtype));

const describeValue = ({ id, kind }, value) => {
  if (kind === KIND_FLAG) {
    return value === 0 ? "no" : "yes";
  }

  if (id === FIELD_WEAPON) {
    return `${value} (${describeWeapon(value)})`;
  }

  return id === FIELD_DECISION_TURNS && value <= LAST_EACH_TURN_VALUE ? `${value} (each turn)` : String(value);
};

const describeWeaponOption = (subtype) => {
  if (subtype === NO_FIRST_WEAPON) {
    return `${subtype}: ${BEST_WEAPON}`;
  }

  const start = FIRST_WEAPON_SUBTYPES.includes(subtype)
    ? `${describeWeaponType(subtype).fullAmmunition} shots at the start`
    : "no start ammunition in the game program";

  return `${subtype}: ${weaponName(subtype)}, ${start}`;
};

// A stored subtype that the game program gives no start ammunition stays in the list, so that the selector shows it
const listWeaponOptions = (stored) => {
  const offered = [NO_FIRST_WEAPON, ...FIRST_WEAPON_SUBTYPES];
  const subtypes = offered.includes(stored) ? offered : [...offered, stored];

  return subtypes.map((subtype) => ({ value: subtype, text: describeWeaponOption(subtype) }));
};

const baseControl = ({ id, label }) => ({
  id: `${ID_PREFIX}-${id}`,
  label,
  hint: SETUP_FIELD_HINTS[id],
  edit: { type: EDIT_SETUP_FIELD, field: id },
  valueName: VALUE_NAME,
});

const FIELD_CONTROLS = Object.freeze({
  [KIND_NUMBER]: (field, value) => createControl({ ...baseControl(field), kind: CONTROL_NUMBER, value, min: field.min, max: field.max }),
  [KIND_FLAG]: (field, value) => createControl({ ...baseControl(field), kind: CONTROL_CHECKBOX, label: FLAG_LABELS[field.id], value: value !== 0 }),
  [KIND_WEAPON_SUBTYPE]: (field, value) => createControl({ ...baseControl(field), kind: CONTROL_SELECT, value, options: listWeaponOptions(value) }),
});

const describeField = (field, value) =>
  createItem({
    text: `${field.label}: ${describeValue(field, value)}`,
    notes: [field.meaning],
    controls: [FIELD_CONTROLS[field.kind](field, value)],
  });

const describeSetupSection = (setup) =>
  createSection({
    title: "Setup",
    items: SETUP_FIELDS.filter(({ kind }) => kind !== KIND_BITS).map((field) => describeField(field, setup[field.id])),
  });

const describeTargetControl = ({ bit, name }, targets) =>
  createControl({
    id: `${ID_PREFIX}-target-${bit}`,
    kind: CONTROL_CHECKBOX,
    label: capitalize(name),
    hint: targetBitHint(name),
    value: (targets & bit) !== 0,
    edit: { type: EDIT_SETUP_TARGET_BIT, bit },
    valueName: VALUE_NAME,
  });

const describeUnreadBits = (targets) => {
  const stored = BYTE_BITS.filter((bit) => (targets & UNREAD_TARGET_BITS & bit) !== 0);

  if (stored.length === 0) {
    return [];
  }

  const [bits, keeps] = stored.length === 1 ? [`bit ${stored[0]}`, "it"] : [`bits ${stored.join(" and ")}`, "them"];

  return [`The byte also holds the ${bits}, which the game does not read. The editor keeps ${keeps}.`];
};

const describeTargetsSection = (targets) =>
  createSection({
    title: "Targets",
    notes: [`The kinds of pedestrians that the computer agents shoot at, from the game code. Byte value: ${targets}.`, ...describeUnreadBits(targets)],
    controls: TARGET_BITS.map((target) => describeTargetControl(target, targets)),
  });

const isRun = (slots) => slots.at(-1) - slots[0] === slots.length - 1;

const describeSlots = (slots, agents) => {
  if (slots.length === 0) {
    return agents === 0 ? "no agent, the setup gives 0 agents" : "no agent";
  }

  if (slots.length === 1) {
    return `pedestrian ${slots[0]}`;
  }

  return isRun(slots) ? `pedestrians ${slots[0]} to ${slots.at(-1)}` : `pedestrians ${slots.join(", ")}`;
};

const describePlayer = ({ player, firstSlot, slots, problems }, agents) =>
  createItem({
    text: `Player ${player} (${colorOf(player).name}): ${describeSlots(slots, agents)}`,
    target: firstSlot === null ? null : { ref: { kind: KIND_PEDESTRIAN, index: firstSlot } },
    warnings: problems.map(toSentence),
  });

const describeAgentsSection = (level, agents) => {
  const players = listPlayerAgents(level);

  return createSection({
    title: "Agents of the computer players",
    notes: [AGENTS_NOTE, ...(players.length === 0 ? [NO_COMPUTER_PLAYER] : [])],
    items: players.map((player) => describePlayer(player, agents)),
  });
};

const listRangeWarnings = (level, loaded) =>
  checkSetupFindings(level, loaded)
    .filter(({ category }) => category === CHECK_SETUP_RANGE)
    .map(({ text }) => toSentence(text));

/*
  The Difficulty panel: { notes, warnings, sections } (see the panel data in panels.js). context is
  { selection, map, animation, tileTypes, loaded }: only loaded is read, the level as the editor loaded it.
*/
export const describeDifficultyPanel = (level, { loaded }) => {
  const setup = readSetup(level);

  return {
    notes: [PANEL_NOTE],
    warnings: listRangeWarnings(level, loaded),
    sections: [describeSetupSection(setup), describeTargetsSection(setup.targets), describeAgentsSection(level, setup.agents)],
  };
};

/*
  One mark for each pedestrian that becomes an agent of a computer player: [{ ref, player, color, position }], for
  the map and the minimap. A slot that two players take has the mark of the first of them.
*/
export const listAgentMarks = (level) => {
  const seen = new Set();

  return listPlayerAgents(level).flatMap(({ player, slots }) =>
    slots
      .filter((slot) => !seen.has(slot) && seen.add(slot))
      .map((index) => ({
        ref: { kind: KIND_PEDESTRIAN, index },
        player,
        color: [...colorOf(player).color],
        position: readPosition(level, entityOffset({ kind: KIND_PEDESTRIAN, index })),
      }))
  );
};

/*
  The overlay of the Difficulty panel: a ring in the colour of its player on each pedestrian of listAgentMarks
*/
export const describeDifficultyOverlay = (level) => ({
  lines: [],
  markers: [],
  rings: listAgentMarks(level).map(({ position, color }) => ({ position, color })),
});
