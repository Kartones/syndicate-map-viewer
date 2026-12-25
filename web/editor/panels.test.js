import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { Map as TileMap } from "../../entities/map.js";
import { addRuleAnimations, buildAnimation } from "../../test-support/animation.js";
import {
  armPedestrian,
  buildEmptyLevel,
  objectAt,
  pedestrianAt,
  placeList,
  vehicleAt,
  weaponAt,
  writeScriptStep,
  writeUint16,
} from "../../test-support/game-level.js";
import { directionButtonsOf } from "../hints.js";
import { describePanels as describePanelsOn } from "./panels.js";

const ANIMATION = addRuleAnimations(buildAnimation());

// 8 columns, 4 rows and 3 levels of ground under open air. The column (5, 2) holds a tile 4 at level 1.
const MAP = new TileMap(8, 3, 4, Array.from({ length: 32 }, (_, index) => (index === 21 ? [5, 4, 3] : [5, 3, 3])));
const describePanels = (level, selection, animation) => describePanelsOn(level, selection, animation, MAP);
const PEDESTRIAN_0 = { kind: "pedestrian", index: 0 };
const PEDESTRIAN_1 = { kind: "pedestrian", index: 1 };
const VEHICLE_1 = { kind: "vehicle", index: 1 };

/*
  Tile (3, 2): weapon 6 -> weapon 4 -> pedestrian 0 (32776) -> pedestrian 1 (32868) -> vehicle 1 (56370).
  Pedestrian 0: byte 10 = 4, byte 11 = 16, subtype 3, group 2, health 16, orientation 64, animation 100 + 8 + 2, frame 609. It carries
  weapon 4 (uzi, 299) and weapon 6 (pistol, 12). Its script starts at entry 1 and is now at entry 3:
  entry 1 walks to x 101, z 60, level 2, entry 2 uses vehicle 1, entry 3 has the type 8 at x 103, z 62, level 2.
  Vehicle 1 is a regular car (subtype 13) that points to larger rows, with the animation 446 and its first frame 2000.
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
  writeUint16(bytes, 56370 + 16, 2000);
  writeUint16(bytes, 56370 + 18, 446);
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
      notes: [],
      direction: 64,
      turn: { reason: null, buttons: directionButtonsOf("pedestrian"), step: 1, max: 255, note: "The picture turns with the direction." },
      health: { label: "Health", value: 16, min: -13, max: 20, note: null },
    });
  });

  it("says that the picture stays for a pedestrian that does not follow the rule of the direction", () => {
    const level = buildLevel();
    writeUint16(level, 32776 + 18, 306);

    assert.equal(
      describe0(level).entity.turn.note,
      "The picture stays as it is: this pedestrian does not stand or walk, so the rule of the direction does not fit."
    );
  });

  it("shows the subtype and the state of a vehicle, 4 directions and the health that the game sets, read-only", () => {
    const { entity } = describePanels(buildLevel(), VEHICLE_1, ANIMATION);

    assert.equal(entity.title, "Vehicle 1");
    assert.deepEqual(entity.rows.slice(1, 3), [["Subtype", "13 (regular car, FreeSynd)"], ["State", "normal, state 1 of 2 (from the game code)"]]);
    assert.deepEqual(entity.rows.map(([label]) => label), ["Type", "Subtype", "State", "Base animation", "Current animation", "Current frame", "Links"]);
    assert.deepEqual(entity.rows.at(-1), ["Links", "none"]);
    assert.deepEqual(entity.turn, { reason: null, buttons: directionButtonsOf("vehicle"), step: 64, max: 192, note: "The picture turns with the direction." });
    assert.deepEqual(entity.turn.buttons.map(({ value }) => value), [0, 64, 128, 192]);
    assert.deepEqual(entity.health, {
      label: "Health",
      value: 120,
      min: -1,
      max: 600,
      note: "From the game code, the game sets the health of this vehicle to 30 from its subtype when the level starts. The field is read-only.",
    });
  });

  it("shows the state of a wreck, whose health the game does not set", () => {
    const level = buildLevel();
    level[56370 + 25] = 16;
    const { entity } = describePanels(level, VEHICLE_1, ANIMATION);

    assert.deepEqual(entity.rows[2], ["State", "wreck (from the game code)"]);
    assert.equal(entity.health.note, null);
  });

  it("gives no button and the reason for a vehicle of a train", () => {
    const level = buildLevel();
    placeList(level, 4, 2, [vehicleAt(2)], [2]);
    writeUint16(level, vehicleAt(2) + 32, 23596);
    const { turn } = describePanels(level, VEHICLE_1, ANIMATION).entity;

    assert.deepEqual(turn, {
      reason: "it is part of a train: vehicle 2 follows it",
      buttons: [],
      step: 64,
      max: 192,
      note: "This vehicle does not turn: it is part of a train: vehicle 2 follows it.",
    });
  });

  // Object 0 on the tile (2, 1), with the subtype, the base animation and the animation given
  const describeObject = (subtype, baseAnim, currentAnim) => {
    const level = buildLevel();

    placeList(level, 2, 1, [objectAt(0)], [5]);
    level[objectAt(0) + 25] = subtype;
    writeUint16(level, objectAt(0) + 14, baseAnim);
    writeUint16(level, objectAt(0) + 18, currentAnim);

    return describePanels(level, { kind: "object", index: 0 }, ANIMATION).entity;
  };

  it("gives 2 picture buttons to a door", () => {
    const { turn } = describeObject(12, 1077, 1077);

    assert.deepEqual([turn.reason, turn.buttons.map(({ label, value }) => `${label} ${value}`), turn.step, turn.max], [null, ["Picture 1 0", "Picture 2 64"], 1, 255]);
  });

  it("gives the reason for a traffic light, a tree and a subtype with no rule", () => {
    assert.equal(describeObject(6, 0, 1041).turn.note, "This object does not turn: the direction byte of a traffic light is a timer, not a direction.");
    assert.equal(describeObject(22, 0, 558).turn.note, "This object does not turn: the game code gives this object one picture for each direction.");
    assert.equal(describeObject(17, 0, 0).turn.note, "This object does not turn: no picture rule is known for the object subtype 17.");
    assert.deepEqual(describeObject(6, 0, 1041).turn.buttons, []);
  });

  // Weapon 9 on the ground of the tile (2, 1): a pistol
  const describeGroundWeapon = () => {
    const level = buildLevel();

    placeList(level, 2, 1, [weaponAt(9)], [4]);
    level[weaponAt(9) + 25] = 2;

    return describePanels(level, { kind: "weapon", index: 9 }, ANIMATION).entity;
  };

  it("shows the name, the range, the full ammunition and the picture of a weapon on the ground, and no turn control", () => {
    const entity = describeGroundWeapon();

    assert.deepEqual(entity.rows.slice(1, 5), [
      ["Subtype", "2 (pistol)"],
      ["Range", "1280 (5 tiles)"],
      ["Full ammunition", "12"],
      ["Picture on the ground", "animation 368, which the game sets in each turn"],
    ]);
    assert.deepEqual(entity.turn.buttons, []);
    assert.equal(entity.turn.note, "This weapon does not turn: the game sets the picture of a weapon on the ground from its subtype, so it has no direction.");
  });

  it("says that the game does not draw an entity in a tile 4, or with bit 1 of its flags", () => {
    const inside = buildLevel();
    const driver = buildLevel();
    placeList(inside, 5, 2, [pedestrianAt(4)], [1]);
    driver[32776 + 10] = 5;

    assert.deepEqual(describePanels(inside, { kind: "pedestrian", index: 4 }, ANIMATION).entity.notes, ["The game does not draw it: it is in a tile 4."]);
    assert.deepEqual(describe0(driver).entity.notes, ["The game does not draw it: bit 1 of its flags (byte 10) is set."]);
  });

  it("says that the game overwrites the health and the weapons of a pedestrian that the setup makes a computer agent", () => {
    const level = buildLevel();
    const note =
      "The setup of the level makes this pedestrian an agent of a computer player. From the game code, when the level starts the game deletes its weapons, sets its health to 16 and gives it the weapons of the setup.";
    placeList(level, 4, 1, [pedestrianAt(8), pedestrianAt(9)], [1, 1]);
    level[pedestrianAt(8) + 28] = 2;

    assert.deepEqual(describePanels(level, { kind: "pedestrian", index: 8 }, ANIMATION).entity.notes, [note]);
    assert.equal(describePanels(level, { kind: "pedestrian", index: 8 }, ANIMATION).weapons.note, note);
    assert.deepEqual(describePanels(level, { kind: "pedestrian", index: 9 }, ANIMATION).entity.notes, []);
    assert.deepEqual(describe0(level).entity.notes, []);
  });

  it("has no such note for a vehicle with the slot number of a computer agent", () => {
    const level = buildLevel();
    placeList(level, 4, 1, [pedestrianAt(8), vehicleAt(8)], [1, 2]);
    level[pedestrianAt(8) + 28] = 2;

    assert.deepEqual(describePanels(level, { kind: "vehicle", index: 8 }, ANIMATION).entity.notes, []);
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
        { index: 4, text: "Weapon 4: uzi, ammunition 299, full 49, range 7 tiles", removeReason: null },
        { index: 6, text: "Weapon 6: pistol, ammunition 12, full 12, range 5 tiles", removeReason: null },
      ],
      sources: [
        { subtype: 2, text: "pistol (subtype 2)" },
        { subtype: 5, text: "uzi (subtype 5)" },
      ],
      giveReason: null,
      note: null,
    });
  });

  it("gives the range in tiles with one decimal, and no range for a subtype that the table does not hold", () => {
    const level = buildLevel();
    level[71160 + 25] = 12;
    level[71232 + 25] = 14;

    assert.deepEqual(describe0(level).weapons.items.map(({ text }) => text), [
      "Weapon 4: time bomb, ammunition 299, full 199, range 3.9 tiles",
      "Weapon 6: subtype 14, ammunition 12",
    ]);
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
      note: null,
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
  it("lists each objective with its type, its name from the game code, the rule that completes it and its target", () => {
    const retargetReason = "select an entity with the Entities tool first";

    assert.deepEqual(describePanels(buildLevel(), null, ANIMATION).objectives, [
      { index: 0, text: "1. type 2, kill a pedestrian", rule: "Complete when the target is dead.", target: PEDESTRIAN_0, targetText: "pedestrian 0", retargetReason },
      {
        index: 1,
        text: "2. type 16, go to a place",
        rule: "Complete when each living agent of the squad is within 3 tiles of the position. The game checks it only when each earlier objective is complete.",
        target: null,
        targetText: "position 5644, 12164, 256 (tile 22, 47)",
        retargetReason,
      },
      {
        index: 2,
        text: "3. type 11, eliminate the agents of the computer players",
        rule: "Complete when each agent of a computer player is dead or persuaded.",
        target: null,
        targetText: "no target",
        retargetReason,
      },
    ]);
  });

  it("names the types 14 and 15 from the game code: destroy a vehicle and use a vehicle", () => {
    const texts = [14, 15].map((type) => {
      const level = buildLevel();
      writeUint16(level, 113974, type);

      return describePanels(level, null, ANIMATION).objectives[0].text;
    });

    assert.deepEqual(texts, ["1. type 14, destroy a vehicle", "1. type 15, use a vehicle"]);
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
