import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createControl, createItem, createSection } from "./panel-control.js";
import { listPanelNodes } from "./panel-nodes.js";

const numberOf = (fields) => createControl({ id: "wait-value", kind: "number", label: "Count", hint: "Set the count.", value: 5, min: 1, max: 9, edit: { type: "x" }, valueName: "value", ...fields });
const removeButton = createControl({ id: "wait-remove", kind: "button", label: "Remove", hint: "Remove it.", edit: { type: "y" } });
const panelOf = (item, warnings = []) => ({ notes: ["A note."], warnings, sections: [createSection({ title: "Setup", items: [createItem(item)] })] });

const listAll = (nodes) => nodes.flatMap((node) => (typeof node === "string" ? [] : [node, ...listAll(node.children)]));
const findNode = (panel, id) => listAll(listPanelNodes(panel)).find(({ props }) => props.id === id);
const pathTo = (nodes, id) => {
  for (const node of nodes.filter((candidate) => typeof candidate !== "string")) {
    const rest = node.props.id === id ? [] : pathTo(node.children, id);

    if (rest !== null) {
      return [node.key, ...rest];
    }
  }

  return null;
};

describe("listPanelNodes", () => {
  it("is empty for no panel", () => {
    assert.deepEqual(listPanelNodes(null), []);
  });

  it("gives a number field with its label, its limits, its hint and its control", () => {
    const control = numberOf();
    const panel = panelOf({ text: "Wait", controls: [control] });
    const field = findNode(panel, "wait-value");
    const label = listAll(listPanelNodes(panel)).find(({ tag }) => tag === "label");

    assert.deepEqual(field.props, { id: "wait-value", title: "Set the count.", disabled: false, type: "number", min: 1, max: 9, value: 5 });
    assert.equal(field.data.control, control);
    assert.equal(label.children[0], "Count ");
    assert.equal(label.children[1], label.children.find((child) => child.tag === "input"));
  });

  it("disables a control with a reason", () => {
    assert.equal(findNode(panelOf({ text: "Wait", controls: [numberOf({ reason: "no" })] }), "wait-value").props.disabled, true);
  });

  it("gives a selector with its options, a checkbox and a text field", () => {
    const controls = [
      createControl({ id: "s", kind: "select", label: "", hint: "h", options: [{ value: "", text: "Add..." }, { value: 3, text: "three" }] }),
      createControl({ id: "c", kind: "checkbox", label: "Bomb", hint: "h", value: true }),
      createControl({ id: "t", kind: "text", label: "Tile", hint: "h", value: "1, 2, 3" }),
    ];
    const [select, checkbox, text] = ["s", "c", "t"].map((id) => findNode(panelOf({ text: "x", controls }), id));

    assert.deepEqual([select.tag, select.props.value, select.children.map(({ props, children }) => [props.value, children])], ["select", "", [["", ["Add..."]], [3, ["three"]]]]);
    assert.deepEqual([checkbox.props.type, checkbox.props.checked], ["checkbox", true]);
    assert.deepEqual([text.props.type, text.props.value, text.props.size], ["text", "1, 2, 3", 12]);
  });

  it("gives a line with a target as a button that carries the target", () => {
    const target = { ref: { kind: "vehicle", index: 3 } };
    const button = listAll(listPanelNodes(panelOf({ text: "Vehicle 3", target }))).find(({ tag }) => tag === "button");

    assert.deepEqual([button.children, button.data], [["Vehicle 3"], { target }]);
    assert.equal(button.props.title, "Select the target of this objective and show it in the centre of the view.");
  });

  it("keeps the keys on the way to a control when the texts, the notes and the warnings change", () => {
    const before = panelOf({ text: "Wait 5", controls: [numberOf(), removeButton] });
    const after = panelOf({ text: "Wait 7", notes: ["New."], warnings: ["Bad."], controls: [numberOf({ value: 7 }), removeButton] }, ["Panel warning."]);

    assert.deepEqual(pathTo(listPanelNodes(after), "wait-remove"), pathTo(listPanelNodes(before), "wait-remove"));
    assert.equal(pathTo(listPanelNodes(before), "wait-remove").at(-1), "wait-remove");
  });

  it("keeps the keys on the way to a control when its item moves in the list", () => {
    const item = (id) => createItem({ text: id, controls: [createControl({ id, kind: "button", label: id, hint: "h" })] });
    const panel = (ids) => ({ notes: [], warnings: [], sections: [createSection({ items: ids.map(item) })] });

    assert.deepEqual(pathTo(listPanelNodes(panel(["b", "a"])), "a"), pathTo(listPanelNodes(panel(["a", "b"])), "a"));
  });
});
