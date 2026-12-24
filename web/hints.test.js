import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { TOOLS } from "./editor/tools.js";
import {
  CONTROL_HINTS,
  NO_SELECTION_REASON,
  STATE_HINT_IDS,
  TOOL_HINTS,
  cloneHint,
  deleteHint,
  listHintTexts,
  redoHint,
  saveHint,
  undoHint,
} from "./hints.js";

const PAGE = readFileSync(join(import.meta.dirname, "index.html"), "utf8");
const CONTROL_TAG = /<(?:button|select|input)\b[^>]*>/g;
const ID_ATTRIBUTE = /\bid="([^"]+)"/;

const listControlIds = () => PAGE.match(CONTROL_TAG).map((tag) => ID_ATTRIBUTE.exec(tag)?.[1] ?? tag);
const hintedIds = [...Object.keys(CONTROL_HINTS), ...STATE_HINT_IDS];

describe("the hints of the page", () => {
  it("has a hint for each button, selector and checkbox of index.html", () => {
    const withoutHint = listControlIds().filter((id) => !hintedIds.includes(id));

    assert.deepEqual(withoutHint, []);
    assert.ok(listControlIds().length >= 18);
  });

  it("has no hint for an element that is not in index.html", () => {
    const missing = hintedIds.filter((id) => !PAGE.includes(`id="${id}"`));

    assert.deepEqual(missing, []);
  });

  it("has exactly one hint for each tool", () => {
    assert.deepEqual(Object.keys(TOOL_HINTS).sort(), TOOLS.map((tool) => tool.id).sort());
  });

  it("names the key of each tool in its hint", () => {
    const withoutKey = TOOLS.filter((tool) => !TOOL_HINTS[tool.id].includes(`Key: ${tool.key.toUpperCase()}.`));

    assert.deepEqual(withoutKey, []);
  });

  it("gives an aria-label to the controls that show only a symbol or an image", () => {
    const labelled = Object.keys(CONTROL_HINTS).filter((id) => CONTROL_HINTS[id].label !== null);

    assert.deepEqual(labelled, ["zoom-out", "zoom-in", "level-down", "level-up", "tile-palette-canvas", "help-button"]);
  });
});

describe("the hints that follow a state", () => {
  it("say why undo, redo and save do nothing", () => {
    assert.equal(undoHint(false), "There is nothing to undo.");
    assert.equal(redoHint(false), "There is nothing to redo.");
    assert.equal(saveHint(false), "Load a map first.");
  });

  it("name the key when the action is possible", () => {
    assert.match(undoHint(true), /Ctrl or Cmd \+ Z/);
    assert.match(redoHint(true), /Ctrl or Cmd \+ Shift \+ Z, or Ctrl \+ Y/);
    assert.match(saveHint(true), /Ctrl or Cmd \+ S.*never writes to the data folder/);
    assert.match(cloneHint(null), /Keys: C, or Ctrl or Cmd \+ D/);
    assert.match(deleteHint(null), /Key: Delete or Backspace/);
  });

  it("give the reason when clone or delete is refused", () => {
    assert.equal(cloneHint("no free pedestrian slot: 256 of 256 in use"), "Clone is not possible: no free pedestrian slot: 256 of 256 in use.");
    assert.equal(deleteHint("scenario 3 points to it"), "Delete is not possible: scenario 3 points to it.");
    assert.equal(cloneHint(NO_SELECTION_REASON), "Clone is not possible: select an entity with the Entities tool first.");
  });
});

describe("the wording of the hints", () => {
  const FORBIDDEN = /\b(should|may|might|would|could|please|simply|easily|powerful)\b|[;\u2014\u2013]/i;

  it("uses plain sentences: no should, may or might, no semicolon, no dash, and a full stop at the end", () => {
    const texts = listHintTexts();
    const bad = texts.filter((text) => FORBIDDEN.test(text) || !text.endsWith("."));

    assert.deepEqual(bad, []);
    assert.ok(texts.length > 40);
  });

  it("keeps each sentence short", () => {
    const sentences = listHintTexts().flatMap((text) => text.split(/(?<=\.)\s+/));
    const long = sentences.filter((sentence) => sentence.split(" ").length > 24);

    assert.deepEqual(long, []);
  });
});
