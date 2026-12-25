import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  OBJECTIVES_PANEL_HINT,
  OBJECTIVE_PICK_HINT,
  OBJECTIVE_PLACE_HINT,
  OBJECTIVE_REMOVE_HINT,
  OBJECTIVE_TYPE_HINT,
  listObjectivesHintTexts,
  objectiveAddHint,
  objectiveMoveDownHint,
  objectiveMoveUpHint,
  objectiveRetargetHint,
  objectiveUseSelectedHint,
} from "./objectives.js";

const FORBIDDEN = /\b(should|may|might|would|could|please|simply|easily|powerful)\b|[;\u2014\u2013]/i;

describe("the hints of the Objectives panel", () => {
  it("use plain sentences of 24 words at most, with a full stop at the end", () => {
    const texts = listObjectivesHintTexts();
    const long = texts.flatMap((text) => text.split(/(?<=\.)\s+/)).filter((sentence) => sentence.split(" ").length > 24);

    assert.deepEqual(texts.filter((text) => FORBIDDEN.test(text) || !text.endsWith(".")), []);
    assert.deepEqual(long, []);
    assert.equal(texts.length, 15);
  });

  it("say that each change is unverified in the game", () => {
    const writers = [
      OBJECTIVE_TYPE_HINT,
      OBJECTIVE_PLACE_HINT,
      OBJECTIVE_PICK_HINT,
      OBJECTIVE_REMOVE_HINT,
      ...[objectiveRetargetHint, objectiveUseSelectedHint, objectiveMoveUpHint, objectiveMoveDownHint, objectiveAddHint].map((hint) => hint(null)),
    ];

    assert.deepEqual(writers.filter((text) => !text.endsWith("This change is unverified in the game.")), []);
    assert.doesNotMatch(OBJECTIVES_PANEL_HINT, /unverified/);
  });

  it("give the reason when an action is not possible", () => {
    assert.equal(objectiveRetargetHint("it is the target already"), "Set target is not possible: it is the target already.");
    assert.equal(objectiveUseSelectedHint("select an entity with the Entities tool first"), "Use selected is not possible: select an entity with the Entities tool first.");
    assert.equal(objectiveMoveUpHint("it is the first objective"), "Up is not possible: it is the first objective.");
    assert.equal(objectiveMoveDownHint("it is the last objective"), "Down is not possible: it is the last objective.");
    assert.equal(objectiveAddHint("the level has 8 objectives, the most that the game reads"), "Add is not possible: the level has 8 objectives, the most that the game reads.");
  });

  it("give the rules of the game code: 8 objectives, and a go to a place objective comes last", () => {
    assert.equal(
      objectiveAddHint(null),
      "Add an objective of the selected type at the end of the list. From the game code, the game reads 8 objectives. Set its target or its place next. This change is unverified in the game."
    );
    assert.equal(
      objectiveMoveUpHint(null),
      "Move this objective one place up. From the game code, a go to a place objective must be the last one. This change is unverified in the game."
    );
    assert.match(OBJECTIVES_PANEL_HINT, /The game reads 8 objectives at most\.$/);
    assert.match(objectiveMoveDownHint(null), /^Move this objective one place down\./);
    assert.equal(
      OBJECTIVE_PLACE_HINT,
      "Type a column, a row and a level, such as 71, 40, 2, and press Enter. The place of this objective goes to the centre of that tile. This change is unverified in the game."
    );
  });
});
