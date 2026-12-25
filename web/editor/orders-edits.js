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
  parseTaskRecords,
  removeOrder,
  setListPlayer,
  setOrderKind,
  setOrderValue,
} from "../../parsers/game-tasks.js";
import { ENTITY_UNITS_PER_LEVEL, ENTITY_UNITS_PER_TILE } from "../constants.js";

/*
  The edits of the task records as planners for the state machine of the editor: each one returns { level, reason }.
  With a reason the level is the one that came in.
*/
const ANY_PLAYER = 255;
const HALF_TILE = ENTITY_UNITS_PER_TILE / 2;
const TILE_PATTERN = /^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*$/;
const REASON_TILE_TEXT = "type a column, a row and a level, such as 71, 40, 2";

const plan = (level, reason, edit) => ({ level: reason === null ? edit() : level, reason });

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
  plan(level, checkSetOrderValue(level, index, value, map), () => setOrderValue(level, index, value));

// The centre of the tile, at the bottom of the level, like the position of a walk step of a script
const parseTile = (text) => {
  const [, x, z, tileLevel] = TILE_PATTERN.exec(String(text)) ?? [];

  return x === undefined
    ? null
    : { tileI: Number(x) * ENTITY_UNITS_PER_TILE + HALF_TILE, tileJ: Number(z) * ENTITY_UNITS_PER_TILE + HALF_TILE, tileK: Number(tileLevel) * ENTITY_UNITS_PER_LEVEL };
};

const planTile = (level, { index, text }, context) => {
  const position = parseTile(text);

  return position === null ? { level, reason: REASON_TILE_TEXT } : planValue(level, index, position, context);
};

const toWholePosition = ({ tileI, tileJ, tileK }) => ({ tileI: Math.round(tileI), tileJ: Math.round(tileJ), tileK: Math.round(tileK) });

const planAdd = (level, args, context) => {
  const start = startOf(level, playerOf(level, args.first), args, context);

  return plan(level, checkAddOrder(level, args.first, args.id, start), () => addOrder(level, args.first, args.id, start).bytes);
};

const planKind = (level, args, context) => {
  const start = startOf(level, playerOf(level, args.index), args, context);

  return plan(level, checkSetOrderKind(level, args.index, args.id, start), () => setOrderKind(level, args.index, args.id, start));
};

const planCreate = (level, args, context) => {
  const start = startOf(level, ANY_PLAYER, args, context);

  return plan(level, checkCreateList(level, ANY_PLAYER, args.id, start), () => createList(level, ANY_PLAYER, args.id, start).bytes);
};

/*
  The edit types of the Orders panel and of the markers of the walk orders, with their args:
    order-value        { index, value }      the number of an order: a count, a player, a mode or a level
    order-tile         { index, text }       the place of a walk order, typed as "column, row, level"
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
  "order-value": { verb: "change the order", plan: (level, { index, value }, context) => planValue(level, index, value, context) },
  "order-tile": { verb: "move the order", plan: planTile },
  "order-position": { verb: "move the order", plan: (level, { index, position }, context) => planValue(level, index, toWholePosition(position), context) },
  "order-entity": { verb: "set the target of the order", plan: (level, { index }, context) => planValue(level, index, context.selection, context) },
  "order-kind": { verb: "change the order", plan: planKind },
  "order-add": { verb: "add an order", plan: planAdd },
  "order-remove": { verb: "remove the order", plan: (level, { index }) => plan(level, checkRemoveOrder(level, index), () => removeOrder(level, index)) },
  "order-move": {
    verb: "move the order",
    plan: (level, { index, direction }) => plan(level, checkMoveOrder(level, index, direction), () => moveOrder(level, index, direction)),
  },
  "order-list-player": {
    verb: "change the player of the list",
    plan: (level, { first, player }) => plan(level, checkSetListPlayer(level, first, player), () => setListPlayer(level, first, player)),
  },
  "order-list-create": { verb: "create a list", plan: planCreate },
  "order-list-delete": { verb: "delete the list", plan: (level, { first }) => plan(level, checkDeleteList(level, first), () => deleteList(level, first)) },
});
