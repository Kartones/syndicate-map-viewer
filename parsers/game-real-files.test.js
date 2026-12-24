import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { DATA_FOLDER } from "../constants.js";
import { checkClone, checkDelete, checkMove, cloneEntity, deleteEntity, moveEntity } from "./game-edit.js";
import { entityOffset, findReferences, readEntityList, readPrev, validateLevelLinks } from "./game-links.js";
import { parseGame } from "./game-parser.js";
import { decompressRnc } from "./rnc-decompressor.js";

const DATA_PATH = join(import.meta.dirname, "..", DATA_FOLDER);
const GAME_FILE_PATTERN = /^GAME\d+\.DAT$/;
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

const listGameFiles = () =>
  existsSync(DATA_PATH) ? readdirSync(DATA_PATH).filter((name) => GAME_FILE_PATTERN.test(name)).sort() : [];

const readLevel = (name) => decompressRnc(new Uint8Array(readFileSync(join(DATA_PATH, name))));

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
const skip = gameFiles.length === 0 && "no GAMExx.DAT file in the data folder";

describe("the level files of the game", { skip }, () => {
  gameFiles.forEach((name) => {
    it(`${name}: 116010 bytes, the known violations of the list rules, and no used entity outside the lists`, () => {
      const bytes = readLevel(name);

      assert.equal(bytes.length, 116010);
      assert.deepEqual(countByType(validateLevelLinks(bytes)), KNOWN_VIOLATIONS[name] ?? {});
    });

    it(`${name}: the first entity of a list moves away and back and the bytes are the original bytes`, () => {
      const bytes = readLevel(name);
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
  ["GAME01.DAT", "GAME02.DAT", "GAME10.DAT"].filter((name) => gameFiles.includes(name)).forEach((name) => {
    it(`${name}: a move of each entity that can move adds no violation and changes only that entity for the parser`, () => {
      const bytes = readLevel(name);
      const before = describeViolations(bytes);
      const movable = listEntities(bytes).filter((entity) => canMoveAway(bytes, entity));

      assert.ok(movable.length > 20);

      movable.forEach((entity) => {
        const away = moveEntity(bytes, toRef(entity), shifted(entity));
        const label = `${entity.kind} ${entity.index}`;

        assertNoNewViolation(away, before, label);

        // In a file with stale lists the old tile can refuse the entity: its new first entity starts a second list
        if (checkMove(away, toRef(entity), entity, MAP_SIZE) !== null) {
          return;
        }

        const back = moveEntity(away, toRef(entity), entity);

        assertNoNewViolation(back, before, label);
        assert.deepEqual(parseGame(back), parseGame(bytes), label);
      });
    });

    it(`${name}: a delete of each entity that can be deleted adds no violation and removes only that entity`, () => {
      const bytes = readLevel(name);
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
      const original = readLevel(name);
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
  ["GAME01.DAT", "GAME02.DAT", "GAME10.DAT"].filter((name) => gameFiles.includes(name)).forEach((name) => {
    ["pedestrian", "object"].forEach((kind) => {
      it(`${name}: a clone of a ${kind} is in the list of its tile, has no reference, adds no violation and deletes cleanly`, () => {
        const bytes = readLevel(name);
        const source = listEntities(bytes).find(
          (entity) => entity.kind === kind && checkClone(bytes, toRef(entity), nextTile(entity), MAP_SIZE) === null
        );
        const position = nextTile(source);

        const clone = cloneEntity(bytes, toRef(source), position, MAP_SIZE);
        const offset = entityOffset(clone.ref);
        const parsed = listEntities(clone.bytes).find((entity) => entity.kind === kind && entity.index === clone.ref.index);

        assertNoNewViolation(clone.bytes, describeViolations(bytes), name);
        assert.ok(readEntityList(clone.bytes, position.tileI >> 8, position.tileJ >> 8).includes(offset));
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

  it("GAME50.DAT: each pedestrian slot is in use, so a clone of a pedestrian is refused and a clone of an object is not", { skip: !gameFiles.includes("GAME50.DAT") }, () => {
    const bytes = readLevel("GAME50.DAT");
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
