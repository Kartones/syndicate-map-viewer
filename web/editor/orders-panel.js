import {
  ORDER_MENU,
  checkCreateList,
  checkDeleteList,
  checkMoveOrder,
  checkRemoveOrder,
  checkSetOrderValue,
  countFreeRecords,
  describeOrder,
  listTaskLists,
  orderField,
  orderTarget,
  orderWarnings,
  readDefaultOrder,
} from "../../parsers/game-tasks.js";
import { ENTITY_UNITS_PER_LEVEL, ENTITY_UNITS_PER_TILE } from "../constants.js";
import {
  ORDER_KIND_HINT,
  ORDER_TILE_HINT,
  listCreateHint,
  listDeleteHint,
  listPlayerHint,
  orderAddHint,
  orderDownHint,
  orderEntityHint,
  orderRemoveHint,
  orderUpHint,
  orderValueHint,
} from "../hints/orders.js";

/*
  What the Orders panel shows for the task records of the level (parsers/game-tasks.js), as plain data, and the
  markers of the walk orders on the map. The edit types are in orders-edits.js.
*/
const ANY_PLAYER = 255;
const FIRST_PLAYER = 1;
const TASK_RECORDS = 127;
const STEP_UP = -1;
const STEP_DOWN = 1;
const NO_VALUE = "";
const ORDER_COLOR = Object.freeze([0.35, 1, 0.45]);

const TITLE_DEFAULT = "Default order (record 0)";
const NOTE_DEFAULT = "From the game code, an agent that finds no list runs this order.";
const NOTE_NO_LIST = "This level has no list. Each computer agent runs the default order.";
const NOTE_NEW_LIST = "A new list is for each computer player (255). Set its player in the list.";
const WARNING_NOT_SOUND = "The links of this list break the rules, so the editor does not change it.";
const POSITION_FIELD = "position";
const ENTITY_FIELD = "entity";

const control = (id, kind, label, hint, edit, rest = {}) => ({
  id,
  kind,
  label,
  hint,
  reason: null,
  value: null,
  min: null,
  max: null,
  options: [],
  edit,
  valueName: null,
  picks: false,
  ...rest,
});

const button = (id, label, hint, reason, edit) => control(id, "button", label, hint(reason), edit, { reason });

const menu = (id, label, hint, reason, edit) =>
  control(id, "select", label, hint, edit, {
    reason,
    value: NO_VALUE,
    valueName: "id",
    options: [{ value: NO_VALUE, text: label }, ...ORDER_MENU.map(({ id: value, text }) => ({ value, text }))],
  });

const describeTileText = ({ tileI, tileJ, tileK }) =>
  [Math.floor(tileI / ENTITY_UNITS_PER_TILE), Math.floor(tileJ / ENTITY_UNITS_PER_TILE), Math.floor(tileK / ENTITY_UNITS_PER_LEVEL)].join(", ");

const describeFieldControl = (level, { index }, field, { selection }) => {
  if (field.name === POSITION_FIELD) {
    return control(`order-${index}-tile`, "text", field.label, ORDER_TILE_HINT, { type: "order-tile", index }, { value: describeTileText(field.value), valueName: "text" });
  }

  if (field.name === ENTITY_FIELD) {
    return button(`order-${index}-target`, "Set to selected", orderEntityHint, checkSetOrderValue(level, index, selection), { type: "order-entity", index });
  }

  return control(`order-${index}-value`, "number", field.label, orderValueHint(field.name), { type: "order-value", index }, {
    value: field.value,
    min: field.min,
    max: field.max,
    valueName: "value",
  });
};

const listFieldControls = (level, record, context) => {
  const field = orderField(record);

  return field === null ? [] : [describeFieldControl(level, record, field, context)];
};

const moveButton = (level, index, direction, label, hint) =>
  button(`order-${index}-${label.toLowerCase()}`, label, hint, checkMoveOrder(level, index, direction), { type: "order-move", index, direction });

const listPlaceControls = (level, { index }) => [
  moveButton(level, index, STEP_UP, "Up", orderUpHint),
  moveButton(level, index, STEP_DOWN, "Down", orderDownHint),
  button(`order-${index}-remove`, "Remove", orderRemoveHint, checkRemoveOrder(level, index), { type: "order-remove", index }),
];

const describeItem = (level, record, text, controls) => ({
  text,
  mark: null,
  target: orderTarget(level, record),
  notes: [],
  warnings: orderWarnings(level, record),
  controls,
});

const describeDefault = (level, context) => {
  const record = readDefaultOrder(level);
  const kindMenu = menu("order-0-kind", "Change to...", ORDER_KIND_HINT, null, { type: "order-kind", index: record.index });

  return {
    title: TITLE_DEFAULT,
    notes: [NOTE_DEFAULT],
    warnings: [],
    items: [describeItem(level, record, describeOrder(level, record), [...listFieldControls(level, record, context), kindMenu])],
    controls: [],
  };
};

const describeListTitle = ({ first, player }) =>
  `${player === ANY_PLAYER ? `Each computer player (${ANY_PLAYER})` : `Player ${player}`}, list at record ${first}`;

const describeListItem = (level, record, order, isSound, context) =>
  describeItem(
    level,
    record,
    `${order + 1}. ${describeOrder(level, record)} (record ${record.index})`,
    isSound ? [...listFieldControls(level, record, context), ...listPlaceControls(level, record)] : []
  );

const listListControls = (level, { first, player }) => {
  const reason = checkDeleteList(level, first);

  return [
    control(`order-list-${first}-player`, "number", "Player", listPlayerHint(reason), { type: "order-list-player", first }, {
      reason,
      value: player,
      min: FIRST_PLAYER,
      max: ANY_PLAYER,
      valueName: "player",
    }),
    menu(`order-list-${first}-add`, "Add an order...", orderAddHint(reason), reason, { type: "order-add", first }),
    button(`order-list-${first}-delete`, "Delete list", listDeleteHint, reason, { type: "order-list-delete", first }),
  ];
};

const describeList = (level, list, context) => ({
  title: describeListTitle(list),
  notes: [],
  warnings: list.isSound ? [] : [WARNING_NOT_SOUND],
  items: list.records.map((record, order) => describeListItem(level, record, order, list.isSound, context)),
  controls: listListControls(level, list),
});

// An order with no target: its check gives the reason that does not depend on the order, which is no free record
const PROBE_ORDER = "wait";

const describeNewList = (level) => {
  const reason = checkCreateList(level, ANY_PLAYER, PROBE_ORDER);

  return {
    title: "New list",
    notes: [NOTE_NEW_LIST],
    warnings: [],
    items: [],
    controls: [menu("order-new-list", "Create a list with...", listCreateHint(reason), reason, { type: "order-list-create" })],
  };
};

/*
  The Orders panel: { notes, warnings, sections } in the shape that the page draws. The first section is the
  default order, record 0. Each list of orders has one section, with one line for each order in plain words, the
  fields of its number and the buttons that move and remove it. The last section creates a list.
  context is { selection }: the selected entity, which an order with a target can take.
*/
export const describeOrdersPanel = (level, context) => {
  const lists = listTaskLists(level);

  return {
    notes: [`Free records: ${countFreeRecords(level)} of ${TASK_RECORDS}.`, ...(lists.length === 0 ? [NOTE_NO_LIST] : [])],
    warnings: [],
    sections: [describeDefault(level, context), ...lists.map((list) => describeList(level, list, context)), describeNewList(level)],
  };
};

const listWalkOrders = (records) =>
  records
    .map((record) => ({ record, field: orderField(record) }))
    .filter(({ field }) => field?.name === POSITION_FIELD)
    .map(({ record, field }) => ({ index: record.index, position: field.value }));

const describeListOverlay = ({ records, isSound }) => {
  const walks = listWalkOrders(records);

  return {
    lines: walks.slice(1).map(({ position }, order) => ({ from: walks[order].position, to: position, color: ORDER_COLOR, isOnTop: false })),
    markers: walks.map(({ index, position }) => ({
      position,
      color: ORDER_COLOR,
      isOnTop: false,
      ...(isSound ? { edit: { type: "order-position", index } } : {}),
    })),
  };
};

/*
  The overlay of the orders: { lines, markers, rings }. Each walk order has a green marker at its position, which
  a drag moves, and a line joins the walk orders of one list in their order.
*/
export const describeOrdersOverlay = (level) => {
  const parts = [{ records: [readDefaultOrder(level)], isSound: true }, ...listTaskLists(level)].map(describeListOverlay);

  return { lines: parts.flatMap(({ lines }) => lines), markers: parts.flatMap(({ markers }) => markers), rings: [] };
};
