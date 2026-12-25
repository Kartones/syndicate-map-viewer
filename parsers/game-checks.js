import { findFloor } from "../entities/floor.js";
import { REASON_BORDER, isBorderTile, readPosition } from "./game-edit.js";
import { assertGameBytes } from "./game-bytes.js";
import { HIDING_TILE, isInHidingTile } from "./game-drawing.js";
import { SEVERITY_ERROR, SEVERITY_INFO, SEVERITY_WARNING, finding } from "./game-findings.js";
import { createFloorWorld } from "./game-floor.js";
import {
  ENTITY_ARRAYS,
  FLAGS_OFFSET,
  FLAG_NOT_ACTIVE,
  FLAG_NOT_DRAWN,
  KIND_PEDESTRIAN,
  KIND_WEAPON,
  LAST_PLAYER_SLOT,
  NO_LINK,
  PEDESTRIAN_GROUP_AGENT,
  PEDESTRIAN_GROUP_OFFSET,
  PEDESTRIAN_SLOTS_PER_PLAYER,
  PEDESTRIAN_STATUS_OFFSET,
  UNITS_PER_LEVEL,
  UNITS_PER_TILE,
  WEAPON_OWNER_OFFSET,
} from "./game-layout.js";
import {
  countSlots,
  describeEntityAt,
  entityOffset,
  entityRefAt,
  isUsed,
  readInventory,
  readLink,
  validateLevelLinks,
} from "./game-links.js";
import { isInsideMap } from "./game-lists.js";
import { checkObjectiveFindings } from "./game-objectives.js";
import { checkOccupantFindings, readSeat } from "./game-occupants.js";
import { parseGame } from "./game-parser.js";
import { checkScriptFindings } from "./game-script-edit.js";
import { hasPosition, listScripts, stepPosition } from "./game-scripts.js";
import { checkSetupFindings } from "./game-setup.js";
import { STATUSES_WITHOUT_SCRIPT, STATUS_PASSENGER, lacksScript } from "./game-status.js";
import { checkTaskFindings } from "./game-tasks.js";
import { MAX_CARRIED_WEAPONS, MOST_WEAPONS_IN_FILES } from "./game-weapons.js";

/*
  The checks of a level before a save. Each check is a pure function of the bytes of the level file. The checks of
  the seats of the vehicles, the setup of the computer players, the task records, the objectives and the scripts
  are in the modules of those parts.
  A finding is { category, severity, text, ref }: ref is the entity to show for it, as { kind, index },
  or null. An error is a fault that the editor made. A warning is a fact that can break the level in the game.
  An information is a fact of the game files that is normal there.
*/
export { SEVERITY_ERROR, SEVERITY_INFO, SEVERITY_WARNING };

export const CHECK_SLOTS_FULL = "slots-full";
export const CHECK_LINKS_NEW = "links-new";
export const CHECK_LINKS_LOADED = "links-loaded";
export const CHECK_OUTSIDE_MAP = "outside-map";
export const CHECK_WEAPON_PLACE = "weapon-place";
export const CHECK_WEAPON_COUNT = "weapon-count";
export { CHECK_OBJECTIVE_TARGET } from "./game-objectives.js";
export const CHECK_NOT_WALKABLE = "not-walkable";
export const CHECK_FAR_SCRIPT = "far-script";
export const CHECK_PLAYER_SLOTS = "player-slots";
export const CHECK_AGENT_SLOT = "agent-slot";
export const CHECK_BORDER = "border";
export const CHECK_HIDDEN_TILE = "hidden-tile";
export const CHECK_STATUS_WITHOUT_SCRIPT = "status-without-script";

// A pedestrian that is farther than this from the first point of its script is in the report, in tiles
export const FAR_SCRIPT_TILES = 8;

const DISTANCE_DIGITS = 1;

// The slots 0 to 7 are those of the first player
const LAST_FIRST_PLAYER_SLOT = PEDESTRIAN_SLOTS_PER_PLAYER - 1;

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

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

const describeOutside = (map, position) => {
  if (isInsideMap(position, map)) {
    return null;
  }

  const { x, z, level } = tileOf(position);

  if (x >= map.xSize || z >= map.zSize) {
    return `is outside the map: tile ${x}, ${z}`;
  }

  return `is above the top level: level ${level}, altitude ${position.tileK}`;
};

const checkOutside = (bytes, map) =>
  listUsedRefs(bytes)
    .map((ref) => ({ ref, problem: describeOutside(map, positionOf(bytes, ref)) }))
    .filter(({ problem }) => problem !== null)
    .map(({ ref, problem }) => finding(CHECK_OUTSIDE_MAP, SEVERITY_WARNING, `${describeRef(ref)} ${problem}`, ref));

const readFlags = (bytes, ref) => bytes[entityOffset(ref) + FLAGS_OFFSET];

const isCarried = (bytes, ref) => ref.kind === KIND_WEAPON && readLink(bytes, entityOffset(ref) + WEAPON_OWNER_OFFSET) !== NO_LINK;

// A carried weapon is at the position of its owner, and the finding of the owner is enough
const checkBorder = (bytes, map) =>
  listUsedRefs(bytes)
    .filter((ref) => !isCarried(bytes, ref))
    .filter((ref) => isInsideMap(positionOf(bytes, ref), map))
    .map((ref) => ({ ref, tile: tileOf(positionOf(bytes, ref)) }))
    .filter(({ tile }) => isBorderTile({ column: tile.x, row: tile.z }))
    .map(({ ref, tile }) =>
      finding(CHECK_BORDER, SEVERITY_WARNING, `${describeRef(ref)} is on the border of the map, tile ${tile.x}, ${tile.z}. ${capitalize(REASON_BORDER)}.`, ref)
    );

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

const describeHidden = (refs) => {
  const kinds = [...Map.groupBy(refs, ({ kind }) => kind)].map(([kind, group]) => plural(group.length, kind)).join(", ");
  const [verb, them] = refs.length === 1 ? ["entity is", "it"] : ["entities are", "them"];

  return `${refs.length} ${verb} in a tile ${HIDING_TILE}, where the game does not draw ${them}: ${kinds}`;
};

/*
  The game does not draw an entity that is in a tile 4. Many levels use this for the inside of a building, so the
  report has one line with the number of these entities. An entity that the game does not draw for its flags is
  not in the count.
*/
const checkHidingTiles = (bytes, map) => {
  const hidden = listUsedRefs(bytes).filter(
    (ref) => (readFlags(bytes, ref) & FLAG_NOT_DRAWN) === 0 && isInHidingTile(map, positionOf(bytes, ref))
  );

  return hidden.length === 0 ? [] : [finding(CHECK_HIDDEN_TILE, SEVERITY_INFO, describeHidden(hidden))];
};

// The game keeps a pedestrian on the floor when it is on the map and active: not a driver, a passenger or a dead body
const walksOnTheMap = (bytes, ref) => (readFlags(bytes, ref) & (FLAG_NOT_DRAWN | FLAG_NOT_ACTIVE)) === 0;

/*
  The pedestrians that are not at the altitude of the floor that the floor function of the game finds for their
  exact position (entities/floor.js), slopes included
*/
const checkWalkable = (bytes, map, tileTypes) => {
  if (tileTypes === null) {
    return [];
  }

  const world = createFloorWorld(map, tileTypes, parseGame(bytes).vehicles);

  return listUsedRefs(bytes, [KIND_PEDESTRIAN])
    .filter((ref) => walksOnTheMap(bytes, ref))
    .map((ref) => ({ ref, position: positionOf(bytes, ref) }))
    .filter(({ position }) => isInsideMap(position, map))
    .map(({ ref, position }) => ({ ref, position, floor: findFloor(world, position) }))
    .filter(({ position, floor }) => floor !== position.tileK)
    .map(({ ref, position, floor }) => {
      const { x, z } = tileOf(position);

      return finding(
        CHECK_NOT_WALKABLE,
        SEVERITY_INFO,
        `${describeRef(ref)} does not stand on a floor by the floor function of the game code: tile ${x}, ${z}, altitude ${position.tileK}, floor at ${floor}`,
        ref
      );
    });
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

const isSamePosition = (a, b) => a.tileI === b.tileI && a.tileJ === b.tileJ && a.tileK === b.tileK;

// The editor does not draw a carried weapon, so the place of the finding is the owner
const checkWeaponPlaces = (bytes) =>
  listUsedRefs(bytes, [KIND_WEAPON])
    .map((weapon) => ({ weapon, owner: ownerOf(bytes, weapon) }))
    .filter(({ weapon, owner }) => owner !== null && !isSamePosition(positionOf(bytes, weapon), positionOf(bytes, owner)))
    .map(({ weapon, owner }) =>
      finding(CHECK_WEAPON_PLACE, SEVERITY_WARNING, `${describeRef(weapon)} is not at the position of its owner, ${describeRef(owner)}`, owner)
    );

const describeWeaponCount = (count) =>
  count > MAX_CARRIED_WEAPONS
    ? [SEVERITY_WARNING, `The game code permits ${MAX_CARRIED_WEAPONS}.`]
    : [SEVERITY_INFO, `The game code permits ${MAX_CARRIED_WEAPONS}, and the game files have ${MOST_WEAPONS_IN_FILES} at most.`];

const checkWeaponCounts = (bytes) =>
  listUsedRefs(bytes, [KIND_PEDESTRIAN])
    .map((ref) => ({ ref, count: readInventory(bytes, entityOffset(ref)).weapons.length }))
    .filter(({ count }) => count > MOST_WEAPONS_IN_FILES)
    .map(({ ref, count }) => {
      const [severity, limit] = describeWeaponCount(count);

      return finding(CHECK_WEAPON_COUNT, severity, `${describeRef(ref)} carries ${count} weapons. ${limit}`, ref);
    });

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

const listStatuses = (statuses) => `${statuses.slice(0, -1).join(", ")} or ${statuses.at(-1)}`;

const readStatus = (bytes, ref) => bytes[entityOffset(ref) + PEDESTRIAN_STATUS_OFFSET];

// A passenger gets its status from the seat, not from a script
const isPassenger = (bytes, ref) => readStatus(bytes, ref) === STATUS_PASSENGER && readSeat(bytes, ref) !== null;

const checkStatuses = (bytes) =>
  listUsedRefs(bytes, [KIND_PEDESTRIAN])
    .filter((ref) => lacksScript(bytes, entityOffset(ref)) && !isPassenger(bytes, ref))
    .map((ref) =>
      finding(
        CHECK_STATUS_WITHOUT_SCRIPT,
        SEVERITY_WARNING,
        `${describeRef(ref)} has the status ${readStatus(bytes, ref)} and no script. In the game files a pedestrian with no script has the status ${listStatuses(STATUSES_WITHOUT_SCRIPT)}.`,
        ref
      )
    );

/*
  The report of a level: { slots, findings }. slots is [{ kind, used, total }] for the four kinds of entities.
  map is the map of the level, tileTypes is the parsed COL01.DAT or null, and loaded is the bytes of the level file
  as the editor loaded it, which decide if a broken link is new.
*/
export const checkLevel = (bytes, { map, tileTypes, loaded }) => {
  assertGameBytes(bytes);

  const slots = countSlotsOfEachKind(bytes);

  return {
    slots,
    findings: [
      ...checkSlots(slots),
      ...checkPlayerSlots(bytes),
      ...checkAgentSlots(bytes),
      ...checkLinks(bytes, loaded),
      ...checkOutside(bytes, map),
      ...checkBorder(bytes, map),
      ...checkWeaponPlaces(bytes),
      ...checkWeaponCounts(bytes),
      ...checkOccupantFindings(bytes, loaded),
      ...checkSetupFindings(bytes, loaded),
      ...checkTaskFindings(bytes, loaded),
      ...checkObjectiveFindings(bytes, loaded),
      ...checkScriptFindings(bytes, loaded),
      ...checkStatuses(bytes),
      ...checkWalkable(bytes, map, tileTypes),
      ...checkHidingTiles(bytes, map),
      ...checkScripts(bytes),
    ],
  };
};
