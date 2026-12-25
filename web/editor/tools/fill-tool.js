import { clampRect, eraseRect, fillRect, listRectColumns, rectBetween } from "../../../entities/map-block.js";
import { getTile } from "../../../entities/map-edit.js";
import { columnAtPlane } from "../../projection.js";
import { pickTileAt, pickTileHit } from "./tile-tools.js";
import { defineTool } from "./tool.js";

const TOOL_ID = "fill";

// An erase gives each column its own tile: open air or no floor (see chooseEraseTile in entities/map-edit.js)
const fill = ({ source, anchor, tileNumber, erase }, rect) =>
  erase === null ? fillRect(source.map, rect, anchor.y, tileNumber) : eraseRect(source.map, rect, anchor.y, erase.eraseTile, erase.openAirTile);

const withRect = (gesture, rect) => {
  const { source } = gesture;
  const map = fill(gesture, rect);

  return { ...gesture, rect, state: map === source.map ? source : { ...source, map } };
};

// With Shift the tool erases: tileNumber is then the erase tile, and erase holds the two tiles of Erase
const press = (session) => {
  const { eraseTile, openAirTile = eraseTile } = session;
  const anchor = pickTileAt(session, session.point);
  const tileNumber = session.isShiftDown ? eraseTile : session.selectedTile;
  const erase = session.isShiftDown ? { eraseTile, openAirTile } : null;

  if (anchor === null || tileNumber === null) {
    return {};
  }

  return { gesture: withRect({ toolId: TOOL_ID, source: session.present, anchor, tileNumber, erase }, rectBetween(anchor, anchor)) };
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
