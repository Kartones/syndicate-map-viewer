import { pickAt } from "../picking.js";
import { defineTool } from "./tool.js";

const pickNearest = ({ pickMap, tileOpacity, visibleEntities, scene, display, point }) =>
  pickAt(
    { map: pickMap, tileOpacity, entities: visibleEntities, composedFrames: scene.composedFrames, maxLevel: display.maxLevel },
    point
  );

/*
  Shows the nearer of a tile and an entity under the pointer. A drag moves the view.
*/
export const inspectTool = defineTool({
  id: "inspect",
  label: "Inspect",
  key: "i",
  isEditTool: false,
  highlightTile: (map, pickedTile) => pickedTile,
  pick: pickNearest,
});
