import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, SRGBColorSpace } from "three";

import { OVERLAY_ITEM_SIZE, OVERLAY_Z } from "./overlay-geometry.js";

const OVERLAY_RENDER_ORDER = 3;

// The overlay is drawn after the map and over it, with no depth test
const createMaterial = () =>
  new MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide });

/*
  The built-in materials of three.js take a vertex colour as a linear value and write it to the screen as sRGB, which
  makes it lighter. The overlay colours are the colours for the screen, so they become linear values here.
*/
const toLinearColors = (colors) => {
  const linear = new Float32Array(colors.length);
  const color = new Color();

  for (let index = 0; index < colors.length; index += OVERLAY_ITEM_SIZE) {
    color.setRGB(colors[index], colors[index + 1], colors[index + 2], SRGBColorSpace).toArray(linear, index);
  }

  return linear;
};

const toGeometry = ({ positions, colors }) => {
  const geometry = new BufferGeometry();

  geometry.setAttribute("position", new BufferAttribute(positions, OVERLAY_ITEM_SIZE));
  geometry.setAttribute("color", new BufferAttribute(toLinearColors(colors), OVERLAY_ITEM_SIZE));

  return geometry;
};

/*
  The triangles of web/overlay-geometry.js as one three.js object: the lines and the markers, in paint order
*/
export const createOverlayLayer = () => {
  const fills = new Mesh(new BufferGeometry(), createMaterial());

  fills.frustumCulled = false;
  fills.visible = false;
  fills.renderOrder = OVERLAY_RENDER_ORDER;

  const setGeometry = (geometry) => {
    fills.geometry.dispose();
    fills.geometry = toGeometry(geometry.fills);
    fills.visible = geometry.fills.count > 0;
  };

  return { objects: [fills], setGeometry, getMaxDepth: () => OVERLAY_Z };
};
