import { MIN_WAIT_COUNT } from "../../parsers/game-script-edit.js";
import { MAX_WAIT_COUNT, STEP_TYPES } from "../../parsers/game-scripts.js";
import { ZONE_TILES_X, ZONE_TILES_Z } from "../editor/script-zone.js";

/*
  The hint texts of the script panel. A hint says what a control does and its main limit, in short plain sentences.
*/
const FIRST_STEP_TYPE = STEP_TYPES[0].type;
const LAST_STEP_TYPE = STEP_TYPES.at(-1).type;
const UNVERIFIED = "This change is unverified in the game.";

export const SCRIPT_TYPE_HINT =
  `Change the type of this step. From the game code, the game handles the types ${FIRST_STEP_TYPE} to ${LAST_STEP_TYPE}. The step keeps a position or a link that fits the new type. ${UNVERIFIED}`;
export const SCRIPT_PLACE_HINT =
  `Type the position of this step as x, z, level and press Enter. The x and the z are in half tiles. You can also drag the marker on the map. ${UNVERIFIED}`;
export const SCRIPT_ZONE_HINT =
  `Type the corner of the zone as x, z, level and press Enter. From the game code, the zone is ${ZONE_TILES_X} tiles along x and ${ZONE_TILES_Z} tiles along z. The map shows it as a rectangle. ${UNVERIFIED}`;
export const SCRIPT_VEHICLE_HINT = `Select the vehicle that this step names. From the game code, a step of type 2 needs a vehicle. ${UNVERIFIED}`;
export const SCRIPT_PEDESTRIAN_HINT = `Select the pedestrian that this step names. ${UNVERIFIED}`;
export const SCRIPT_COUNT_HINT =
  `Set the count of this wait step, in game turns, from ${MIN_WAIT_COUNT} to ${MAX_WAIT_COUNT}. From the game code, the game ends a count above ${MAX_WAIT_COUNT} at once. ${UNVERIFIED}`;
export const SCRIPT_UP_HINT = `Move this step one place up in the script. ${UNVERIFIED}`;
export const SCRIPT_DOWN_HINT = `Move this step one place down in the script. ${UNVERIFIED}`;
export const SCRIPT_REMOVE_HINT = `Remove this step from the script. Its entry becomes free. A script keeps one step at least. ${UNVERIFIED}`;
export const SCRIPT_ADD_AFTER_HINT =
  `Add a new step after this step. The step goes to the lowest free entry of the scenario array. A step with a position starts at the last point before it. ${UNVERIFIED}`;
export const SCRIPT_ADD_HINT =
  `Add a new step at the end of the script. The step goes to the lowest free entry of the scenario array. A script repeats from its first step. ${UNVERIFIED}`;
export const SCRIPT_CREATE_HINT =
  `Give the selected pedestrian a script with one step of this type. The pedestrian gets the status 1. From the game code, only a pedestrian with the status 1 runs its script. ${UNVERIFIED}`;
export const SCRIPT_DELETE_HINT =
  `Delete the script of the selected pedestrian and free its entries. Select the state that the pedestrian gets. Standing is the status 0. Walks around is the status 29. ${UNVERIFIED}`;

const withReason = (text, label) => (reason) => (reason === null ? text : `${label} is not possible: ${reason}.`);

export const scriptTypeHint = withReason(SCRIPT_TYPE_HINT, "Change type");
export const scriptPlaceHint = withReason(SCRIPT_PLACE_HINT, "Set position");
export const scriptZoneHint = withReason(SCRIPT_ZONE_HINT, "Set position");
export const scriptVehicleHint = withReason(SCRIPT_VEHICLE_HINT, "Set target");
export const scriptPedestrianHint = withReason(SCRIPT_PEDESTRIAN_HINT, "Set target");
export const scriptCountHint = withReason(SCRIPT_COUNT_HINT, "Set count");
export const scriptUpHint = withReason(SCRIPT_UP_HINT, "Up");
export const scriptDownHint = withReason(SCRIPT_DOWN_HINT, "Down");
export const scriptRemoveHint = withReason(SCRIPT_REMOVE_HINT, "Remove");
export const scriptAddAfterHint = withReason(SCRIPT_ADD_AFTER_HINT, "Add");
export const scriptAddHint = withReason(SCRIPT_ADD_HINT, "Add");
export const scriptCreateHint = withReason(SCRIPT_CREATE_HINT, "Create script");
export const scriptDeleteHint = withReason(SCRIPT_DELETE_HINT, "Delete script");

const EXAMPLE_REASON = "it is the first step";

/*
  Each text of this module, for a review of the wording
*/
export const listScriptHintTexts = () => [
  SCRIPT_TYPE_HINT,
  SCRIPT_PLACE_HINT,
  SCRIPT_ZONE_HINT,
  SCRIPT_VEHICLE_HINT,
  SCRIPT_PEDESTRIAN_HINT,
  SCRIPT_COUNT_HINT,
  SCRIPT_UP_HINT,
  SCRIPT_DOWN_HINT,
  SCRIPT_REMOVE_HINT,
  SCRIPT_ADD_AFTER_HINT,
  SCRIPT_ADD_HINT,
  SCRIPT_CREATE_HINT,
  SCRIPT_DELETE_HINT,
  scriptUpHint(EXAMPLE_REASON),
];
