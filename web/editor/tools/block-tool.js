import { clampRect, copyBlock, listBlockTiles, rectBetween, stampBlock } from "../../../entities/map-block.js";
import { columnAtPlane, tileDepth } from "../../projection.js";
import { pickTileAt, pickTileHit } from "./tile-tools.js";
import { defineTool } from "./tool.js";

const TOOL_ID = "block";

const byDepth = (a, b) => tileDepth(a) - tileDepth(b);

// The highlight has no depth test, so its tiles are in paint order
const listShownTiles = ({ scene, emptyTiles, display }, block, origin) =>
  listBlockTiles(block, origin, scene.map, emptyTiles, display.maxLevel).sort(byDepth);

const pressCopy = (session) => {
  const anchor = pickTileAt(session, session.point);

  if (anchor === null) {
    return {};
  }

  return { gesture: { toolId: TOOL_ID, source: session.present, state: session.present, anchor, rect: rectBetween(anchor, anchor) } };
};

// A stamp is a gesture with no rectangle: the release makes it one undo step
const pressStamp = (session) => {
  const origin = pickTileAt(session, session.point);

  if (origin === null) {
    return {};
  }

  const { present } = session;
  const map = stampBlock(present.map, session.clipboard, origin);

  return { gesture: { toolId: TOOL_ID, source: present, state: map === present.map ? present : { ...present, map } } };
};

const press = (session) => (session.clipboard === null ? pressCopy(session) : pressStamp(session));

const isCopy = (gesture) => gesture?.rect !== undefined;

const drag = ({ gesture, scene, point }) => {
  if (!isCopy(gesture)) {
    return {};
  }

  const corner = columnAtPlane(scene.map, point, gesture.anchor.y);

  return { gesture: { ...gesture, rect: clampRect(rectBetween(gesture.anchor, corner), scene.map) } };
};

const release = ({ gesture }) => (isCopy(gesture) ? { clipboard: copyBlock(gesture.source.map, gesture.rect) } : {});

const previewCopy = (session) => {
  const { rect, source } = session.gesture;

  return listShownTiles(session, copyBlock(source.map, rect), { x: rect.minX, z: rect.minZ });
};

const previewStamp = (session) => {
  const origin = session.point === null ? null : pickTileAt(session, session.point);

  return origin === null ? null : listShownTiles(session, session.clipboard, origin);
};

const preview = (session) => {
  if (isCopy(session.gesture)) {
    return previewCopy(session);
  }

  return session.gesture === null && session.clipboard !== null ? previewStamp(session) : null;
};

/*
  Copies the whole stacks of a dragged rectangle of columns. Then each press stamps that block with its top left
  column at the pressed column, until the Escape key drops the block. It does not copy entities.
*/
export const blockTool = defineTool({
  id: TOOL_ID,
  label: "Block",
  key: "b",
  highlightTile: (map, pickedTile) => pickedTile,
  pick: pickTileHit,
  press,
  drag,
  release,
  preview,
});
