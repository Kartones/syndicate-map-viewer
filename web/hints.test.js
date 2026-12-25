import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { TOOLS } from "./editor/tools.js";
import {
  CONTROL_HINTS,
  DIRECTION_BUTTONS,
  HELP_SECTIONS,
  NO_SELECTION_REASON,
  OBJECT_DIRECTION_BUTTONS,
  STATE_HINT_IDS,
  VEHICLE_DIRECTION_BUTTONS,
  cloneHint,
  cloneSlotNote,
  createToolHints,
  deleteHint,
  directionButtonsOf,
  giveWeaponHint,
  hasTransparentTileHint,
  listHintTexts,
  redoHint,
  removeWeaponHint,
  saveHint,
  transparentTileHint,
  undoHint,
} from "./hints.js";

// The tile set of the game: Erase writes tile 0 or tile 3, and the tiles 0 to 4 are transparent
const FACTS = { eraseTile: 0, openAirTile: 3, transparentTiles: [0, 1, 2, 3, 4] };
const TOOL_HINTS = createToolHints(FACTS);
const PAGE = readFileSync(join(import.meta.dirname, "index.html"), "utf8");
const CONTROL_TAG = /<(?:button|select|input)\b[^>]*>/g;
const ID_ATTRIBUTE = /\bid="([^"]+)"/;

const listControlIds = () => PAGE.match(CONTROL_TAG).map((tag) => ID_ATTRIBUTE.exec(tag)?.[1] ?? tag);
const hintedIds = [...Object.keys(CONTROL_HINTS), ...STATE_HINT_IDS];

describe("the help panel", () => {
  const lines = HELP_SECTIONS.flatMap((section) => section.lines);

  it("tells what Escape closes, and the size of the zone of a step of type 8", () => {
    assert.ok(lines.includes("Escape: close this help or the check report, drop the copy of the Block tool, or clear the selection."));
    assert.ok(lines.includes("A step of type 8 shows its zone of 5 x 7 tiles on the map. A step of type 7 or 11 ends the mission."));
    assert.equal(CONTROL_HINTS["check-close"].hint, "Close the check report. Key: Escape.");
  });

  it("tells that a field keeps the keys of undo and redo", () => {
    assert.ok(lines.includes("In a field of a panel, only the save key goes to the editor. Undo and redo then change the text of the field."));
  });
});

describe("the hints of the page", () => {
  it("has a hint for each button, selector and checkbox of index.html", () => {
    const withoutHint = listControlIds().filter((id) => !hintedIds.includes(id));

    assert.deepEqual(withoutHint, []);
    assert.ok(listControlIds().length >= 30);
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
  it("give the reason when a weapon cannot change", () => {
    assert.equal(giveWeaponHint("no free weapon slot: 512 of 512 in use"), "Give is not possible: no free weapon slot: 512 of 512 in use.");
    assert.equal(removeWeaponHint("objective 0 points to it"), "Remove is not possible: objective 0 points to it.");
  });

  it("say that the change is unverified in the game, for each control that writes deduced data", () => {
    const writers = [
      giveWeaponHint(null),
      removeWeaponHint(null),
      CONTROL_HINTS["direction-value"].hint,
      CONTROL_HINTS["health-value"].hint,
      TOOL_HINTS.entities,
      ...[...DIRECTION_BUTTONS, ...VEHICLE_DIRECTION_BUTTONS, ...OBJECT_DIRECTION_BUTTONS].map((button) => button.hint),
    ];

    assert.deepEqual(writers.filter((text) => !text.includes("unverified in the game")), []);
    assert.equal(writers.length, 19);
  });

  it("have 8 direction buttons for a pedestrian, 32 apart, with the names of the libsyndicate documentation", () => {
    assert.deepEqual(DIRECTION_BUTTONS.map(({ value, label }) => `${label} ${value}`), ["S 0", "SE 32", "E 64", "NE 96", "N 128", "NW 160", "W 192", "SW 224"]);
    assert.equal(
      DIRECTION_BUTTONS[2].hint,
      "Turn the selected pedestrian to 64 of 256, which libsyndicate names east. The picture turns when the pedestrian stands or walks. This change is unverified in the game."
    );
  });

  it("have 4 direction buttons for a vehicle, with the meaning of each direction from the game code", () => {
    assert.deepEqual(VEHICLE_DIRECTION_BUTTONS.map(({ value, label }) => `${label} ${value}`), ["Row + 0", "Column + 64", "Row - 128", "Column - 192"]);
    assert.equal(
      VEHICLE_DIRECTION_BUTTONS[1].hint,
      "Turn the selected vehicle to 64, toward larger columns. From the game code, the game turns a vehicle to 0, 64, 128 or 192 in each turn. The editor writes the animation of that direction and its first frame. This change is unverified in the game."
    );
    assert.deepEqual(VEHICLE_DIRECTION_BUTTONS.map(({ hint }) => /toward ([a-z ]+)\./.exec(hint)[1]), ["larger rows", "larger columns", "smaller rows", "smaller columns"]);
  });

  it("have 2 picture buttons for an object", () => {
    assert.deepEqual(OBJECT_DIRECTION_BUTTONS.map(({ value, label }) => `${label} ${value}`), ["Picture 1 0", "Picture 2 64"]);
    assert.equal(
      OBJECT_DIRECTION_BUTTONS[1].hint,
      "Turn the selected object to 64. From the game code, an object has one picture for the directions 0 and 128 and one for 64 and 192. The editor writes the animation of that picture. This change is unverified in the game."
    );
  });

  it("give the buttons of each kind, and none to a weapon", () => {
    assert.deepEqual(["pedestrian", "vehicle", "object", "weapon"].map((kind) => directionButtonsOf(kind).length), [8, 4, 2, 0]);
  });

  it("say what a turn writes for each kind, and name the limit of 8 weapons of the game code", () => {
    assert.equal(
      CONTROL_HINTS["direction-value"].hint,
      "Set the direction of the selected entity. A pedestrian takes 0 to 255 for a full turn. From the game code, a vehicle takes 0, 64, 128 or 192, and an object has two pictures. The editor writes the animation and the frame of the new direction. A weapon, a traffic light and a vehicle of a train do not turn. This change is unverified in the game."
    );
    assert.equal(
      giveWeaponHint(null),
      "Give the selected pedestrian a copy of a carried weapon of this level, with its ammunition. From the game code, a pedestrian carries 8 weapons at most. This change is unverified in the game."
    );
  });

  it("warn in the Give hint when the pedestrian carries 6 weapons or more, the largest number of the game files", () => {
    assert.equal(giveWeaponHint(null, 5), giveWeaponHint(null));
    assert.match(giveWeaponHint(null, 6), /unverified in the game\. This pedestrian carries 6 weapons, and the game files use 6 at most\.$/);
    assert.match(giveWeaponHint(null, 7), /This pedestrian carries 7 weapons, and the game files use 6 at most\.$/);
  });

  it("say that the game resets the health of a vehicle", () => {
    assert.match(CONTROL_HINTS["health-value"].hint, /From the game code, the game sets the health of a vehicle from its subtype, so that field is read-only\./);
  });

  it("say that a clone never takes a slot of the human player, and why", () => {
    assert.match(
      cloneHint(null),
      /A copy of a pedestrian never goes to the slots 0 to 7, unless its source is in one of them\. From the game code, the game deletes the pedestrians of these slots that are not in the squad\./
    );
    assert.equal(cloneSlotNote(5), "A clone goes to pedestrian slot 5. From the game code, the slots 0 to 3 are the squad, and the game deletes the pedestrians of the slots 4 to 7.");
    assert.equal(cloneSlotNote(64), "A clone goes to pedestrian slot 64. In each game file the agents are in the slots 0 to 63.");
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

  it("name the two tiles that Erase writes, with the rule and its source, and the transparent tiles of the loaded tile set", () => {
    assert.equal(
      TOOL_HINTS.erase,
      "Erase the tile under the pointer. Drag to erase more tiles. Key: E. From the game code, tile 3 is open air and tile 0 is a tile with no floor. Erase writes tile 3 when the tile above is tile 3 or the map ends there. At level 0 and in each other case it writes tile 0. The maps of the game use the two tiles in this way. 5 tiles are transparent: 0, 1, 2, 3, 4. To write a different one, select it in the tile palette and use Paint."
    );
  });

  it("name the one tile that Erase writes for a tile set with no open air tile", () => {
    assert.equal(
      createToolHints({ eraseTile: 3, openAirTile: 3, transparentTiles: [3] }).erase,
      "Replace the tile under the pointer with tile 3. Drag to erase more tiles. Key: E. Tile 3 is the only transparent tile."
    );
    assert.equal(
      createToolHints({ eraseTile: 5, openAirTile: 5, transparentTiles: [5, 9] }).erase,
      "Replace the tile under the pointer with tile 5. Drag to erase more tiles. Key: E. 2 tiles are transparent: 5, 9. To write a different one, select it in the tile palette and use Paint."
    );
    assert.equal(
      createToolHints({ eraseTile: null, openAirTile: null, transparentTiles: [] }).erase,
      "This tile set has no transparent tile, so Erase changes nothing. Key: E."
    );
  });
});

describe("the hints of the transparent tiles", () => {
  it("tell what the game code does with each of the tiles 0 to 4", () => {
    assert.deepEqual([0, 1, 2, 3, 4].map(transparentTileHint), [
      "Tile 0: no floor. From the game code, this tile never has a floor. It is usual at level 0 and under other tiles.",
      "Tile 1: train floor. From the game code, it is a floor only when a train is on the tile.",
      "Tile 2: invisible floor. From the game code, it is a solid floor that the game does not draw.",
      "Tile 3: open air. From the game code, the game does not cover an entity in this tile.",
      "Tile 4: hides entities. From the game code, the game does not draw an entity that is in this tile.",
    ]);
  });

  it("have no text for the other tiles", () => {
    assert.deepEqual([5, 118, 255].map(transparentTileHint), [null, null, null]);
    assert.deepEqual([0, 4, 5].map(hasTransparentTileHint), [true, true, false]);
  });
});

describe("the hints of the tools for many tiles", () => {
  it("say what Fill writes, its key and the tile that Shift gives", () => {
    assert.equal(
      TOOL_HINTS.fill,
      "Drag from one tile to a second tile. The tool fills the rectangle of columns between them with the selected tile, at the level of the first tile. Key: F. With Shift it erases that level of the rectangle, like Erase. One fill is one undo step."
    );
    assert.match(createToolHints({ eraseTile: 5, openAirTile: 5, transparentTiles: [5] }).fill, /With Shift it fills with tile 5, like Erase\./);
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
  it("say that the floor rule is the floor function from the game code, explain the two tints and give the measured fit", () => {
    assert.equal(
      CONTROL_HINTS["show-walkable"].hint,
      "Tint the tiles where a pedestrian can stand, in green. The rule is the floor function from the game code, which reads the tile types of COL01.DAT. The orange tiles are roads of the types 6, 7, 8, 9, 11 and 15. From the game code, only agents and vehicles use a road. A tile of type 16 is a floor only with a train on it. In the game files 98% of the pedestrians stand on a floor of this function. This control needs COL01.DAT."
    );
  });

  it("say which entities the game does not draw, and what the option does", () => {
    assert.equal(
      CONTROL_HINTS["show-hidden"].hint,
      "Draw the entities that the game does not draw, with a blue tint. From the game code, the game does not draw an entity that is in a tile 4. It also does not draw an entity with bit 1 of its flags, such as a driver or a passenger. Without this option the editor hides these entities like the game, and you cannot select them."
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
  it("say where the names of the level data come from, and what each tab lets the user change", () => {
    assert.equal(
      CONTROL_HINTS["script-tab"].hint,
      "Show the script of the selected pedestrian. You can add, change and remove its steps. The names of the step types come from the game code. A script repeats from its first step."
    );
    assert.equal(
      CONTROL_HINTS["entity-tab"].hint,
      "Show the fields of the selected entity. A name with FreeSynd comes from that source. The group name agent and the flags of the bytes 10 and 11 come from the game code. The editor does not change the flags. The state of a vehicle and the names of the weapons come from the game code. For a pedestrian or a vehicle the panel also shows who is in the vehicle."
    );
    assert.equal(
      CONTROL_HINTS["orders-tab"].hint,
      "Show the orders of the computer players, which the level file holds as 128 task records. The meaning of each order comes from the game code. The map shows a marker for each order with a position."
    );
  });

  it("say that the names of the weapons and of the objectives come from the game code, with no stale text", () => {
    assert.equal(
      CONTROL_HINTS["objectives-tab"].hint,
      "Show the objectives of the level. You can add, change, move and remove them. The name of each type and the rule that completes it come from the game code."
    );
    assert.equal(
      CONTROL_HINTS["weapon-give-select"].hint,
      "Select the weapon to give. The list holds the weapon subtypes that a pedestrian of this level carries. The names come from the table of the game program."
    );
    assert.deepEqual(listHintTexts(FACTS).filter((text) => /not verified|no rule is known|Only a pedestrian turns|does not change these bytes/.test(text)), []);
  });

  it("say where the meaning of the setup bytes comes from and what the map marks", () => {
    assert.equal(
      CONTROL_HINTS["difficulty-tab"].hint,
      "Show the setup of the computer players of the level. The use of each byte comes from the game code. The agents of player p start at the pedestrian slot 8p. The map and the minimap mark the pedestrians that become computer agents."
    );
  });

  it("hold the texts of the five feature modules of web/hints, so that the wording rules read them too", () => {
    const texts = listHintTexts(FACTS);

    assert.ok(texts.some((text) => text.startsWith("Put the selected pedestrian in a vehicle of this list.")));
    assert.ok(texts.some((text) => text.startsWith("Give the selected pedestrian a script with one step of this type.")));
    assert.ok(texts.some((text) => text.startsWith("Add an objective of the selected type at the end of the list.")));
    assert.ok(texts.some((text) => text.startsWith("Set the number of players, from 0 to 8.")));
    assert.ok(texts.some((text) => text.startsWith("Orders: the lists of orders of the computer players")));
    assert.ok(texts.length > 110);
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
