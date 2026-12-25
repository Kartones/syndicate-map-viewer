import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { GAME_FILE_COUNT, listGameFiles, readAnimation, readDataFile } from "../test-support/game-files.js";
import { readTileList } from "../test-support/game-level.js";
import { checkClone, checkDelete, checkMove, cloneEntity, deleteEntity, moveEntity } from "./game-edit.js";
import { checkEntityField, describeTurn, readEntityFields, setEntityField } from "./game-fields.js";
import { readViewLimits } from "./game-info.js";
import { entityOffset, findReferences, readInventory, readPrev, validateLevelLinks } from "./game-links.js";
import { checkRetarget, parseObjectives, setObjectiveTarget } from "./game-objectives.js";
import { parseGame } from "./game-parser.js";
import { checkStepPosition, setStepPosition } from "./game-script-edit.js";
import { listScripts } from "./game-scripts.js";
import { readSetup } from "./game-setup.js";
import { parseTaskRecords } from "./game-tasks.js";
import { checkGiveWeapon, checkRemoveWeapon, giveWeapon, listWeaponSources, removeWeapon } from "./game-weapons.js";

const MAP_SIZE = { xSize: 128, ySize: 12, zSize: 96 };

// The violations of the list rules that the files of the Good Old Games version have, by file
const KNOWN_VIOLATIONS = {
  "GAME03.DAT": { "wrong-tile": 8, "in-two-lists": 8, "head-prev": 3 },
  "GAME04.DAT": { "wrong-tile": 5, "unused-in-list": 5 },
  "GAME05.DAT": { "wrong-tile": 1, "unused-in-list": 1 },
  "GAME06.DAT": { "head-prev": 5, "wrong-tile": 10, "in-two-lists": 8, "unused-in-list": 2 },
  "GAME10.DAT": { "wrong-tile": 29, "unused-in-list": 22, "head-prev": 2, "in-two-lists": 7 },
  "GAME11.DAT": { "wrong-tile": 21, "unused-in-list": 21 },
  "GAME12.DAT": { "wrong-tile": 9, "unused-in-list": 9 },
  "GAME30.DAT": { "wrong-tile": 3, "unused-in-list": 3 },
  "GAME93.DAT": { "wrong-tile": 1, "unused-in-list": 1 },
  "GAME95.DAT": { "wrong-tile": 2, "unused-in-list": 2 },
};

const countByType = (violations) =>
  violations.reduce((counts, { type }) => ({ ...counts, [type]: (counts[type] ?? 0) + 1 }), {});

const describeViolations = (bytes) => validateLevelLinks(bytes).map(({ type, offset }) => `${type} ${offset}`).sort();

// Some entities are in a second, stale list in the original files. An edit can remove such a violation, never add one.
const assertNoNewViolation = (bytes, before, label) => {
  const added = describeViolations(bytes).filter((violation) => !before.includes(violation));

  assert.deepEqual(added, [], label);
};

const listEntities = (bytes) => {
  const game = parseGame(bytes);

  return [...game.pedestrians, ...game.vehicles, ...game.objects, ...game.weapons];
};

const toRef = ({ kind, index }) => ({ kind, index });

// Three tiles to the right and two down, when the entity can go there
const shifted = ({ tileI, tileJ, tileK }) => ({ tileI: tileI + 768, tileJ: tileJ + 512, tileK });

const isHead = (bytes, entity) => readPrev(bytes, entityOffset(entity)) === 0;

const canMoveAway = (bytes, entity) => checkMove(bytes, toRef(entity), shifted(entity), MAP_SIZE) === null;

const gameFiles = listGameFiles();
const skip = gameFiles.length !== GAME_FILE_COUNT && "the 60 GAMExx.DAT files, COL01.DAT and the animation files are not all in the data folder";

describe("the level files of the game", { skip }, () => {
  gameFiles.forEach((name) => {
    it(`${name}: 116010 bytes, the known violations of the list rules, and no used entity outside the lists`, () => {
      const bytes = readDataFile(name);

      assert.equal(bytes.length, 116010);
      assert.deepEqual(countByType(validateLevelLinks(bytes)), KNOWN_VIOLATIONS[name] ?? {});
    });

    it(`${name}: the first entity of a list moves away and back and the bytes are the original bytes`, () => {
      const bytes = readDataFile(name);
      const entity = listEntities(bytes).find((candidate) => isHead(bytes, candidate) && canMoveAway(bytes, candidate));
      const away = moveEntity(bytes, toRef(entity), shifted(entity));
      const back = moveEntity(away, toRef(entity), entity);

      assert.notDeepEqual(away, bytes);
      assert.deepEqual(describeViolations(away), describeViolations(bytes));
      assert.equal(Buffer.compare(back, bytes), 0);
    });
  });
});

describe("edits of the level files of the game", { skip }, () => {
  ["GAME01.DAT", "GAME02.DAT", "GAME10.DAT"].forEach((name) => {
    it(`${name}: a move of each entity that can move adds no violation and changes only that entity for the parser`, () => {
      const bytes = readDataFile(name);
      const before = describeViolations(bytes);
      const movable = listEntities(bytes).filter((entity) => canMoveAway(bytes, entity));

      assert.ok(movable.length > 20);

      movable.forEach((entity) => {
        const away = moveEntity(bytes, toRef(entity), shifted(entity));
        const label = `${entity.kind} ${entity.index}`;

        assertNoNewViolation(away, before, label);

        assert.equal(checkMove(away, toRef(entity), entity, MAP_SIZE), null, label);

        const back = moveEntity(away, toRef(entity), entity);

        assertNoNewViolation(back, before, label);
        assert.deepEqual(parseGame(back), parseGame(bytes), label);
      });
    });

    it(`${name}: a delete of each entity that can be deleted adds no violation and removes only that entity`, () => {
      const bytes = readDataFile(name);
      const before = describeViolations(bytes);
      const entities = listEntities(bytes);
      const deletable = entities.filter((entity) => checkDelete(bytes, toRef(entity)) === null);

      assert.ok(deletable.length > 20);

      deletable.forEach((entity) => {
        const deleted = deleteEntity(bytes, toRef(entity));

        assertNoNewViolation(deleted, before, `${entity.kind} ${entity.index}`);
        assert.deepEqual(listEntities(deleted), entities.filter((other) => other !== entity).map((other) => ({ ...other })));
      });
    });

    it(`${name}: all the deletes one after the other, then all the moves, add no violation`, () => {
      const original = readDataFile(name);
      const deleteIfPossible = (bytes, entity) =>
        checkDelete(bytes, toRef(entity)) === null && entity.index % 2 === 0 ? deleteEntity(bytes, toRef(entity)) : bytes;
      const moveIfPossible = (bytes, entity) => (canMoveAway(bytes, entity) ? moveEntity(bytes, toRef(entity), shifted(entity)) : bytes);

      const deleted = listEntities(original).reduce(deleteIfPossible, original);
      const moved = listEntities(deleted).reduce(moveIfPossible, deleted);

      assert.ok(listEntities(deleted).length < listEntities(original).length);
      assertNoNewViolation(moved, describeViolations(original), name);
    });
  });
});

// One tile along tileI
const nextTile = ({ tileI, tileJ, tileK }) => ({ tileI: tileI + 256, tileJ, tileK });

describe("clones in the level files of the game", { skip }, () => {
  ["GAME01.DAT", "GAME02.DAT", "GAME10.DAT"].forEach((name) => {
    ["pedestrian", "object"].forEach((kind) => {
      it(`${name}: a clone of a ${kind} is in the list of its tile, has no reference, adds no violation and deletes cleanly`, () => {
        const bytes = readDataFile(name);
        const source = listEntities(bytes).find(
          (entity) => entity.kind === kind && checkClone(bytes, toRef(entity), nextTile(entity), MAP_SIZE) === null
        );
        const position = nextTile(source);

        const clone = cloneEntity(bytes, toRef(source), position, MAP_SIZE);
        const offset = entityOffset(clone.ref);
        const parsed = listEntities(clone.bytes).find((entity) => entity.kind === kind && entity.index === clone.ref.index);

        assertNoNewViolation(clone.bytes, describeViolations(bytes), name);
        assert.ok(readTileList(clone.bytes, position.tileI >> 8, position.tileJ >> 8).includes(offset));
        assert.deepEqual(findReferences(clone.bytes, offset), []);
        assert.deepEqual(
          [parsed.tileI, parsed.tileJ, parsed.tileK, parsed.currentFrame, parsed.subtype],
          [position.tileI, position.tileJ, position.tileK, source.currentFrame, source.subtype]
        );
        assert.equal(listEntities(clone.bytes).length, listEntities(bytes).length + 1);
        assert.equal(Buffer.compare(deleteEntity(clone.bytes, clone.ref), bytes), 0);
      });
    });
  });

  it("GAME50.DAT: each pedestrian slot is in use, so a clone of a pedestrian is refused and a clone of an object is not", () => {
    const bytes = readDataFile("GAME50.DAT");
    const entities = listEntities(bytes);
    const reasons = entities
      .filter((entity) => entity.kind === "pedestrian")
      .map((entity) => checkClone(bytes, toRef(entity), nextTile(entity), MAP_SIZE));
    const object = entities.find((entity) => entity.kind === "object");

    assert.equal(reasons.length, 256);
    assert.ok(reasons.every((reason) => reason !== null));
    assert.ok(reasons.includes("no free pedestrian slot: 256 of 256 in use"));
    assert.equal(checkClone(bytes, toRef(object), object, MAP_SIZE), null);
  });
});

/*
  The fields, the weapons, the scripts and the objectives. The totals are the measurements of doc/input-files.md.
*/
const EDITED_FILES = ["GAME01.DAT", "GAME02.DAT", "GAME10.DAT"];

const sum = (numbers) => numbers.reduce((total, value) => total + value, 0);

// A record with no flag 64 that holds something else than the count, which the game changes while it runs
const isTaskInUse = ({ next, prev, player, flags, kind, secondKind, a, b, c }) =>
  (flags & 64) === 0 && [next, prev, player, flags, kind, secondKind, a, b, c].some((value) => value !== 0);

const assertSameBytes = (actual, expected, label) => assert.equal(Buffer.compare(actual, expected), 0, label);

describe("measurements of the 60 level files", { skip }, () => {
  const levels = gameFiles.map(readDataFile);

  it("7977 of the 8311 pedestrians follow the rule that turns the picture with the direction", () => {
    const animation = readAnimation();
    const pedestrians = levels.flatMap((bytes) => parseGame(bytes).pedestrians.map((entity) => describeTurn(bytes, entity, animation).turnsPicture));

    assert.deepEqual([pedestrians.length, pedestrians.filter(Boolean).length], [8311, 7977]);
  });

  it("the health of each entity is inside the range of its kind, and each end of each range is in use", () => {
    const healths = { pedestrian: [], vehicle: [], object: [], weapon: [] };

    levels.forEach((bytes) => listEntities(bytes).forEach((entity) => healths[entity.kind].push(readEntityFields(bytes, entity).health)));

    assert.deepEqual(
      Object.entries(healths).map(([kind, values]) => [kind, Math.min(...values), Math.max(...values)]),
      [["pedestrian", -13, 20], ["vehicle", -1, 600], ["object", -2, 100], ["weapon", 0, 9999]]
    );
  });

  it("1897 pedestrians carry 2110 weapons in sound lists, 6 at most, and each weapon has the orientation of its owner", () => {
    const lists = levels.flatMap((bytes) =>
      parseGame(bytes).pedestrians.map((entity) => ({ bytes, owner: entityOffset(entity), ...readInventory(bytes, entityOffset(entity)) }))
    );
    const armed = lists.filter(({ weapons }) => weapons.length > 0);
    const carried = armed.flatMap(({ bytes, owner, weapons }) => weapons.map((weapon) => ({ bytes, owner, weapon })));
    const readField = (bytes, offset, field) => bytes[offset + field] | (bytes[offset + field + 1] << 8);
    const hasOwnerValue = (field) => ({ bytes, owner, weapon }) => readField(bytes, weapon, field) === readField(bytes, owner, field);

    assert.equal(lists.every(({ isSound }) => isSound), true);
    assert.deepEqual([armed.length, carried.length, Math.max(...armed.map(({ weapons }) => weapons.length))], [1897, 2110, 6]);
    assert.equal(carried.filter(hasOwnerValue(26)).length, 2110);
    assert.equal(carried.filter((item) => [4, 6, 8].every((field) => hasOwnerValue(field)(item))).length, 2107);
    assert.equal(carried.filter(({ bytes, weapon }) => bytes[weapon + 10] === 5).length, 2110);
  });

  it("2110 weapons have an owner and 61 are on the ground", () => {
    const weapons = levels.flatMap((bytes) => parseGame(bytes).weapons);

    assert.deepEqual([weapons.filter((weapon) => weapon.ownerOffset !== 0).length, weapons.filter((weapon) => weapon.ownerOffset === 0).length], [2110, 61]);
  });

  it("each of the 61 weapons on the ground can move and be cloned, and 56 can be deleted: an objective names the other 5", () => {
    const onGround = levels.flatMap((bytes) => parseGame(bytes).weapons.filter((weapon) => weapon.ownerOffset === 0).map((weapon) => ({ bytes, weapon })));
    const count = (check) => onGround.filter(({ bytes, weapon }) => check(bytes, weapon) === null).length;

    assert.equal(count((bytes, weapon) => checkMove(bytes, toRef(weapon), weapon, MAP_SIZE)), 61);
    assert.equal(count((bytes, weapon) => checkClone(bytes, toRef(weapon), nextTile(weapon), MAP_SIZE)), 61);
    assert.equal(count((bytes, weapon) => checkDelete(bytes, toRef(weapon))), 56);
  });

  it("490 pedestrians have a script: each chain ends and holds its current step, 375 are at their first step, 1416 steps in all", () => {
    const scripts = levels.flatMap(listScripts);
    const holdsCurrent = ({ current, steps }) => steps.some((step) => step.index === current);

    assert.equal(scripts.length, 490);
    assert.equal(scripts.every(({ isSound }) => isSound), true);
    assert.equal(scripts.filter(holdsCurrent).length, 490);
    assert.equal(scripts.filter(({ start, current }) => start === current).length, 375);
    assert.equal(sum(scripts.map(({ steps }) => steps.length)), 1416);
  });

  it("110 objectives, 5 at most in a file: 52 name a pedestrian slot, 11 a vehicle, 4 a weapon and 32 have a position", () => {
    const objectives = levels.map(parseObjectives);
    const all = objectives.flat();
    const countKind = (kind) => all.filter(({ target }) => target?.kind === kind).length;

    assert.deepEqual([all.length, Math.max(...objectives.map((list) => list.length))], [110, 5]);
    assert.deepEqual([countKind("pedestrian"), countKind("vehicle"), countKind("weapon")], [52, 11, 4]);
    assert.equal(all.filter(({ position }) => position !== null).length, 32);
  });

  it("each objective has the status 0, and the entries 5, 6 and 7 are zero in each file", () => {
    assert.equal(levels.flatMap(parseObjectives).filter(({ status }) => status !== 0).length, 0);
    assert.equal(levels.filter((bytes) => bytes.subarray(113970 + 5 * 14, 114082).some((byte) => byte !== 0)).length, 0);
  });

  it("296 task records are in use, 29 at most in a file, and the files have 0 to 8 players", () => {
    const setups = levels.map(readSetup);
    const players = setups.map((setup) => setup.players);
    const inUse = levels.map((bytes) => parseTaskRecords(bytes).filter(isTaskInUse).length);

    assert.deepEqual([sum(inUse), Math.max(...inUse)], [296, 29]);
    assert.deepEqual([Math.min(...players), Math.max(...players)], [0, 8]);
    assert.equal(setups.filter((setup) => setup.persuadertron !== 0).length, 0);
    assert.equal(setups.filter((setup) => setup.timeBomb !== 0).length, 5);
    assert.equal(setups.filter((setup) => setup.targets === 2).length, 19);
  });

  it("the view limits of each file have a minimum below the maximum", () => {
    const limits = levels.map(readViewLimits);

    assert.equal(limits.filter(({ minX, minY, maxX, maxY }) => minX < maxX && minY < maxY).length, 60);
    assert.deepEqual([Math.max(...limits.map(({ maxX }) => maxX)), Math.max(...limits.map(({ maxY }) => maxY))], [204, 218]);
  });
});

describe("edits of the fields, weapons, scripts and objectives of the level files", { skip }, () => {
  EDITED_FILES.forEach((name) => {
    it(`${name}: a turn of each pedestrian and the turn back give the original bytes, with no new violation`, () => {
      const bytes = readDataFile(name);
      const animation = readAnimation();
      const before = describeViolations(bytes);
      const entities = parseGame(bytes).pedestrians.filter((entity) => entity.orientation <= 255 && checkEntityField(bytes, toRef(entity), "direction", 0) === null);

      assert.ok(entities.length > 10);

      entities.forEach((entity) => {
        const label = `${entity.kind} ${entity.index}`;
        const turned = setEntityField(bytes, toRef(entity), "direction", (entity.orientation + 96) & 255, animation);

        assert.notEqual(turned, bytes, label);
        assertNoNewViolation(turned, before, label);
        assertSameBytes(setEntityField(turned, toRef(entity), "direction", entity.orientation, animation), bytes, label);
      });
    });

    it(`${name}: a turn of a pedestrian that follows the rule gives it a frame of its new animation`, () => {
      const bytes = readDataFile(name);
      const animation = readAnimation();
      const followers = parseGame(bytes).pedestrians.filter((entity) => describeTurn(bytes, entity, animation).turnsPicture);

      assert.ok(followers.length > 5);

      followers.forEach((entity) => {
        const turned = parseGame(setEntityField(bytes, toRef(entity), "direction", (entity.orientation + 96) & 255, animation)).pedestrians.find(
          (candidate) => candidate.index === entity.index
        );
        const framesOfAnimation = [];
        let frame = animation.anims[turned.currentAnim];

        while (!framesOfAnimation.includes(frame)) {
          framesOfAnimation.push(frame);
          frame = animation.frames[frame].next;
        }

        assert.notEqual(turned.currentAnim, entity.currentAnim, `pedestrian ${entity.index}`);
        assert.ok(framesOfAnimation.includes(turned.currentFrame), `pedestrian ${entity.index}`);
      });
    });

    it(`${name}: a change of the health of each entity, but a vehicle that the game resets, and the change back give the original bytes`, () => {
      const bytes = readDataFile(name);
      const entities = listEntities(bytes).filter((entity) => checkEntityField(bytes, toRef(entity), "health", 1) === null);

      assert.ok(entities.length > 20);

      entities.forEach((entity) => {
        const { health } = readEntityFields(bytes, entity);
        const changed = setEntityField(bytes, toRef(entity), "health", health === 1 ? 2 : 1);

        assert.deepEqual(parseGame(changed), parseGame(bytes), `${entity.kind} ${entity.index}`);
        assertSameBytes(setEntityField(changed, toRef(entity), "health", health), bytes, `${entity.kind} ${entity.index}`);
      });
    });

    it(`${name}: each pedestrian that can get a weapon gets one and loses it again: the original bytes, and no new violation`, () => {
      const bytes = readDataFile(name);
      const before = describeViolations(bytes);
      const [source] = listWeaponSources(bytes);
      const owners = parseGame(bytes).pedestrians.filter((entity) => checkGiveWeapon(bytes, toRef(entity), source.subtype) === null);

      assert.ok(owners.length > 5);

      owners.forEach((entity) => {
        const label = `pedestrian ${entity.index}`;
        const given = giveWeapon(bytes, toRef(entity), source.subtype);
        const inventory = readInventory(given.bytes, entityOffset(entity));

        assertNoNewViolation(given.bytes, before, label);
        assert.equal(inventory.isSound, true, label);
        assert.equal(inventory.weapons.at(-1), entityOffset(given.ref), label);
        assert.equal(checkRemoveWeapon(given.bytes, given.ref), null, label);
        assertSameBytes(removeWeapon(given.bytes, given.ref), bytes, label);
      });
    });

    it(`${name}: each carried weapon that can be removed leaves a sound list with one weapon less, and no new violation`, () => {
      const bytes = readDataFile(name);
      const before = describeViolations(bytes);
      const carried = parseGame(bytes).weapons.filter((weapon) => weapon.ownerOffset !== 0 && checkRemoveWeapon(bytes, toRef(weapon)) === null);

      assert.ok(carried.length > 3);

      carried.forEach((weapon) => {
        const label = `weapon ${weapon.index}`;
        const owner = weapon.ownerOffset + 32774;
        const removed = removeWeapon(bytes, toRef(weapon));
        const inventory = readInventory(removed, owner);

        assertNoNewViolation(removed, before, label);
        assert.equal(inventory.isSound, true, label);
        assert.equal(inventory.weapons.length, readInventory(bytes, owner).weapons.length - 1, label);
        assert.equal(listEntities(removed).length, listEntities(bytes).length - 1, label);
      });
    });

    it(`${name}: the weapons of each pedestrian that moves away have its new position`, () => {
      const bytes = readDataFile(name);
      const armed = parseGame(bytes).pedestrians.filter(
        (entity) => readInventory(bytes, entityOffset(entity)).weapons.length > 0 && canMoveAway(bytes, entity)
      );

      assert.ok(armed.length > 3);

      armed.forEach((entity) => {
        const away = moveEntity(bytes, toRef(entity), shifted(entity));
        const weapons = parseGame(away).weapons.filter((weapon) => weapon.ownerOffset + 32774 === entityOffset(entity));
        const place = shifted(entity);

        assert.ok(weapons.length > 0);
        weapons.forEach((weapon) => assert.deepEqual([weapon.tileI, weapon.tileJ, weapon.tileK], [place.tileI, place.tileJ, place.tileK]));
      });
    });

    it(`${name}: a move of each walk point changes one byte, and the move back gives the original bytes`, () => {
      const bytes = readDataFile(name);
      const steps = listScripts(bytes).flatMap(({ steps: chain }) => chain).filter((step) => step.type === 1);

      assert.ok(steps.length > 3);

      steps.forEach((step) => {
        const moved = setStepPosition(bytes, step.index, { x: step.x + 1, z: step.z, level: step.level });
        const changed = bytes.keys().filter((position) => bytes[position] !== moved[position]).toArray();

        assert.equal(checkStepPosition(bytes, step.index, { x: step.x + 1, z: step.z, level: step.level }, MAP_SIZE), null);
        assert.deepEqual(changed, [97128 + step.index * 8 + 4]);
        assert.deepEqual(describeViolations(moved), describeViolations(bytes));
        assertSameBytes(setStepPosition(moved, step.index, { x: step.x, z: step.z, level: step.level }), bytes, `step ${step.index}`);
      });
    });

    it(`${name}: each objective with an entity takes a new target of the same kind and its old one again: the original bytes`, () => {
      const bytes = readDataFile(name);
      const withEntity = parseObjectives(bytes).filter(({ target }) => target !== null);
      const retargeted = withEntity.map((objective) => {
        const other = listEntities(bytes).find((entity) => checkRetarget(bytes, objective.index, toRef(entity)) === null);

        return other === undefined ? null : { objective, changed: setObjectiveTarget(bytes, objective.index, toRef(other)), other };
      }).filter((item) => item !== null);

      retargeted.forEach(({ objective, changed, other }) => {
        assert.deepEqual(parseObjectives(changed)[objective.index].target, toRef(other));
        assert.deepEqual(describeViolations(changed), describeViolations(bytes));
        assert.ok(findReferences(changed, entityOffset(other)).includes(`objective ${objective.index}`));
        assertSameBytes(setObjectiveTarget(changed, objective.index, objective.target), bytes, `objective ${objective.index}`);
      });
      assert.equal(retargeted.length, withEntity.length);
    });
  });
});

describe("the edits that a stale link of a level file makes unsafe", { skip }, () => {
  const refuses = (name, ref) => checkMove(readDataFile(name), ref, shifted(parseGame(readDataFile(name))[`${ref.kind}s`].find(({ index }) => index === ref.index)), MAP_SIZE);

  it("refuses to move pedestrian 222 of GAME03 and weapon 20 of GAME10, because a second list holds the next entity", () => {
    assert.match(refuses("GAME03.DAT", { kind: "pedestrian", index: 222 }), /the next entity of its tile, is also in the entity list of another tile/);
    assert.match(refuses("GAME10.DAT", { kind: "weapon", index: 20 }), /the next entity of its tile, is also in the entity list of another tile/);
  });

  it("GAME08.DAT: the clone of a vehicle does not go to slot 8, which script entry 79 names, and its delete gives back the bytes", () => {
    const bytes = readDataFile("GAME08.DAT");
    const source = parseGame(bytes).vehicles.find((entity) => checkClone(bytes, toRef(entity), nextTile(entity), MAP_SIZE) === null);
    const clone = cloneEntity(bytes, toRef(source), nextTile(source), MAP_SIZE);

    assert.deepEqual(findReferences(bytes, 56328 + 8 * 42), ["scenario 79"]);
    assert.notEqual(clone.ref.index, 8);
    assertSameBytes(deleteEntity(clone.bytes, clone.ref), bytes);
  });
});
