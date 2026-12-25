import { assert } from "../utils/assert.js";
import { SEVERITY_ERROR, SEVERITY_INFO, finding } from "./game-findings.js";
import { listComputerAgentSlots } from "./game-info.js";
import {
  FLAGS_OFFSET,
  FLAG_NOT_ACTIVE,
  FLAG_NOT_DRAWN,
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  NO_LINK,
  PEDESTRIAN_FLAGS_11_OFFSET,
  PEDESTRIAN_SCRIPT_START_OFFSET,
  PEDESTRIAN_SLOTS_PER_PLAYER,
  SUBTYPE_OFFSET,
  TILE_I_OFFSET,
  TILE_J_OFFSET,
  arrayOfKind,
} from "./game-layout.js";
import { describeEntityAt, entityOffset, entityRefAt, isUsed, readInventory, readLink, readUint16, writeLink, writeUint16 } from "./game-links.js";
import {
  REASON_OUTSIDE,
  REASON_UNUSED,
  checkCarriedWeapons,
  checkEntity,
  checkMoveTarget,
  isInsideMap,
  readPosition,
  relocate,
} from "./game-lists.js";
import { findTrainReason } from "./game-trains.js";
import { describeVehicleState, vehicleFamilyName } from "./game-vehicles.js";

/*
  The pedestrians inside a vehicle (see "A pedestrian inside a vehicle" in doc/level-file-research.md).
  What the 60 level files show for their 112 drivers and 20 passengers:
  - A driver has byte 10 = 5, +36 names the vehicle and the vehicle names the driver at +28. Byte 85 is byte 40 of
    the vehicle. The status is 3 (102), 5 (4), 40 (4) or 13 (2): each driver has a script and is in a step of it.
  - A passenger has the status 8, byte 10 = 13 and +88 = 6. +36 names the pedestrian before it in the chain, and
    that pedestrian names it at +34. +52 and +54 hold the x and the y of the vehicle, and +44 names the vehicle.
  - Each one has the x and the y of the vehicle and is in the list of that tile. 130 have its altitude too. The
    two others drive a train head. The carried weapons are at the position of their owner.
  - The direction of an occupant has no relation to the direction of the vehicle.
  - The 20 passengers are in 3 large armored vehicles, behind a driver. No train car holds a pedestrian.
  - No occupant is in the slots 0 to 7, and none is an agent (group 2).
  The code of the game that puts a pedestrian in a vehicle also clears +84 and the word at +12, and writes the x and
  the y of the vehicle to +52 and +54 for a driver too. The code that takes it out puts byte 86 into byte 85. The
  default status of a pedestrian comes from the code too: 29 with bit 16 of byte 11, else 1 with a script, else 0.
  Nothing here was tested in the game.
*/
export const ROLE_DRIVER = "driver";
export const ROLE_PASSENGER = "passenger";

export const CHECK_SEAT_CHAIN = "seat-chain";
export const CHECK_SEAT_PLACE = "seat-place";
export const CHECK_SEAT_STATE = "seat-state";

const HIT_FLAGS_OFFSET = 12;
const STATUS_OFFSET = 25;
const NEXT_OCCUPANT_OFFSET = 34;
const PREVIOUS_OCCUPANT_OFFSET = 36;
const TARGET_OFFSET = 44;
const ENTERED_X_OFFSET = 52;
const ENTERED_Y_OFFSET = 54;
const CURRENT_SPEED_OFFSET = 84;
const SPEED_IN_USE_OFFSET = 85;
const SPEED_ON_FOOT_OFFSET = 86;
const NEXT_STATUS_OFFSET = 88;
const VEHICLE_FIRST_OCCUPANT_OFFSET = 28;
const VEHICLE_TOP_SPEED_OFFSET = 40;

const FLAGS_ON_MAP = 4;
const FLAGS_DRIVER = FLAGS_ON_MAP | FLAG_NOT_DRAWN;
const FLAGS_PASSENGER = FLAGS_DRIVER | FLAG_NOT_ACTIVE;
const FLAG_DEAD = 1;
const FLAG_WALKS_AROUND = 16;

const STATUS_STANDS = 0;
const STATUS_RUNS_SCRIPT = 1;
const STATUS_PASSENGER = 8;
const STATUS_DEAD = 26;
const STATUS_WALKS_AROUND = 29;
const NEXT_STATUS_OF_PASSENGER = 6;

// The statuses that the code of the game gives to a pedestrian with no action: a passenger that leaves gets one of them
const DEFAULT_STATUSES = Object.freeze([STATUS_STANDS, STATUS_RUNS_SCRIPT, STATUS_WALKS_AROUND]);

// The default statuses, and the statuses of the 112 drivers of the game files: 3, 5, 13 and 40
const DRIVER_STATUSES = Object.freeze([0, 1, 3, 5, 13, 29, 40]);

const TRAIN_FAMILY_NAMES = Object.freeze(["train head", "train car"]);
const STATE_BURNING = "burning";
const STATE_WRECK = "wreck";
const LAST_SQUAD_BLOCK_SLOT = PEDESTRIAN_SLOTS_PER_PLAYER - 1;

// The largest positions that the level file can hold. The editor checks the size of the loaded map itself.
const FILE_MAP_SIZE = Object.freeze({ xSize: 128, ySize: 512, zSize: 128 });

const REASON_NOT_A_PEDESTRIAN = "only a pedestrian gets in a vehicle";
const REASON_DEAD = "it is dead";
const REASON_NOT_INSIDE = "it is not inside a vehicle";
const REASON_SQUAD_BLOCK = `the slots 0 to ${LAST_SQUAD_BLOCK_SLOT} belong to the human player: the game deletes the pedestrians of these slots that are not in the squad`;

const WARNING_COMPUTER_AGENT =
  "The setup of the level makes this pedestrian an agent of a computer player. From the game code, the game sets its status to 0 when the level starts. No agent of the game files is inside a vehicle, so what the game does with it is not known.";
const WARNING_WANDERING_DRIVER = `This pedestrian walks around (status ${STATUS_WALKS_AROUND}). No driver of the game files has this status, so what the game does with it is not known.`;

const listNumbers = (numbers) => `${numbers.slice(0, -1).join(", ")} or ${numbers.at(-1)}`;

const describeRef = ({ kind, index }) => `${kind} ${index}`;

const isUsedKind = (bytes, offset, kind) => entityRefAt(offset)?.kind === kind && isUsed(bytes, offset);

const readPrevious = (bytes, offset) => readLink(bytes, offset + PREVIOUS_OCCUPANT_OFFSET);

const readNextOccupant = (bytes, offset) => readLink(bytes, offset + NEXT_OCCUPANT_OFFSET);

/*
  The pedestrians of the chain of a vehicle, as file offsets: the vehicle names the first one, and each one names
  the next one. The walk stops at a link that is not a pedestrian in use and at a pedestrian that does not name the
  one before it: isSound is then false. A loop stops there too, because a pedestrian names one pedestrian before it.
*/
const walkChain = (bytes, vehicleOffset) => {
  const chain = [];
  let previous = vehicleOffset;
  let current = readLink(bytes, vehicleOffset + VEHICLE_FIRST_OCCUPANT_OFFSET);

  while (current !== NO_LINK && isUsedKind(bytes, current, KIND_PEDESTRIAN) && readPrevious(bytes, current) === previous) {
    chain.push(current);
    previous = current;
    current = readNextOccupant(bytes, current);
  }

  return { chain, isSound: current === NO_LINK };
};

/*
  The pedestrians inside the vehicle ref: { driver, passengers, isSound }. driver is the pedestrian that the vehicle
  names, as { kind, index }, or null. passengers are the pedestrians behind it, in the order of the chain. isSound is
  false when a link of the chain breaks the rule: the chain ends there.
*/
export const readOccupants = (bytes, vehicleRef) => {
  const { chain, isSound } = walkChain(bytes, entityOffset(vehicleRef));
  const [driver = null, ...passengers] = chain.map(entityRefAt);

  return { driver, passengers, isSound };
};

// The vehicle at the start of the chain of the fields at +36, as a file offset, or null when the chain reaches none
const findVehicleOffset = (bytes, pedestrianOffset) => {
  const seen = new Set();
  let current = readPrevious(bytes, pedestrianOffset);

  while (isUsedKind(bytes, current, KIND_PEDESTRIAN) && !seen.has(current)) {
    seen.add(current);
    current = readPrevious(bytes, current);
  }

  return isUsedKind(bytes, current, KIND_VEHICLE) ? current : null;
};

const isVehicleOffset = (offset) => entityRefAt(offset)?.kind === KIND_VEHICLE;

/*
  The seat of the pedestrian ref, or null when it is not inside a vehicle: { vehicle, role, isSound }. A pedestrian
  whose field at +36 names a vehicle is the driver, and one that names a pedestrian is a passenger. vehicle is null
  when the chain reaches no vehicle. isSound is false when the chain of the vehicle does not hold the pedestrian.
*/
export const readSeat = (bytes, ref) => {
  const offset = entityOffset(ref);

  if (ref.kind !== KIND_PEDESTRIAN || readPrevious(bytes, offset) === NO_LINK) {
    return null;
  }

  const vehicleOffset = findVehicleOffset(bytes, offset);
  const role = isVehicleOffset(readPrevious(bytes, offset)) ? ROLE_DRIVER : ROLE_PASSENGER;
  const chain = vehicleOffset === null ? { chain: [], isSound: false } : walkChain(bytes, vehicleOffset);

  return {
    vehicle: vehicleOffset === null ? null : entityRefAt(vehicleOffset),
    role,
    isSound: chain.isSound && chain.chain.includes(offset),
  };
};

const describeBrokenChain = (vehicleRef) => `the seat links of ${describeRef(vehicleRef)} are broken`;

const isDead = (bytes, offset) => (bytes[offset + PEDESTRIAN_FLAGS_11_OFFSET] & FLAG_DEAD) !== 0 || bytes[offset + STATUS_OFFSET] === STATUS_DEAD;

const checkPedestrianState = (bytes, ref) => {
  const offset = entityOffset(ref);
  const seat = readSeat(bytes, ref);

  if (seat !== null) {
    return `it is inside ${seat.vehicle === null ? describeEntityAt(readPrevious(bytes, offset)) : describeRef(seat.vehicle)} already`;
  }

  if (isDead(bytes, offset)) {
    return REASON_DEAD;
  }

  if (bytes[offset + FLAGS_OFFSET] !== FLAGS_ON_MAP) {
    return `its byte 10 is ${bytes[offset + FLAGS_OFFSET]}, and a pedestrian on the map has ${FLAGS_ON_MAP}`;
  }

  return ref.index <= LAST_SQUAD_BLOCK_SLOT ? REASON_SQUAD_BLOCK : null;
};

const checkVehicleState = (bytes, vehicleRef) => {
  const subtype = bytes[entityOffset(vehicleRef) + SUBTYPE_OFFSET];
  const name = describeRef(vehicleRef);
  const family = vehicleFamilyName(subtype);
  const state = describeVehicleState(subtype);

  if (family === null) {
    return `the subtype ${subtype} of ${name} is not known`;
  }

  if (TRAIN_FAMILY_NAMES.includes(family)) {
    return `${name} is a ${family}: the editor does not change a train`;
  }

  if (state === STATE_BURNING) {
    return `${name} burns`;
  }

  return state === STATE_WRECK ? `${name} is a wreck` : findTrainReason(bytes, vehicleRef);
};

const checkStatus = (bytes, ref, role) => {
  const status = bytes[entityOffset(ref) + STATUS_OFFSET];

  if (role === ROLE_DRIVER) {
    return DRIVER_STATUSES.includes(status) ? null : `its status is ${status}: a driver of the game files has the status ${listNumbers(DRIVER_STATUSES)}`;
  }

  return DEFAULT_STATUSES.includes(status)
    ? null
    : `its status is ${status}: a passenger gets the status ${STATUS_PASSENGER}, so only the status ${listNumbers(DEFAULT_STATUSES)} can come back`;
};

const roleOfNext = ({ driver }) => (driver === null ? ROLE_DRIVER : ROLE_PASSENGER);

const checkSeatOf = (bytes, ref, vehicleRef) => {
  const occupants = readOccupants(bytes, vehicleRef);

  return occupants.isSound ? checkStatus(bytes, ref, roleOfNext(occupants)) : describeBrokenChain(vehicleRef);
};

const checkKinds = (bytes, ref, vehicleRef) => {
  if (ref.kind !== KIND_PEDESTRIAN) {
    return REASON_NOT_A_PEDESTRIAN;
  }

  if (vehicleRef.kind !== KIND_VEHICLE) {
    return `${describeRef(vehicleRef)} is not a vehicle`;
  }

  if (!isUsed(bytes, entityOffset(ref))) {
    return REASON_UNUSED;
  }

  return isUsed(bytes, entityOffset(vehicleRef)) ? null : `${describeRef(vehicleRef)} is not in use`;
};

const checkRelocation = (bytes, ref, position) =>
  checkEntity(bytes, ref) ?? checkCarriedWeapons(bytes, ref) ?? checkMoveTarget(bytes, entityOffset(ref), position);

/*
  Returns the reason why the pedestrian ref cannot get in the vehicle, or null when it can. The first pedestrian of
  a vehicle becomes its driver, and each later one a passenger at the end of the chain.
*/
export const checkEnterVehicle = (bytes, ref, vehicleRef) =>
  checkKinds(bytes, ref, vehicleRef) ??
  checkPedestrianState(bytes, ref) ??
  checkVehicleState(bytes, vehicleRef) ??
  checkSeatOf(bytes, ref, vehicleRef) ??
  checkRelocation(bytes, ref, readPosition(bytes, entityOffset(vehicleRef)));

const listMovedOffsets = (bytes, offset) => [offset, ...readInventory(bytes, offset).weapons];

// What the code of the game writes to each pedestrian that gets in, and the target that the game files show
const writeEnteredFields = (bytes, offset, vehicleOffset) => {
  writeUint16(bytes, offset + HIT_FLAGS_OFFSET, 0);
  writeUint16(bytes, offset + NEXT_OCCUPANT_OFFSET, NO_LINK);
  writeUint16(bytes, offset + ENTERED_X_OFFSET, readUint16(bytes, vehicleOffset + TILE_I_OFFSET));
  writeUint16(bytes, offset + ENTERED_Y_OFFSET, readUint16(bytes, vehicleOffset + TILE_J_OFFSET));
  bytes[offset + CURRENT_SPEED_OFFSET] = 0;

  if (DEFAULT_STATUSES.includes(bytes[offset + STATUS_OFFSET])) {
    writeLink(bytes, offset + TARGET_OFFSET, vehicleOffset);
  }
};

const seatDriver = (bytes, offset, vehicleOffset) => {
  bytes[offset + FLAGS_OFFSET] = FLAGS_DRIVER;
  bytes[offset + SPEED_IN_USE_OFFSET] = bytes[vehicleOffset + VEHICLE_TOP_SPEED_OFFSET];
  writeLink(bytes, offset + PREVIOUS_OCCUPANT_OFFSET, vehicleOffset);
  writeLink(bytes, vehicleOffset + VEHICLE_FIRST_OCCUPANT_OFFSET, offset);
};

const seatPassenger = (bytes, offset, lastOffset) => {
  bytes[offset + FLAGS_OFFSET] = FLAGS_PASSENGER;
  bytes[offset + STATUS_OFFSET] = STATUS_PASSENGER;
  bytes[offset + NEXT_STATUS_OFFSET] = NEXT_STATUS_OF_PASSENGER;
  writeLink(bytes, offset + PREVIOUS_OCCUPANT_OFFSET, lastOffset);
  writeLink(bytes, lastOffset + NEXT_OCCUPANT_OFFSET, offset);
};

/*
  Returns new level bytes with the pedestrian ref inside the vehicle: the driver when the vehicle has none, else a
  passenger at the end of the chain. The pedestrian and its weapons get the position of the vehicle and go into the
  list of that tile. A driver keeps its status. The edit must pass checkEnterVehicle.
*/
export const enterVehicle = (bytes, ref, vehicleRef) => {
  const reason = checkEnterVehicle(bytes, ref, vehicleRef);

  assert(reason === null, `Cannot put ${describeRef(ref)} in ${describeRef(vehicleRef)}: ${reason}`);

  const entered = bytes.slice();
  const offset = entityOffset(ref);
  const vehicleOffset = entityOffset(vehicleRef);
  const { chain } = walkChain(bytes, vehicleOffset);

  relocate(entered, listMovedOffsets(bytes, offset), readPosition(bytes, vehicleOffset));
  writeEnteredFields(entered, offset, vehicleOffset);

  if (chain.length === 0) {
    seatDriver(entered, offset, vehicleOffset);
  } else {
    seatPassenger(entered, offset, chain.at(-1));
  }

  return entered;
};

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

const checkSeat = (bytes, ref) => {
  const seat = readSeat(bytes, ref);

  if (seat === null) {
    return REASON_NOT_INSIDE;
  }

  if (!seat.isSound) {
    return seat.vehicle === null ? `the seat links of ${describeRef(ref)} are broken` : describeBrokenChain(seat.vehicle);
  }

  const { passengers } = readOccupants(bytes, seat.vehicle);
  const leavesPassengers = seat.role === ROLE_DRIVER && passengers.length > 0;

  return leavesPassengers
    ? `it is the driver of ${describeRef(seat.vehicle)}, which has ${plural(passengers.length, "passenger")}: take the passengers out first`
    : null;
};

/*
  Returns the reason why the pedestrian ref cannot leave its vehicle to the position { tileI, tileJ, tileK }, or
  null when it can. mapSize is { xSize, ySize, zSize } of the map of the level. A driver leaves only an empty chain.
*/
export const checkLeaveVehicle = (bytes, ref, position, mapSize = FILE_MAP_SIZE) => {
  const reason = checkSeat(bytes, ref);

  if (reason !== null) {
    return reason;
  }

  return isInsideMap(position, mapSize) ? checkRelocation(bytes, ref, position) : REASON_OUTSIDE;
};

// The rule of the code of the game for a pedestrian with no action
const defaultStatus = (bytes, offset) => {
  if ((bytes[offset + PEDESTRIAN_FLAGS_11_OFFSET] & FLAG_WALKS_AROUND) !== 0) {
    return STATUS_WALKS_AROUND;
  }

  return readUint16(bytes, offset + PEDESTRIAN_SCRIPT_START_OFFSET) === 0 ? STATUS_STANDS : STATUS_RUNS_SCRIPT;
};

const leaveChain = (bytes, offset) => {
  const previous = readPrevious(bytes, offset);
  const next = readNextOccupant(bytes, offset);
  const nextField = isVehicleOffset(previous) ? VEHICLE_FIRST_OCCUPANT_OFFSET : NEXT_OCCUPANT_OFFSET;

  writeLink(bytes, previous + nextField, next);

  if (next !== NO_LINK) {
    writeLink(bytes, next + PREVIOUS_OCCUPANT_OFFSET, previous);
  }
};

const writeLeftFields = (bytes, offset) => {
  [HIT_FLAGS_OFFSET, NEXT_OCCUPANT_OFFSET, PREVIOUS_OCCUPANT_OFFSET, ENTERED_X_OFFSET, ENTERED_Y_OFFSET].forEach((field) =>
    writeUint16(bytes, offset + field, 0)
  );
  bytes[offset + FLAGS_OFFSET] = FLAGS_ON_MAP;
  bytes[offset + CURRENT_SPEED_OFFSET] = 0;
  bytes[offset + SPEED_IN_USE_OFFSET] = bytes[offset + SPEED_ON_FOOT_OFFSET];
};

// The inverse of the target that enterVehicle writes: a pedestrian in a step of its script keeps its target
const clearVehicleTarget = (bytes, offset, vehicleOffset) => {
  const hasDefaultStatus = DEFAULT_STATUSES.includes(bytes[offset + STATUS_OFFSET]);

  if (hasDefaultStatus && readLink(bytes, offset + TARGET_OFFSET) === vehicleOffset) {
    writeLink(bytes, offset + TARGET_OFFSET, NO_LINK);
  }
};

const writeDefaultStatus = (bytes, offset) => {
  const status = defaultStatus(bytes, offset);

  bytes[offset + STATUS_OFFSET] = status;
  bytes[offset + NEXT_STATUS_OFFSET] = status;
};

/*
  Returns new level bytes with the pedestrian ref out of its vehicle, at the position { tileI, tileJ, tileK }, with
  its weapons. A driver keeps its status. A passenger gets the default status of the code of the game: 29 with bit 16
  of byte 11, else 1 with a script, else 0. The edit must pass checkLeaveVehicle.
*/
export const leaveVehicle = (bytes, ref, position) => {
  const reason = checkLeaveVehicle(bytes, ref, position);

  assert(reason === null, `Cannot take ${describeRef(ref)} out: ${reason}`);

  const left = bytes.slice();
  const offset = entityOffset(ref);
  const { vehicle, role } = readSeat(bytes, ref);

  leaveChain(left, offset);
  writeLeftFields(left, offset);

  if (role === ROLE_PASSENGER) {
    writeDefaultStatus(left, offset);
  }

  clearVehicleTarget(left, offset, entityOffset(vehicle));

  relocate(left, listMovedOffsets(bytes, offset), position);

  return left;
};

const listUsedRefs = (bytes, kind) =>
  Array.from({ length: arrayOfKind(kind).count }, (_, index) => ({ kind, index })).filter((ref) => isUsed(bytes, entityOffset(ref)));

const isAtVehicle = (bytes, offset, vehicleOffset) =>
  [TILE_I_OFFSET, TILE_J_OFFSET].every((field) => readUint16(bytes, offset + field) === readUint16(bytes, vehicleOffset + field));

const describeLostOccupant = (bytes, vehicleOffset, chain) => {
  const lost = listUsedRefs(bytes, KIND_PEDESTRIAN)
    .map(entityOffset)
    .find((offset) => readPrevious(bytes, offset) === vehicleOffset && !chain.includes(offset));

  return lost === undefined ? null : `${describeEntityAt(lost)} names it as its vehicle, and its seat links do not hold that pedestrian`;
};

const describeCarriedProblem = (bytes, vehicleOffset, offset) => {
  const name = describeEntityAt(offset);

  if (!isAtVehicle(bytes, offset, vehicleOffset)) {
    return `${name} inside it is not at its position`;
  }

  const reason = checkEntity(bytes, entityRefAt(offset)) ?? checkCarriedWeapons(bytes, entityRefAt(offset));

  return reason === null ? null : `${name} inside it: ${reason}`;
};

const describeBrokenCarry = (bytes, vehicleOffset) =>
  `it carries ${describeEntityAt(readLink(bytes, vehicleOffset + VEHICLE_FIRST_OCCUPANT_OFFSET))}, and their seat links are broken`;

/*
  Returns the reason why the vehicle ref cannot move with the pedestrians inside it, or null when it can: the chain
  is sound, and each occupant is at the x and the y of the vehicle and can leave the list of its tile with its weapons
*/
export const checkOccupantsMove = (bytes, vehicleRef) => {
  const vehicleOffset = entityOffset(vehicleRef);
  const { chain, isSound } = walkChain(bytes, vehicleOffset);

  if (!isSound) {
    return describeBrokenCarry(bytes, vehicleOffset);
  }

  const problem = chain.map((offset) => describeCarriedProblem(bytes, vehicleOffset, offset)).find((reason) => reason !== null);

  return problem ?? describeLostOccupant(bytes, vehicleOffset, chain);
};

/*
  The file offsets of the pedestrians inside the vehicle ref and of their weapons, in the order of the chain: each
  weapon is after its owner. They move with the vehicle.
*/
export const listOccupantOffsets = (bytes, vehicleRef) =>
  walkChain(bytes, entityOffset(vehicleRef)).chain.flatMap((offset) => listMovedOffsets(bytes, offset));

/*
  Writes the x and the y of the vehicle ref to the fields at +52 and +54 of each passenger, like in the game files.
  bytes is a copy that the caller owns. A driver keeps the place where it got in.
*/
export const followVehicle = (bytes, vehicleRef) => {
  const vehicleOffset = entityOffset(vehicleRef);
  const [, ...passengers] = walkChain(bytes, vehicleOffset).chain;

  passengers.forEach((offset) => {
    writeUint16(bytes, offset + ENTERED_X_OFFSET, readUint16(bytes, vehicleOffset + TILE_I_OFFSET));
    writeUint16(bytes, offset + ENTERED_Y_OFFSET, readUint16(bytes, vehicleOffset + TILE_J_OFFSET));
  });
};

const isOrBecomesDriver = (bytes, ref, vehicleRef) => {
  const seat = readSeat(bytes, ref);

  if (seat !== null) {
    return seat.role === ROLE_DRIVER;
  }

  return vehicleRef !== null && readOccupants(bytes, vehicleRef).driver === null;
};

/*
  What the user must know before the pedestrian ref gets in a vehicle, as sentences. vehicleRef is the vehicle that
  it gets in, or null: the warning about a driver needs it for a pedestrian that is not inside a vehicle.
  The editor permits an agent of a computer player, because the loader of the game changes only its status, its
  health and its weapons. It refuses the slots 0 to 7 (see checkEnterVehicle).
*/
export const listSeatWarnings = (bytes, ref, vehicleRef = null) => {
  if (ref.kind !== KIND_PEDESTRIAN || !isUsed(bytes, entityOffset(ref))) {
    return [];
  }

  const walksAround = bytes[entityOffset(ref) + STATUS_OFFSET] === STATUS_WALKS_AROUND;

  return [
    ...(listComputerAgentSlots(bytes).includes(ref.index) ? [WARNING_COMPUTER_AGENT] : []),
    ...(walksAround && isOrBecomesDriver(bytes, ref, vehicleRef) ? [WARNING_WANDERING_DRIVER] : []),
  ];
};

const describeChainEnd = (bytes, vehicleOffset, chain) => {
  const last = chain.at(-1) ?? vehicleOffset;
  const field = chain.length === 0 ? VEHICLE_FIRST_OCCUPANT_OFFSET : NEXT_OCCUPANT_OFFSET;
  const named = readLink(bytes, last + field);
  const subject = chain.length === 0 ? "it" : describeEntityAt(last);

  return `${subject} names ${describeEntityAt(named)}, which does not name it`;
};

const findChainProblems = (bytes) =>
  listUsedRefs(bytes, KIND_VEHICLE)
    .map((ref) => ({ ref, ...walkChain(bytes, entityOffset(ref)) }))
    .filter(({ isSound }) => !isSound)
    .map(({ ref, chain }) => ({
      category: CHECK_SEAT_CHAIN,
      text: `${describeBrokenChain(ref)}: ${describeChainEnd(bytes, entityOffset(ref), chain)}`,
      ref,
    }));

const findLostOccupants = (bytes) =>
  listUsedRefs(bytes, KIND_PEDESTRIAN)
    .map((ref) => ({ ref, seat: readSeat(bytes, ref) }))
    .filter(({ seat }) => seat !== null && !seat.isSound)
    .map(({ ref, seat }) => ({
      category: CHECK_SEAT_CHAIN,
      text: `${describeRef(ref)} names ${describeEntityAt(readPrevious(bytes, entityOffset(ref)))} at +${PREVIOUS_OCCUPANT_OFFSET}, and the chain of ${seat.vehicle === null ? "no vehicle" : "that vehicle"} does not hold it`,
      ref,
    }));

const hasDriverState = (bytes, offset, vehicleOffset) =>
  bytes[offset + FLAGS_OFFSET] === FLAGS_DRIVER && bytes[offset + SPEED_IN_USE_OFFSET] === bytes[vehicleOffset + VEHICLE_TOP_SPEED_OFFSET];

const hasPassengerState = (bytes, offset) => bytes[offset + FLAGS_OFFSET] === FLAGS_PASSENGER && bytes[offset + STATUS_OFFSET] === STATUS_PASSENGER;

const describeStateProblem = (bytes, vehicleRef, offset, position) => {
  const who = describeEntityAt(offset);
  const vehicle = describeRef(vehicleRef);

  if (position === 0) {
    return hasDriverState(bytes, offset, entityOffset(vehicleRef))
      ? null
      : `${who} drives ${vehicle} and does not have byte 10 = ${FLAGS_DRIVER} and the speed of the vehicle at +${SPEED_IN_USE_OFFSET}`;
  }

  return hasPassengerState(bytes, offset)
    ? null
    : `${who} is a passenger of ${vehicle} and does not have the status ${STATUS_PASSENGER} and byte 10 = ${FLAGS_PASSENGER}`;
};

const findOccupantProblems = (bytes, vehicleRef) => {
  const vehicleOffset = entityOffset(vehicleRef);

  return walkChain(bytes, vehicleOffset).chain.flatMap((offset, position) => {
    const ref = entityRefAt(offset);
    const place = isAtVehicle(bytes, offset, vehicleOffset)
      ? null
      : `${describeEntityAt(offset)} is inside ${describeRef(vehicleRef)} and is not at its position`;
    const state = describeStateProblem(bytes, vehicleRef, offset, position);

    return [
      ...(place === null ? [] : [{ category: CHECK_SEAT_PLACE, text: place, ref }]),
      ...(state === null ? [] : [{ category: CHECK_SEAT_STATE, text: state, ref }]),
    ];
  });
};

const findProblems = (bytes) => [
  ...findChainProblems(bytes),
  ...findLostOccupants(bytes),
  ...listUsedRefs(bytes, KIND_VEHICLE).flatMap((ref) => findOccupantProblems(bytes, ref)),
];

/*
  The findings about the pedestrians inside a vehicle, for the check report: a broken chain, an occupant that is
  not at the x and the y of its vehicle, and an occupant without the bytes of its role. loaded is the level as the
  editor loaded it: a problem that the loaded file has is an information, and a new one is an error.
*/
export const checkOccupantFindings = (bytes, loaded) => {
  const known = new Set(findProblems(loaded).map(({ text }) => text));

  return findProblems(bytes).map(({ category, text, ref }) =>
    known.has(text)
      ? finding(category, SEVERITY_INFO, `the loaded file has this already: ${text}`, ref)
      : finding(category, SEVERITY_ERROR, text, ref)
  );
};
