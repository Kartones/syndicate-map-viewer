import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import { dataOf, patchChildren } from "./patch-nodes.js";

/*
  The part of the DOM that the patch uses. log names each child that enters or leaves the page: a control that is
  not in the log keeps the focus and the press of the pointer.
*/
const createFakeDocument = (log) => {
  const createNode = (fields) => {
    const node = {
      childNodes: [],
      parent: null,
      ownerDocument: fakeDocument,
      ...fields,
      insertBefore(child, next) {
        log.push(`insert ${child.id ?? child.nodeValue ?? child.tag}`);
        child.parent?.childNodes.splice(child.parent.childNodes.indexOf(child), 1);
        node.childNodes.splice(next === null ? node.childNodes.length : node.childNodes.indexOf(next), 0, child);
        child.parent = node;
      },
      remove() {
        log.push(`remove ${node.id ?? node.nodeValue ?? node.tag}`);
        node.parent.childNodes.splice(node.parent.childNodes.indexOf(node), 1);
        node.parent = null;
      },
    };

    return node;
  };
  const fakeDocument = {
    createElement: (tag) => createNode({ tag }),
    createTextNode: (text) => createNode({ nodeValue: text }),
  };

  return fakeDocument;
};

const input = (id, value, fields = {}) => ({ key: id, tag: "input", props: { id, value }, children: [], data: { id }, ...fields });
const button = (id, text) => ({ key: id, tag: "button", props: { id }, children: [text], data: { id, text } });

describe("patchChildren", () => {
  let log;
  let root;

  beforeEach(() => {
    log = [];
    root = createFakeDocument(log).createElement("div");
  });

  it("creates the nodes with their properties, their text and their data", () => {
    patchChildren(root, [input("health", 5), button("turn", "S")]);

    assert.deepEqual(root.childNodes.map(({ tag, id }) => [tag, id]), [["input", "health"], ["button", "turn"]]);
    assert.equal(root.childNodes[0].value, 5);
    assert.equal(root.childNodes[1].childNodes[0].nodeValue, "S");
    assert.deepEqual(dataOf(root.childNodes[1]), { id: "turn", text: "S" });
    assert.equal(dataOf(root), undefined);
  });

  it("keeps the element of each key on the page, and changes only what is different", () => {
    patchChildren(root, [input("health", 5), button("turn", "S")]);
    const before = [...root.childNodes];
    log.length = 0;
    patchChildren(root, [input("health", 7), button("turn", "N")]);

    assert.deepEqual(root.childNodes.map((child, position) => child === before[position]), [true, true]);
    assert.equal(root.childNodes[0].value, 7);
    assert.equal(root.childNodes[1].childNodes[0].nodeValue, "N");
    assert.deepEqual(dataOf(root.childNodes[1]), { id: "turn", text: "N" });
    assert.deepEqual(log, []);
  });

  it("keeps a text that the user types in a field while other data changes", () => {
    patchChildren(root, [input("health", 5), button("turn", "S")]);
    root.childNodes[0].value = "12";
    patchChildren(root, [input("health", 5), button("turn", "N")]);

    assert.equal(root.childNodes[0].value, "12");
  });

  it("adds and removes nodes without a move of the nodes that stay", () => {
    patchChildren(root, [button("a", "A"), button("b", "B"), button("c", "C")]);
    log.length = 0;
    patchChildren(root, [button("new", "New"), button("b", "B"), button("c", "C")]);

    assert.deepEqual(root.childNodes.map(({ id }) => id), ["new", "b", "c"]);
    assert.deepEqual(log, ["insert New", "remove a", "insert new"]);
  });

  it("follows a new order of the keys", () => {
    patchChildren(root, [button("a", "A"), button("b", "B"), button("c", "C")]);
    const [a, b, c] = root.childNodes;
    patchChildren(root, [button("c", "C"), button("a", "A"), button("b", "B")]);

    assert.deepEqual(root.childNodes, [c, a, b]);
  });

  it("makes a new element when the tag of a key changes", () => {
    patchChildren(root, [input("x", 5)]);
    patchChildren(root, [{ ...input("x", 5), tag: "select" }]);

    assert.deepEqual(root.childNodes.map(({ tag }) => tag), ["select"]);
  });

  it("sets the value of a selector after its options, also when only the options change", () => {
    const select = (options) => input("menu", 2, { tag: "select", children: options.map((value) => ({ key: `option-${value}`, tag: "option", props: { value }, children: [], data: null })) });

    patchChildren(root, [select([1, 2])]);
    root.childNodes[0].value = 1;
    patchChildren(root, [select([0, 1, 2])]);

    assert.equal(root.childNodes[0].value, 2);
  });
});
