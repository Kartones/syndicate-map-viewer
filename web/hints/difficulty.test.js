import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { DIFFICULTY_PANEL_HINT, SETUP_FIELD_HINTS, listDifficultyHintTexts, targetBitHint } from "./difficulty.js";

const FORBIDDEN = /\b(should|may|might|would|could|please|simply|easily|powerful)\b|[;\u2014\u2013]/i;

describe("the hints of the Difficulty panel", () => {
  it("use plain sentences of 24 words at most, with a full stop at the end", () => {
    const texts = listDifficultyHintTexts();
    const long = texts.flatMap((text) => text.split(/(?<=\.)\s+/)).filter((sentence) => sentence.split(" ").length > 24);

    assert.deepEqual(texts.filter((text) => FORBIDDEN.test(text) || !text.endsWith(".")), []);
    assert.deepEqual(long, []);
    assert.equal(texts.length, 9);
  });

  it("say that each change is unverified in the game, and the panel hint does not", () => {
    const writers = [...Object.values(SETUP_FIELD_HINTS), targetBitHint("guards")];

    assert.deepEqual(writers.filter((text) => !text.endsWith("This change is unverified in the game.")), []);
    assert.doesNotMatch(DIFFICULTY_PANEL_HINT, /unverified/);
  });

  it("have one hint for each field of the setup that has a control of its own", () => {
    assert.deepEqual(Object.keys(SETUP_FIELD_HINTS), ["players", "agents", "decisionTurns", "bodyModifications", "timeBomb", "persuadertron", "weapon"]);
  });

  it("give the rule of the game code for the players, the decisions and the first weapon", () => {
    assert.equal(
      SETUP_FIELD_HINTS.players,
      "Set the number of players, from 0 to 8. Player 0 is the human player. From the game code, each computer player p needs a pedestrian of group 2 at or after slot 8p. This change is unverified in the game."
    );
    assert.match(SETUP_FIELD_HINTS.agents, /^Set the number of pedestrian slots of each computer player that become agents, from 0 to 8\./);
    assert.match(SETUP_FIELD_HINTS.decisionTurns, /^Set the number of game turns between two decisions of the computer agents, from 0 to 255\./);
    assert.match(SETUP_FIELD_HINTS.bodyModifications, /^Set the level of the body modifications of the computer agents, from 0 to 3\. From the game code, 0 gives none and 3 gives/);
    assert.match(SETUP_FIELD_HINTS.decisionTurns, /From the game code, 0 and 1 mean each turn\./);
    assert.match(SETUP_FIELD_HINTS.weapon, /With 0 the game selects the best weapon that the human player has researched\./);
    assert.equal(
      targetBitHint("police"),
      "Let the computer agents shoot at this kind of pedestrian: police. From the game code, it is one bit of the byte at offset 114088. This change is unverified in the game."
    );
  });
});
