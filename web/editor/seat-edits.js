import { readPosition } from "../../parsers/game-edit.js";
import { KIND_PEDESTRIAN, KIND_VEHICLE } from "../../parsers/game-layout.js";
import { entityOffset } from "../../parsers/game-links.js";
import { checkEnterVehicle, checkLeaveVehicle, enterVehicle, leaveVehicle, readSeat } from "../../parsers/game-occupants.js";
import { NEXT_TILE_OFFSETS, offsetPosition } from "./entity-tools.js";

/*
  The edits that put a pedestrian in a vehicle and take it out (see parsers/game-occupants.js). Each plan returns
  { level, reason }: with a reason the level is the one that came in.
*/
export const EDIT_SEAT_ENTER = "seat-enter";
export const EDIT_SEAT_LEAVE = "seat-leave";

const REASON_NO_PEDESTRIAN = "select a pedestrian with the Entities tool first";
const REASON_NO_VEHICLE = "select a vehicle of the list";
const WHOLE_NUMBER = /^\d+$/;

const refused = (level, reason) => ({ level, reason });

const toPedestrian = (index) => ({ kind: KIND_PEDESTRIAN, index });

const selectedPedestrian = (selection) => (selection?.kind === KIND_PEDESTRIAN ? toPedestrian(selection.index) : null);

const toSlot = (value) => (WHOLE_NUMBER.test(String(value)) ? Number(value) : null);

const planEnter = (level, { vehicle }, { selection }) => {
  const ref = selectedPedestrian(selection);
  const slot = toSlot(vehicle);

  if (ref === null) {
    return refused(level, REASON_NO_PEDESTRIAN);
  }

  if (slot === null) {
    return refused(level, REASON_NO_VEHICLE);
  }

  const vehicleRef = { kind: KIND_VEHICLE, index: slot };
  const reason = checkEnterVehicle(level, ref, vehicleRef);

  return reason === null ? { level: enterVehicle(level, ref, vehicleRef), reason, selection: ref } : refused(level, reason);
};

// The pedestrian has the position of its vehicle, so the tiles next to the pedestrian are those next to the vehicle
const listLeaveAttempts = (level, ref, mapSize) => {
  const start = readPosition(level, entityOffset(ref));

  return NEXT_TILE_OFFSETS.map((offset) => {
    const position = offsetPosition(start, offset);

    return { position, reason: checkLeaveVehicle(level, ref, position, mapSize) };
  });
};

/*
  Returns the reason why the pedestrian ref cannot leave its vehicle to a tile next to it, or null when one tile
  accepts it. The reason is the one of the first tile.
*/
export const checkLeaveNear = (level, ref, mapSize) => {
  if (readSeat(level, ref) === null) {
    return checkLeaveVehicle(level, ref, readPosition(level, entityOffset(ref)), mapSize);
  }

  const attempts = listLeaveAttempts(level, ref, mapSize);

  return attempts.some(({ reason }) => reason === null) ? null : attempts[0].reason;
};

const planLeave = (level, { pedestrian }, { selection, map }) => {
  const ref = pedestrian === undefined ? selectedPedestrian(selection) : toPedestrian(pedestrian);

  if (ref === null) {
    return refused(level, REASON_NO_PEDESTRIAN);
  }

  const reason = checkLeaveNear(level, ref, map);

  if (reason !== null) {
    return refused(level, reason);
  }

  const { position } = listLeaveAttempts(level, ref, map).find((attempt) => attempt.reason === null);

  return { level: leaveVehicle(level, ref, position), reason, selection: ref };
};

export const SEAT_EDITS = Object.freeze({
  [EDIT_SEAT_ENTER]: Object.freeze({ verb: "put the pedestrian in the vehicle", plan: planEnter }),
  [EDIT_SEAT_LEAVE]: Object.freeze({ verb: "take the pedestrian out of the vehicle", plan: planLeave }),
});
