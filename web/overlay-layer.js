import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
} from "three";

import { OVERLAY_ITEM_SIZE } from "./overlay-geometry.js";

const OVERLAY_RENDER_ORDER = 2;

// The overlay is drawn after the map and over it, with no depth test
const createMaterial = (Material, parameters = {}) =>
  new Material({ vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false, ...parameters });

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

const setPart = (object, part) => {
  object.geometry.dispose();
  object.geometry = toGeometry(part);
  object.visible = part.count > 0;
};

/*
  The lines and the filled markers of web/overlay-geometry.js, as two three.js objects.
  A line is one pixel wide at each zoom.
*/
export const createOverlayLayer = () => {
  const lines = new LineSegments(new BufferGeometry(), createMaterial(LineBasicMaterial));
  const fills = new Mesh(new BufferGeometry(), createMaterial(MeshBasicMaterial, { side: DoubleSide }));
  const objects = [lines, fills];

  objects.forEach((object) => {
    object.frustumCulled = false;
    object.visible = false;
    object.renderOrder = OVERLAY_RENDER_ORDER;
  });

  const setGeometry = (geometry) => {
    setPart(lines, geometry.lines);
    setPart(fills, geometry.fills);
  };

  return { objects, setGeometry };
};
