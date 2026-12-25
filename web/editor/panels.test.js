import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildAnimation } from "../../test-support/animation.js";
import {
  armPedestrian,
  buildEmptyLevel,
  pedestrianAt,
  placeList,
  vehicleAt,
  weaponAt,
  writeScriptStep,
  writeUint16,
} from "../../test-support/game-level.js";
import { describePanels } from "./panels.js";

const ANIMATION = buildAnimation();
const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const PEDESTRIAN_1 = { kind: "pedestrian", index: 1 };
const VEHICLE_1 = { kind: "vehicle", index: 1 };

/*
  Tile (3, 2): weapon 6 -> weapon 4 -> pedestrian 0 (32776) -> pedestrian 1 (32868) -> vehicle 1 (56370).
  Pedestrian 0: byte 10 = 4, byte 11 = 16, subtype 3, group 2, health 16, orientation 64, animation 100 + 8 + 2, frame 609. It carries
  weapon 4 (uzi, 299) and weapon 6 (pistol, 12). Its script starts at entry 1 and is now at entry 3:
  entry 1 walks to x 101, z 60, level 2, entry 2 uses vehicle 1, entry 3 has the type 8 at x 103, z 62, level 2.
  Vehicle 1 has the subtype 13.
  The setup of the computer players at 114082 is 5, 8, 6, 1, 0, 1, 3, 5, and the task records 0 and 1 are in use.
  Objective 0: type 2, pedestrian 0. Objective 1: type 16 at 5644, 12164, 256. Objective 2: type 11, no target.
*/
const buildLevel = () => {
  const bytes = buildEmptyLevel();

  placeList(bytes, 3, 2, [weaponAt(6), weaponAt(4), pedestrianAt(0), pedestrianAt(1), vehicleAt(1)], [4, 4, 1, 1, 2]);
  armPedestrian(bytes, 32776, [71160, 71232]);
  [[71160, 5, 299], [71232, 2, 12]].forEach(([offset, subtype, ammunition]) => {
    bytes[offset + 25] = subtype;
    writeUint16(bytes, offset + 20, ammunition);
  });
  [[14, 100], [16, 609], [18, 110], [20, 16], [26, 64], [38, 24], [40, 8]].forEach(([field, value]) => writeUint16(bytes, 32776 + field, value));
  bytes[32776 + 10] = 4;
  bytes[32776 + 11] = 16;
  bytes[32776 + 25] = 3;
  bytes[32776 + 28] = 2;
  bytes[56370 + 25] = 13;
  writeUint16(bytes, 56370 + 20, 120);
  writeScriptStep(bytes, 1, { next: 16, x: 101, z: 60, level: 2, type: 1 });
  writeScriptStep(bytes, 2, { next: 24, link: 23596, type: 2 });
  writeScriptStep(bytes, 3, { x: 103, z: 62, level: 2, type: 8 });
  writeUint16(bytes, 113974, 2);
  writeUint16(bytes, 113974 + 2, 2);
  writeUint16(bytes, 113988, 16);
  [5644, 12164, 256].forEach((value, position) => writeUint16(bytes, 113988 + 4 + position * 2, value));
  writeUint16(bytes, 114002, 11);
  bytes.set([5, 8, 6, 1, 0, 1, 3, 5], 114082);
  bytes[114090 + 7] = 3;
  bytes[114105 + 7] = 7;

  return bytes;
};

const describe0 = (level = buildLevel()) => describePanels(level, PEDESTRIAN_0, ANIMATION);

describe("describePanels: the entity", () => {
  it("shows the fields of a pedestrian, with the entity of each link", () => {
    assert.deepEqual(describe0().entity, {
      title: "Pedestrian 0",
      rows: [
        ["Type", "1"],
        ["Subtype", "3"],
        ["Group", "2 (agent)"],
        ["Flags (byte 10)", "4 (in the list of a tile)"],
        ["Flags (byte 11)", "16 (walks around by default)"],
        ["Base animation", "100"],
        ["Current animation", "110"],
        ["Current frame", "609"],
        ["Links", "equipment: weapon 4"],
      ],
      direction: 64,
      health: { label: "Health", value: 16, min: -13, max: 20 },
      turnsPicture: true,
    });
  });

  it("shows the name of the subtype, and no group and no link, for a vehicle, whose turn keeps the picture", () => {
    const { entity } = describePanels(buildLevel(), VEHICLE_1, ANIMATION);

    assert.equal(entity.title, "Vehicle 1");
    assert.deepEqual(entity.rows[1], ["Subtype", "13 (regular car, FreeSynd)"]);
    assert.deepEqual(entity.rows.map(([label]) => label), ["Type", "Subtype", "Base animation", "Current animation", "Current frame", "Links"]);
    assert.deepEqual(entity.rows.at(-1), ["Links", "none"]);
    assert.deepEqual(entity.health, { label: "Health", value: 120, min: -1, max: 600 });
    assert.equal(entity.turnsPicture, false);
  });

  it("is null with no selection", () => {
    const panels = describePanels(buildLevel(), null, ANIMATION);

    assert.deepEqual([panels.entity, panels.weapons, panels.script], [null, null, null]);
  });
});

describe("describePanels: the weapons", () => {
  it("lists the weapons of the pedestrian and the subtypes that the level can copy", () => {
    assert.deepEqual(describe0().weapons, {
      items: [
        { index: 4, text: "Weapon 4: uzi, ammunition 299", removeReason: null },
        { index: 6, text: "Weapon 6: pistol, ammunition 12", removeReason: null },
      ],
      sources: [
        { subtype: 2, text: "pistol (subtype 2)" },
        { subtype: 5, text: "uzi (subtype 5)" },
      ],
      giveReason: null,
    });
  });

  it("gives the reason why a weapon cannot be removed", () => {
    const level = buildLevel();
    writeUint16(level, 32776 + 68, 38386);

    assert.equal(describe0(level).weapons.items[0].removeReason, "it is the current weapon of pedestrian 0");
  });

  it("gives the reason why the pedestrian cannot get a weapon: no weapon to copy, or a list with broken links", () => {
    const empty = buildEmptyLevel();
    const broken = buildLevel();
    placeList(empty, 3, 2, [pedestrianAt(0)], [1]);
    writeUint16(broken, 71232 + 32, 0);

    assert.deepEqual(describePanels(empty, PEDESTRIAN_0, ANIMATION).weapons, {
      items: [],
      sources: [],
      giveReason: "the level has no carried weapon to copy",
    });
    assert.equal(describe0(broken).weapons.giveReason, "the list of its weapons has broken links");
  });

  it("is null for a kind that carries no weapon", () => {
    assert.equal(describePanels(buildLevel(), VEHICLE_1, ANIMATION).weapons, null);
  });
});

describe("describePanels: the script", () => {
  it("lists the steps with the type, the name and the position, marks the current step and says that it repeats", () => {
    assert.deepEqual(describe0().script, {
      lines: [
        "Start: entry 1. Current: entry 3.",
        "The script repeats from its first step.",
        "First point: tile 50, 30, level 2.",
        "Pedestrian: tile 3, 2, level 1.",
      ],
      steps: [
        { text: "1. entry 1: type 1, walk to a point, x 101, z 60, level 2", isCurrent: false },
        { text: "2. entry 2: type 2, go to vehicle 1 and use it", isCurrent: false },
        { text: "3. entry 3: type 8, wait until an agent is in the zone of 5 x 7 tiles from this point, x 103, z 62, level 2", isCurrent: true },
      ],
    });
  });

  it("says when the chain does not end, and when the current step is not in the chain", () => {
    const level = buildLevel();
    writeUint16(level, 97128 + 3 * 8, 13);
    writeUint16(level, 32776 + 38, 72);

    assert.deepEqual(describe0(level).script.lines, [
      "Start: entry 1. Current: entry 9.",
      "The script repeats from its first step.",
      "First point: tile 50, 30, level 2.",
      "Pedestrian: tile 3, 2, level 1.",
      "The chain of steps does not end correctly.",
      "The current step is not in this chain.",
    ]);
  });

  it("is null for a pedestrian with no script", () => {
    assert.equal(describePanels(buildLevel(), PEDESTRIAN_1, ANIMATION).script, null);
  });
});

describe("describePanels: the objectives", () => {
  it("lists each objective with its type, its name and its target", () => {
    assert.deepEqual(describePanels(buildLevel(), null, ANIMATION).objectives, [
      { index: 0, text: "1. type 2, assassinate", target: PEDESTRIAN_0, targetText: "pedestrian 0", retargetReason: "select an entity with the Entities tool first" },
      { index: 1, text: "2. type 16, evacuate", target: null, targetText: "position 5644, 12164, 256 (tile 22, 47)", retargetReason: "select an entity with the Entities tool first" },
      { index: 2, text: "3. type 11, eliminate", target: null, targetText: "no target", retargetReason: "select an entity with the Entities tool first" },
    ]);
  });

  it("gives the reason why the selected entity cannot be the target, or null when it can", () => {
    const reasons = (selection) => describePanels(buildLevel(), selection, ANIMATION).objectives.map(({ retargetReason }) => retargetReason);

    assert.deepEqual(reasons(PEDESTRIAN_1), [null, "the objective has no entity as its target", "the objective has no entity as its target"]);
    assert.equal(reasons(PEDESTRIAN_0)[0], "it is the target already");
    assert.equal(reasons(VEHICLE_1)[0], "the target of the objective is a pedestrian");
  });

  it("is empty for a level with no objective", () => {
    assert.deepEqual(describePanels(buildEmptyLevel(), null, ANIMATION).objectives, []);
  });
});

describe("describePanels: the level information", () => {
  it("shows the setup of the computer players with the use of each byte in the game code, and the task records in use", () => {
    assert.deepEqual(describePanels(buildLevel(), null, ANIMATION).levelInfo, [
      ["Players", "5 (player 0 is the human player)"],
      ["Agents of a computer player", "8"],
      ["Turns between decisions", "6"],
      ["Body modifications", "1 (level 0 to 3, for the computer agents)"],
      ["Time bomb", "0 (no computer agent gets one)"],
      ["Persuadertron", "1 (each computer agent gets one)"],
      ["Targets", "3 (police, agents of the human player)"],
      ["First weapon", "5 (uzi)"],
      ["Task records in use", "2 of 128"],
    ]);
  });

  it("says that the computer agents decide in each turn for 0 and 1, and that the game selects the weapon for 0", () => {
    const one = buildLevel();
    one[114084] = 1;
    const rows = describePanels(buildEmptyLevel(), null, ANIMATION).levelInfo;

    assert.deepEqual(rows[0], ["Players", "0 (player 0 is the human player)"]);
    assert.deepEqual(rows[2], ["Turns between decisions", "0 (each turn)"]);
    assert.deepEqual(describePanels(one, null, ANIMATION).levelInfo[2], ["Turns between decisions", "1 (each turn)"]);
    assert.deepEqual(rows[6], ["Targets", "0 (no target)"]);
    assert.deepEqual(rows[7], ["First weapon", "0 (the game selects the best weapon of the human player)"]);
    assert.deepEqual(rows[8], ["Task records in use", "0 of 128"]);
  });
});
