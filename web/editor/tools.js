import { setTile } from "../../entities/map-edit.js";

export const TOOL_INSPECT = "inspect";
export const TOOL_PAINT = "paint";
export const TOOL_STACK = "stack";
export const TOOL_ERASE = "erase";
export const TOOL_EYEDROPPER = "eyedropper";
export const TOOL_ENTITIES = "entities";

export const TOOLS = Object.freeze([
  Object.freeze({ id: TOOL_INSPECT, label: "Inspect", key: "i", hint: "Show what is under the pointer. Drag to pan." }),
  Object.freeze({ id: TOOL_PAINT, label: "Paint", key: "p", hint: "Replace the tile under the pointer with the selected tile" }),
  Object.freeze({ id: TOOL_STACK, label: "Stack", key: "s", hint: "Put the selected tile one level above the tile under the pointer" }),
  Object.freeze({ id: TOOL_ERASE, label: "Erase", key: "e", hint: "Replace the tile under the pointer with the empty tile" }),
  Object.freeze({ id: TOOL_EYEDROPPER, label: "Eyedropper", key: "d", hint: "Select the tile under the pointer" }),
  Object.freeze({ id: TOOL_ENTITIES, label: "Entities", key: "n", hint: "Select an entity of the level. Drag to move it." }),
]);

const DRAG_TOOLS = [TOOL_PAINT, TOOL_ERASE];

export const isDragTool = (tool) => DRAG_TOOLS.includes(tool);

export const isEditTool = (tool) => tool !== TOOL_INSPECT;

export const findEraseTile = (emptyTiles) => (emptyTiles.size === 0 ? null : Math.min(...emptyTiles));

const levelAbove = (map, { x, y, z }) => (y + 1 < map.ySize ? { x, y: y + 1, z } : null);

/*
  The change that a tool makes for a picked tile: { position, tileNumber }, or null for no change
*/
const editFor = (tool, map, pickedTile, selectedTile, eraseTile) => {
  if (pickedTile === null) {
    return null;
  }

  const { x, y, z } = pickedTile;

  switch (tool) {
    case TOOL_PAINT:
      return { position: { x, y, z }, tileNumber: selectedTile };
    case TOOL_ERASE:
      return eraseTile === null ? null : { position: { x, y, z }, tileNumber: eraseTile };
    case TOOL_STACK: {
      const position = levelAbove(map, pickedTile);

      return position === null ? null : { position, tileNumber: selectedTile };
    }
    default:
      return null;
  }
};

export const applyTool = (tool, map, pickedTile, selectedTile, eraseTile) => {
  const edit = editFor(tool, map, pickedTile, selectedTile, eraseTile);

  return edit === null ? map : setTile(map, edit.position, edit.tileNumber);
};

/*
  The tile image to highlight, { x, y, z, tileNumber }: the picked tile, or for stack the selected tile where it will go
*/
export const highlightFor = (tool, map, pickedTile, selectedTile) => {
  if (pickedTile === null || tool === TOOL_ENTITIES) {
    return null;
  }

  if (tool !== TOOL_STACK) {
    return pickedTile;
  }

  const position = levelAbove(map, pickedTile);

  return position === null ? null : { ...position, tileNumber: selectedTile };
};
