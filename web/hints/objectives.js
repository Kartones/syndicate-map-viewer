import { MAX_OBJECTIVES } from "../../parsers/game-objectives.js";

/*
  The hint texts of the Objectives panel. The types, their rules and the limit of 8 objectives come from the code
  of the game (see doc/level-file-research.md).
*/
const UNVERIFIED = "This change is unverified in the game.";

export const OBJECTIVES_PANEL_HINT =
  `Show the objectives of the level. The name of each type and the rule that completes it come from the game code. The game reads ${MAX_OBJECTIVES} objectives at most.`;

export const OBJECTIVE_TYPE_HINT =
  `Change the type of this objective. The list holds the types that the game code handles. The editor clears a target that does not fit the new type. ${UNVERIFIED}`;

const RETARGET_HINT =
  `Make the selected entity the target of this objective. The entity must be of the kind that the type names in the game files. ${UNVERIFIED}`;

export const OBJECTIVE_PLACE_HINT =
  `Type a column, a row and a level, such as 71, 40, 2, and press Enter. The place of this objective goes to the centre of that tile. ${UNVERIFIED}`;

const USE_SELECTED_HINT =
  `Put the place of this objective at the position of the selected entity. The altitude goes to the bottom of its level, like in the game files. ${UNVERIFIED}`;

export const OBJECTIVE_PICK_HINT =
  `Click this button and then click a tile of the map. The place of this objective goes to the centre of that tile. ${UNVERIFIED}`;

const MOVE_UP_HINT = `Move this objective one place up. From the game code, a go to a place objective must be the last one. ${UNVERIFIED}`;
const MOVE_DOWN_HINT = `Move this objective one place down. From the game code, a go to a place objective must be the last one. ${UNVERIFIED}`;

export const OBJECTIVE_REMOVE_HINT =
  `Remove this objective. The objectives after it move one place up. The editor can then delete the entity that was its target. ${UNVERIFIED}`;

const ADD_HINT =
  `Add an objective of the selected type at the end of the list. From the game code, the game reads ${MAX_OBJECTIVES} objectives. Set its target or its place next. ${UNVERIFIED}`;

const withReason = (hint, label) => (reason) => (reason === null ? hint : `${label} is not possible: ${reason}.`);

// reason is null when the action is possible. A refusal reason of the editor starts with a small letter.
export const objectiveRetargetHint = withReason(RETARGET_HINT, "Set target");
export const objectiveUseSelectedHint = withReason(USE_SELECTED_HINT, "Use selected");
export const objectiveMoveUpHint = withReason(MOVE_UP_HINT, "Up");
export const objectiveMoveDownHint = withReason(MOVE_DOWN_HINT, "Down");
export const objectiveAddHint = withReason(ADD_HINT, "Add");

const SAMPLE_REASON = "it is the first objective";

export const listObjectivesHintTexts = () => [
  OBJECTIVES_PANEL_HINT,
  OBJECTIVE_TYPE_HINT,
  OBJECTIVE_PLACE_HINT,
  OBJECTIVE_PICK_HINT,
  OBJECTIVE_REMOVE_HINT,
  ...[objectiveRetargetHint, objectiveUseSelectedHint, objectiveMoveUpHint, objectiveMoveDownHint, objectiveAddHint].flatMap((hint) => [
    hint(null),
    hint(SAMPLE_REASON),
  ]),
];
