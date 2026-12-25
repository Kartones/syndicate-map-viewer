import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { TOOLS } from "./editor/tools.js";
import {
  CONTROL_HINTS,
  DIRECTION_BUTTONS,
  NO_SELECTION_REASON,
  STATE_HINT_IDS,
  cloneHint,
  createToolHints,
  deleteHint,
  giveWeaponHint,
  listHintTexts,
  redoHint,
  removeWeaponHint,
  retargetHint,
  saveHint,
  undoHint,
} from "./hints.js";

// The tile set of the game: Erase writes tile 0, and the tiles 0 to 4 are transparent
const FACTS = { eraseTile: 0, transparentTiles: [0, 1, 2, 3, 4] };
const TOOL_HINTS = createToolHints(FACTS);
const PAGE = readFileSync(join(import.meta.dirname, "index.html"), "utf8");
const CONTROL_TAG = /<(?:button|select|input)\b[^>]*>/g;
const ID_ATTRIBUTE = /\bid="([^"]+)"/;

const listControlIds = () => PAGE.match(CONTROL_TAG).map((tag) => ID_ATTRIBUTE.exec(tag)?.[1] ?? tag);
const hintedIds = [...Object.keys(CONTROL_HINTS), ...STATE_HINT_IDS];

describe("the hints of the page", () => {
  it("has a hint for each button, selector and checkbox of index.html", () => {
    const withoutHint = listControlIds().filter((id) => !hintedIds.includes(id));

    assert.deepEqual(withoutHint, []);
    assert.ok(listControlIds().length >= 29);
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

    assert.deepEqual(labelled, ["zoom-out", "zoom-in", "level-down", "level-up", "minimap-canvas", "tile-palette-canvas", "help-button"]);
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

  it("add the note about the slot of the copy to the Clone hint", () => {
    assert.match(cloneHint(null, "A clone goes to pedestrian slot 64."), /64 vehicles and 400 objects\. A clone goes to pedestrian slot 64\.$/);
    assert.equal(cloneHint("the slot is not in use", "A clone goes to pedestrian slot 64."), "Clone is not possible: the slot is not in use.");
  });

  it("give the reason when clone or delete is refused", () => {
    assert.equal(cloneHint("no free pedestrian slot: 256 of 256 in use"), "Clone is not possible: no free pedestrian slot: 256 of 256 in use.");
    assert.equal(deleteHint("scenario 3 points to it"), "Delete is not possible: scenario 3 points to it.");
    assert.equal(cloneHint(NO_SELECTION_REASON), "Clone is not possible: select an entity with the Entities tool first.");
  });
});

describe("the hints of the level edits", () => {
  it("give the reason when a weapon or a target cannot change", () => {
    assert.equal(giveWeaponHint("no free weapon slot: 512 of 512 in use"), "Give is not possible: no free weapon slot: 512 of 512 in use.");
    assert.equal(removeWeaponHint("objective 0 points to it"), "Remove is not possible: objective 0 points to it.");
    assert.equal(retargetHint("it is the target already"), "Set target is not possible: it is the target already.");
  });

  it("say that the change is unverified in the game, for each control that writes deduced data", () => {
    const writers = [
      giveWeaponHint(null),
      removeWeaponHint(null),
      retargetHint(null),
      CONTROL_HINTS["direction-value"].hint,
      CONTROL_HINTS["health-value"].hint,
      TOOL_HINTS.entities,
      ...DIRECTION_BUTTONS.map((button) => button.hint),
    ];

    assert.deepEqual(writers.filter((text) => !text.includes("unverified in the game")), []);
    assert.equal(writers.length, 14);
  });

  it("have 8 direction buttons, 32 apart, with the names of the libsyndicate documentation", () => {
    assert.deepEqual(DIRECTION_BUTTONS.map(({ value, label }) => `${label} ${value}`), ["S 0", "SE 32", "E 64", "NE 96", "N 128", "NW 160", "W 192", "SW 224"]);
    assert.equal(
      DIRECTION_BUTTONS[2].hint,
      "Turn the selected entity to 64 of 256, which libsyndicate names east. Only a pedestrian turns its picture. This change is unverified in the game."
    );
  });

  it("say that only a pedestrian turns its picture, and name the limit of 6 weapons", () => {
    assert.match(CONTROL_HINTS["direction-value"].hint, /from 0 to 255 for a full turn\. Only a pedestrian turns its picture\./);
    assert.match(giveWeaponHint(null), /A pedestrian carries 6 weapons at most, like in the game files\./);
  });
});

describe("the numbers in the hints", () => {
  it("come from the zoom steps, the undo limit, the tile count and the slot counts of the level file", () => {
    assert.equal(CONTROL_HINTS["zoom-out"].hint, "Zoom out. Key: -. The smallest zoom is 12.5%.");
    assert.equal(CONTROL_HINTS["zoom-in"].hint, "Zoom in. Key: +. The largest zoom is 800%.");
    assert.match(undoHint(true), /one history of 200 steps\.$/);
    assert.match(cloneHint(null), /A level holds 256 pedestrians, 64 vehicles and 400 objects\.$/);
    assert.match(CONTROL_HINTS["tile-palette-canvas"].hint, /The game has 256 tiles and no free number/);
    assert.ok(listHintTexts(FACTS).includes("Arrow keys: move the selected entity 32 units along a tile axis. With Shift: one whole tile."));
    assert.ok(listHintTexts(FACTS).includes("Undo keeps 200 steps."));
  });

  it("name the tile that Erase writes and the transparent tiles of the loaded tile set", () => {
    assert.equal(
      TOOL_HINTS.erase,
      "Replace the tile under the pointer with tile 0. Drag to erase more tiles. Key: E. 5 tiles are transparent: 0, 1, 2, 3, 4. In the game code tile 0 has no floor and tile 3 is open air. The game does not draw an entity that is in a tile 4, which is the inside of a building. To write one of them, select it and use Paint."
    );
    assert.equal(
      createToolHints({ eraseTile: 3, transparentTiles: [3] }).erase,
      "Replace the tile under the pointer with tile 3. Drag to erase more tiles. Key: E. Tile 3 is the only transparent tile."
    );
    assert.equal(
      createToolHints({ eraseTile: null, transparentTiles: [] }).erase,
      "This tile set has no transparent tile, so Erase changes nothing. Key: E."
    );
  });
});

describe("the hints of the tools for many tiles", () => {
  it("say what Fill writes, its key and the tile that Shift gives", () => {
    assert.equal(
      TOOL_HINTS.fill,
      "Drag from one tile to a second tile. The tool fills the rectangle of columns between them with the selected tile, at the level of the first tile. Key: F. With Shift it fills with tile 0, like Erase. One fill is one undo step."
    );
    assert.doesNotMatch(createToolHints({ eraseTile: null, transparentTiles: [] }).fill, /Shift/);
  });

  it("say that Block copies whole stacks and no entity, and how to leave the stamp mode", () => {
    assert.equal(
      TOOL_HINTS.block,
      "Drag a rectangle of columns to copy their stacks, with all the levels. Then click to stamp the copy with its top left column at the pointer. Key: B. Escape drops the copy. The tool does not copy entities. A stamp drops the part that is outside the map. One stamp is one undo step."
    );
  });
});

describe("the hints of the view controls", () => {
  it("say that the floor rule is unverified, and give the measured share of the pedestrians that it fits", () => {
    assert.equal(
      CONTROL_HINTS["show-walkable"].hint,
      "Tint the tiles where a pedestrian can stand. The rule comes from libsyndicate and is unverified in the game. In the game files 95% of the pedestrians stand on such a tile. This control needs COL01.DAT."
    );
  });

  it("give the time of a frame and say that the speed of the game is not known", () => {
    assert.equal(
      CONTROL_HINTS["show-animate"].hint,
      "Play the animation of each entity. A frame lasts 250 ms, like in the animation exporter. The speed of the game is not known. A click still uses the frame of the level file."
    );
  });

  it("say what the view limits are, that the visible area is larger and that the editor does not change them", () => {
    assert.equal(
      CONTROL_HINTS["show-view-limits"].hint,
      "Draw the limits of the view position of the level on the map and on the minimap. The game does not scroll the view outside these limits. The visible area is larger than this rectangle by the size of the screen. FreeSynd divides the numbers of the file by 2 to get tiles. The editor does not change the limits. This control needs a level."
    );
  });

  it("give the palette rule of the game code, the two special cases and say that no file saves the choice", () => {
    assert.equal(
      CONTROL_HINTS["palette-select"].hint,
      "Select the colours (HPALxx.DAT). When you select a level, the editor selects its palette. The rule of the game code is: palette number = (level number modulo 5) + 1. The multiplayer levels 90 to 99 use HPAL01.DAT. The game has no palette file for level 50, so the palette of the level before stays. You can select a different palette. The choice is not saved in any file."
    );
  });

  it("give an example of each text that the Go to field reads", () => {
    assert.match(CONTROL_HINTS["go-to"].hint, /such as 64,48.*press Enter.*such as pedestrian 8/);
  });
});

describe("the hints of the panels", () => {
  it("say where the names of the level data come from", () => {
    assert.equal(
      CONTROL_HINTS["script-panel-summary"].hint,
      "Show or hide the script of the selected pedestrian. The names of the step types come from the game code. A script repeats from its first step."
    );
    assert.equal(
      CONTROL_HINTS["entity-panel-summary"].hint,
      "Show or hide the fields of the selected entity. A name with FreeSynd comes from that source. The group name agent and the flags of the bytes 10 and 11 come from the game code. The editor does not change the flags."
    );
  });

  it("say that the level information is read-only and where the meaning of its bytes comes from", () => {
    assert.equal(
      CONTROL_HINTS["level-info-panel-summary"].hint,
      "Show or hide the setup of the computer players of the level. The use of each byte comes from the game code. The agents of player p start at the pedestrian slot 8p. The editor does not change these bytes."
    );
  });
});

describe("the wording of the hints", () => {
  const FORBIDDEN = /\b(should|may|might|would|could|please|simply|easily|powerful)\b|[;\u2014\u2013]/i;

  it("uses plain sentences: no should, may or might, no semicolon, no dash, and a full stop at the end", () => {
    const texts = listHintTexts(FACTS);
    const bad = texts.filter((text) => FORBIDDEN.test(text) || !text.endsWith("."));

    assert.deepEqual(bad, []);
    assert.ok(texts.length > 40);
  });

  it("keeps each sentence short", () => {
    const sentences = listHintTexts(FACTS).flatMap((text) => text.split(/(?<=\.)\s+/));
    const long = sentences.filter((sentence) => sentence.split(" ").length > 24);

    assert.deepEqual(long, []);
  });
});
