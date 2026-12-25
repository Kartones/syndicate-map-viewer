import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CANVAS_LABELS, listHintTexts } from "../hints.js";

const STYLES = readFileSync(join(import.meta.dirname, "..", "style.css"), "utf8");
const PAGE = readFileSync(join(import.meta.dirname, "..", "index.html"), "utf8");

const tagOf = (id) => PAGE.match(new RegExp(`<[^>]*\\bid="${id}"[^>]*>`))[0];

describe("the accessible names and roles of the page", () => {
  it("the panel tabs are a tab list, and only the Entity tab is selected at the start", () => {
    const tabs = ["entity", "weapons", "script", "objectives", "orders", "difficulty"].map((name) => tagOf(`${name}-tab`));

    assert.match(tagOf("panel-tabs"), /\brole="tablist"/);
    assert.deepEqual(tabs.map((tag) => /\brole="([^"]+)"/.exec(tag)?.[1]), ["tab", "tab", "tab", "tab", "tab", "tab"]);
    assert.deepEqual(tabs.map((tag) => /\baria-selected="([^"]+)"/.exec(tag)?.[1]), ["true", "false", "false", "false", "false", "false"]);
  });

  it("the Direction field has a label, and a screen reader reads a new notice", () => {
    assert.match(PAGE, /<label for="direction-value">Direction<\/label>/);
    assert.match(tagOf("edit-notice"), /\baria-live="polite"/);
  });
});

describe("the label of the map", () => {
  it("names the canvas of the map, and the wording rules of the hints read the text", () => {
    const label = CANVAS_LABELS.viewport;

    assert.equal(label, "Map view. Drag to move the view.");
    assert.match(tagOf("viewport"), /^<canvas\b/);
    assert.ok(listHintTexts({ eraseTile: 0, transparentTiles: [0] }).includes(label));
  });
});

describe("the contrast of the notices", () => {
  const MIN_CONTRAST = 4.5;
  const WHITE = 255;
  const LUMINANCE_WEIGHTS = [0.2126, 0.7152, 0.0722];

  const ruleOf = (selector) => STYLES.split("}").find((rule) => rule.trim().startsWith(`${selector} {`));

  // The relative luminance and the contrast of WCAG 2
  const toLinear = (part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
  const luminanceOf = (color) => color.reduce((sum, part, index) => sum + LUMINANCE_WEIGHTS[index] * toLinear(part / WHITE), 0);
  const contrastOf = (light, dark) => (luminanceOf(light) + 0.05) / (luminanceOf(dark) + 0.05);

  const readShortColor = (selector) => [.../\bcolor: #([0-9a-f]{3});/.exec(ruleOf(selector))[1]].map((digit) => parseInt(digit + digit, 16));

  it("is 4.5 to 1 or more over a white tile", () => {
    const opacity = Number(/background: rgba\(0, 0, 0, ([\d.]+)\)/.exec(ruleOf(".bar"))[1]);
    const barOverWhite = Array(3).fill(WHITE * (1 - opacity));
    const contrasts = ["#status", "#edit-notice"].map((selector) => contrastOf(readShortColor(selector), barOverWhite));

    assert.deepEqual(contrasts.filter((contrast) => contrast < MIN_CONTRAST), []);
  });
});
