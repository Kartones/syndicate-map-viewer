/*
  The hint texts of the Orders panel: the task records of the computer players (parsers/game-tasks.js).
  A hint says what a control does and its main limit, in short plain sentences. No edit was tested in the game.
*/
const UNVERIFIED = "This change is unverified in the game.";

const refusal = (label, reason) => `${label} is not possible: ${reason}.`;

const withReason = (label, text) => (reason) => (reason === null ? text : refusal(label, reason));

export const ORDERS_PANEL_HINT =
  "Show the orders of the computer players, from the task records of the level file. The meaning of each order comes from the game code. An agent with no list runs the default order. A list runs one time.";

export const ORDER_TARGET_HINT = "Select the entity of this order, or show its position in the centre of the view.";

const VALUE_HINTS = Object.freeze({
  count: `Set the number of decisions that the agents wait. From the game code, the wait also ends when the squad is near. ${UNVERIFIED}`,
  player: `Set the player whose agents this order attacks. Player 0 is the human player. ${UNVERIFIED}`,
  mode: `Set the group mode. From the game code, with 0 each agent takes its own list. The game files use 0 only. ${UNVERIFIED}`,
  level: `Set the level of the adrenaline bar of the agent, from 0 to 255. The game files use 255 only. ${UNVERIFIED}`,
});

// name is the name of the number of the order: count, player, mode or level (see orderField in parsers/game-tasks.js)
export const orderValueHint = (name) => VALUE_HINTS[name];

export const ORDER_TILE_HINT =
  `Type the place of this walk order as column, row, level, such as 71, 40, 2. The editor writes the centre of that tile. You can also drag the marker of the order on the map with the Entities tool. ${UNVERIFIED}`;

export const orderEntityHint = withReason(
  "Set to selected",
  `Make the selected entity the target of this order. Kill and persuade take a pedestrian. Get in and destroy take a vehicle. ${UNVERIFIED}`
);

export const orderUpHint = withReason("Up", `Move this order one place up in its list. The two orders change places, and the first record stays the first. ${UNVERIFIED}`);

export const orderDownHint = withReason("Down", `Move this order one place down in its list. The two orders change places. ${UNVERIFIED}`);

export const orderRemoveHint = withReason(
  "Remove",
  `Remove this order from its list. The record becomes free, in the form of the free records of this file. ${UNVERIFIED}`
);

export const ORDER_KIND_HINT =
  `Replace the default order, record 0. An agent that finds no list runs it. Record 0 never joins a list. An order with a target takes the selected entity. ${UNVERIFIED}`;

export const listPlayerHint = withReason(
  "Player",
  `Set the player of each order of this list. From the game code, 1 to 7 is one computer player and 255 is each computer player. ${UNVERIFIED}`
);

export const orderAddHint = withReason(
  "Add an order",
  `Add an order to the end of this list, in the lowest free record. An order with a target takes the selected entity. A walk order starts at the first agent of the player. ${UNVERIFIED}`
);

export const listDeleteHint = withReason("Delete list", `Delete this list. Each of its records becomes free. ${UNVERIFIED}`);

export const listCreateHint = withReason(
  "Create a list",
  `Create a list of one order for each computer player, in the lowest free record. Then set its player and add its orders. From the game code, nothing points to a list. ${UNVERIFIED}`
);

export const ORDERS_HELP_LINES = Object.freeze([
  "Orders: the lists of orders of the computer players, in plain words. Click a line to select its entity or to show its place.",
  "An order with a place has a green marker on the map. Drag it with the Entities tool.",
  "From the game code, the order to go to an entity never completes, so the editor does not add it.",
]);

const NO_REASON = null;
const SAMPLE_REASON = "the record is free";
const REASON_HINTS = Object.freeze([orderEntityHint, orderUpHint, orderDownHint, orderRemoveHint, listPlayerHint, orderAddHint, listDeleteHint, listCreateHint]);

/*
  Each text of this module, for a review of the wording
*/
export const listOrdersHintTexts = () => [
  ORDERS_PANEL_HINT,
  ORDER_TARGET_HINT,
  ...Object.values(VALUE_HINTS),
  ORDER_TILE_HINT,
  ORDER_KIND_HINT,
  ...REASON_HINTS.flatMap((hint) => [hint(NO_REASON), hint(SAMPLE_REASON)]),
  ...ORDERS_HELP_LINES,
];
