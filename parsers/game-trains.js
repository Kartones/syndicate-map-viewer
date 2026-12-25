import { KIND_VEHICLE, NO_LINK, VEHICLE_FOLLOWS_OFFSET, arrayOfKind } from "./game-layout.js";
import { describeEntityAt, entityOffset, isUsed, readLink } from "./game-links.js";

/*
  The cars of a train (see doc/level-file-research.md). A car names the vehicle in front of it in its field at
  offset 32, and in each turn the game puts the car at the position of that vehicle plus the distance of the fields
  at the offsets 34, 36 and 38. So the editor does not move or turn one vehicle of a train.
*/
const listVehicleOffsets = () => {
  const { offset, count, entrySize } = arrayOfKind(KIND_VEHICLE);

  return Array.from({ length: count }, (_, index) => offset + index * entrySize);
};

const readFollowed = (bytes, offset) => readLink(bytes, offset + VEHICLE_FOLLOWS_OFFSET);

const findFollower = (bytes, offset) =>
  listVehicleOffsets().find((vehicle) => isUsed(bytes, vehicle) && readFollowed(bytes, vehicle) === offset) ?? null;

const describeRelation = (bytes, offset) => {
  const followed = readFollowed(bytes, offset);

  if (followed !== NO_LINK) {
    return `it follows ${describeEntityAt(followed)}`;
  }

  const follower = findFollower(bytes, offset);

  return follower === null ? null : `${describeEntityAt(follower)} follows it`;
};

/*
  Returns the reason why the entity ref cannot change alone because it is a vehicle of a train, or null
*/
export const findTrainReason = (bytes, ref) => {
  const relation = ref.kind === KIND_VEHICLE ? describeRelation(bytes, entityOffset(ref)) : null;

  return relation === null ? null : `it is part of a train: ${relation}`;
};
