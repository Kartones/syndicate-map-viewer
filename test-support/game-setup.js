import { buildEmptyLevel, pedestrianAt } from "./game-level.js";

/*
  Builders for the tests of the setup of the computer players. The offsets are literals on purpose.
*/
const TYPE_BYTE = 24;
const GROUP_BYTE = 28;

// Makes each pedestrian slot of the list a pedestrian in use of the group, with no list of a tile
export const fillSlots = (bytes, slots, group) => {
  slots.forEach((slot) => {
    bytes[pedestrianAt(slot) + TYPE_BYTE] = 1;
    bytes[pedestrianAt(slot) + GROUP_BYTE] = group;
  });

  return bytes;
};

export const range = (first, count) => Array.from({ length: count }, (_, position) => first + position);

/*
  A level with the 8 setup bytes at 114082, agents (group 2) in agentSlots and civilians (group 1) in otherSlots
*/
export const buildSetupLevel = (setup, agentSlots = [], otherSlots = []) => {
  const bytes = buildEmptyLevel();

  bytes.set(setup, 114082);
  fillSlots(bytes, agentSlots, 2);
  fillSlots(bytes, otherSlots, 1);

  return bytes;
};
