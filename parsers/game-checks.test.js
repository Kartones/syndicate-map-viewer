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

// The type of the tiles 0 to 5: none, ground, wall, a slope that rises along the rows, none (the tile 4), ground
const TILE_TYPES = [0, 5, 10, 2, 0, 5];
const GROUND = [1, 0, 0];
const WALL = [2, 2, 0];

// 4 x 4 columns and 3 levels of ground, with a wall of 2 levels on the column (2, 2)
const buildMap = () => new TileMap(4, 3, 4, Array.from({ length: 16 }, (_, index) => (index === 10 ? WALL : GROUND)));

/*
  Pedestrian 0 on the tile (1, 1) carries weapon 0. Its script starts with a walk to the half tile x 4, z 2.
  Each entity is at the centre of its tile at altitude 128, which is on the tile of level 0.
  The pedestrians 0 to 7 are agents (group 2), like in each game file. The pedestrians 1 to 7 are on the tile (1, 2).
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeAgents(bytes, 1, 2, [1, 2, 3, 4, 5, 6, 7]);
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

  it("finds only what the small level really has: no objective, and a script on an agent of the human player with the status 0", () => {
    assert.deepEqual(report.findings.map(({ category, severity, ref }) => `${category} ${severity} ${ref?.index ?? "-"}`), [
      "objective-none info -",
      "script-ignored warning 0",
      "script-status warning 0",
    ]);
    assert.equal(
      report.findings[0].text,
      "the level has no objective. From the game code, the 8 entries then get the status 1 and the mission succeeds at once. The loaded file has this already."
    );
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
      "warning: pedestrian 2 is above the top level: level 4, altitude 512",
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

  it("tells, as information, which pedestrian does not stand on a floor by the floor function of the game", () => {
    const bytes = buildLevel();
    placeList(bytes, 2, 2, [pedestrianAt(1)], [1]);
    const [finding] = findingsOf(check(bytes), "not-walkable");

    assert.deepEqual(finding, {
      category: "not-walkable",
      severity: "info",
      text: "pedestrian 1 does not stand on a floor by the floor function of the game code: tile 2, 2, altitude 128, floor at 256",
      ref: { kind: "pedestrian", index: 1 },
    });
  });

  it("uses the exact position of a pedestrian on a slope", () => {
    const slopeMap = new TileMap(4, 3, 4, Array.from({ length: 16 }, (_, index) => (index === 10 ? [1, 3, 0] : GROUND)));
    const onSlope = (tileJ, tileK) => {
      const bytes = buildLevel();

      placeList(bytes, 2, 2, [pedestrianAt(1)], [1]);
      writeUint16(bytes, pedestrianAt(1) + 6, tileJ);
      writeUint16(bytes, pedestrianAt(1) + 8, tileK);

      return textsOf(checkLevel(bytes, { map: slopeMap, tileTypes: TILE_TYPES, loaded: bytes }), "not-walkable");
    };

    assert.deepEqual(onSlope(2 * 256 + 100, 128 + 50), []);
    assert.deepEqual(onSlope(2 * 256 + 100, 128 + 60), [
      "info: pedestrian 1 does not stand on a floor by the floor function of the game code: tile 2, 2, altitude 188, floor at 178",
    ]);
  });

  it("does not check a pedestrian that the game does not draw or that is not active, and no pedestrian without the tile types", () => {
    const onWall = (flags) => {
      const bytes = buildLevel();

      placeList(bytes, 2, 2, [pedestrianAt(1)], [1]);
      bytes[pedestrianAt(1) + 10] = flags;

      return bytes;
    };

    assert.deepEqual([5, 12, 13].map((flags) => findingsOf(check(onWall(flags)), "not-walkable").length), [0, 0, 0]);
    assert.equal(findingsOf(check(onWall(4)), "not-walkable").length, 1);
    assert.deepEqual(findingsOf(checkLevel(onWall(4), { map: buildMap(), tileTypes: null, loaded: onWall(4) }), "not-walkable"), []);
  });

  it("warns about each entity on the border columns and rows of the map, and not about a carried weapon", () => {
    const bytes = buildLevel();
    placeList(bytes, 0, 3, [weaponAt(1), pedestrianAt(1)], [4, 1]);
    armPedestrian(bytes, pedestrianAt(1), [weaponAt(1)]);
    placeList(bytes, 2, 0, [vehicleAt(0)], [2]);
    const report = check(bytes);

    assert.deepEqual(textsOf(report, "border"), [
      "warning: pedestrian 1 is on the border of the map, tile 0, 3. The game moves an entity outside the columns 1 to 126 and the rows 1 to 94 to the other side of the map.",
      "warning: vehicle 0 is on the border of the map, tile 2, 0. The game moves an entity outside the columns 1 to 126 and the rows 1 to 94 to the other side of the map.",
    ]);
    assert.deepEqual(findingsOf(report, "border")[0].ref, { kind: "pedestrian", index: 1 });
  });

  it("does not name an entity outside the map as an entity on the border", () => {
    const bytes = buildLevel();
    placeList(bytes, 127, 1, [vehicleAt(0)], [2]);

    assert.deepEqual(findingsOf(check(bytes), "border"), []);
    assert.equal(findingsOf(check(bytes), "outside-map").length, 1);
  });
});

describe("checkLevel: the entities in a tile 4", () => {
  // The column (2, 2) holds the ground and two tiles 4 above it
  const hidingMap = new TileMap(4, 3, 4, Array.from({ length: 16 }, (_, index) => (index === 10 ? [1, 4, 4] : GROUND)));
  const checkHiding = (bytes) => checkLevel(bytes, { map: hidingMap, tileTypes: TILE_TYPES, loaded: bytes });

  it("counts them in one line of information, by kind", () => {
    const bytes = buildLevel();
    placeList(bytes, 2, 2, [weaponAt(5), pedestrianAt(1), pedestrianAt(2)], [4, 1, 1]);

    assert.deepEqual(findingsOf(checkHiding(bytes), "hidden-tile"), [
      {
        category: "hidden-tile",
        severity: "info",
        text: "3 entities are in a tile 4, where the game does not draw them: 2 pedestrians, 1 weapon",
        ref: null,
      },
    ]);
  });

  it("does not count an entity that the game does not draw for its flags, and says nothing with no such entity", () => {
    const bytes = buildLevel();
    placeList(bytes, 2, 2, [pedestrianAt(1)], [1]);
    bytes[pedestrianAt(1) + 10] = 5;

    assert.deepEqual(findingsOf(checkHiding(bytes), "hidden-tile"), []);
    assert.deepEqual(findingsOf(checkHiding(buildLevel()), "hidden-tile"), []);
  });

  it("uses singular words for one entity", () => {
    const bytes = buildLevel();
    placeList(bytes, 2, 2, [vehicleAt(3)], [2]);

    assert.equal(findingsOf(checkHiding(bytes), "hidden-tile")[0].text, "1 entity is in a tile 4, where the game does not draw it: 1 vehicle");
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
  const withObjective = (link, type = 2) => {
    const bytes = buildLevel();
    writeUint16(bytes, 113974, type);
    writeUint16(bytes, 113974 + 2, link);

    return bytes;
  };

  it("warns about a target whose slot is not in use", () => {
    assert.deepEqual(textsOf(check(withObjective(linkTo(pedestrianAt(9)))), "objective-target"), [
      "warning: objective 1 names pedestrian 9, a slot that is not in use. From the game code, this objective never completes. The loaded file has this already.",
    ]);
  });

  it("tells that the editor does not draw a target that a pedestrian carries", () => {
    assert.deepEqual(textsOf(check(withObjective(linkTo(weaponAt(0)), 5)), "objective-target"), [
      "info: objective 1 names weapon 0, which a pedestrian carries, so the editor does not draw it. The loaded file has this already.",
    ]);
  });

  it("warns about a target of a kind that the type does not name", () => {
    assert.deepEqual(textsOf(check(withObjective(linkTo(weaponAt(0)))), "objective-target"), [
      "warning: objective 1 (kill a pedestrian) names weapon 0, and its type needs a pedestrian. The loaded file has this already.",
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

  const buildArmed = (count) => {
    const bytes = buildEmptyLevel();
    const weapons = Array.from({ length: count }, (_, slot) => weaponAt(slot));

    placeList(bytes, 1, 1, [...weapons, pedestrianAt(0)], [...weapons.map(() => 4), 1]);

    return armPedestrian(bytes, pedestrianAt(0), weapons);
  };

  it("warns about a pedestrian with more than 8 weapons, the limit of the game code", () => {
    assert.deepEqual(textsOf(check(buildArmed(9)), "weapon-count"), ["warning: pedestrian 0 carries 9 weapons. The game code permits 8."]);
  });

  it("tells, as information, about a pedestrian with 7 or 8 weapons, and says nothing for 6", () => {
    assert.deepEqual(textsOf(check(buildArmed(7)), "weapon-count"), ["info: pedestrian 0 carries 7 weapons. The game code permits 8, and the game files have 6 at most."]);
    assert.deepEqual(textsOf(check(buildArmed(8)), "weapon-count"), ["info: pedestrian 0 carries 8 weapons. The game code permits 8, and the game files have 6 at most."]);
    assert.deepEqual(textsOf(check(buildArmed(6)), "weapon-count"), []);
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

describe("checkLevel: the lines of the setup, the task records and the seats", () => {
  it("has an error line for a computer player with no pedestrian of group 2 at or after its first slot", () => {
    const bytes = buildLevel();

    bytes[114082] = 2;

    assert.deepEqual(findingsOf(check(bytes), "setup-no-agent").map(({ severity }) => severity), ["error"]);
  });

  it("has an error line for a task record link that an edit broke, and none when the loaded file has it", () => {
    const bytes = buildLevel();

    bytes[114090 + 15 + 5] = 255;
    bytes[114090 + 15 + 7] = 7;
    bytes[114090 + 15] = 9;

    assert.deepEqual(findingsOf(check(bytes, buildLevel()), "tasks-new").map(({ severity }) => severity), ["error"]);
    assert.deepEqual(findingsOf(check(bytes), "tasks-new"), []);
    assert.deepEqual(findingsOf(check(bytes), "tasks-loaded").map(({ severity }) => severity), ["info"]);
  });

  it("has an error line for a vehicle that names a driver that does not name it back", () => {
    const bytes = buildLevel();

    placeList(bytes, 3, 3, [vehicleAt(0)], [2]);
    bytes[vehicleAt(0) + 25] = 13;
    writeUint16(bytes, vehicleAt(0) + 28, linkTo(pedestrianAt(1)));

    assert.deepEqual(findingsOf(check(bytes, buildLevel()), "seat-chain").map(({ severity }) => severity), ["error"]);
  });
});

describe("checkLevel: the altitude at the top of the map", () => {
  // The map has 3 levels, so the top of the highest tile is at altitude 384
  const outsideAt = (tileK) => {
    const bytes = buildLevel();
    placeList(bytes, 3, 3, [vehicleAt(2)], [2]);
    writeUint16(bytes, vehicleAt(2) + 8, tileK);

    return textsOf(check(bytes), "outside-map");
  };

  it("accepts the altitude 384 and warns about 385", () => {
    assert.deepEqual(outsideAt(384), []);
    assert.deepEqual(outsideAt(385), ["warning: vehicle 2 is above the top level: level 3, altitude 385"]);
  });
});

describe("checkLevel: the status of a pedestrian with no script", () => {
  const statusFindings = (prepare) => {
    const bytes = buildLevel();
    placeList(bytes, 3, 3, [pedestrianAt(20)], [1]);
    prepare(bytes, pedestrianAt(20));

    return findingsOf(check(bytes), "status-without-script");
  };

  it("warns about a status that needs a script", () => {
    assert.deepEqual(statusFindings((bytes, offset) => { bytes[offset + 25] = 40; }), [
      {
        category: "status-without-script",
        severity: "warning",
        text: "pedestrian 20 has the status 40 and no script. In the game files a pedestrian with no script has the status 0, 14, 15, 26, 29, 36 or 41.",
        ref: { kind: "pedestrian", index: 20 },
      },
    ]);
  });

  it("accepts the statuses that a pedestrian with no script has in the game files", () => {
    [0, 14, 15, 26, 29, 36, 41].forEach((status) =>
      assert.deepEqual(statusFindings((bytes, offset) => { bytes[offset + 25] = status; }), [], `status ${status}`)
    );
  });

  it("accepts the status 40 of a pedestrian with a script, and the status 8 only for a passenger", () => {
    const withScript = statusFindings((bytes, offset) => {
      bytes[offset + 25] = 40;
      writeUint16(bytes, offset + 40, 16);
      writeUint16(bytes, offset + 38, 16);
    });
    const passenger = statusFindings((bytes, offset) => {
      bytes[offset + 25] = 8;
      writeUint16(bytes, offset + 36, linkTo(pedestrianAt(1)));
    });

    assert.deepEqual([withScript, passenger], [[], []]);
    assert.equal(statusFindings((bytes, offset) => { bytes[offset + 25] = 8; }).length, 1);
  });
});
