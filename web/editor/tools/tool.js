const NO_PATCH = Object.freeze({});

const DEFAULTS = Object.freeze({
  isEditTool: true,
  continuesOnDrag: false,
  edit: () => null,
  highlightTile: () => null,
  pick: () => null,
  press: () => NO_PATCH,
  drag: () => NO_PATCH,
  release: () => NO_PATCH,
  preview: () => null,
});

/*
  The interface of a tool of the editor. A new tool is one module that calls defineTool, one entry in the list of
  ../tools.js and one hint text in web/hints.js. The button and the key of the tool come from this definition.

  id, label, key    the name in the code, the text of the button and the key that selects the tool
  isEditTool        false when a press of the main button moves the view and does not use the tool
  continuesOnDrag   true for a tile tool that also acts along a drag
  edit(map, pickedTile, selectedTile, eraseTile, openAirTile)    the tile change of a tile tool: { position, tileNumber } or null
  highlightTile(map, pickedTile, selectedTile)      the tile image to highlight, { x, y, z, tileNumber }, or null
  pick(session)     what the tool shows under the pointer: a hit of ../picking.js or null
  press(session)    the press of the pointer: returns a patch of the editor state
  drag(session)     a move of the pointer during the gesture that press started: returns a patch
  release(session)  the release of the pointer, after the gesture became one undo step: returns a patch
  preview(session)  the tile images to highlight in place of highlightTile, [{ x, y, z, tileNumber }], or null

  A session is the editor state that a tool can read (see buildSession in ../editor-state.js).
  A patch can hold gesture, selection, selectedTile, notice, display and clipboard.
*/
export const defineTool = (definition) => Object.freeze({ ...DEFAULTS, ...definition });
