import { tileTypeName } from "../../parsers/col-parser.js";
import { describeGroup, describeSubtype } from "../../parsers/game-names.js";
import { hasPosition, stepTypeName } from "../../parsers/game-scripts.js";
import { HIT_ENTITY, HIT_MARKER, HIT_STEP } from "./picking.js";

const SEPARATOR = " | ";
const NOTHING = "";

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

const tileTypePart = (tileNumber, tileTypes) => (tileTypes === null ? [] : [tileTypeName(tileTypes[tileNumber])]);

const formatTile = ({ x, y, z, tileNumber }, tileTypes) =>
  [`Tile x ${x}, z ${z}, level ${y}`, `tile ${tileNumber}`, ...tileTypePart(tileNumber, tileTypes)].join(SEPARATOR);

/*
  The text for an entity of the level. Only a pedestrian has a group (byte 28 of its slot). lock is the text of
  entity-tools.js about what the editor can do with it, or null. hiddenReason tells why the game does not draw the
  entity (parsers/game-drawing.js), or is null.
*/
export const formatEntityInfo = ({ kind, index, tileI, tileJ, tileK, currentFrame, subtype, group }, lock = null, hiddenReason = null) =>
  [
    `${capitalize(kind)} slot ${index}`,
    `tileI ${tileI}, tileJ ${tileJ}, tileK ${tileK}`,
    `frame ${currentFrame}`,
    `subtype ${describeSubtype(kind, subtype)}`,
    ...(group === undefined ? [] : [`group ${describeGroup(group)}`]),
    ...(lock === null ? [] : [lock]),
    ...(hiddenReason === null ? [] : [hiddenReason]),
  ].join(SEPARATOR);

/*
  The text for the marker of a step of a script (see level-overlay.js). A step with a position can move.
*/
export const formatStepInfo = ({ owner, order, step }) =>
  [
    `Script of ${owner.kind} ${owner.index}, step ${order + 1}`,
    `entry ${step.index}`,
    `type ${step.type}, ${stepTypeName(step)}`,
    `x ${step.x}, z ${step.z}, level ${step.level}`,
    hasPosition(step) ? "drag to move it" : "cannot move",
  ].join(SEPARATOR);

const MARKER_INFO = "Marker of the open panel | drag to move it";

const HIT_FORMATTERS = Object.freeze({
  [HIT_MARKER]: () => MARKER_INFO,
  [HIT_ENTITY]: (hit, tileTypes, lock, hiddenReason) => formatEntityInfo(hit.entity, lock, hiddenReason),
  [HIT_STEP]: (hit) => formatStepInfo(hit.marker),
});

/*
  hit is a result of the pick of a tool. tileTypes is the parsed COL01.DAT, or null when the file is missing.
  lock is the text about what the editor can do with a hit entity, or null. hiddenReason tells why the game does
  not draw a hit entity, or is null.
*/
export const formatHoverInfo = (hit, tileTypes, lock = null, hiddenReason = null) => {
  if (hit === null) {
    return NOTHING;
  }

  return HIT_FORMATTERS[hit.kind]?.(hit, tileTypes, lock, hiddenReason) ?? formatTile(hit.tile, tileTypes);
};

export const formatTileLabel = (tileNumber, tileTypes) =>
  [`Tile ${tileNumber}`, ...tileTypePart(tileNumber, tileTypes)].join(SEPARATOR);
