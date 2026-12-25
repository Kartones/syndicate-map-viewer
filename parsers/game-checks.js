import { walkableLevels } from "../entities/walkable.js";
import { readPosition } from "./game-edit.js";
import {
  ENTITY_ARRAYS,
  KIND_PEDESTRIAN,
  KIND_WEAPON,
  LAST_PLAYER_SLOT,
  NO_LINK,
  PEDESTRIAN_GROUP_AGENT,
  PEDESTRIAN_GROUP_OFFSET,
  PEDESTRIAN_SLOTS_PER_PLAYER,
  UNITS_PER_LEVEL,
  UNITS_PER_TILE,
  VEHICLE_LINK,
  WEAPON_OWNER_OFFSET,
} from "./game-layout.js";
import {
  countSlots,
  describeEntityAt,
  entityOffset,
  entityRefAt,
  isUsed,
  readEntityLinks,
  readInventory,
  readLink,
  validateLevelLinks,
} from "./game-links.js";
import { parseObjectives } from "./game-objectives.js";
import { hasPosition, listScripts, stepPosition } from "./game-scripts.js";
import { MAX_CARRIED_WEAPONS } from "./game-weapons.js";

/*
  The checks of a level before a save. Each check is a pure function of the bytes of the level file.
  A finding is { category, severity, text, ref }: ref is the entity to show for it, as { kind, index },
  or null. An error is a fault that the editor made. A warning is a fact that can break the level in the game.
  An information is a fact of the game files that is normal there.
*/
export const SEVERITY_ERROR = "error";
export const SEVERITY_WARNING = "warning";
export const SEVERITY_INFO = "info";

export const CHECK_SLOTS_FULL = "slots-full";
export const CHECK_LINKS_NEW = "links-new";
export const CHECK_LINKS_LOADED = "links-loaded";
export const CHECK_OUTSIDE_MAP = "outside-map";
export const CHECK_WEAPON_PLACE = "weapon-place";
export const CHECK_WEAPON_COUNT = "weapon-count";
export const CHECK_OBJECTIVE_TARGET = "objective-target";
export const CHECK_NOT_WALKABLE = "not-walkable";
export const CHECK_FAR_SCRIPT = "far-script";
export const CHECK_PLAYER_SLOTS = "player-slots";
export const CHECK_AGENT_SLOT = "agent-slot";

// A pedestrian that is farther than this from the first point of its script is in the report, in tiles
export const FAR_SCRIPT_TILES = 8;

const DISTANCE_DIGITS = 1;

// The slots 0 to 7 are those of the first player
const LAST_FIRST_PLAYER_SLOT = PEDESTRIAN_SLOTS_PER_PLAYER - 1;

const finding = (category, severity, text, ref = null) => ({ category, severity, text, ref });

const describeRef = ({ kind, index }) => `${kind} ${index}`;

const toRef = ({ kind, index }) => ({ kind, index });

const listUsedRefs = (bytes, kinds = ENTITY_ARRAYS.map(({ kind }) => kind)) =>
  ENTITY_ARRAYS.filter(({ kind }) => kinds.includes(kind)).flatMap(({ kind, count }) =>
    Array.from({ length: count }, (_, index) => ({ kind, index })).filter((ref) => isUsed(bytes, entityOffset(ref)))
  );

const positionOf = (bytes, ref) => readPosition(bytes, entityOffset(ref));

const tileOf = ({ tileI, tileJ, tileK }) => ({
  x: Math.floor(tileI / UNITS_PER_TILE),
  z: Math.floor(tileJ / UNITS_PER_TILE),
  level: Math.floor(tileK / UNITS_PER_LEVEL),
});

const countSlotsOfEachKind = (bytes) => ENTITY_ARRAYS.map(({ kind }) => ({ kind, ...countSlots(bytes, kind) }));

const checkSlots = (slots) =>
  slots
    .filter(({ used, total }) => used === total)
    .map(({ kind, used, total }) =>
      finding(CHECK_SLOTS_FULL, SEVERITY_WARNING, `${kind} slots: ${used} of ${total} in use. A clone needs a free slot.`)
    );

const violationsByBytes = new WeakMap();

// The editor treats level bytes as immutable, so the violations of a byte array are found one time
const listViolations = (bytes) => {
  if (!violationsByBytes.has(bytes)) {
    violationsByBytes.set(bytes, validateLevelLinks(bytes));
  }

  return violationsByBytes.get(bytes);
};

const violationKey = ({ type, offset }) => `${type} ${offset}`;

const countByType = (violations) =>
  [...Map.groupBy(violations, ({ type }) => type)].map(([type, group]) => `${group.length} ${type}`).join(", ");

const describeLoadedLinks = (violations) =>
  violations.length === 0
    ? []
    : [finding(CHECK_LINKS_LOADED, SEVERITY_INFO, `the loaded file has ${violations.length} broken links already: ${countByType(violations)}`)];

/*
  A broken link that the loaded file has is a fact of that file. One that it does not have is a fault of an edit.
*/
const checkLinks = (bytes, loaded) => {
  const loadedKeys = new Set(listViolations(loaded).map(violationKey));
  const [known, added] = [true, false].map((isKnown) =>
    listViolations(bytes).filter((violation) => loadedKeys.has(violationKey(violation)) === isKnown)
  );

  return [
    ...added.map(({ type, offset }) =>
      finding(CHECK_LINKS_NEW, SEVERITY_ERROR, `new broken link (${type}) at ${describeEntityAt(offset)}`, entityRefAt(offset))
    ),
    ...describeLoadedLinks(known),
  ];
};

// An entity stands on the top of a tile, so the level after the highest tile is a valid place
const describeOutside = (map, { x, z, level }) => {
  if (x >= map.xSize || z >= map.zSize) {
    return `is outside the map: tile ${x}, ${z}`;
  }

  return level > map.ySize ? `is above the top level: level ${level}` : null;
};

const checkOutside = (bytes, map) =>
  listUsedRefs(bytes)
    .map((ref) => ({ ref, problem: describeOutside(map, tileOf(positionOf(bytes, ref))) }))
    .filter(({ problem }) => problem !== null)
    .map(({ ref, problem }) => finding(CHECK_OUTSIDE_MAP, SEVERITY_WARNING, `${describeRef(ref)} ${problem}`, ref));

const isInVehicle = (bytes, ref) => readEntityLinks(bytes, ref).some(({ name }) => name === VEHICLE_LINK);

/*
  The tile under a pedestrian, { x, z, level }, when it is a tile of the map: the tile one level below the altitude
*/
const floorTileOf = (bytes, map, ref) => {
  const { x, z, level } = tileOf(positionOf(bytes, ref));
  const floor = { x, z, level: level - 1 };
  const isInside = x < map.xSize && z < map.zSize && floor.level >= 0 && floor.level < map.ySize;

  return isInside ? floor : null;
};

const isFloor = (map, tileTypes, { x, z, level }) => walkableLevels(map.tilesData[x + z * map.xSize], tileTypes).includes(level);

const checkWalkable = (bytes, map, tileTypes) => {
  if (tileTypes === null) {
    return [];
  }

  return listUsedRefs(bytes, [KIND_PEDESTRIAN])
    .filter((ref) => !isInVehicle(bytes, ref))
    .map((ref) => ({ ref, floor: floorTileOf(bytes, map, ref) }))
    .filter(({ floor }) => floor !== null && !isFloor(map, tileTypes, floor))
    .map(({ ref, floor }) =>
      finding(
        CHECK_NOT_WALKABLE,
        SEVERITY_INFO,
        `${describeRef(ref)} stands on a tile that is not a floor by the libsyndicate rule: tile ${floor.x}, ${floor.z}, level ${floor.level}`,
        ref
      )
    );
};

const distanceInTiles = (a, b) => Math.hypot(a.tileI - b.tileI, a.tileJ - b.tileJ) / UNITS_PER_TILE;

const checkScripts = (bytes) =>
  listScripts(bytes)
    .map(({ ref, steps }) => ({ ref, firstPoint: steps.find(hasPosition) }))
    .filter(({ firstPoint }) => firstPoint !== undefined)
    .map(({ ref, firstPoint }) => ({ ref, distance: distanceInTiles(positionOf(bytes, ref), stepPosition(firstPoint)) }))
    .filter(({ distance }) => distance > FAR_SCRIPT_TILES)
    .map(({ ref, distance }) =>
      finding(
        CHECK_FAR_SCRIPT,
        SEVERITY_INFO,
        `${describeRef(ref)} is ${distance.toFixed(DISTANCE_DIGITS)} tiles from the first point of its script`,
        toRef(ref)
      )
    );

const ownerOf = (bytes, weapon) => entityRefAt(readLink(bytes, entityOffset(weapon) + WEAPON_OWNER_OFFSET));

const isCarried = (bytes, ref) => ref.kind === KIND_WEAPON && readLink(bytes, entityOffset(ref) + WEAPON_OWNER_OFFSET) !== NO_LINK;

const describeTargetProblem = (bytes, target) => {
  if (!isUsed(bytes, entityOffset(target))) {
    return [SEVERITY_WARNING, "a slot that is not in use"];
  }

  return isCarried(bytes, target) ? [SEVERITY_INFO, "which a pedestrian carries, so the editor does not draw it"] : null;
};

const checkObjectives = (bytes) =>
  parseObjectives(bytes)
    .filter(({ target }) => target !== null)
    .map(({ index, target }) => ({ index, target, problem: describeTargetProblem(bytes, target) }))
    .filter(({ problem }) => problem !== null)
    .map(({ index, target, problem: [severity, text] }) =>
      finding(CHECK_OBJECTIVE_TARGET, severity, `objective ${index + 1} names ${describeRef(target)}, ${text}`)
    );

const isSamePosition = (a, b) => a.tileI === b.tileI && a.tileJ === b.tileJ && a.tileK === b.tileK;

// The editor does not draw a carried weapon, so the place of the finding is the owner
const checkWeaponPlaces = (bytes) =>
  listUsedRefs(bytes, [KIND_WEAPON])
    .map((weapon) => ({ weapon, owner: ownerOf(bytes, weapon) }))
    .filter(({ weapon, owner }) => owner !== null && !isSamePosition(positionOf(bytes, weapon), positionOf(bytes, owner)))
    .map(({ weapon, owner }) =>
      finding(CHECK_WEAPON_PLACE, SEVERITY_WARNING, `${describeRef(weapon)} is not at the position of its owner, ${describeRef(owner)}`, owner)
    );

const checkWeaponCounts = (bytes) =>
  listUsedRefs(bytes, [KIND_PEDESTRIAN])
    .map((ref) => ({ ref, count: readInventory(bytes, entityOffset(ref)).weapons.length }))
    .filter(({ count }) => count > MAX_CARRIED_WEAPONS)
    .map(({ ref, count }) =>
      finding(CHECK_WEAPON_COUNT, SEVERITY_WARNING, `${describeRef(ref)} carries ${count} weapons. The game files have ${MAX_CARRIED_WEAPONS} at most.`, ref)
    );

const isAgent = (bytes, ref) =>
  isUsed(bytes, entityOffset(ref)) && bytes[entityOffset(ref) + PEDESTRIAN_GROUP_OFFSET] === PEDESTRIAN_GROUP_AGENT;

const describeSlots = (slots) => `${slots.length === 1 ? "slot" : "slots"} ${slots.join(", ")}`;

// Each of the 60 game files has an agent in each of the slots 0 to 7. The game takes the squad of the player from them.
const checkPlayerSlots = (bytes) => {
  const withoutAgent = Array.from({ length: PEDESTRIAN_SLOTS_PER_PLAYER }, (_, index) => index).filter(
    (index) => !isAgent(bytes, { kind: KIND_PEDESTRIAN, index })
  );

  if (withoutAgent.length === 0) {
    return [];
  }

  const text = `the pedestrian slots 0 to ${LAST_FIRST_PLAYER_SLOT} do not all hold an agent (group ${PEDESTRIAN_GROUP_AGENT}): ${describeSlots(withoutAgent)}. In each game file each of these slots holds an agent.`;

  return [finding(CHECK_PLAYER_SLOTS, SEVERITY_WARNING, text)];
};

// Each of the 1844 agents of the 60 game files is in a slot from 0 to 63
const checkAgentSlots = (bytes) =>
  listUsedRefs(bytes, [KIND_PEDESTRIAN])
    .filter((ref) => ref.index > LAST_PLAYER_SLOT && isAgent(bytes, ref))
    .map((ref) =>
      finding(
        CHECK_AGENT_SLOT,
        SEVERITY_INFO,
        `${describeRef(ref)} is an agent (group ${PEDESTRIAN_GROUP_AGENT}) in a slot above ${LAST_PLAYER_SLOT}. In each game file the agents are in the slots 0 to ${LAST_PLAYER_SLOT}.`,
        ref
      )
    );

/*
  The report of a level: { slots, findings }. slots is [{ kind, used, total }] for the four kinds of entities.
  map is the map of the level, tileTypes is the parsed COL01.DAT or null, and loaded is the bytes of the level file
  as the editor loaded it, which decide if a broken link is new.
*/
export const checkLevel = (bytes, { map, tileTypes, loaded }) => {
  const slots = countSlotsOfEachKind(bytes);

  return {
    slots,
    findings: [
      ...checkSlots(slots),
      ...checkPlayerSlots(bytes),
      ...checkAgentSlots(bytes),
      ...checkLinks(bytes, loaded),
      ...checkOutside(bytes, map),
      ...checkWeaponPlaces(bytes),
      ...checkWeaponCounts(bytes),
      ...checkObjectives(bytes),
      ...checkWalkable(bytes, map, tileTypes),
      ...checkScripts(bytes),
    ],
  };
};
