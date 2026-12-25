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
import { MAX_CARRIED_WEAPONS } from "../parsers/game-weapons.js";
import { ENTITY_NUDGE_STEP, ZOOM_LEVELS } from "./constants.js";
import { MAX_UNDO_STEPS } from "./editor/history.js";
import { formatZoom } from "./view-state.js";

/*
  Each hint text of the page, in one place. A hint says what a control does, its key and its main limit.
  The texts use short sentences in plain English.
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
  The share of the pedestrians of the 60 level files that stand on a floor by the rule of entities/walkable.js:
  7694 of the 8096 pedestrians that are not in a vehicle and are over a tile of the map
*/
const WALKABLE_FIT_PERCENT = 95;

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
    `Tint the tiles where a pedestrian can stand. The rule comes from libsyndicate and is unverified in the game. In the game files ${WALKABLE_FIT_PERCENT}% of the pedestrians stand on such a tile. This control needs COL01.DAT.`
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
  "check-close": hint("Close the check report."),
  "minimap-summary": hint("Show or hide the minimap."),
  "minimap-canvas": hint(
    "The map from above. Click or drag to show that place. The white shape is the part of the ground that the window shows. Each dot is an entity. The green rectangle is the view limits of the level, with the View limits option.",
    "Minimap"
  ),
  "entity-panel-summary": hint(
    "Show or hide the fields of the selected entity. A name with FreeSynd comes from that source. The group name agent and the flags of the bytes 10 and 11 come from the game code. The editor does not change the flags."
  ),
  "direction-value": hint(
    `Set the direction of the selected entity, from 0 to ${MAX_ORIENTATION} for a full turn. Only a pedestrian turns its picture. A vehicle, an object and a weapon keep their picture. ${UNVERIFIED}`
  ),
  "health-value": hint(
    `Set the health of the selected entity, or the ammunition of a weapon. The editor accepts only the range that the game files use for the kind. ${UNVERIFIED}`
  ),
  "weapons-panel-summary": hint("Show or hide the weapons that the selected pedestrian carries."),
  "weapon-give-select": hint(
    "Select the weapon to give. The list holds the weapon subtypes that a pedestrian of this level carries. The names come from libsyndicate and are not verified."
  ),
  "script-panel-summary": hint(
    "Show or hide the script of the selected pedestrian. The names of the step types come from the game code. A script repeats from its first step."
  ),
  "objectives-panel-summary": hint(
    "Show or hide the objectives of the level. The names come from libsyndicate and are not verified."
  ),
  "level-info-panel-summary": hint(
    `Show or hide the setup of the computer players of the level. The use of each byte comes from the game code. The agents of player p start at the pedestrian slot ${PEDESTRIAN_SLOTS_PER_PLAYER}p. The editor does not change these bytes.`
  ),
  "tile-palette-canvas": hint(
    `Click a tile to select it for Paint and Stack. The game has ${NUM_TILES} tiles and no free number for a new tile. The type name comes from COL01.DAT.`,
    "Tile palette"
  ),
  "help-button": hint("Show or hide the help. Key: Escape closes it.", "Help"),
  "help-close": hint("Close the help. Key: Escape."),
});

const listNumbers = (numbers) => numbers.join(", ");

// What the code of the game does with the transparent tiles (see doc/level-file-research.md)
const ERASE_FINDING =
  "In the game code tile 0 has no floor and tile 3 is open air. The game does not draw an entity that is in a tile 4, which is the inside of a building. To write one of them, select it and use Paint.";

// The loaded tile set decides which tile Erase writes
const describeEraseTile = ({ eraseTile, transparentTiles }) => {
  if (eraseTile === null) {
    return "This tile set has no transparent tile, so Erase changes nothing. Key: E.";
  }

  const others =
    transparentTiles.length > 1
      ? `${transparentTiles.length} tiles are transparent: ${listNumbers(transparentTiles)}. ${ERASE_FINDING}`
      : `Tile ${eraseTile} is the only transparent tile.`;

  return `Replace the tile under the pointer with tile ${eraseTile}. Drag to erase more tiles. Key: E. ${others}`;
};

const describeFill = ({ eraseTile }) => {
  const shift = eraseTile === null ? "" : ` With Shift it fills with tile ${eraseTile}, like Erase.`;

  return `Drag from one tile to a second tile. The tool fills the rectangle of columns between them with the selected tile, at the level of the first tile. Key: F.${shift} One fill is one undo step.`;
};

/*
  The hints of the tool buttons, by tool id of web/editor/tools.js.
  facts is { eraseTile, transparentTiles }: the tile that Erase writes (or null) and the fully transparent tiles.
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
    "Select an entity of the level. Drag it to move it. Key: N. With a selection you can clone it or delete it. The editor refuses an edit that breaks a link of the level file. Drag a yellow marker of a script to move that walk point. A moved walk point is unverified in the game.",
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
  `Copy the selected entity to a tile next to it. Keys: C, or Ctrl or Cmd + D. The copy keeps every byte of the source, so the fields with no known meaning have valid values. The copy has no weapon, no vehicle and no script. ${SLOT_LIMITS}`;
const NOTE_PLAYER_SLOT =
  `In the game code a player owns ${PEDESTRIAN_SLOTS_PER_PLAYER} of the slots 0 to ${LAST_PLAYER_SLOT}, and this pedestrian is not an agent.`;
const NOTE_AGENT_SLOT = `In each game file the agents are in the slots 0 to ${LAST_PLAYER_SLOT}.`;
const DELETE_HINT =
  "Delete the selected entity. Key: Delete or Backspace. The editor refuses when something in the level names the entity.";

const GIVE_WEAPON_HINT =
  `Give the selected pedestrian a copy of a carried weapon of this level, with its ammunition. A pedestrian carries ${MAX_CARRIED_WEAPONS} weapons at most, like in the game files. ${UNVERIFIED}`;
const REMOVE_WEAPON_HINT = `Remove this weapon from the pedestrian and from the level. ${UNVERIFIED}`;
const RETARGET_HINT =
  `Make the selected entity the target of this objective. The new target must be of the kind of the old target. ${UNVERIFIED}`;

export const SELECT_TARGET_HINT = "Select the target of this objective and show it in the centre of the view.";

export const SELECT_FINDING_HINT = "Select the entity of this line and show it in the centre of the view.";

/*
  The 8 direction buttons of the entity panel: the value that each one writes and its name in the libsyndicate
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
      hint: `Turn the selected entity to ${index * DIRECTION_STEP} of ${FULL_TURN}, which libsyndicate names ${name}. Only a pedestrian turns its picture. ${UNVERIFIED}`,
    })
  )
);

/*
  The note about the slot of a clone, for the selection bar and the Clone hint. The editor does not refuse the clone.
*/
export const cloneSlotNote = (slot, isAgent) =>
  `A clone goes to pedestrian slot ${slot}. ${isAgent ? NOTE_AGENT_SLOT : NOTE_PLAYER_SLOT}`;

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

export const giveWeaponHint = (reason) => (reason === null ? GIVE_WEAPON_HINT : `Give is not possible: ${reason}.`);

export const removeWeaponHint = (reason) => (reason === null ? REMOVE_WEAPON_HINT : `Remove is not possible: ${reason}.`);

export const retargetHint = (reason) => (reason === null ? RETARGET_HINT : `Set target is not possible: ${reason}.`);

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
      `Arrow keys: move the selected entity ${ENTITY_NUDGE_STEP} units along a tile axis. With Shift: one whole tile.`,
      "PageUp and PageDown: move the selected entity one level up or down.",
      "C, or Ctrl or Cmd + D: clone the selected entity. Delete or Backspace: delete it.",
      "Shift and drag with the Fill tool: fill with the tile of Erase.",
      "Escape: close this help, drop the copy of the Block tool, or clear the selection.",
    ]),
  }),
  Object.freeze({
    title: "View",
    lines: Object.freeze([
      "Walkable: tints the tiles where a pedestrian can stand. The rule comes from libsyndicate and is unverified in the game.",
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
      "Click the title of a panel to close it or to open it.",
      "Entity: set the direction and the health of the selected entity. Only a pedestrian turns its picture.",
      "Weapons: the weapons of the selected pedestrian. Give copies a carried weapon of the level. Remove deletes a weapon.",
      "Script: the steps of the selected pedestrian. A yellow marker on the map is a walk point. Drag it with the Entities tool.",
      "Objectives: click a target to select it. Set target makes the selected entity the target.",
      "A red ring on the map shows the target of each objective.",
      "Level info: the setup of the computer players, which the editor does not change. It is closed at the start.",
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
      "A move does not change the script of a pedestrian or a vehicle.",
      "The weapons that a pedestrian carries move with it.",
      `A pedestrian carries ${MAX_CARRIED_WEAPONS} weapons at most, the largest number in the game files.`,
      "The names of the weapons, the objectives and the step types are not verified in the game.",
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
  cloneHint(null, cloneSlotNote(0, false)),
  cloneHint(null, cloneSlotNote(LAST_PLAYER_SLOT + 1, true)),
  deleteHint(NO_SELECTION_REASON),
  GIVE_WEAPON_HINT,
  REMOVE_WEAPON_HINT,
  RETARGET_HINT,
  SELECT_TARGET_HINT,
  SELECT_FINDING_HINT,
  giveWeaponHint(NO_SELECTION_REASON),
  removeWeaponHint(NO_SELECTION_REASON),
  retargetHint(NO_SELECTION_REASON),
  ...DIRECTION_BUTTONS.map((button) => button.hint),
];

/*
  Each text of this module, for a review of the wording
*/
export const listHintTexts = (facts) => [
  ...Object.values(CONTROL_HINTS).map((control) => control.hint),
  ...Object.values(createToolHints(facts)),
  ...STATE_HINT_TEXTS,
  ...HELP_SECTIONS.flatMap((section) => section.lines),
];
