/*
  Writes nodes that are plain data to the page. It changes the page in place: the element of a key stays on the page
  while the key does, so a control keeps the focus and the press of the pointer when the data around it changes.
    node     { key, tag, props, children, data }, or a text
    key      names the node among the children of its parent
    props    the properties of the element, for example { id, title, disabled }
    data     what an event handler reads with dataOf(element)
*/
const VALUE_PROP = "value";
const SELECT_TAG = "select";

const nodesByElement = new WeakMap();

export const dataOf = (element) => nodesByElement.get(element)?.data;

const toNode = (node, position) => (typeof node === "string" ? { key: `text-${position}`, text: node } : node);

const isText = (node) => node.text !== undefined;

const keyOf = (element) => nodesByElement.get(element)?.key;

const createElement = (document, node) => (isText(node) ? document.createTextNode(node.text) : document.createElement(node.tag));

// The browser can select a different option when the options change, so a selector gets its value each time
const isChanged = (node, oldNode, name) => node.props[name] !== oldNode?.props[name] || (node.tag === SELECT_TAG && name === VALUE_PROP);

const writeProps = (element, node, oldNode) =>
  Object.keys(node.props)
    .filter((name) => isChanged(node, oldNode, name))
    .forEach((name) => { element[name] = node.props[name]; });

const writeText = (element, { text }, oldNode) => {
  if (oldNode !== undefined && oldNode.text !== text) {
    element.nodeValue = text;
  }
};

const canReuse = (element, node) => element !== undefined && nodesByElement.get(element).tag === node.tag;

const patchElement = (document, oldElement, node) => {
  const element = canReuse(oldElement, node) ? oldElement : createElement(document, node);
  const oldNode = nodesByElement.get(element);

  nodesByElement.set(element, node);

  if (isText(node)) {
    writeText(element, node, oldNode);

    return element;
  }

  // The value of a selector needs its options first
  patchChildren(element, node.children);
  writeProps(element, node, oldNode);

  return element;
};

// Only an element that is not in its place moves, because a move takes the focus away
const placeChild = (parent, element, position) => {
  if (parent.childNodes[position] !== element) {
    parent.insertBefore(element, parent.childNodes[position] ?? null);
  }
};

/*
  Makes the children of parent follow the nodes. Only this function writes the children of parent.
*/
export function patchChildren(parent, children) {
  const nodes = children.map(toNode);
  const elementsByKey = new Map([...parent.childNodes].map((element) => [keyOf(element), element]));
  const elements = nodes.map((node) => patchElement(parent.ownerDocument, elementsByKey.get(node.key), node));

  [...parent.childNodes].filter((element) => !elements.includes(element)).forEach((element) => element.remove());
  elements.forEach((element, position) => placeChild(parent, element, position));
}
