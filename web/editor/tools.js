import { setTile } from "../../entities/map-edit.js";
import { blockTool } from "./tools/block-tool.js";
import { entitiesTool } from "./tools/entities-tool.js";
import { fillTool } from "./tools/fill-tool.js";
import { inspectTool } from "./tools/inspect-tool.js";
import { eraseTool, eyedropperTool, paintTool, stackTool } from "./tools/tile-tools.js";

/*
  The tools of the editor, in the order of their buttons. To add a tool, write its module with defineTool
  (see tools/tool.js), add it to this list and add its hint to web/hints.js.
*/
export const TOOLS = Object.freeze([
  inspectTool,
  paintTool,
  stackTool,
  eraseTool,
  eyedropperTool,
  fillTool,
  blockTool,
  entitiesTool,
]);

export const TOOL_INSPECT = inspectTool.id;
export const TOOL_PAINT = paintTool.id;
export const TOOL_STACK = stackTool.id;
export const TOOL_ERASE = eraseTool.id;
export const TOOL_EYEDROPPER = eyedropperTool.id;
export const TOOL_FILL = fillTool.id;
export const TOOL_BLOCK = blockTool.id;
export const TOOL_ENTITIES = entitiesTool.id;

export const findTool = (toolId) => TOOLS.find((tool) => tool.id === toolId);

export const isDragTool = (toolId) => findTool(toolId).continuesOnDrag;

export const isEditTool = (toolId) => findTool(toolId).isEditTool;

/*
  The map after the tile change of a tool for a picked tile, or the same map for no change
*/
export const applyTool = (toolId, map, pickedTile, selectedTile, eraseTile, openAirTile = eraseTile) => {
  const edit = pickedTile === null ? null : findTool(toolId).edit(map, pickedTile, selectedTile, eraseTile, openAirTile);

  return edit === null ? map : setTile(map, edit.position, edit.tileNumber);
};

/*
  The tile image to highlight, { x, y, z, tileNumber }: the picked tile, or for stack the selected tile where it will go
*/
export const highlightFor = (toolId, map, pickedTile, selectedTile) =>
  pickedTile === null ? null : findTool(toolId).highlightTile(map, pickedTile, selectedTile);
