import { ENTITY_ARRAYS } from "../../parsers/game-layout.js";
import { parsePlaceText } from "./place-text.js";

const KINDS = ENTITY_ARRAYS.map(({ kind }) => kind).join("|");
const ENTITY_PATTERN = new RegExp(`^\\s*(${KINDS})\\s+(\\d+)\\s*$`, "i");

const parseColumn = (text) => {
  const column = parsePlaceText(text);

  return column === null ? null : { column };
};

const parseEntity = (text) => {
  const match = ENTITY_PATTERN.exec(text);

  return match === null ? null : { ref: { kind: match[1].toLowerCase(), index: Number(match[2]) } };
};

/*
  The place that the text of the Go to field names: { column: { x, z, level } } for "x,z" or "x,z,level" (see
  place-text.js), where level is null when the text has none, { ref: { kind, index } } for an entity such as "pedestrian 8", or null
*/
export const parseGoTo = (text) => parseColumn(text) ?? parseEntity(text);
