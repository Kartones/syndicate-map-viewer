import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { GAME_FILE_COUNT, listGameFiles, readAnimation, readLevels, readTileTypes } from "../test-support/game-files.js";
import { findFloor } from "../entities/floor.js";
import { ruleAnimation } from "./direction.js";
import { findHiddenReason, isInHidingTile, REASON_HIDING_TILE } from "./game-drawing.js";
import { createFloorWorld } from "./game-floor.js";
import { listComputerAgentSlots } from "./game-info.js";
import { checkEntityField, setEntityField } from "./game-fields.js";
import { validateLevelLinks } from "./game-links.js";
import { findTrainReason } from "./game-trains.js";

/*
  The rules from the code of the game (doc/level-file-research.md), measured on the 60 level files
*/
const skip = listGameFiles().length !== GAME_FILE_COUNT && "the data folder does not hold the 60 GAMExx.DAT files, COL01.DAT and the animation files";

const toRef = ({ kind, index }) => ({ kind, index });

const countBy = (items, keyOf) => Object.fromEntries([...Map.groupBy(items, keyOf)].map(([key, group]) => [key, group.length]));

const followsRule = (entity) => ruleAnimation(entity, entity.orientation) === entity.currentAnim;

describe("the picture rule of the vehicles in the 60 level files", { skip }, () => {
  const levels = skip ? [] : readLevels();
  const animation = skip ? null : readAnimation();
  const vehicles = levels.flatMap(({ bytes, game }) => game.vehicles.map((entity) => ({ bytes, entity })));
  const isOnFirstFrame = ({ entity }) => animation.anims[entity.currentAnim] === entity.currentFrame;
  const canTurn = ({ bytes, entity }) => checkEntityField(bytes, toRef(entity), "direction", 0, animation) === null;
  const turn = (bytes, entity, value) => setEntityField(bytes, toRef(entity), "direction", value, animation);
  const awayFrom = (orientation) => (orientation === 64 ? 128 : 64);

  it("gives the current animation of each of the 216 vehicles", () => {
    assert.deepEqual([vehicles.length, vehicles.filter(({ entity }) => followsRule(entity)).length], [216, 216]);
  });

  it("finds the 33 vehicles of a train, which do not turn, and the 183 others turn", () => {
    const inTrain = vehicles.filter(({ bytes, entity }) => findTrainReason(bytes, toRef(entity)) !== null);

    assert.deepEqual([inTrain.length, vehicles.filter(canTurn).length], [33, 183]);
    assert.deepEqual(countBy(inTrain, ({ entity }) => entity.subtype), { 5: 10, 9: 23 });
  });

  it("each of the 183 vehicles that turn has one of the orientations 0, 64, 128 and 192", () => {
    assert.equal(vehicles.filter(canTurn).filter(({ entity }) => [0, 64, 128, 192].includes(entity.orientation)).length, 183);
  });

  it("a turn and the turn back give the original bytes for the 134 vehicles on the first frame of their animation", () => {
    const steady = vehicles.filter(canTurn).filter(isOnFirstFrame);

    assert.equal(steady.length, 134);

    steady.forEach(({ bytes, entity }) => {
      const away = turn(bytes, entity, awayFrom(entity.orientation));

      assert.notEqual(away, bytes);
      assert.equal(validateLevelLinks(away).length, validateLevelLinks(bytes).length);
      assert.equal(Buffer.compare(turn(away, entity, entity.orientation), bytes), 0, `vehicle ${entity.index}`);
    });
  });

  it("a turn and the turn back put the other 49 vehicles on the first frame of their animation, and change no other byte", () => {
    const others = vehicles.filter(canTurn).filter((vehicle) => !isOnFirstFrame(vehicle));
    const frameField = (entity) => 56328 + entity.index * 42 + 16;

    assert.equal(others.length, 49);

    others.forEach(({ bytes, entity }) => {
      const back = turn(turn(bytes, entity, awayFrom(entity.orientation)), entity, entity.orientation);
      const changed = bytes.keys().filter((position) => bytes[position] !== back[position]).toArray();
      const frame = back[frameField(entity)] | (back[frameField(entity) + 1] << 8);

      assert.ok(changed.every((position) => position === frameField(entity) || position === frameField(entity) + 1), `vehicle ${entity.index}`);
      assert.equal(frame, animation.anims[entity.currentAnim], `vehicle ${entity.index}`);
    });
  });
});

describe("the picture rule of the objects in the 60 level files", { skip }, () => {
  const levels = skip ? [] : readLevels();
  const animation = skip ? null : readAnimation();
  const objects = levels.flatMap(({ bytes, game }) => game.objects.map((entity) => ({ bytes, entity })));
  const hasRule = ({ entity }) => ruleAnimation(entity, entity.orientation) !== null;

  it("gives the current animation of 5927 of the 5955 objects", () => {
    assert.deepEqual([objects.length, objects.filter(({ entity }) => followsRule(entity)).length], [5955, 5927]);
  });

  it("has no rule for 16 objects of the subtypes 11, 17 and 28", () => {
    assert.deepEqual(countBy(objects.filter((object) => !hasRule(object)), ({ entity }) => entity.subtype), { 11: 4, 17: 5, 28: 7 });
  });

  it("gives a different animation for 12 objects: 7 doors, 4 windows with a light and 1 traffic light", () => {
    const different = objects.filter((object) => hasRule(object) && !followsRule(object.entity));

    assert.deepEqual(countBy(different, ({ entity }) => entity.subtype), { 5: 1, 12: 1, 13: 3, 14: 2, 15: 1, 35: 1, 36: 2, 37: 1 });
  });

  it("a turn of each object that turns writes the animation of the rule and adds no broken link", () => {
    const turning = objects.filter(({ bytes, entity }) => checkEntityField(bytes, toRef(entity), "direction", 64, animation) === null);

    assert.equal(turning.length, 4472);

    turning.forEach(({ bytes, entity }, position) => {
      const value = entity.orientation === 64 ? 0 : 64;
      const turned = setEntityField(bytes, toRef(entity), "direction", value, animation);
      const offset = 59016 + entity.index * 30;

      assert.equal(turned[offset + 18] | (turned[offset + 19] << 8), ruleAnimation(entity, value), `object ${entity.index}`);
      assert.equal(turned[offset + 26] | (turned[offset + 27] << 8), value, `object ${entity.index}`);

      // The check of the links is slow, so one object in 100 has it
      if (position % 100 === 0) {
        assert.equal(validateLevelLinks(turned).length, validateLevelLinks(bytes).length);
      }
    });
  });
});

describe("the floor function of the game in the 60 level files", { skip }, () => {
  const levels = skip ? [] : readLevels();
  const tileTypes = skip ? null : readTileTypes();

  // The pedestrians that walk on the map: byte 10 is 4, the row is below 96 and the altitude is below 1536
  const listWalkers = ({ game, map }) =>
    game.pedestrians.filter(({ flags, tileJ, tileK }) => flags === 4 && tileJ >> 8 < 96 && tileK < 1536).map((entity) => ({ entity, map, game }));

  it("puts 7664 of the 7804 pedestrians that walk on the map on a floor, at their exact position", () => {
    const walkers = levels.flatMap(listWalkers);
    const onFloor = walkers.filter(({ entity, map, game }) => findFloor(createFloorWorld(map, tileTypes, game.vehicles), entity) === entity.tileK);

    assert.deepEqual([walkers.length, onFloor.length], [7804, 7664]);
  });

  it("gives the same 7664 when no train is on a tile: no pedestrian of the files stands on a train floor", () => {
    const walkers = levels.flatMap(listWalkers);
    const onFloor = walkers.filter(({ entity, map }) => findFloor(createFloorWorld(map, tileTypes, []), entity) === entity.tileK);

    assert.equal(onFloor.length, 7664);
  });
});

describe("the entities that the game does not draw in the 60 level files", { skip }, () => {
  const levels = skip ? [] : readLevels();
  const listOfKind = (kind) => levels.flatMap(({ game, map }) => game[kind].map((entity) => ({ entity, map })));
  const inHidingTile = ({ entity, map }) => isInHidingTile(map, entity);
  const countVisibleInTile4 = (kind) => listOfKind(kind).filter(({ entity }) => entity.flags === 4).filter(inHidingTile).length;

  it("1229 pedestrians, 8 vehicles and 3 weapons on the ground with 4 in byte 10 are in a tile 4", () => {
    assert.deepEqual(["pedestrians", "vehicles", "weapons"].map(countVisibleInTile4), [1229, 8, 3]);
  });

  it("no object is in a tile 4", () => {
    assert.equal(listOfKind("objects").filter(inHidingTile).length, 0);
  });

  it("the editor names the tile 4 for 1234 pedestrians: the 1229 and 5 that are not active, with 12 in byte 10", () => {
    const hidden = listOfKind("pedestrians").filter(({ entity, map }) => findHiddenReason(map, entity) === REASON_HIDING_TILE);

    assert.deepEqual([hidden.length, hidden.filter(({ entity }) => entity.flags === 12).length], [1234, 5]);
  });

  it("443 pedestrians, 0 vehicles and 451 objects have bit 1 of the flags: the game does not draw them", () => {
    const countFlagged = (kind) => listOfKind(kind).filter(({ entity }) => (entity.flags & 1) !== 0).length;

    assert.deepEqual(["pedestrians", "vehicles", "objects"].map(countFlagged), [443, 0, 451]);
  });
});

describe("the agents of the computer players in the 60 level files", { skip }, () => {
  const levels = skip ? [] : readLevels();

  // The research counts 938 and 121: in GAME05 and GAME11 two players find the same first slot, and it counts those 14 pedestrians two times
  it("the setup makes 924 pedestrians agents of a computer player, and 107 of them have a weapon in the file", () => {
    const agents = levels.flatMap(({ bytes }) => listComputerAgentSlots(bytes).map((slot) => ({ bytes, offset: 32776 + slot * 92 })));
    const armed = agents.filter(({ bytes, offset }) => (bytes[offset + 58] | (bytes[offset + 59] << 8)) !== 0);

    assert.deepEqual([agents.length, armed.length], [924, 107]);
  });
});
