import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  ORDERS_PANEL_HINT,
  ORDER_KIND_HINT,
  ORDER_TILE_HINT,
  listCreateHint,
  listDeleteHint,
  listOrdersHintTexts,
  listPlayerHint,
  orderAddHint,
  orderDownHint,
  orderEntityHint,
  orderRemoveHint,
  orderUpHint,
  orderValueHint,
} from "./orders.js";

describe("the hints of the Orders panel", () => {
  const FORBIDDEN = /\b(should|may|might|would|could|please|simply|easily|powerful)\b|[;\u2014\u2013]/i;

  it("use plain sentences: no should, may or might, no semicolon, no dash, and a full stop at the end", () => {
    const texts = listOrdersHintTexts();

    assert.deepEqual(texts.filter((text) => FORBIDDEN.test(text) || !text.endsWith(".")), []);
    assert.equal(texts.length, 27);
  });

  it("keep each sentence at 24 words or less", () => {
    const sentences = listOrdersHintTexts().flatMap((text) => text.split(/(?<=\.)\s+/));

    assert.deepEqual(sentences.filter((sentence) => sentence.split(" ").length > 24), []);
  });

  it("say that the change is unverified in the game, for each control that writes data", () => {
    const writers = [
      ...["count", "player", "mode", "level"].map(orderValueHint),
      ORDER_TILE_HINT,
      ORDER_KIND_HINT,
      ...[orderEntityHint, orderUpHint, orderDownHint, orderRemoveHint, listPlayerHint, orderAddHint, listDeleteHint, listCreateHint].map((hint) => hint(null)),
    ];

    assert.deepEqual(writers.filter((text) => !text.endsWith("This change is unverified in the game.")), []);
    assert.equal(writers.length, 14);
  });

  it("give the reason when a control cannot act", () => {
    assert.equal(orderEntityHint("the target of this order must be a vehicle"), "Set to selected is not possible: the target of this order must be a vehicle.");
    assert.equal(orderUpHint("it is the first order of its list"), "Up is not possible: it is the first order of its list.");
    assert.equal(orderDownHint("it is the last order of its list"), "Down is not possible: it is the last order of its list.");
    assert.equal(orderRemoveHint("the record is free"), "Remove is not possible: the record is free.");
    assert.equal(orderAddHint("no free task record: 127 of 127 in use"), "Add an order is not possible: no free task record: 127 of 127 in use.");
    assert.equal(listDeleteHint("it is not the first record of a list"), "Delete list is not possible: it is not the first record of a list.");
    assert.equal(listCreateHint("no free task record: 127 of 127 in use"), "Create a list is not possible: no free task record: 127 of 127 in use.");
    assert.equal(listPlayerHint("the list of this record has broken links"), "Player is not possible: the list of this record has broken links.");
  });

  it("name the source of each rule and the meaning of each number", () => {
    assert.equal(
      ORDERS_PANEL_HINT,
      "Show the orders of the computer players, from the task records of the level file. The meaning of each order comes from the game code. An agent with no list runs the default order. A list runs one time."
    );
    assert.equal(
      orderValueHint("count"),
      "Set the number of decisions that the agents wait. From the game code, the wait also ends when the squad is near. This change is unverified in the game."
    );
    assert.equal(orderValueHint("player"), "Set the player whose agents this order attacks. Player 0 is the human player. This change is unverified in the game.");
    assert.match(orderValueHint("mode"), /From the game code, with 0 each agent takes its own list\./);
    assert.match(orderValueHint("level"), /from 0 to 255\. The game files use 255 only\./);
    assert.equal(
      listPlayerHint(null),
      "Set the player of each order of this list. From the game code, 1 to 7 is one computer player and 255 is each computer player. This change is unverified in the game."
    );
    assert.match(ORDER_TILE_HINT, /such as 71, 40, 2\. The editor writes the centre of that tile\./);
  });
});
