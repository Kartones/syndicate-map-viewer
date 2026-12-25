import { clampRect, fillRect, listRectColumns, rectBetween } from "../../../entities/map-block.js";
import { getTile } from "../../../entities/map-edit.js";
import { columnAtPlane } from "../../projection.js";
import { pickTileAt, pickTileHit } from "./tile-tools.js";
import { defineTool } from "./tool.js";

const TOOL_ID = "fill";

const withRect = (gesture, rect) => {
  const { source, anchor, tileNumber } = gesture;
  const map = fillRect(source.map, rect, anchor.y, tileNumber);

  return { ...gesture, rect, state: map === source.map ? source : { ...source, map } };
};

// With Shift the tool writes the tile of Erase
const press = (session) => {
  const anchor = pickTileAt(session, session.point);
  const tileNumber = session.isShiftDown ? session.eraseTile : session.selectedTile;

  if (anchor === null || tileNumber === null) {
    return {};
  }

  return { gesture: withRect({ toolId: TOOL_ID, source: session.present, anchor, tileNumber }, rectBetween(anchor, anchor)) };
};

// The second corner is the column under the pointer on the plane of the level of the first tile
const drag = ({ gesture, scene, point }) => {
  const corner = columnAtPlane(scene.map, point, gesture.anchor.y);

  return { gesture: withRect(gesture, clampRect(rectBetween(gesture.anchor, corner), scene.map)) };
};

// A fill with a transparent tile shows the tiles that it removes
const preview = ({ gesture, emptyTiles }) => {
  if (gesture === null) {
    return null;
  }

  const { rect, anchor, tileNumber, source } = gesture;
  const shownTile = (position) => (emptyTiles.has(tileNumber) ? getTile(source.map, position) : tileNumber);

  return listRectColumns(rect).map(({ x, z }) => ({ x, y: anchor.y, z, tileNumber: shownTile({ x, y: anchor.y, z }) }));
};

/*
  Fills a rectangle of columns with the selected tile, at the level of the tile where the drag starts.
*/
export const fillTool = defineTool({
  id: TOOL_ID,
  label: "Fill",
  key: "f",
  highlightTile: (map, pickedTile) => pickedTile,
  pick: pickTileHit,
  press,
  drag,
  preview,
});
