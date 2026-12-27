/*
  A fast drag gives few pointer positions. Returns the points of the segment after `from`, with `to` as the last one,
  not farther apart than spacing, so that a drag tool does not skip the tiles between two positions.
*/
export const strokePoints = (from, to, spacing) => {
  const deltaX = to.x - from.x;
  const deltaY = to.y - from.y;
  const steps = Math.max(1, Math.ceil(Math.hypot(deltaX, deltaY) / spacing));

  return Array.from({ length: steps }, (_, index) => ({
    x: from.x + (deltaX * (index + 1)) / steps,
    y: from.y + (deltaY * (index + 1)) / steps,
  }));
};
