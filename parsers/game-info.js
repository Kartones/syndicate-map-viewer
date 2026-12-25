import {
  KIND_PEDESTRIAN,
  LINK_SIZE,
  MAPINFOS_OFFSET,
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
  TASKS,
  TASK_COUNT_OFFSET,
  TASK_FLAGS_OFFSET,
  TASK_UNUSED_FLAG,
  VIEW_LIMITS_OFFSET,
  arrayOfKind,
} from "./game-layout.js";
import { entityOffset, isUsed, readUint16 } from "./game-links.js";

/*
  The parts of a level file that describe the level as a whole (see doc/level-file-research.md): the limits of the
  view position, the setup of the computer players and the task records. The editor shows them and does not change
  them.
*/
const LIMIT_NAMES = Object.freeze(["minX", "minY", "maxX", "maxY"]);

/*
  The limits of the view position: { minX, minY, maxX, maxY }, as the file holds them. The game keeps the view
  position inside them.
*/
export const readViewLimits = (bytes) =>
  Object.fromEntries(
    LIMIT_NAMES.map((name, position) => [name, readUint16(bytes, MAPINFOS_OFFSET + VIEW_LIMITS_OFFSET + position * LINK_SIZE)])
  );

const taskOffset = (index) => TASKS.offset + index * TASKS.entrySize;

const hasContent = (bytes, offset) =>
  bytes.subarray(offset, offset + TASKS.entrySize).some((byte, position) => position !== TASK_COUNT_OFFSET && byte !== 0);

// The game skips a record with the flag 64, and a record that is all 0 is free. The game changes the count while it runs.
const isTaskInUse = (bytes, index) => {
  const offset = taskOffset(index);

  return (bytes[offset + TASK_FLAGS_OFFSET] & TASK_UNUSED_FLAG) === 0 && hasContent(bytes, offset);
};

const countTasksInUse = (bytes) =>
  Array.from({ length: TASKS.count }, (_, index) => index).filter((index) => isTaskInUse(bytes, index)).length;

const readSetupByte = (bytes, fieldOffset) => bytes[PLAYER_SETUP_OFFSET + fieldOffset];

/*
  The setup of the computer players and the use of the task records:
  { players, agentsPerPlayer, decisionTurns, bodyModifications, givesTimeBomb, givesPersuadertron, targets,
  weaponSubtype, tasksInUse, taskRecords }.
  players counts the human player. agentsPerPlayer is the number of pedestrian slots of each computer player that
  become agents. decisionTurns is the number of game turns between two decisions of the computer agents. targets is
  a set of bits: the kinds of pedestrians that the computer agents shoot at. weaponSubtype is the first weapon of
  the computer agents, or 0 when the game selects it.
*/
export const readLevelInfo = (bytes) => ({
  players: readSetupByte(bytes, SETUP_PLAYERS_OFFSET),
  agentsPerPlayer: readSetupByte(bytes, SETUP_AGENTS_OFFSET),
  decisionTurns: readSetupByte(bytes, SETUP_DECISION_TURNS_OFFSET),
  bodyModifications: readSetupByte(bytes, SETUP_BODY_MODIFICATIONS_OFFSET),
  givesTimeBomb: readSetupByte(bytes, SETUP_TIME_BOMB_OFFSET) !== 0,
  givesPersuadertron: readSetupByte(bytes, SETUP_PERSUADERTRON_OFFSET) !== 0,
  targets: readSetupByte(bytes, SETUP_TARGETS_OFFSET),
  weaponSubtype: readSetupByte(bytes, SETUP_WEAPON_OFFSET),
  tasksInUse: countTasksInUse(bytes),
  taskRecords: TASKS.count,
});

const FIRST_COMPUTER_PLAYER = 1;
const PEDESTRIAN_SLOTS = arrayOfKind(KIND_PEDESTRIAN).count;

const isAgentSlot = (bytes, index) => {
  const offset = entityOffset({ kind: KIND_PEDESTRIAN, index });

  return isUsed(bytes, offset) && bytes[offset + PEDESTRIAN_GROUP_OFFSET] === PEDESTRIAN_GROUP_AGENT;
};

const listSlotsFrom = (first, count) =>
  Array.from({ length: count }, (_, position) => first + position).filter((index) => index < PEDESTRIAN_SLOTS);

// The slots of one computer player: from its first pedestrian of group 2, as many slots as the setup says
const listAgentSlotsOfPlayer = (bytes, player, agentsPerPlayer) => {
  const first = listSlotsFrom(player * PEDESTRIAN_SLOTS_PER_PLAYER, PEDESTRIAN_SLOTS).find((index) => isAgentSlot(bytes, index));

  return first === undefined ? [] : listSlotsFrom(first, agentsPerPlayer).filter((index) => isAgentSlot(bytes, index));
};

/*
  The pedestrian slots that the game makes agents of a computer player when the level starts, in order. For the
  player p from 1 to the number of players minus 1, they are the pedestrians of group 2 in the slots from the first
  pedestrian of group 2 at or after the slot 8p, as many slots as the byte at offset 114083 says. The game deletes
  the weapons of these pedestrians and writes their health and their status.
*/
export const listComputerAgentSlots = (bytes) => {
  const { players, agentsPerPlayer } = readLevelInfo(bytes);
  const computerPlayers = Array.from({ length: Math.max(players - FIRST_COMPUTER_PLAYER, 0) }, (_, position) => position + FIRST_COMPUTER_PLAYER);
  const slots = computerPlayers.flatMap((player) => listAgentSlotsOfPlayer(bytes, player, agentsPerPlayer));

  return [...new Set(slots)].sort((a, b) => a - b);
};
