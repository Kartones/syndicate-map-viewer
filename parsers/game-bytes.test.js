import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../entities/map.js";
import { checkLevel } from "./game-checks.js";
import { readEntityFields } from "./game-fields.js";
import { listComputerAgentSlots, readViewLimits } from "./game-info.js";
import { countSlots, findFreeSlot, findReferences, readEntityLinks, readInventory, validateLevelLinks } from "./game-links.js";
import { parseObjectives } from "./game-objectives.js";
import { readOccupants, readSeat } from "./game-occupants.js";
import { listScripts, readScript } from "./game-scripts.js";
import { validateScripts } from "./game-script-edit.js";
import { listPlayerAgents, readSetup } from "./game-setup.js";
import { listTaskLists, parseTaskRecords, readDefaultOrder, validateTaskRecords } from "./game-tasks.js";
import { listCarriedWeapons, listWeaponSources } from "./game-weapons.js";

const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const VEHICLE_0 = { kind: "vehicle", index: 0 };
const MAP = new TileMap(1, 1, 1, [[0]]);

const READERS = {
  validateLevelLinks,
  validateTaskRecords,
  validateScripts,
  checkLevel: (bytes) => checkLevel(bytes, { map: MAP, tileTypes: null, loaded: bytes }),
  countSlots: (bytes) => countSlots(bytes, "weapon"),
  findFreeSlot: (bytes) => findFreeSlot(bytes, "weapon"),
  findReferences: (bytes) => findReferences(bytes, 32776),
  readEntityLinks: (bytes) => readEntityLinks(bytes, PEDESTRIAN_0),
  readInventory: (bytes) => readInventory(bytes, 32776),
  readEntityFields: (bytes) => readEntityFields(bytes, PEDESTRIAN_0),
  readViewLimits,
  listComputerAgentSlots,
  parseObjectives,
  readOccupants: (bytes) => readOccupants(bytes, VEHICLE_0),
  readSeat: (bytes) => readSeat(bytes, PEDESTRIAN_0),
  listScripts,
  readScript: (bytes) => readScript(bytes, PEDESTRIAN_0),
  readSetup,
  listPlayerAgents,
  parseTaskRecords,
  listTaskLists,
  readDefaultOrder,
  listCarriedWeapons: (bytes) => listCarriedWeapons(bytes, PEDESTRIAN_0),
  listWeaponSources,
};

describe("the readers and the validators of a level file", () => {
  Object.entries(READERS).forEach(([name, read]) => {
    it(`${name} accepts 116010 bytes only`, () => {
      assert.doesNotThrow(() => read(new Uint8Array(116010)));
      assert.throws(() => read(new Uint8Array(113970)), { message: "Expected a GAME file of 116010 bytes, got 113970" });
      assert.throws(() => read(new Uint8Array(116011)), { message: "Expected a GAME file of 116010 bytes, got 116011" });
    });
  });
});
