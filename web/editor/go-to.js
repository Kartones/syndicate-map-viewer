import { ENTITY_ARRAYS } from "../../parsers/game-layout.js";

const KINDS = ENTITY_ARRAYS.map(({ kind }) => kind).join("|");
const COLUMN_PATTERN = /^\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*(\d+))?\s*$/;
const ENTITY_PATTERN = new RegExp(`^\\s*(${KINDS})\\s+(\\d+)\\s*$`, "i");

const parseColumn = (text) => {
  const match = COLUMN_PATTERN.exec(text);

  if (match === null) {
    return null;
  }

  const [x, z] = [match[1], match[2]].map(Number);

  return { column: { x, z, level: match[3] === undefined ? null : Number(match[3]) } };
};

const parseEntity = (text) => {
  const match = ENTITY_PATTERN.exec(text);

  return match === null ? null : { ref: { kind: match[1].toLowerCase(), index: Number(match[2]) } };
};

/*
  The place that the text of the Go to field names: { column: { x, z, level } } for "x,z" or "x,z,level", where
  level is null when the text has none, { ref: { kind, index } } for an entity such as "pedestrian 8", or null
*/
export const parseGoTo = (text) => parseColumn(text) ?? parseEntity(text);
