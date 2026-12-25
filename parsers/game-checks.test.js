import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../entities/map.js";
import {
  armPedestrian,
  buildEmptyLevel,
  linkTo,
  pedestrianAt,
  placeAgents,
  placeList,
  vehicleAt,
  weaponAt,
  writeScriptStep,
  writeUint16,
} from "../test-support/game-level.js";
import { checkLevel } from "./game-checks.js";

// The type of the tiles 0 to 2: None, Ground, Wall
const TILE_TYPES = [0, 5, 10];
const GROUND = [1, 0, 0];
const WALL = [2, 2, 0];

// 4 x 4 columns and 3 levels of ground, with a wall of 2 levels on the column (2, 2)
const buildMap = () => new TileMap(4, 3, 4, Array.from({ length: 16 }, (_, index) => (index === 10 ? WALL : GROUND)));

/*
  Pedestrian 0 on the tile (1, 1) carries weapon 0. Its script starts with a walk to the half tile x 4, z 2.
  Each entity is at the centre of its tile at altitude 128, which is on the tile of level 0.
  The pedestrians 0 to 7 are agents (group 2), like in each game file. The pedestrians 1 to 7 are on the tile (0, 0).
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeAgents(bytes, 0, 0, [1, 2, 3, 4, 5, 6, 7]);
  placeList(bytes, 1, 1, [weaponAt(0), pedestrianAt(0)], [4, 1]);
  bytes[pedestrianAt(0) + 28] = 2;
  armPedestrian(bytes, pedestrianAt(0), [weaponAt(0)]);
  writeUint16(bytes, pedestrianAt(0) + 38, 8);
  writeUint16(bytes, pedestrianAt(0) + 40, 8);
  writeScriptStep(bytes, 1, { x: 4, z: 2, level: 1, type: 1 });

  return bytes;
};

const check = (bytes, loaded = bytes) => checkLevel(bytes, { map: buildMap(), tileTypes: TILE_TYPES, loaded });
const findingsOf = (report, category) => report.findings.filter((finding) => finding.category === category);
const textsOf = (report, category) => findingsOf(report, category).map(({ severity, text }) => `${severity}: ${text}`);

describe("checkLevel on a level with no problem", () => {
  const report = check(buildLevel());

  it("counts the slots in use of each kind", () => {
    assert.deepEqual(report.slots, [
      { kind: "pedestrian", used: 8, total: 256 },
      { kind: "vehicle", used: 0, total: 64 },
      { kind: "object", used: 0, total: 400 },
      { kind: "weapon", used: 1, total: 512 },
    ]);
  });

  it("finds nothing", () => {
    assert.deepEqual(report.findings, []);
  });
});

describe("checkLevel: the slots", () => {
  it("warns when each slot of a kind is in use", () => {
    const bytes = buildLevel();

    for (let slot = 0; slot < 64; slot++) {
      placeList(bytes, slot % 4, 3, [vehicleAt(slot)], [2]);
    }

    assert.deepEqual(textsOf(check(bytes), "slots-full"), ["warning: vehicle slots: 64 of 64 in use. A clone needs a free slot."]);
  });
});

describe("checkLevel: the links of the lists", () => {
  // The first entity of the list of the tile (1, 1) gets a previous link, which breaks a rule of the lists
  const breakList = (bytes) => writeUint16(bytes, weaponAt(0) + 2, linkTo(pedestrianAt(0)));

  it("names each broken link that the loaded file did not have as an error, with the entity", () => {
    const bytes = buildLevel();
    breakList(bytes);
    const [finding] = findingsOf(check(bytes, buildLevel()), "links-new");

    assert.deepEqual(finding, {
      category: "links-new",
      severity: "error",
      text: "new broken link (head-prev) at weapon 0",
      ref: { kind: "weapon", index: 0 },
    });
  });

  it("counts the broken links that the loaded file has already as information, by type, and they are not new", () => {
    const bytes = buildLevel();
    breakList(bytes);
    bytes[vehicleAt(3) + 24] = 2;
    const report = check(bytes);

    assert.deepEqual(textsOf(report, "links-loaded"), ["info: the loaded file has 2 broken links already: 1 head-prev, 1 unreachable"]);
    assert.deepEqual(findingsOf(report, "links-new"), []);
  });
});

describe("checkLevel: the positions", () => {
  it("warns about an entity outside the columns and rows of the map, and about one above the top of the highest tile", () => {
    const bytes = buildLevel();
    placeList(bytes, 5, 1, [vehicleAt(0)], [2]);
    placeList(bytes, 3, 3, [pedestrianAt(2)], [1]);
    writeUint16(bytes, pedestrianAt(2) + 8, 4 * 128);
    const report = check(bytes);

    assert.deepEqual(textsOf(report, "outside-map"), [
      "warning: pedestrian 2 is above the top level: level 4",
      "warning: vehicle 0 is outside the map: tile 5, 1",
    ]);
    assert.deepEqual(findingsOf(report, "outside-map")[1].ref, { kind: "vehicle", index: 0 });
  });

  it("accepts an entity that stands on the highest tile", () => {
    const bytes = buildLevel();
    writeUint16(bytes, pedestrianAt(0) + 8, 3 * 128);
    writeUint16(bytes, weaponAt(0) + 8, 3 * 128);

    assert.deepEqual(findingsOf(check(bytes), "outside-map"), []);
  });

  it("tells, as information, which pedestrian stands on a tile that is not a floor", () => {
    const bytes = buildLevel();
    placeList(bytes, 2, 2, [pedestrianAt(1)], [1]);
    const [finding] = findingsOf(check(bytes), "not-walkable");

    assert.deepEqual(finding, {
      category: "not-walkable",
      severity: "info",
      text: "pedestrian 1 stands on a tile that is not a floor by the libsyndicate rule: tile 2, 2, level 0",
      ref: { kind: "pedestrian", index: 1 },
    });
  });

  it("does not check the floor of a pedestrian inside a vehicle, and of no pedestrian without the tile types", () => {
    const bytes = buildLevel();
    placeList(bytes, 2, 2, [pedestrianAt(1), vehicleAt(0)], [1, 2]);
    writeUint16(bytes, pedestrianAt(1) + 36, linkTo(vehicleAt(0)));
    const onWall = buildLevel();
    placeList(onWall, 2, 2, [pedestrianAt(1)], [1]);

    assert.deepEqual(findingsOf(check(bytes), "not-walkable"), []);
    assert.deepEqual(findingsOf(checkLevel(onWall, { map: buildMap(), tileTypes: null, loaded: onWall }), "not-walkable"), []);
  });
});

describe("checkLevel: the scripts", () => {
  it("tells how far a pedestrian is from the first point of its script, when it is more than 8 tiles", () => {
    const bytes = buildLevel();
    writeScriptStep(bytes, 1, { x: 60, z: 2, level: 1, type: 1 });

    assert.deepEqual(textsOf(check(bytes), "far-script"), ["info: pedestrian 0 is 28.8 tiles from the first point of its script"]);
  });

  it("says nothing at 8 tiles, and names 8.5 tiles", () => {
    const bytes = buildLevel();
    [pedestrianAt(0), weaponAt(0)].forEach((offset) => [4, 6].forEach((field) => writeUint16(bytes, offset + field, 320)));
    writeScriptStep(bytes, 1, { x: 18, z: 2, level: 1, type: 1 });

    assert.deepEqual(findingsOf(check(bytes), "far-script"), []);
    assert.deepEqual(textsOf(check(writeScriptStep(bytes, 1, { x: 19, z: 2, level: 1, type: 1 })), "far-script"), [
      "info: pedestrian 0 is 8.5 tiles from the first point of its script",
    ]);
  });
});

describe("checkLevel: the objectives", () => {
  const withObjective = (link) => {
    const bytes = buildLevel();
    writeUint16(bytes, 113974, 2);
    writeUint16(bytes, 113974 + 2, link);

    return bytes;
  };

  it("warns about a target whose slot is not in use", () => {
    assert.deepEqual(textsOf(check(withObjective(linkTo(pedestrianAt(9)))), "objective-target"), [
      "warning: objective 1 names pedestrian 9, a slot that is not in use",
    ]);
  });

  it("tells that the editor does not draw a target that a pedestrian carries", () => {
    assert.deepEqual(textsOf(check(withObjective(linkTo(weaponAt(0)))), "objective-target"), [
      "info: objective 1 names weapon 0, which a pedestrian carries, so the editor does not draw it",
    ]);
  });

  it("says nothing about a target that is in use and drawn", () => {
    assert.deepEqual(findingsOf(check(withObjective(linkTo(pedestrianAt(0)))), "objective-target"), []);
  });
});

describe("checkLevel: the weapons", () => {
  it("warns about a carried weapon that is not at the position of its owner, and names the owner as the place", () => {
    const bytes = buildLevel();
    writeUint16(bytes, weaponAt(0) + 4, 400);
    const [finding] = findingsOf(check(bytes), "weapon-place");

    assert.equal(finding.text, "weapon 0 is not at the position of its owner, pedestrian 0");
    assert.equal(finding.severity, "warning");
    assert.deepEqual(finding.ref, { kind: "pedestrian", index: 0 });
  });

  it("warns about a pedestrian with more than 6 weapons", () => {
    const bytes = buildEmptyLevel();
    const weapons = [0, 1, 2, 3, 4, 5, 6].map(weaponAt);

    placeList(bytes, 1, 1, [...weapons, pedestrianAt(0)], [4, 4, 4, 4, 4, 4, 4, 1]);
    armPedestrian(bytes, pedestrianAt(0), weapons);

    assert.deepEqual(textsOf(check(bytes), "weapon-count"), ["warning: pedestrian 0 carries 7 weapons. The game files have 6 at most."]);
    assert.deepEqual(textsOf(check(armPedestrian(bytes, pedestrianAt(0), weapons.slice(0, 6))), "weapon-count"), []);
  });
});

describe("checkLevel: the slots of the agents", () => {
  const agentTexts = (bytes) => [...textsOf(check(bytes), "player-slots"), ...textsOf(check(bytes), "agent-slot")];

  it("warns when a slot from 0 to 7 holds a pedestrian of a different group or no pedestrian, and names the slots", () => {
    const bytes = buildLevel();
    bytes[pedestrianAt(3) + 28] = 1;
    bytes[pedestrianAt(7) + 28] = 4;
    const onlyOne = buildEmptyLevel();
    placeList(onlyOne, 1, 1, [pedestrianAt(0)], [1]);
    onlyOne[pedestrianAt(0) + 28] = 2;

    assert.deepEqual(agentTexts(bytes), [
      "warning: the pedestrian slots 0 to 7 do not all hold an agent (group 2): slots 3, 7. In each game file each of these slots holds an agent.",
    ]);
    assert.deepEqual(agentTexts(onlyOne), [
      "warning: the pedestrian slots 0 to 7 do not all hold an agent (group 2): slots 1, 2, 3, 4, 5, 6, 7. In each game file each of these slots holds an agent.",
    ]);
  });

  it("tells, as information, which agent is in a slot above 63, and accepts slot 63", () => {
    const bytes = buildLevel();
    placeList(bytes, 3, 3, [pedestrianAt(63), pedestrianAt(64), pedestrianAt(200), pedestrianAt(201)], [1, 1, 1, 1]);
    [63, 64, 200].forEach((slot) => { bytes[pedestrianAt(slot) + 28] = 2; });
    bytes[pedestrianAt(201) + 28] = 1;

    assert.deepEqual(findingsOf(check(bytes), "agent-slot"), [
      {
        category: "agent-slot",
        severity: "info",
        text: "pedestrian 64 is an agent (group 2) in a slot above 63. In each game file the agents are in the slots 0 to 63.",
        ref: { kind: "pedestrian", index: 64 },
      },
      {
        category: "agent-slot",
        severity: "info",
        text: "pedestrian 200 is an agent (group 2) in a slot above 63. In each game file the agents are in the slots 0 to 63.",
        ref: { kind: "pedestrian", index: 200 },
      },
    ]);
    assert.deepEqual(findingsOf(check(bytes), "player-slots"), []);
  });
});
