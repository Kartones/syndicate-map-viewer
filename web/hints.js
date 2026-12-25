import { NUM_TILES } from "../constants.js";
import { KIND_OBJECT, KIND_PEDESTRIAN, KIND_VEHICLE, arrayOfKind } from "../parsers/game-layout.js";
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
    "Select the colours (HPALxx.DAT). The palette that a level uses in the game is not known, so you select it."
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
  "tile-palette-canvas": hint(
    `Click a tile to select it for Paint and Stack. The game has ${NUM_TILES} tiles and no free number for a new tile. The type name comes from COL01.DAT.`,
    "Tile palette"
  ),
  "help-button": hint("Show or hide the help. Key: Escape closes it.", "Help"),
  "help-close": hint("Close the help. Key: Escape."),
});

const listNumbers = (numbers) => numbers.join(", ");

// The loaded tile set decides which tile Erase writes
const describeEraseTile = ({ eraseTile, transparentTiles }) => {
  if (eraseTile === null) {
    return "This tile set has no transparent tile, so Erase changes nothing. Key: E.";
  }

  const others =
    transparentTiles.length > 1
      ? `${transparentTiles.length} tiles are transparent: ${listNumbers(transparentTiles)}. It is not known which one the game uses as empty.`
      : `Tile ${eraseTile} is the only transparent tile.`;

  return `Replace the tile under the pointer with tile ${eraseTile}. Drag to erase more tiles. Key: E. ${others}`;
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
  entities:
    "Select an entity of the level. Drag it to move it. Key: N. With a selection you can clone it or delete it. The editor refuses an edit that breaks a link of the level file.",
});

// The ids of the buttons whose hint follows their state
export const STATE_HINT_IDS = Object.freeze(["undo", "redo", "save", "entity-clone", "entity-delete"]);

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
const DELETE_HINT =
  "Delete the selected entity. Key: Delete or Backspace. The editor refuses when something in the level names the entity.";

export const undoHint = (canUndo) => (canUndo ? UNDO_HINT : NOTHING_TO_UNDO);

export const redoHint = (canRedo) => (canRedo ? REDO_HINT : NOTHING_TO_REDO);

export const saveHint = (canSave) => (canSave ? SAVE_HINT : NOTHING_TO_SAVE);

// reason is null when the action is possible. A refusal reason of the editor starts with a small letter.
export const cloneHint = (reason) => (reason === null ? CLONE_HINT : `Clone is not possible: ${reason}.`);

export const deleteHint = (reason) => (reason === null ? DELETE_HINT : `Delete is not possible: ${reason}.`);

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
      "Escape: close this help, or clear the selection.",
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
  deleteHint(NO_SELECTION_REASON),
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
