import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { SEAT_ENTER_HINT, SEAT_LEAVE_HINT, listSeatHintTexts, seatEnterHint, seatLeaveHint } from "./seat.js";

const FORBIDDEN = /\b(should|may|might|would|could|please|simply|easily|powerful)\b|[;\u2014\u2013]/i;

describe("the hints of the pedestrians inside a vehicle", () => {
  it("use plain sentences of 24 words at most, with a full stop at the end", () => {
    const texts = listSeatHintTexts();
    const long = texts.flatMap((text) => text.split(/(?<=\.)\s+/)).filter((sentence) => sentence.split(" ").length > 24);

    assert.deepEqual(texts.filter((text) => FORBIDDEN.test(text) || !text.endsWith(".")), []);
    assert.deepEqual(long, []);
    assert.equal(texts.length, 4);
  });

  it("say what Put in vehicle writes, where the rule comes from and that it is unverified in the game", () => {
    assert.equal(
      SEAT_ENTER_HINT,
      "Put the selected pedestrian in a vehicle of this list. The nearest vehicle is first. The first pedestrian of a vehicle becomes its driver, and each later one a passenger. The pedestrian and its weapons get the position of the vehicle. From the game code, a passenger gets the status 8. This change is unverified in the game."
    );
    assert.equal(seatEnterHint(null), SEAT_ENTER_HINT);
  });

  it("say where Take out puts the pedestrian and which status it gets, from the game code", () => {
    assert.equal(
      SEAT_LEAVE_HINT,
      "Take this pedestrian out of its vehicle and put it on a tile next to the vehicle. A driver keeps its status. From the game code, a passenger then walks around, runs its script or stands. Take the passengers out before the driver. This change is unverified in the game."
    );
    assert.equal(seatLeaveHint(null), SEAT_LEAVE_HINT);
  });

  it("give the reason when the edit is not possible", () => {
    assert.equal(seatEnterHint("it is dead"), "Put in vehicle is not possible: it is dead.");
    assert.equal(seatLeaveHint("the position is outside the map"), "Take out is not possible: the position is outside the map.");
  });
});
