import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  createInitialView,
  fitZoom,
  formatZoom,
  gestureForPointer,
  panView,
  parseViewParams,
  screenToWorld,
  snapViewToPixels,
  stepZoom,
  zoomActionForKey,
  zoomAtPoint,
} from "./view-state.js";

const VIEWPORT = { width: 800, height: 600 };

describe("parseViewParams", () => {
  it("reads map, palette, zoom and position from the query string", () => {
    const params = parseViewParams("?game=GAME01.DAT&map=MAP02.DAT&palette=HPAL03.DAT&zoom=2&x=100.5&y=-250");

    assert.deepEqual(params, { game: "GAME01.DAT", map: "MAP02.DAT", palette: "HPAL03.DAT", zoom: 2, x: 100.5, y: -250, tool: null });
  });

  it("reads the tool to select", () => {
    assert.equal(parseViewParams("?map=MAP02.DAT&tool=fill").tool, "fill");
  });

  it("returns null for missing parameters", () => {
    assert.deepEqual(parseViewParams(""), { game: null, map: null, palette: null, zoom: null, x: null, y: null, tool: null });
  });

  it("ignores non numeric positions and zoom values that are not a crisp zoom level", () => {
    const params = parseViewParams("?zoom=3&x=abc&y=");

    assert.deepEqual([params.zoom, params.x, params.y], [null, null, null]);
  });
});

describe("fitZoom", () => {
  it("picks the largest zoom level at which the whole bounds fit", () => {
    const bounds = { minX: 0, maxX: 390, minY: -290, maxY: 0 };

    assert.equal(fitZoom(bounds, VIEWPORT), 2);
  });

  it("accepts bounds that fit exactly", () => {
    const bounds = { minX: 100, maxX: 500, minY: -300, maxY: 0 };

    assert.equal(fitZoom(bounds, VIEWPORT), 2);
  });

  it("is limited by the tighter axis", () => {
    const bounds = { minX: 0, maxX: 100, minY: -700, maxY: 0 };

    assert.equal(fitZoom(bounds, VIEWPORT), 0.5);
  });

  it("falls back to the smallest zoom level when the bounds never fit", () => {
    const bounds = { minX: 0, maxX: 100000, minY: -100000, maxY: 0 };

    assert.equal(fitZoom(bounds, VIEWPORT), 0.125);
  });

  it("fits a full 128x128 map of 12 levels in a 1600 px wide window", () => {
    const bounds = { minX: 32, maxX: 32 + 255 * 32 + 64, minY: -(254 * 16 + 48), maxY: 11 * 16 };

    assert.equal(fitZoom(bounds, { width: 1600, height: 1000 }), 0.125);
  });
});

describe("stepZoom", () => {
  it("stays inside the zoom range", () => {
    assert.equal(stepZoom(8, 1), 8);
    assert.equal(stepZoom(0.125, -1), 0.125);
  });

  it("walks through every step in both directions", () => {
    const steps = [0.125, 0.25, 0.5, 1, 2, 4, 8];
    const walkUp = steps.slice(0, -1).map((zoom) => stepZoom(zoom, 1));
    const walkDown = steps.slice(1).map((zoom) => stepZoom(zoom, -1));

    assert.deepEqual(walkUp, steps.slice(1));
    assert.deepEqual(walkDown, steps.slice(0, -1));
  });
});

describe("formatZoom", () => {
  it("shows the zoom as a percentage", () => {
    assert.deepEqual([0.125, 0.5, 1, 8].map(formatZoom), ["12.5%", "50%", "100%", "800%"]);
  });
});

describe("zoomActionForKey", () => {
  it("gives an action for the zoom keys only", () => {
    const keys = ["+", "=", "-", "0", "a", "_", "constructor", "toString", "__proto__"];

    assert.deepEqual(keys.map(zoomActionForKey), ["in", "in", "out", "fit", null, null, null, null, null]);
  });
});

describe("createInitialView", () => {
  const bounds = { minX: 100, maxX: 300, minY: -500, maxY: -100 };
  const noParams = { zoom: null, x: null, y: null };

  it("centres on the bounds at the fitting zoom by default", () => {
    assert.deepEqual(createInitialView(noParams, bounds, VIEWPORT), { x: 200, y: -300, zoom: 1 });
  });

  it("lets query parameters override each value, including zero", () => {
    const view = createInitialView({ zoom: 4, x: 0, y: null }, bounds, VIEWPORT);

    assert.deepEqual(view, { x: 0, y: -300, zoom: 4 });
  });

  it("uses the centre of the bounds for a position that is farther from the bounds than their own size", () => {
    const positionOf = (x, y) => {
      const view = createInitialView({ zoom: 1, x, y }, bounds, VIEWPORT);

      return [view.x, view.y];
    };

    assert.deepEqual(positionOf(1e300, -1e300), [200, -300]);
    assert.deepEqual(positionOf(-101, 301), [200, -300]);
    assert.deepEqual(positionOf(-100, 300), [-100, 300]);
    assert.deepEqual(positionOf(501, -900), [200, -900]);
  });
});

describe("panView", () => {
  it("moves the world with the pointer, scaled by zoom, with y pointing up", () => {
    const view = panView({ x: 100, y: -100, zoom: 2 }, 10, 6);

    assert.deepEqual(view, { x: 95, y: -97, zoom: 2 });
  });
});

describe("zoomAtPoint", () => {
  const worldAt = (view, pointer) => ({
    x: view.x + (pointer.x - VIEWPORT.width / 2) / view.zoom,
    y: view.y - (pointer.y - VIEWPORT.height / 2) / view.zoom,
  });

  it("keeps the world point under an off centre pointer fixed", () => {
    // world point under the pointer: (1000 + 250, -700 + 180) = (1250, -520), before and after
    const zoomed = zoomAtPoint({ x: 1000, y: -700, zoom: 1 }, 4, { x: 650, y: 120 }, VIEWPORT);

    assert.deepEqual(zoomed, { x: 1187.5, y: -565, zoom: 4 });
  });

  it("keeps the world point fixed over a round trip through several steps", () => {
    const start = { x: 333, y: -777, zoom: 0.125 };
    const pointer = { x: 37, y: 590 };

    const zoomedIn = [0.25, 0.5, 1, 2].reduce((view, zoom) => zoomAtPoint(view, zoom, pointer, VIEWPORT), start);
    const roundTrip = [1, 0.5, 0.25, 0.125].reduce((view, zoom) => zoomAtPoint(view, zoom, pointer, VIEWPORT), zoomedIn);

    assert.deepEqual(worldAt(zoomedIn, pointer), worldAt(start, pointer));
    assert.deepEqual(roundTrip, start);
  });

  it("does not move the centre when the pointer is at the centre", () => {
    const view = { x: 10, y: -20, zoom: 2 };

    assert.deepEqual(zoomAtPoint(view, 0.5, { x: 400, y: 300 }, VIEWPORT), { x: 10, y: -20, zoom: 0.5 });
  });
});

describe("snapViewToPixels", () => {
  const lowEdge = (center, bufferSize, scale) => center - bufferSize / (2 * scale);

  it("aligns world pixel edges with buffer pixel edges when magnifying", () => {
    const snapped = snapViewToPixels({ x: 10.3, y: -20.6, zoom: 2 }, { width: 801, height: 600 }, 2);

    assert.equal(lowEdge(snapped.x, 801, 2), -190);
    assert.equal(lowEdge(snapped.y, 600, 2), -170.5);
    assert.equal(snapped.zoom, 2);
  });

  it("samples source pixel centres when minifying", () => {
    const scale = 0.25;
    const snapped = snapViewToPixels({ x: 10.3, y: -20.6, zoom: scale }, { width: 801, height: 600 }, scale);
    const firstSampleX = lowEdge(snapped.x, 801, scale) + 0.5 / scale;
    const firstSampleY = lowEdge(snapped.y, 600, scale) + 0.5 / scale;

    assert.equal(firstSampleX, -1589.5);
    assert.equal(firstSampleY, -1218.5);
  });

  it("moves the view by less than one buffer pixel", () => {
    const view = { x: 10.3, y: -20.6, zoom: 1 };

    const snapped = snapViewToPixels(view, { width: 801, height: 601 }, 1);

    assert.ok(Math.abs(snapped.x - view.x) <= 0.5);
    assert.ok(Math.abs(snapped.y - view.y) <= 0.5);
  });

  it("is idempotent", () => {
    const buffer = { width: 801, height: 601 };
    const snapped = snapViewToPixels({ x: 10.3, y: -20.6, zoom: 4 }, buffer, 4);

    assert.deepEqual(snapViewToPixels(snapped, buffer, 4), snapped);
  });
});

describe("screenToWorld", () => {
  it("gives the centre of the view for the centre of the viewport", () => {
    assert.deepEqual(screenToWorld({ x: 1000, y: -500, zoom: 2 }, { x: 400, y: 300 }, VIEWPORT), { x: 1000, y: -500 });
  });

  it("divides the distance to the centre by the zoom, with the world y pointing up", () => {
    assert.deepEqual(screenToWorld({ x: 1000, y: -500, zoom: 2 }, { x: 500, y: 320 }, VIEWPORT), { x: 1050, y: -510 });
    assert.deepEqual(screenToWorld({ x: 0, y: 0, zoom: 0.5 }, { x: 0, y: 0 }, VIEWPORT), { x: -800, y: 600 });
  });
});

describe("gestureForPointer", () => {
  const press = (button, isSpaceDown, isEditToolActive) => gestureForPointer({ button, isSpaceDown, isEditToolActive });

  it("pans with the main button when no edit tool is active", () => {
    assert.equal(press(0, false, false), "pan");
  });

  it("edits with the main button when an edit tool is active", () => {
    assert.equal(press(0, false, true), "edit");
  });

  it("pans with the space key down or with the middle or right button, also when an edit tool is active", () => {
    assert.equal(press(0, true, true), "pan");
    assert.equal(press(1, false, true), "pan");
    assert.equal(press(2, false, true), "pan");
  });

  it("ignores the other buttons", () => {
    assert.equal(press(3, false, false), null);
    assert.equal(press(4, false, true), null);
  });
});
