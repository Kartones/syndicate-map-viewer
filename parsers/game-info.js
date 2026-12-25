import { assertGameBytes } from "./game-bytes.js";
import { LINK_SIZE, MAPINFOS_OFFSET, VIEW_LIMITS_OFFSET } from "./game-layout.js";
import { readUint16 } from "./game-links.js";
import { listPlayerAgents } from "./game-setup.js";

/*
  Facts of a level as a whole (see doc/level-file-research.md): the limits of the view position and the pedestrians
  that the game makes agents of the computer players.
*/
const LIMIT_NAMES = Object.freeze(["minX", "minY", "maxX", "maxY"]);

/*
  The limits of the view position: { minX, minY, maxX, maxY }, as the file holds them. The game keeps the view
  position inside them.
*/
export const readViewLimits = (bytes) => {
  assertGameBytes(bytes);

  return Object.fromEntries(
    LIMIT_NAMES.map((name, position) => [name, readUint16(bytes, MAPINFOS_OFFSET + VIEW_LIMITS_OFFSET + position * LINK_SIZE)])
  );
};

/*
  The pedestrian slots that the game makes agents of a computer player when the level starts, in order. For the
  player p from 1 to the number of players minus 1, they are the pedestrians of group 2 in the slots from the first
  pedestrian of group 2 at or after the slot 8p, as many slots as the byte at offset 114083 says. The game deletes
  the weapons of these pedestrians and writes their health and their status.
*/
export const listComputerAgentSlots = (bytes) => {
  const slots = listPlayerAgents(bytes).flatMap((player) => player.slots);

  return [...new Set(slots)].sort((a, b) => a - b);
};
