import { readPosition } from "../../parsers/game-edit.js";
import { entityOffset } from "../../parsers/game-links.js";
import {
  addOrder,
  checkAddOrder,
  checkCreateList,
  checkDeleteList,
  checkMoveOrder,
  checkRemoveOrder,
  checkSetListPlayer,
  checkSetOrderKind,
  checkSetOrderValue,
  createList,
  defaultWalkPosition,
  deleteList,
  moveOrder,
  orderField,
  parseTaskRecords,
  removeOrder,
  setListPlayer,
  setOrderKind,
  setOrderValue,
} from "../../parsers/game-tasks.js";
import { ENTITY_UNITS_PER_LEVEL, ENTITY_UNITS_PER_TILE } from "../constants.js";
import { REASON_TILE_TEXT, parsePlaceText } from "./place-text.js";
import { planChange } from "./plan-change.js";

/*
  The edits of the task records as planners for the state machine of the editor: each one returns { level, reason }.
  With a reason the level is the one that came in.
*/
export const EDIT_ORDER_VALUE = "order-value";
export const EDIT_ORDER_TILE = "order-tile";
export const EDIT_ORDER_POSITION = "order-position";
export const EDIT_ORDER_ENTITY = "order-entity";
export const EDIT_ORDER_KIND = "order-kind";
export const EDIT_ORDER_ADD = "order-add";
export const EDIT_ORDER_REMOVE = "order-remove";
export const EDIT_ORDER_MOVE = "order-move";
export const EDIT_LIST_PLAYER = "order-list-player";
export const EDIT_LIST_CREATE = "order-list-create";
export const EDIT_LIST_DELETE = "order-list-delete";

const ANY_PLAYER = 255;
const HALF_TILE = ENTITY_UNITS_PER_TILE / 2;
const GROUND_LEVEL = 0;

const isRecord = (level, index) => Number.isInteger(index) && parseTaskRecords(level)[index] !== undefined;

const playerOf = (level, index) => (isRecord(level, index) ? parseTaskRecords(level)[index].player : ANY_PLAYER);

const positionOfSelection = (level, selection) => (selection === null ? null : readPosition(level, entityOffset(selection)));

/*
  What a new order starts with: the selected entity, and the position of the edit, of the first agent of the player
  or of the selected entity
*/
const startOf = (level, player, { position = null }, { selection }) => ({
  ref: selection,
  position: position ?? defaultWalkPosition(level, player) ?? positionOfSelection(level, selection),
});

const planValue = (level, index, value, { map }) =>
  planChange(level, checkSetOrderValue(level, index, value, map), () => setOrderValue(level, index, value));

const levelOfOrder = (level, index) => {
  const tileK = isRecord(level, index) ? orderField(parseTaskRecords(level)[index])?.value?.tileK : undefined;

  return tileK === undefined ? GROUND_LEVEL : Math.floor(tileK / ENTITY_UNITS_PER_LEVEL);
};

// The centre of the tile, at the bottom of the level, like the position of a walk step of a script
const toTileCentre = ({ x, z, level }) => ({
  tileI: x * ENTITY_UNITS_PER_TILE + HALF_TILE,
  tileJ: z * ENTITY_UNITS_PER_TILE + HALF_TILE,
  tileK: level * ENTITY_UNITS_PER_LEVEL,
});

// A text with no level keeps the level of the order
const planTile = (level, { index, text }, context) => {
  const place = parsePlaceText(text);

  if (place === null) {
    return { level, reason: REASON_TILE_TEXT };
  }

  return planValue(level, index, toTileCentre({ ...place, level: place.level ?? levelOfOrder(level, index) }), context);
};

const toWholePosition = ({ tileI, tileJ, tileK }) => ({ tileI: Math.round(tileI), tileJ: Math.round(tileJ), tileK: Math.round(tileK) });

const planAdd = (level, args, context) => {
  const start = startOf(level, playerOf(level, args.first), args, context);

  return planChange(level, checkAddOrder(level, args.first, args.id, start), () => addOrder(level, args.first, args.id, start).bytes);
};

const planKind = (level, args, context) => {
  const start = startOf(level, playerOf(level, args.index), args, context);

  return planChange(level, checkSetOrderKind(level, args.index, args.id, start), () => setOrderKind(level, args.index, args.id, start));
};

const planCreate = (level, args, context) => {
  const start = startOf(level, ANY_PLAYER, args, context);

  return planChange(level, checkCreateList(level, ANY_PLAYER, args.id, start), () => createList(level, ANY_PLAYER, args.id, start).bytes);
};

/*
  The edit types of the Orders panel and of the markers of the walk orders, with their args:
    order-value        { index, value }      the number of an order: a count, a player, a mode or a level
    order-tile         { index, text }       the place of a walk order, typed as "column, row, level" or "column, row"
    order-position     { index, position }   the place of a walk order in entity units, from a drag of its marker
    order-entity       { index }             the selected entity becomes the target of the order
    order-kind         { index, id }         a different order in the record: the panel offers it for record 0
    order-add          { first, id }         a new order at the end of the list. position is optional
    order-remove       { index }
    order-move         { index, direction }  -1 for up, 1 for down
    order-list-player  { first, player }
    order-list-create  { id }                a new list of one order, for the player 255
    order-list-delete  { first }
*/
export const ORDERS_EDITS = Object.freeze({
  [EDIT_ORDER_VALUE]: { verb: "change the order", plan: (level, { index, value }, context) => planValue(level, index, value, context) },
  [EDIT_ORDER_TILE]: { verb: "move the order", plan: planTile },
  [EDIT_ORDER_POSITION]: { verb: "move the order", plan: (level, { index, position }, context) => planValue(level, index, toWholePosition(position), context) },
  [EDIT_ORDER_ENTITY]: { verb: "set the target of the order", plan: (level, { index }, context) => planValue(level, index, context.selection, context) },
  [EDIT_ORDER_KIND]: { verb: "change the order", plan: planKind },
  [EDIT_ORDER_ADD]: { verb: "add an order", plan: planAdd },
  [EDIT_ORDER_REMOVE]: { verb: "remove the order", plan: (level, { index }) => planChange(level, checkRemoveOrder(level, index), () => removeOrder(level, index)) },
  [EDIT_ORDER_MOVE]: {
    verb: "move the order",
    plan: (level, { index, direction }) => planChange(level, checkMoveOrder(level, index, direction), () => moveOrder(level, index, direction)),
  },
  [EDIT_LIST_PLAYER]: {
    verb: "change the player of the list",
    plan: (level, { first, player }) => planChange(level, checkSetListPlayer(level, first, player), () => setListPlayer(level, first, player)),
  },
  [EDIT_LIST_CREATE]: { verb: "create a list", plan: planCreate },
  [EDIT_LIST_DELETE]: { verb: "delete the list", plan: (level, { first }) => planChange(level, checkDeleteList(level, first), () => deleteList(level, first)) },
});
