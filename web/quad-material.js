import {
  DataTexture,
  NearestFilter,
  NoColorSpace,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
} from "three";

// instanceRect is the atlas rect (x, y, width, height) in texels. The quad has the size of the rect: 1 texel = 1 world unit.
const VERTEX_SHADER = `
  attribute vec3 instanceOffset;
  attribute vec4 instanceRect;

  varying vec2 vRectUv;
  varying vec4 vRect;

  void main() {
    vRectUv = uv;
    vRect = instanceRect;

    vec3 corner = vec3(position.xy * instanceRect.zw, 0.0) + instanceOffset;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(corner, 1.0);
  }
`;

// The position inside the rect is clamped to texel centres so that a sample never reads the neighbour rect of the atlas.
// The colour is written as is: no colour space conversion and no tone mapping chunks.
const FRAGMENT_SHADER = `
  uniform sampler2D atlas;
  uniform vec2 atlasSize;

  varying vec2 vRectUv;
  varying vec4 vRect;

  void main() {
    vec2 texelInRect = clamp(vRectUv * vRect.zw, vec2(0.5), vRect.zw - 0.5);
    vec4 texel = texture2D(atlas, (vRect.xy + texelInRect) / atlasSize);

    if (texel.a < 0.5) {
      discard;
    }

    gl_FragColor = vec4(texel.rgb, 1.0);
  }
`;

// Same as FRAGMENT_SHADER, with the colour mixed with a fixed highlight colour
const HIGHLIGHT_FRAGMENT_SHADER = `
  uniform sampler2D atlas;
  uniform vec2 atlasSize;

  varying vec2 vRectUv;
  varying vec4 vRect;

  const vec3 highlightColor = vec3(1.0, 0.25, 0.85);
  const float highlightStrength = 0.55;

  void main() {
    vec2 texelInRect = clamp(vRectUv * vRect.zw, vec2(0.5), vRect.zw - 0.5);
    vec4 texel = texture2D(atlas, (vRect.xy + texelInRect) / atlasSize);

    if (texel.a < 0.5) {
      discard;
    }

    gl_FragColor = vec4(mix(texel.rgb, highlightColor, highlightStrength), 1.0);
  }
`;

const createMaterial = (fragmentShader, usesDepth) =>
  new ShaderMaterial({
    uniforms: {
      atlas: { value: null },
      atlasSize: { value: new Vector2(1, 1) },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader,
    depthTest: usesDepth,
    depthWrite: usesDepth,
    toneMapped: false,
  });

export const createQuadMaterial = () => createMaterial(FRAGMENT_SHADER, true);

/*
  Draws its quads tinted and over everything, with no depth test
*/
export const createHighlightMaterial = () => createMaterial(HIGHLIGHT_FRAGMENT_SHADER, false);

/*
  The atlas has its first row at the top and the quad uv has v = 0 at the top, so the texture is not flipped.
*/
export const createAtlasTexture = (atlas) => {
  const texture = new DataTexture(atlas.data, atlas.width, atlas.height, RGBAFormat, UnsignedByteType);

  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.colorSpace = NoColorSpace;
  texture.needsUpdate = true;

  return texture;
};
