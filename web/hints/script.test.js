import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  listScriptHintTexts,
  scriptAddAfterHint,
  scriptAddHint,
  scriptCountHint,
  scriptCreateHint,
  scriptDeleteHint,
  scriptDownHint,
  scriptPedestrianHint,
  scriptPlaceHint,
  scriptRemoveHint,
  scriptTypeHint,
  scriptUpHint,
  scriptVehicleHint,
  scriptZoneHint,
} from "./script.js";

const WRITERS = [
  scriptTypeHint,
  scriptPlaceHint,
  scriptZoneHint,
  scriptVehicleHint,
  scriptPedestrianHint,
  scriptCountHint,
  scriptUpHint,
  scriptDownHint,
  scriptRemoveHint,
  scriptAddAfterHint,
  scriptAddHint,
  scriptCreateHint,
  scriptDeleteHint,
];

describe("the hints of the script panel", () => {
  const FORBIDDEN = /\b(should|may|might|would|could|please|simply|easily|powerful)\b|[;\u2014\u2013]/i;

  it("use plain sentences of 24 words at most, with a full stop at the end", () => {
    const texts = listScriptHintTexts();
    const sentences = texts.flatMap((text) => text.split(/(?<=\.)\s+/));

    assert.deepEqual(texts.filter((text) => FORBIDDEN.test(text) || !text.endsWith(".")), []);
    assert.deepEqual(sentences.filter((sentence) => sentence.split(" ").length > 24), []);
    assert.equal(texts.length, 14);
  });

  it("say that the change is unverified in the game, for each control that writes data", () => {
    assert.deepEqual(WRITERS.filter((hint) => !hint(null).endsWith("This change is unverified in the game.")), []);
    assert.equal(listScriptHintTexts().filter((text) => text.includes("unverified in the game")).length, 13);
  });

  it("give the reason when the control cannot act", () => {
    assert.equal(scriptUpHint("it is the first step"), "Up is not possible: it is the first step.");
    assert.equal(scriptDownHint("it is the last step"), "Down is not possible: it is the last step.");
    assert.equal(scriptRemoveHint("it is the only step: delete the script"), "Remove is not possible: it is the only step: delete the script.");
    assert.equal(scriptCreateHint("it is dead"), "Create script is not possible: it is dead.");
    assert.equal(scriptDeleteHint("it has no script"), "Delete script is not possible: it has no script.");
    assert.equal(scriptAddHint("no free script entry: 2047 of 2047 in use"), "Add is not possible: no free script entry: 2047 of 2047 in use.");
    assert.equal(scriptAddAfterHint("x"), "Add is not possible: x.");
    assert.equal(scriptTypeHint("x"), "Change type is not possible: x.");
    assert.equal(scriptPlaceHint("x"), "Set position is not possible: x.");
    assert.equal(scriptZoneHint("x"), "Set position is not possible: x.");
    assert.equal(scriptVehicleHint("x"), "Set target is not possible: x.");
    assert.equal(scriptPedestrianHint("x"), "Set target is not possible: x.");
    assert.equal(scriptCountHint("x"), "Set count is not possible: x.");
  });

  it("name the rules of the game code", () => {
    assert.equal(
      scriptCountHint(null),
      "Set the count of this wait step, in game turns, from 1 to 500. From the game code, the game ends a count above 500 at once. This change is unverified in the game."
    );
    assert.equal(
      scriptCreateHint(null),
      "Give the selected pedestrian a script with one step of this type. The pedestrian gets the status 1. From the game code, only a pedestrian with the status 1 runs its script. This change is unverified in the game."
    );
    assert.equal(
      scriptDeleteHint(null),
      "Delete the script of the selected pedestrian and free its entries. Select the state that the pedestrian gets. Standing is the status 0. Walks around is the status 29. This change is unverified in the game."
    );
    assert.match(scriptZoneHint(null), /From the game code, the zone is 5 tiles along x and 7 tiles along z\./);
    assert.match(scriptTypeHint(null), /From the game code, the game handles the types 1 to 11\./);
  });
});
