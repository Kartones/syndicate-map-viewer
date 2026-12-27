import { GIF_FRAME_DELAY_MS, NUM_TILES } from "../constants.js";
import { DIRECTION_COUNT, DIRECTION_STEP, MAX_ORIENTATION } from "../parsers/direction.js";
import {
  KIND_OBJECT,
  KIND_PEDESTRIAN,
  KIND_VEHICLE,
  LAST_PLAYER_SLOT,
  PEDESTRIAN_SLOTS_PER_PLAYER,
  arrayOfKind,
} from "../parsers/game-layout.js";
import { OBJECT_ORIENTATIONS } from "../parsers/game-objects.js";
import { VEHICLE_ORIENTATIONS } from "../parsers/game-vehicles.js";
import { MAX_CARRIED_WEAPONS, MOST_WEAPONS_IN_FILES } from "../parsers/game-weapons.js";
import { ENTITY_NUDGE_STEP, ZOOM_LEVELS } from "./constants.js";
import { MAX_UNDO_STEPS } from "./editor/history.js";
import { ZONE_TILES_X, ZONE_TILES_Z } from "./editor/script-zone.js";
import { listDifficultyHintTexts } from "./hints/difficulty.js";
import { listObjectivesHintTexts } from "./hints/objectives.js";
import { ORDERS_HELP_LINES, listOrdersHintTexts } from "./hints/orders.js";
import { listScriptHintTexts } from "./hints/script.js";
import { listSeatHintTexts } from "./hints/seat.js";
import { formatZoom } from "./view-state.js";

/*
  The hint texts of the page. A hint says what a control does, its key and its main limit. The texts use short
  sentences in plain English. The hints of the controls of the Script, Objectives, Orders and Difficulty panels
  and of the seats of a vehicle are in the modules of web/hints/, and listHintTexts gives each text of all of them.
*/

const hint = (text, label = null) => Object.freeze({ hint: text, label });

// The numbers of the texts come from the code and the file layout, so a hint cannot disagree with them
const MIN_ZOOM_TEXT = formatZoom(ZOOM_LEVELS[0]);
const MAX_ZOOM_TEXT = formatZoom(ZOOM_LEVELS.at(-1));
const PEDESTRIAN_SLOTS = arrayOfKind(KIND_PEDESTRIAN).count;
const VEHICLE_SLOTS = arrayOfKind(KIND_VEHICLE).count;
const OBJECT_SLOTS = arrayOfKind(KIND_OBJECT).count;
const SLOT_LIMITS = `A level holds ${PEDESTRIAN_SLOTS} pedestrians, ${VEHICLE_SLOTS} vehicles and ${OBJECT_SLOTS} objects.`;
const FULL_TURN = MAX_ORIENTATION + 1;

/*
  The share of the pedestrians of the 60 level files that stand on a floor by the floor function of the game
  (entities/floor.js): 7664 of the 7804 pedestrians that walk on the map
*/
const WALKABLE_FIT_PERCENT = 98;
const LAST_SQUAD_BLOCK_SLOT = PEDESTRIAN_SLOTS_PER_PLAYER - 1;
const VEHICLE_ORIENTATION_LIST = `${VEHICLE_ORIENTATIONS.slice(0, -1).map(({ value }) => value).join(", ")} or ${VEHICLE_ORIENTATIONS.at(-1).value}`;

// No edit of the level was tested in the game. A control that writes data whose meaning is a deduction says so.
const UNVERIFIED = "This change is unverified in the game.";

/*
  The controls of web/index.html whose hint does not change, by element id.
  label is the aria-label of a control that has no visible text.
*/
export const CONTROL_HINTS = Object.freeze({
  "level-select": hint(
    "Select a level file (GAMExx.DAT). The level loads its own map and shows its entities. An entry with (edited) is the copy that this editor saved."
  ),
  "map-select": hint(
    "Select a map file (MAPxx.DAT). An entry with (edited) is the copy that this editor saved. A map that is not the map of the level closes the level."
  ),
  "palette-select": hint(
    "Select the colours (HPALxx.DAT). When you select a level, the editor selects its palette. The rule of the game code is: palette number = (level number modulo 5) + 1. The multiplayer levels 90 to 99 use HPAL01.DAT. The game has no palette file for level 50, so the palette of the level before stays. You can select a different palette. The choice is not saved in any file."
  ),
  "zoom-out": hint(`Zoom out. Key: -. The smallest zoom is ${MIN_ZOOM_TEXT}.`, "Zoom out"),
  "zoom-in": hint(`Zoom in. Key: +. The largest zoom is ${MAX_ZOOM_TEXT}.`, "Zoom in"),
  "zoom-fit": hint("Show the whole map. Key: 0."),
  "level-down": hint(
    "Show one level less. Key: [. The editor hides the tiles and the entities above that level, so you can edit the inside of a building.",
    "Show one level less"
  ),
  "level-up": hint("Show one level more. Key: ].", "Show one level more"),
  "show-pedestrian": hint("Show or hide the pedestrians. You cannot select a hidden entity."),
  "show-vehicle": hint("Show or hide the vehicles. You cannot select a hidden entity."),
  "show-object": hint("Show or hide the objects, such as doors, windows and trees. You cannot select a hidden entity."),
  "show-weapon": hint("Show or hide the weapons on the ground. The editor does not draw a weapon that a pedestrian carries."),
  "show-scripts": hint(
    "Draw the script of each pedestrian on the map. Without it the editor draws only the script of the selected pedestrian."
  ),
  "show-walkable": hint(
    `Tint the tiles where a pedestrian can stand, in green. The rule is the floor function from the game code, which reads the tile types of COL01.DAT. The orange tiles are roads of the types 6, 7, 8, 9, 11 and 15. From the game code, only agents and vehicles use a road. A tile of type 16 is a floor only with a train on it. In the game files ${WALKABLE_FIT_PERCENT}% of the pedestrians stand on a floor of this function. This control needs COL01.DAT.`
  ),
  "show-hidden": hint(
    "Draw the entities that the game does not draw, with a blue tint. From the game code, the game does not draw an entity that is in a tile 4. It also does not draw an entity with bit 1 of its flags, such as a driver or a passenger. Without this option the editor hides these entities like the game, and you cannot select them."
  ),
  "show-view-limits": hint(
    "Draw the limits of the view position of the level on the map and on the minimap. The game does not scroll the view outside these limits. The visible area is larger than this rectangle by the size of the screen. FreeSynd divides the numbers of the file by 2 to get tiles. The editor does not change the limits. This control needs a level."
  ),
  "show-animate": hint(
    `Play the animation of each entity. A frame lasts ${GIF_FRAME_DELAY_MS} ms, like in the animation exporter. The speed of the game is not known. A click still uses the frame of the level file.`
  ),
  "go-to": hint(
    "Type a column and a row, such as 64,48, and press Enter to show that place. A third number is the level. Type an entity, such as pedestrian 8, to select it."
  ),
  check: hint(
    "Check the level and show the report. The report lists the slot use, the broken links and the entities in places or slots that are not normal. A save runs the check too."
  ),
  "check-close": hint("Close the check report. Key: Escape."),
  "minimap-summary": hint("Show or hide the minimap."),
  "minimap-canvas": hint(
    "The map from above. Click or drag to show that place. The white shape is the part of the ground that the window shows. Each dot is an entity. The green rectangle is the view limits of the level, with the View limits option.",
    "Minimap"
  ),
  "entity-tab": hint(
    "Show the fields of the selected entity. A name with FreeSynd comes from that source. The group name agent and the flags of the bytes 10 and 11 come from the game code. The editor does not change the flags. The state of a vehicle and the names of the weapons come from the game code. For a pedestrian or a vehicle the panel also shows who is in the vehicle."
  ),
  "direction-value": hint(
    `Set the direction of the selected entity. A pedestrian takes 0 to ${MAX_ORIENTATION} for a full turn. From the game code, a vehicle takes ${VEHICLE_ORIENTATION_LIST}, and an object has two pictures. The editor writes the animation and the frame of the new direction. A weapon, a traffic light and a vehicle of a train do not turn. ${UNVERIFIED}`
  ),
  "health-value": hint(
    `Set the health of the selected entity, or the ammunition of a weapon. The editor accepts only the range that the game files use for the kind. From the game code, the game sets the health of a vehicle from its subtype, so that field is read-only. ${UNVERIFIED}`
  ),
  "weapons-tab": hint(
    "Show the weapons that the selected pedestrian carries. The names, the range and the full ammunition come from the table of the game program. A range of 256 is one tile."
  ),
  "weapon-give-select": hint(
    "Select the weapon to give. The list holds the weapon subtypes that a pedestrian of this level carries. The names come from the table of the game program."
  ),
  "script-tab": hint(
    "Show the script of the selected pedestrian. You can add, change and remove its steps. The names of the step types come from the game code. A script repeats from its first step."
  ),
  "objectives-tab": hint(
    "Show the objectives of the level. You can add, change, move and remove them. The name of each type and the rule that completes it come from the game code."
  ),
  "orders-tab": hint(
    "Show the orders of the computer players, which the level file holds as 128 task records. The meaning of each order comes from the game code. The map shows a marker for each order with a position."
  ),
  "difficulty-tab": hint(
    `Show the setup of the computer players of the level. The use of each byte comes from the game code. The agents of player p start at the pedestrian slot ${PEDESTRIAN_SLOTS_PER_PLAYER}p. The map and the minimap mark the pedestrians that become computer agents.`
  ),
  "tile-palette-canvas": hint(
    `Click a tile to select it for Paint and Stack. The game has ${NUM_TILES} tiles and no free number for a new tile. The type name comes from COL01.DAT. The tiles 0 to 4 are transparent and show their number. Point at one of them to read what the game code does with it.`,
    "Tile palette"
  ),
  "help-button": hint("Show or hide the help. Key: Escape closes it.", "Help"),
  "help-close": hint("Close the help. Key: Escape."),
});

/*
  The aria-label of a canvas that has no tooltip, by element id. A tooltip on the map hides the tiles under the pointer.
*/
export const CANVAS_LABELS = Object.freeze({
  viewport: "Map view. Drag to move the view.",
});

const listNumbers = (numbers) => numbers.join(", ");

/*
  What the code of the game does with each of the five transparent tiles (see doc/level-file-research.md), as
  [short name, sentence]
*/
const TRANSPARENT_TILES = Object.freeze({
  0: ["no floor", "From the game code, this tile never has a floor. It is usual at level 0 and under other tiles."],
  1: ["train floor", "From the game code, it is a floor only when a train is on the tile."],
  2: ["invisible floor", "From the game code, it is a solid floor that the game does not draw."],
  3: ["open air", "From the game code, the game does not cover an entity in this tile."],
  4: ["hides entities", "From the game code, the game does not draw an entity that is in this tile."],
});

/*
  The hint of a transparent tile of the tile palette, or null for a tile with no special meaning
*/
export const transparentTileHint = (tileNumber) => {
  const [name, sentence] = TRANSPARENT_TILES[tileNumber] ?? [];

  return name === undefined ? null : `Tile ${tileNumber}: ${name}. ${sentence}`;
};

export const hasTransparentTileHint = (tileNumber) => tileNumber in TRANSPARENT_TILES;

const TO_WRITE_ANOTHER = "To write a different one, select it in the tile palette and use Paint.";

// A tile set with one tile for Erase: the erase tile is also the tile for open air
const describePlainErase = ({ eraseTile, transparentTiles }) => {
  const others =
    transparentTiles.length > 1
      ? `${transparentTiles.length} tiles are transparent: ${listNumbers(transparentTiles)}. ${TO_WRITE_ANOTHER}`
      : `Tile ${eraseTile} is the only transparent tile.`;

  return `Replace the tile under the pointer with tile ${eraseTile}. Drag to erase more tiles. Key: E. ${others}`;
};

// The loaded tile set decides which tiles Erase writes
const describeEraseTile = (facts) => {
  const { eraseTile, openAirTile = eraseTile, transparentTiles } = facts;

  if (eraseTile === null) {
    return "This tile set has no transparent tile, so Erase changes nothing. Key: E.";
  }

  if (openAirTile === eraseTile) {
    return describePlainErase(facts);
  }

  return `Erase the tile under the pointer. Drag to erase more tiles. Key: E. From the game code, tile ${openAirTile} is open air and tile ${eraseTile} is a tile with no floor. Erase writes tile ${openAirTile} when the tile above is tile ${openAirTile} or the map ends there. At level 0 and in each other case it writes tile ${eraseTile}. The maps of the game use the two tiles in this way. ${transparentTiles.length} tiles are transparent: ${listNumbers(transparentTiles)}. ${TO_WRITE_ANOTHER}`;
};

const describeShiftFill = ({ eraseTile, openAirTile = eraseTile }) => {
  if (eraseTile === null) {
    return "";
  }

  return openAirTile === eraseTile ? ` With Shift it fills with tile ${eraseTile}, like Erase.` : " With Shift it erases that level of the rectangle, like Erase.";
};

const describeFill = (facts) =>
  `Drag from one tile to a second tile. The tool fills the rectangle of columns between them with the selected tile, at the level of the first tile. Key: F.${describeShiftFill(facts)} One fill is one undo step.`;

/*
  The hints of the tool buttons, by tool id of web/editor/tools.js.
  facts is { eraseTile, openAirTile, transparentTiles }: the tile with no floor that Erase writes (or null), the
  tile that it writes under open air and the fully transparent tiles.
*/
export const createToolHints = (facts) => Object.freeze({
  inspect: "Show what is under the pointer. Drag to move the view. Key: I. This tool changes nothing.",
  paint:
    "Replace the tile under the pointer with the selected tile. Drag to paint more tiles. Key: P. To move the view, hold Space and drag.",
  stack:
    "Put the selected tile one level above the tile under the pointer. Key: S. It does nothing on the highest level.",
  erase: describeEraseTile(facts),
  eyedropper: "Select the tile number of the tile under the pointer. Key: D.",
  fill: describeFill(facts),
  block:
    "Drag a rectangle of columns to copy their stacks, with all the levels. Then click to stamp the copy with its top left column at the pointer. Key: B. Escape drops the copy. The tool does not copy entities. A stamp drops the part that is outside the map. One stamp is one undo step.",
  entities:
    "Select an entity of the level. Drag it to move it. Key: N. With a selection you can clone it or delete it. The editor refuses an edit that breaks a link of the level file. It does not move one vehicle of a train, and it does not move an entity to the border of the map. From the game code, the game moves an entity on the border columns and rows to the other side of the map. A vehicle moves with the pedestrians inside it. Drag a marker of a script, of an order or of an objective to move that point. A moved point is unverified in the game.",
});

// The ids of the buttons whose hint follows their state
export const STATE_HINT_IDS = Object.freeze(["undo", "redo", "save", "entity-clone", "entity-delete", "weapon-give"]);

export const NO_SELECTION_REASON = "select an entity with the Entities tool first";

const UNDO_HINT =
  `Undo the last change. Key: Ctrl or Cmd + Z. Tile changes and entity changes are in one history of ${MAX_UNDO_STEPS} steps.`;
const NOTHING_TO_UNDO = "There is nothing to undo.";
const REDO_HINT = "Do the undone change again. Key: Ctrl or Cmd + Shift + Z, or Ctrl + Y.";
const NOTHING_TO_REDO = "There is nothing to redo.";
const SAVE_HINT =
  "Save the files that have changes to output/edited. Key: Ctrl or Cmd + S. The editor never writes to the data folder. No saved file was tested in the game.";
const NOTHING_TO_SAVE = "Load a map first.";
const CLONE_HINT =
  `Copy the selected entity to a tile next to it. Keys: C, or Ctrl or Cmd + D. The copy keeps every byte of the source, so the fields with no known meaning have valid values. The copy has no weapon, no vehicle and no script. A copy of a pedestrian never goes to the slots 0 to ${LAST_SQUAD_BLOCK_SLOT}, unless its source is in one of them. From the game code, the game deletes the pedestrians of these slots that are not in the squad. ${SLOT_LIMITS}`;
const NOTE_SQUAD_SLOT =
  `From the game code, the slots 0 to 3 are the squad, and the game deletes the pedestrians of the slots 4 to ${LAST_SQUAD_BLOCK_SLOT}.`;
const NOTE_AGENT_SLOT = `In each game file the agents are in the slots 0 to ${LAST_PLAYER_SLOT}.`;
const DELETE_HINT =
  "Delete the selected entity. Key: Delete or Backspace. The editor refuses when something in the level names the entity.";

const GIVE_WEAPON_HINT =
  `Give the selected pedestrian a copy of a carried weapon of this level, with its ammunition. From the game code, a pedestrian carries ${MAX_CARRIED_WEAPONS} weapons at most. ${UNVERIFIED}`;
const REMOVE_WEAPON_HINT = `Remove this weapon from the pedestrian and from the level. ${UNVERIFIED}`;
export const SELECT_TARGET_HINT = "Select the target of this objective and show it in the centre of the view.";

export const SHOW_PLACE_HINT = "Show this place in the centre of the view.";

export const SELECT_FINDING_HINT = "Select the entity of this line and show it in the centre of the view.";

/*
  The 8 direction buttons of a pedestrian: the value that each one writes and its name in the libsyndicate
  documentation, which is not verified
*/
const DIRECTION_NAMES = Object.freeze([
  ["S", "south"],
  ["SE", "south-east"],
  ["E", "east"],
  ["NE", "north-east"],
  ["N", "north"],
  ["NW", "north-west"],
  ["W", "west"],
  ["SW", "south-west"],
]);

export const DIRECTION_BUTTONS = Object.freeze(
  DIRECTION_NAMES.slice(0, DIRECTION_COUNT).map(([label, name], index) =>
    Object.freeze({
      value: index * DIRECTION_STEP,
      label,
      hint: `Turn the selected pedestrian to ${index * DIRECTION_STEP} of ${FULL_TURN}, which libsyndicate names ${name}. The picture turns when the pedestrian stands or walks. ${UNVERIFIED}`,
    })
  )
);

const VEHICLE_BUTTON_LABELS = Object.freeze(["Row +", "Column +", "Row -", "Column -"]);

/*
  The 4 direction buttons of a vehicle: the orientations that the game gives to a vehicle, and where each one points
*/
export const VEHICLE_DIRECTION_BUTTONS = Object.freeze(
  VEHICLE_ORIENTATIONS.map(({ value, toward }, index) =>
    Object.freeze({
      value,
      label: VEHICLE_BUTTON_LABELS[index],
      hint: `Turn the selected vehicle to ${value}, toward ${toward}. From the game code, the game turns a vehicle to ${VEHICLE_ORIENTATION_LIST} in each turn. The editor writes the animation of that direction and its first frame. ${UNVERIFIED}`,
    })
  )
);

/*
  The 2 picture buttons of an object: one orientation for each of its two pictures
*/
export const OBJECT_DIRECTION_BUTTONS = Object.freeze(
  OBJECT_ORIENTATIONS.map((value, index) =>
    Object.freeze({
      value,
      label: `Picture ${index + 1}`,
      hint: `Turn the selected object to ${value}. From the game code, an object has one picture for the directions 0 and 128 and one for 64 and 192. The editor writes the animation of that picture. ${UNVERIFIED}`,
    })
  )
);

const BUTTONS_BY_KIND = Object.freeze({
  [KIND_PEDESTRIAN]: DIRECTION_BUTTONS,
  [KIND_VEHICLE]: VEHICLE_DIRECTION_BUTTONS,
  [KIND_OBJECT]: OBJECT_DIRECTION_BUTTONS,
});
const NO_BUTTONS = Object.freeze([]);

/*
  The direction buttons of the entity panel for a kind of entity. A weapon has none.
*/
export const directionButtonsOf = (kind) => BUTTONS_BY_KIND[kind] ?? NO_BUTTONS;

/*
  The note about the slot of a clone, for the selection bar and the Clone hint. The editor does not refuse the clone.
  A clone gets a slot of the block of the human player only when its source is in that block. A clone of an agent
  can get a slot after the slots of the players.
*/
export const cloneSlotNote = (slot) =>
  `A clone goes to pedestrian slot ${slot}. ${slot <= LAST_SQUAD_BLOCK_SLOT ? NOTE_SQUAD_SLOT : NOTE_AGENT_SLOT}`;

export const undoHint = (canUndo) => (canUndo ? UNDO_HINT : NOTHING_TO_UNDO);

export const redoHint = (canRedo) => (canRedo ? REDO_HINT : NOTHING_TO_REDO);

export const saveHint = (canSave) => (canSave ? SAVE_HINT : NOTHING_TO_SAVE);

// reason is null when the action is possible. A refusal reason of the editor starts with a small letter.
// note is a text about the slot of the copy (see describeCloneSlot in editor/entity-tools.js), or null.
export const cloneHint = (reason, note = null) => {
  if (reason !== null) {
    return `Clone is not possible: ${reason}.`;
  }

  return note === null ? CLONE_HINT : `${CLONE_HINT} ${note}`;
};

export const deleteHint = (reason) => (reason === null ? DELETE_HINT : `Delete is not possible: ${reason}.`);

const describeManyWeapons = (carried) =>
  carried < MOST_WEAPONS_IN_FILES ? "" : ` This pedestrian carries ${carried} weapons, and the game files use ${MOST_WEAPONS_IN_FILES} at most.`;

// carried is the number of weapons that the pedestrian carries now
export const giveWeaponHint = (reason, carried = 0) =>
  reason === null ? `${GIVE_WEAPON_HINT}${describeManyWeapons(carried)}` : `Give is not possible: ${reason}.`;

export const removeWeaponHint = (reason) => (reason === null ? REMOVE_WEAPON_HINT : `Remove is not possible: ${reason}.`);

/*
  The help panel. Its first section lists the tools with TOOL_HINTS.
*/
export const HELP_TOOLS_TITLE = "Tools";

export const HELP_SECTIONS = Object.freeze([
  Object.freeze({
    title: "Keys",
    lines: Object.freeze([
      "Mouse wheel, + and -: zoom. 0: show the whole map.",
      "Space and drag, or drag with the middle or right button: move the view when an edit tool is active.",
      "[ and ]: show one level less or one level more.",
      "Ctrl or Cmd + Z: undo. Ctrl or Cmd + Shift + Z, or Ctrl + Y: redo. Ctrl or Cmd + S: save.",
      "In a field of a panel, only the save key goes to the editor. Undo and redo then change the text of the field.",
      `Arrow keys: move the selected entity ${ENTITY_NUDGE_STEP} units along a tile axis. With Shift: one whole tile.`,
      "PageUp and PageDown: move the selected entity one level up or down.",
      "C, or Ctrl or Cmd + D: clone the selected entity. Delete or Backspace: delete it.",
      "Shift and drag with the Fill tool: erase the rectangle, like Erase.",
      "Escape: close this help or the check report, drop the copy of the Block tool, or clear the selection.",
    ]),
  }),
  Object.freeze({
    title: "View",
    lines: Object.freeze([
      "Walkable: tints the floors of the floor function from the game code in green, and the roads for agents and vehicles in orange.",
      "Hidden in the game: draws the entities that the game does not draw with a blue tint, or hides them like the game.",
      `Animate: plays the animations with ${GIF_FRAME_DELAY_MS} ms for each frame. The speed of the game is not known.`,
      "Minimap: click or drag to move the view. The white shape is the part of the ground that the window shows.",
      "Go to: type 64,48 or pedestrian 8 and press Enter.",
      "Check: lists the slot use and the problems of the level. Click a line to select its entity. A save runs the check.",
      "View limits: draws the limits of the view position of the level. The visible area is larger by the size of the screen.",
      "Palette: a new level selects the palette of the game code. You can select a different palette.",
    ]),
  }),
  Object.freeze({
    title: "Panels",
    lines: Object.freeze([
      "Click a tab to show its panel. One panel shows at a time, and it scrolls inside its column.",
      "Entity: set the direction and the health of the selected entity. The picture follows the direction.",
      "From the game code, a vehicle has 4 directions and an object has 2 pictures. A vehicle of a train does not turn.",
      "Weapons: the weapons of the selected pedestrian. Give copies a carried weapon of the level. Remove deletes a weapon.",
      "Entity: put a pedestrian in a vehicle with the menu, or take it out. The first one in a vehicle is the driver.",
      "Script: add, change, move and remove the steps of the selected pedestrian. A marker on the map is a point of a step. Drag it.",
      `A step of type 8 shows its zone of ${ZONE_TILES_X} x ${ZONE_TILES_Z} tiles on the map. A step of type 7 or 11 ends the mission.`,
      "Objectives: add, change, move and remove objectives. Click a target to select it. Each line gives the rule that completes it.",
      "A red ring on the map shows the target of each objective. Click the map sets the place of a go to a place objective.",
      ...ORDERS_HELP_LINES,
      "Difficulty: the setup of the computer players. A ring in the colour of a player marks each pedestrian that becomes its agent.",
      "A name with FreeSynd or libsyndicate comes from that source. A name with no source comes from the game code.",
    ]),
  }),
  Object.freeze({
    title: "Limits",
    lines: Object.freeze([
      "The editor writes only to output/edited. It never writes to the data folder.",
      "No saved file was tested in the game.",
      `The game has ${NUM_TILES} tiles. There is no free tile number for a new tile.`,
      SLOT_LIMITS,
      "The editor refuses an edit that breaks a link of the level file. The status bar gives the reason.",
      "A cloned entity has no weapon, no vehicle and no script.",
      "A move does not change the script of a pedestrian. A vehicle moves with the pedestrians inside it.",
      "A delete of a pedestrian frees the entries of its script.",
      "The weapons that a pedestrian carries move with it.",
      `From the game code, a pedestrian carries ${MAX_CARRIED_WEAPONS} weapons at most. The game files use ${MOST_WEAPONS_IN_FILES} at most.`,
      "The names of the weapons, the objectives and the step types come from the game code. No name was tested in the game.",
      "From the game code, the game moves an entity on the border columns and rows of the map to the other side.",
      `A clone of a pedestrian never goes to the slots 0 to ${LAST_SQUAD_BLOCK_SLOT} of the human player, unless its source is there.`,
      "The game sets the health of a vehicle and the health and the weapons of each computer agent when a level starts.",
      `Undo keeps ${MAX_UNDO_STEPS} steps.`,
    ]),
  }),
]);

const STATE_HINT_TEXTS = [
  UNDO_HINT,
  NOTHING_TO_UNDO,
  REDO_HINT,
  NOTHING_TO_REDO,
  SAVE_HINT,
  NOTHING_TO_SAVE,
  CLONE_HINT,
  DELETE_HINT,
  cloneHint(NO_SELECTION_REASON),
  cloneHint(null, cloneSlotNote(0)),
  cloneHint(null, cloneSlotNote(LAST_PLAYER_SLOT + 1)),
  deleteHint(NO_SELECTION_REASON),
  GIVE_WEAPON_HINT,
  REMOVE_WEAPON_HINT,
  SELECT_TARGET_HINT,
  SHOW_PLACE_HINT,
  SELECT_FINDING_HINT,
  giveWeaponHint(NO_SELECTION_REASON),
  giveWeaponHint(null, MOST_WEAPONS_IN_FILES),
  removeWeaponHint(NO_SELECTION_REASON),
  ...[...DIRECTION_BUTTONS, ...VEHICLE_DIRECTION_BUTTONS, ...OBJECT_DIRECTION_BUTTONS].map((button) => button.hint),
  ...Object.keys(TRANSPARENT_TILES).map((tileNumber) => transparentTileHint(Number(tileNumber))),
];

/*
  Each text of this module, for a review of the wording
*/
export const listHintTexts = (facts) => [
  ...Object.values(CONTROL_HINTS).map((control) => control.hint),
  ...Object.values(CANVAS_LABELS),
  ...Object.values(createToolHints(facts)),
  ...STATE_HINT_TEXTS,
  ...HELP_SECTIONS.flatMap((section) => section.lines),
  ...listSeatHintTexts(),
  ...listScriptHintTexts(),
  ...listObjectivesHintTexts(),
  ...listOrdersHintTexts(),
  ...listDifficultyHintTexts(),
];
