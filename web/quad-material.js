import {
  DataTexture,
  NearestFilter,
  NoColorSpace,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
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

// Same as FRAGMENT_SHADER, with the colour mixed with a tint colour
const TINT_FRAGMENT_SHADER = `
  uniform sampler2D atlas;
  uniform vec2 atlasSize;
  uniform vec3 tintColor;
  uniform float tintStrength;

  varying vec2 vRectUv;
  varying vec4 vRect;

  void main() {
    vec2 texelInRect = clamp(vRectUv * vRect.zw, vec2(0.5), vRect.zw - 0.5);
    vec4 texel = texture2D(atlas, (vRect.xy + texelInRect) / atlasSize);

    if (texel.a < 0.5) {
      discard;
    }

    gl_FragColor = vec4(mix(texel.rgb, tintColor, tintStrength), 1.0);
  }
`;

const HIGHLIGHT_TINT = Object.freeze({ color: [1, 0.25, 0.85], strength: 0.55 });
const WALKABLE_TINT = Object.freeze({ color: [0.2, 1, 0.35], strength: 0.45 });
const ROAD_TINT = Object.freeze({ color: [1, 0.55, 0.1], strength: 0.5 });
const GHOST_TINT = Object.freeze({ color: [0.25, 0.75, 1], strength: 0.6 });

const createMaterial = ({ fragmentShader, testsDepth, writesDepth, uniforms = {} }) =>
  new ShaderMaterial({
    uniforms: {
      atlas: { value: null },
      atlasSize: { value: new Vector2(1, 1) },
      ...uniforms,
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader,
    depthTest: testsDepth,
    depthWrite: writesDepth,
    toneMapped: false,
  });

export const createQuadMaterial = () => createMaterial({ fragmentShader: FRAGMENT_SHADER, testsDepth: true, writesDepth: true });

const createTintMaterial = ({ color, strength }, testsDepth, writesDepth = false) =>
  createMaterial({
    fragmentShader: TINT_FRAGMENT_SHADER,
    testsDepth,
    writesDepth,
    uniforms: { tintColor: { value: new Vector3(...color) }, tintStrength: { value: strength } },
  });

/*
  Draws its quads tinted and over everything, with no depth test
*/
export const createHighlightMaterial = () => createTintMaterial(HIGHLIGHT_TINT, false);

/*
  Draws its quads tinted where they are the nearest thing: a quad of a tile has the depth of that tile, so the tint
  is on the pixels of the tile that no nearer tile and no entity hides. It must be drawn after the tiles and the entities.
*/
export const createWalkableMaterial = () => createTintMaterial(WALKABLE_TINT, true);

/*
  Like createWalkableMaterial, with the colour of the road tiles that only agents and vehicles use
*/
export const createRoadMaterial = () => createTintMaterial(ROAD_TINT, true);

/*
  Draws its quads like the entities, with the depth of each one, and tinted: for the entities that the game does not draw
*/
export const createGhostMaterial = () => createTintMaterial(GHOST_TINT, true, true);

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
