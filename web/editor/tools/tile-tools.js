import { chooseEraseTile, setTile } from "../../../entities/map-edit.js";
import { HIT_TILE, pickTile } from "../picking.js";
import { strokePoints } from "../stroke.js";
import { defineTool } from "./tool.js";

// World units (source pixels) between two picks of a drag. A tile top is 64 x 32 pixels.
const STROKE_SPACING = 8;

// In the code of the game the tile 3 is open air
const OPEN_AIR_TILE = 3;

export const findEraseTile = (emptyTiles) => (emptyTiles.size === 0 ? null : Math.min(...emptyTiles));

/*
  The tile that Erase writes under open air: the tile 3 when the tile set draws nothing for it, or the erase tile
*/
export const findOpenAirTile = (emptyTiles) => (emptyTiles.has(OPEN_AIR_TILE) ? OPEN_AIR_TILE : findEraseTile(emptyTiles));

const levelAbove = (map, { x, y, z }) => (y + 1 < map.ySize ? { x, y: y + 1, z } : null);

export const pickTileAt = ({ pickMap, tileOpacity, display }, point) => pickTile(pickMap, tileOpacity, point, display.maxLevel);

export const pickTileHit = (session) => {
  const tile = pickTileAt(session, session.point);

  return tile === null ? null : { kind: HIT_TILE, tile };
};

const editAt = (tool, session, map, pickedTile) =>
  pickedTile === null ? null : tool.edit(map, pickedTile, session.selectedTile, session.eraseTile, session.openAirTile);

/*
  One step of a tile gesture. The tile is picked on the map as it was at the start of the gesture (gesture.source),
  so that a drag does not dig through the tiles that it changes, and the change goes to the map of the gesture.
*/
const applyAt = (tool, session, gesture, point) => {
  const pickedTile = pickTile(gesture.source.map, session.tileOpacity, point, session.display.maxLevel);
  const edit = editAt(tool, session, gesture.state.map, pickedTile);
  const map = edit === null ? gesture.state.map : setTile(gesture.state.map, edit.position, edit.tileNumber);

  return map === gesture.state.map ? gesture : { ...gesture, state: { ...gesture.state, map }, lastEdit: edit };
};

// A tile that a tool puts above the level slice would not be visible
const showEditedLevel = (session, gesture, startGesture) => {
  const isAboveSlice = gesture !== startGesture && gesture.lastEdit.position.y > session.display.maxLevel;

  return isAboveSlice ? { display: { ...session.display, maxLevel: gesture.lastEdit.position.y } } : {};
};

const pressTile = (tool) => (session) => {
  const start = { toolId: tool.id, source: session.present, state: session.present, lastPoint: session.point };
  const gesture = applyAt(tool, session, start, session.point);

  return { gesture, ...showEditedLevel(session, gesture, start) };
};

const dragTile = (tool) => (session) => {
  if (!tool.continuesOnDrag) {
    return {};
  }

  const points = strokePoints(session.gesture.lastPoint, session.point, STROKE_SPACING);
  const gesture = points.reduce((current, point) => applyAt(tool, session, current, point), session.gesture);

  return { gesture: { ...gesture, lastPoint: session.point } };
};

/*
  A tool that changes one tile for each picked tile. definition gives id, label, key, edit and, when the tool is not
  a plain replace of the picked tile, continuesOnDrag and highlightTile.
*/
const defineTileTool = (definition) => {
  const tool = { highlightTile: (map, pickedTile) => pickedTile, pick: pickTileHit, ...definition };

  return defineTool({ ...tool, press: pressTile(tool), drag: dragTile(tool) });
};

const positionOf = ({ x, y, z }) => ({ x, y, z });

export const paintTool = defineTileTool({
  id: "paint",
  label: "Paint",
  key: "p",
  continuesOnDrag: true,
  edit: (map, pickedTile, selectedTile) => ({ position: positionOf(pickedTile), tileNumber: selectedTile }),
  // The selected tile, where it will go
  highlightTile: (map, pickedTile, selectedTile) =>
    pickedTile === null ? null : { ...positionOf(pickedTile), tileNumber: selectedTile },
});

const stackEdit = (map, pickedTile, selectedTile) => {
  const position = levelAbove(map, pickedTile);

  return position === null ? null : { position, tileNumber: selectedTile };
};

export const stackTool = defineTileTool({
  id: "stack",
  label: "Stack",
  key: "s",
  edit: stackEdit,
  // The selected tile, where it will go
  highlightTile: (map, pickedTile, selectedTile) => {
    const edit = pickedTile === null ? null : stackEdit(map, pickedTile, selectedTile);

    return edit === null ? null : { ...edit.position, tileNumber: edit.tileNumber };
  },
});

export const eraseTool = defineTileTool({
  id: "erase",
  label: "Erase",
  key: "e",
  continuesOnDrag: true,
  edit: (map, pickedTile, selectedTile, eraseTile, openAirTile = eraseTile) =>
    eraseTile === null ? null : { position: positionOf(pickedTile), tileNumber: chooseEraseTile(map, pickedTile, eraseTile, openAirTile) },
});

// The eyedropper picks on the committed map and makes no undo step
const pressEyedropper = (session) => {
  const pickedTile = pickTile(session.present.map, session.tileOpacity, session.point, session.display.maxLevel);

  return pickedTile === null ? {} : { selectedTile: pickedTile.tileNumber };
};

export const eyedropperTool = defineTool({
  id: "eyedropper",
  label: "Eyedropper",
  key: "d",
  highlightTile: (map, pickedTile) => pickedTile,
  pick: pickTileHit,
  press: pressEyedropper,
});
