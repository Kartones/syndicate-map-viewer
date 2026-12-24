import { tileTypeName } from "../../parsers/col-parser.js";
import { HIT_ENTITY } from "./picking.js";

const SEPARATOR = " | ";
const NOTHING = "";

const capitalize = (text) => text[0].toUpperCase() + text.slice(1);

const tileTypePart = (tileNumber, tileTypes) => (tileTypes === null ? [] : [tileTypeName(tileTypes[tileNumber])]);

const formatTile = ({ x, y, z, tileNumber }, tileTypes) =>
  [`Tile x ${x}, z ${z}, level ${y}`, `tile ${tileNumber}`, ...tileTypePart(tileNumber, tileTypes)].join(SEPARATOR);

/*
  The text for an entity of the level. Only a pedestrian has a group (byte 28 of its slot). lock is the text of entity-tools.js about what the editor can do with it, or null.
*/
export const formatEntityInfo = ({ kind, index, tileI, tileJ, tileK, currentFrame, subtype, group }, lock = null) =>
  [
    `${capitalize(kind)} slot ${index}`,
    `tileI ${tileI}, tileJ ${tileJ}, tileK ${tileK}`,
    `frame ${currentFrame}`,
    `subtype ${subtype}`,
    ...(group === undefined ? [] : [`group ${group}`]),
    ...(lock === null ? [] : [lock]),
  ].join(SEPARATOR);

/*
  hit is a result of pickAt. tileTypes is the parsed COL01.DAT, or null when the file is missing.
  lock is the text about what the editor can do with a hit entity, or null.
*/
export const formatHoverInfo = (hit, tileTypes, lock = null) => {
  if (hit === null) {
    return NOTHING;
  }

  return hit.kind === HIT_ENTITY ? formatEntityInfo(hit.entity, lock) : formatTile(hit.tile, tileTypes);
};

export const formatTileLabel = (tileNumber, tileTypes) =>
  [`Tile ${tileNumber}`, ...tileTypePart(tileNumber, tileTypes)].join(SEPARATOR);
