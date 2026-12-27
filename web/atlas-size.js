/*
  Raises an error when the atlas { width, height } is larger than the texture limit of the graphics card. Without this
  check the upload fails with a console warning only, and each quad is a black rectangle.
*/
export const assertAtlasFits = ({ width, height }, maxTextureSize) => {
  if (Math.max(width, height) <= maxTextureSize) {
    return;
  }

  throw new Error(
    `This level is too large for the device: it needs a texture of ${width} x ${height} pixels, and the limit is ${maxTextureSize}.`
  );
};
