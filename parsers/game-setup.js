import { assert } from "../utils/assert.js";
import { assertGameBytes } from "./game-bytes.js";
import { SEVERITY_ERROR, SEVERITY_WARNING, finding } from "./game-findings.js";
import {
  KIND_PEDESTRIAN,
  MAX_PLAYERS,
  PEDESTRIAN_GROUP_AGENT,
  PEDESTRIAN_GROUP_OFFSET,
  PEDESTRIAN_SLOTS_PER_PLAYER,
  PLAYER_SETUP_OFFSET,
  SETUP_AGENTS_OFFSET,
  SETUP_BODY_MODIFICATIONS_OFFSET,
  SETUP_DECISION_TURNS_OFFSET,
  SETUP_PERSUADERTRON_OFFSET,
  SETUP_PLAYERS_OFFSET,
  SETUP_TARGETS_OFFSET,
  SETUP_TIME_BOMB_OFFSET,
  SETUP_WEAPON_OFFSET,
  arrayOfKind,
} from "./game-layout.js";
import { entityOffset, isUsed } from "./game-links.js";

/*
  The setup of the computer players: the 8 bytes at offset 114082 (see doc/level-file-research.md). The use of each
  byte comes from the code of the game. What the 60 level files show:
  - players is 0 in 4 files, 1 in 8 files and 2 to 8 in the others. The other bytes are inside the ranges of
    SETUP_FIELDS, the two gift bytes are 0 or 1, and the first weapon is 0, 2, 4, 5, 6, 8 or 9.
  - The target byte has the bit 8, which the game does not read, in 6 files, and never the bit 128.
  - 124 computer players: 118 find their first agent in slot 8p, 3 later in their block (GAME05, GAME10, GAME14),
    1 in the block of the next player (GAME11: the players 1 and 2 both find slot 16), and 2 find none (GAME21).
  - In GAME05 the players 1 and 2 share 6 agent slots, and in GAME11 they share 8.
  Nothing here was tested in the game.
*/
export const FIELD_PLAYERS = "players";
export const FIELD_AGENTS = "agents";
export const FIELD_DECISION_TURNS = "decisionTurns";
export const FIELD_BODY_MODIFICATIONS = "bodyModifications";
export const FIELD_TIME_BOMB = "timeBomb";
export const FIELD_PERSUADERTRON = "persuadertron";
export const FIELD_TARGETS = "targets";
export const FIELD_WEAPON = "weapon";

export const KIND_NUMBER = "number";
export const KIND_FLAG = "flag";
export const KIND_BITS = "bits";
export const KIND_WEAPON_SUBTYPE = "weapon";

export const CHECK_SETUP_RANGE = "setup-range";
export const CHECK_SETUP_NO_AGENT = "setup-no-agent";
export const CHECK_SETUP_AGENT_SLOTS = "setup-agent-slots";

// The subtype 0 makes the game select the best weapon that the human player has from research
export const NO_FIRST_WEAPON = 0;

/*
  The weapon subtypes that have a start ammunition in the table of the game program: persuadertron, pistol, gauss
  gun, shotgun, uzi, minigun, laser, flamer, long range and time bomb
*/
export const FIRST_WEAPON_SUBTYPES = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 12]);

// The bits of the target byte that the game reads: the kinds of pedestrians that the computer agents shoot at
export const TARGET_BITS = Object.freeze([
  Object.freeze({ bit: 1, name: "police" }),
  Object.freeze({ bit: 2, name: "agents of the human player" }),
  Object.freeze({ bit: 4, name: "agents of other computer players" }),
  Object.freeze({ bit: 16, name: "civilians" }),
  Object.freeze({ bit: 32, name: "guards" }),
  Object.freeze({ bit: 64, name: "criminals" }),
]);

export const UNREAD_TARGET_BITS = 8 | 128;

const MAX_BYTE = 255;
const MAX_BODY_MODIFICATIONS = 3;
const FIRST_COMPUTER_PLAYER = 1;
const PEDESTRIAN_SLOTS = arrayOfKind(KIND_PEDESTRIAN).count;
const REASON_UNKNOWN_FIELD = "the editor cannot change this field";
const REASON_UNREAD_BITS = "the game does not read the bits 8 and 128 of the target byte, so the editor keeps them";
const LOADED_NOTE = ". The loaded file has this already.";

const field = (id, fieldOffset, kind, max, label, subject, meaning) =>
  Object.freeze({ id, offset: PLAYER_SETUP_OFFSET + fieldOffset, kind, min: 0, max, label, subject, meaning });

/*
  The 8 fields of the setup, in file order: { id, offset, kind, min, max, label, subject, meaning }. offset is the
  file offset, subject names the field in a refusal and meaning is what the code of the game does with the byte.
*/
export const SETUP_FIELDS = Object.freeze([
  field(FIELD_PLAYERS, SETUP_PLAYERS_OFFSET, KIND_NUMBER, MAX_PLAYERS, "Players", "the number of players",
    "Player 0 is the human player. The players 1 and up are computer players."),
  field(FIELD_AGENTS, SETUP_AGENTS_OFFSET, KIND_NUMBER, PEDESTRIAN_SLOTS_PER_PLAYER, "Agents of a computer player", "the number of agents of a computer player",
    "The number of pedestrian slots of each computer player that become agents, from its first agent slot."),
  field(FIELD_DECISION_TURNS, SETUP_DECISION_TURNS_OFFSET, KIND_NUMBER, MAX_BYTE, "Turns between decisions", "the number of turns between decisions",
    "The game turns between two decisions of the computer agents. 0 and 1 mean each turn."),
  field(FIELD_BODY_MODIFICATIONS, SETUP_BODY_MODIFICATIONS_OFFSET, KIND_NUMBER, MAX_BODY_MODIFICATIONS, "Body modifications", "the level of the body modifications",
    "0 gives the computer agents no modification. 1, 2 and 3 give each of the six parts at that version."),
  field(FIELD_TIME_BOMB, SETUP_TIME_BOMB_OFFSET, KIND_FLAG, 1, "Time bomb", "the time bomb byte",
    "Each computer agent also gets a time bomb. A task record of kind 2 makes an agent use it."),
  field(FIELD_PERSUADERTRON, SETUP_PERSUADERTRON_OFFSET, KIND_FLAG, 1, "Persuadertron", "the persuadertron byte",
    "Each computer agent also gets a persuadertron. No game file uses it."),
  field(FIELD_TARGETS, SETUP_TARGETS_OFFSET, KIND_BITS, MAX_BYTE, "Targets", "the target byte",
    "The kinds of pedestrians that the computer agents shoot at."),
  field(FIELD_WEAPON, SETUP_WEAPON_OFFSET, KIND_WEAPON_SUBTYPE, FIRST_WEAPON_SUBTYPES.at(-1), "First weapon", "the first weapon",
    "The first weapon of each computer agent. The game fills its ammunition again in each turn."),
]);

export const findSetupField = (id) => SETUP_FIELDS.find((candidate) => candidate.id === id) ?? null;

/*
  The 8 bytes of the setup as numbers, by field id: { players, agents, decisionTurns, bodyModifications, timeBomb,
  persuadertron, targets, weapon }
*/
export const readSetup = (bytes) => {
  assertGameBytes(bytes);

  return Object.fromEntries(SETUP_FIELDS.map(({ id, offset }) => [id, bytes[offset]]));
};

const isWholeBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

const checkRange = ({ subject, min, max }, value) =>
  isWholeBetween(value, min, max) ? null : `${subject} must be a whole number from ${min} to ${max}`;

const checkFlag = ({ subject }, value) => (value === 0 || value === 1 ? null : `${subject} must be 0 or 1`);

const checkBits = (setupField, value, stored) =>
  checkRange(setupField, value) ?? ((value & UNREAD_TARGET_BITS) === (stored & UNREAD_TARGET_BITS) ? null : REASON_UNREAD_BITS);

const checkWeapon = (setupField, value) =>
  value === NO_FIRST_WEAPON || FIRST_WEAPON_SUBTYPES.includes(value)
    ? null
    : `the game program has no start ammunition for the weapon subtype ${value}`;

const VALUE_CHECKS = Object.freeze({
  [KIND_NUMBER]: checkRange,
  [KIND_FLAG]: checkFlag,
  [KIND_BITS]: checkBits,
  [KIND_WEAPON_SUBTYPE]: checkWeapon,
});

/*
  Returns the reason why the field of the setup cannot get the value, or null when it can. field is a FIELD_* id
  and value is the number of the byte.
*/
export const checkSetupField = (bytes, fieldId, value) => {
  const setupField = findSetupField(fieldId);

  return setupField === null ? REASON_UNKNOWN_FIELD : VALUE_CHECKS[setupField.kind](setupField, value, bytes[setupField.offset]);
};

const writeByte = (bytes, offset, value) => {
  if (bytes[offset] === value) {
    return bytes;
  }

  const changed = bytes.slice();

  changed[offset] = value;

  return changed;
};

/*
  Returns new level bytes with the value in the field of the setup: it writes that one byte. It returns the bytes
  that came in when the value is the stored one. The edit must pass checkSetupField.
*/
export const setSetupField = (bytes, fieldId, value) => {
  const reason = checkSetupField(bytes, fieldId, value);

  assert(reason === null, `Cannot change the setup field ${fieldId}: ${reason}`);

  return writeByte(bytes, findSetupField(fieldId).offset, value);
};

const TARGETS_FILE_OFFSET = PLAYER_SETUP_OFFSET + SETUP_TARGETS_OFFSET;

/*
  Returns the reason why the bit of the target byte cannot change, or null when it can: the bit must be one that
  the game reads
*/
export const checkSetupTargetBit = (bytes, bit) =>
  TARGET_BITS.some((target) => target.bit === bit) ? null : `the game does not read the bit ${bit} of the target byte`;

/*
  Returns new level bytes with the bit of the target byte set or cleared. The other bits stay, with the bits 8 and
  128 that the game does not read. The edit must pass checkSetupTargetBit.
*/
export const setSetupTargetBit = (bytes, bit, isOn) => {
  const reason = checkSetupTargetBit(bytes, bit);

  assert(reason === null, `Cannot change the targets: ${reason}`);

  const stored = bytes[TARGETS_FILE_OFFSET];

  return writeByte(bytes, TARGETS_FILE_OFFSET, isOn ? stored | bit : stored & ~bit);
};

const isAgentSlot = (bytes, index) => {
  const offset = entityOffset({ kind: KIND_PEDESTRIAN, index });

  return isUsed(bytes, offset) && bytes[offset + PEDESTRIAN_GROUP_OFFSET] === PEDESTRIAN_GROUP_AGENT;
};

const listSlotsFrom = (first, count) =>
  Array.from({ length: count }, (_, position) => first + position).filter((index) => index < PEDESTRIAN_SLOTS);

const firstBlockSlot = (player) => player * PEDESTRIAN_SLOTS_PER_PLAYER;

// The search of the game has no end check. The editor stops at the last pedestrian slot.
const findFirstAgentSlot = (bytes, player) =>
  listSlotsFrom(firstBlockSlot(player), PEDESTRIAN_SLOTS).find((index) => isAgentSlot(bytes, index)) ?? null;

const readPlayerAgents = (bytes, player, agents) => {
  const firstSlot = findFirstAgentSlot(bytes, player);
  const slots = firstSlot === null ? [] : listSlotsFrom(firstSlot, agents).filter((index) => isAgentSlot(bytes, index));

  return { player, firstSlot, slots };
};

const describeNoAgent = (player) =>
  `player ${player} has no pedestrian of group ${PEDESTRIAN_GROUP_AGENT} at or after slot ${firstBlockSlot(player)}: the search of the game code has no end check`;

const describeOtherBlock = ({ player, firstSlot }) =>
  `the first agent slot of player ${player} is slot ${firstSlot}, which is not in its block of the slots ${firstBlockSlot(player)} to ${firstBlockSlot(player + 1) - 1}`;

const describeShared = (own, other) => {
  if (own.firstSlot === other.firstSlot) {
    return [`player ${own.player} and player ${other.player} find the same first agent slot, slot ${own.firstSlot}`];
  }

  const shared = own.slots.filter((slot) => other.slots.includes(slot));

  return shared.length === 0 ? [] : [`the slots ${shared.join(", ")} are agents of player ${own.player} and of player ${other.player}`];
};

const listProblems = (own, all) => {
  if (own.firstSlot === null) {
    return [describeNoAgent(own.player)];
  }

  return [
    ...(own.firstSlot >= firstBlockSlot(own.player + 1) ? [describeOtherBlock(own)] : []),
    ...all.filter((other) => other !== own && other.firstSlot !== null).flatMap((other) => describeShared(own, other)),
  ];
};

/*
  The pedestrians that the game makes agents of each computer player when the level starts:
  [{ player, firstSlot, slots, problems }] for the players 1 to the number of players minus 1. firstSlot is the
  first slot at or after slot 8p that holds a pedestrian of group 2 in use, or null. slots are the pedestrians of
  group 2 among as many slots from there as the byte at offset 114083 says. problems are sentences with no full
  stop: no agent slot, a first slot in the block of a later player, and slots that a second player also takes.
*/
export const listPlayerAgents = (bytes) => {
  const { players, agents } = readSetup(bytes);
  const count = Math.max(players - FIRST_COMPUTER_PLAYER, 0);
  const all = Array.from({ length: count }, (_, position) => readPlayerAgents(bytes, position + FIRST_COMPUTER_PLAYER, agents));

  return all.map((own) => ({ ...own, problems: listProblems(own, all) }));
};

const describeRangeProblem = (setupField, value) => {
  const reason = VALUE_CHECKS[setupField.kind](setupField, value, value);

  if (reason === null) {
    return null;
  }

  return setupField.kind === KIND_WEAPON_SUBTYPE ? reason : `${reason}, and the setup has ${value}`;
};

const listRangeProblems = (bytes) =>
  SETUP_FIELDS.map((setupField) => describeRangeProblem(setupField, bytes[setupField.offset]))
    .filter((text) => text !== null)
    .map((text) => ({ category: CHECK_SETUP_RANGE, text, ref: null }));

const toAgentProblems = ({ firstSlot, problems }) =>
  problems.map((text) => ({
    category: firstSlot === null ? CHECK_SETUP_NO_AGENT : CHECK_SETUP_AGENT_SLOTS,
    text,
    ref: firstSlot === null ? null : { kind: KIND_PEDESTRIAN, index: firstSlot },
  }));

const listSetupProblems = (bytes) => [...listRangeProblems(bytes), ...listPlayerAgents(bytes).flatMap(toAgentProblems)];

/*
  A player with no agent is an error in each case: the search of the game has no end check. A value outside its
  range is an error only when the loaded file does not have it. Shared agent slots are a warning.
*/
const severityOf = (category, isLoaded) => {
  if (category === CHECK_SETUP_NO_AGENT) {
    return SEVERITY_ERROR;
  }

  return category === CHECK_SETUP_RANGE && !isLoaded ? SEVERITY_ERROR : SEVERITY_WARNING;
};

/*
  The findings of the setup for the check report. loaded is the level as the editor loaded it: a problem that it
  has too says so.
*/
export const checkSetupFindings = (bytes, loaded) => {
  const loadedTexts = new Set(listSetupProblems(loaded).map(({ text }) => text));

  return listSetupProblems(bytes).map(({ category, text, ref }) => {
    const isLoaded = loadedTexts.has(text);

    return finding(category, severityOf(category, isLoaded), isLoaded ? `${text}${LOADED_NOTE}` : text, ref);
  });
};
