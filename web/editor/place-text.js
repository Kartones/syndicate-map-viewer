const PLACE_PATTERN = /^\s*(\d+)\s*[\s,]\s*(\d+)(?:\s*[\s,]\s*(\d+))?\s*$/;

export const REASON_TILE_TEXT = "type a column, a row and a level, such as 71, 40, 2";

/*
  The place that the text of a field names: { x, z, level }, or null for a different text. The text has two or three
  whole numbers with a comma or a space between them. level is null when the text has only two numbers.
*/
export const parsePlaceText = (text) => {
  const match = PLACE_PATTERN.exec(String(text));

  if (match === null) {
    return null;
  }

  const [, x, z, level] = match;

  return { x: Number(x), z: Number(z), level: level === undefined ? null : Number(level) };
};
