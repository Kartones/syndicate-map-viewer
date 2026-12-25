import { PEDESTRIAN_SLOTS_PER_PLAYER } from "../../parsers/game-layout.js";
import { FIELD_AGENTS, FIELD_BODY_MODIFICATIONS, FIELD_DECISION_TURNS, FIELD_PLAYERS, findSetupField } from "../../parsers/game-setup.js";

/*
  The hint texts of the Difficulty panel: the setup of the computer players at offset 114082 of the level file.
  The use of each byte comes from the code of the game (see doc/level-file-research.md).
*/
const UNVERIFIED = "This change is unverified in the game.";

// The limits of a field, as "from 0 to 8"
const describeRange = (fieldId) => {
  const { min, max } = findSetupField(fieldId);

  return `from ${min} to ${max}`;
};

export const DIFFICULTY_PANEL_HINT =
  "Show the setup of the computer players of the level. The use of each byte comes from the game code. On the map, a ring in the colour of a player marks each pedestrian that becomes its agent.";

// The hint of the control of each field of the setup, by the field id of parsers/game-setup.js
export const SETUP_FIELD_HINTS = Object.freeze({
  players:
    `Set the number of players, ${describeRange(FIELD_PLAYERS)}. Player 0 is the human player. From the game code, each computer player p needs a pedestrian of group 2 at or after slot ${PEDESTRIAN_SLOTS_PER_PLAYER}p. ${UNVERIFIED}`,
  agents:
    `Set the number of pedestrian slots of each computer player that become agents, ${describeRange(FIELD_AGENTS)}. From the game code, the count starts at the first agent slot of the player. ${UNVERIFIED}`,
  decisionTurns:
    `Set the number of game turns between two decisions of the computer agents, ${describeRange(FIELD_DECISION_TURNS)}. From the game code, 0 and 1 mean each turn. A smaller number makes the agents faster. ${UNVERIFIED}`,
  bodyModifications:
    `Set the level of the body modifications of the computer agents, ${describeRange(FIELD_BODY_MODIFICATIONS)}. From the game code, 0 gives none and ${findSetupField(FIELD_BODY_MODIFICATIONS).max} gives the best version of each part. ${UNVERIFIED}`,
  timeBomb:
    `Give each computer agent a time bomb. From the game code, an agent uses it only with a task record of kind 2. ${UNVERIFIED}`,
  persuadertron:
    `Give each computer agent a persuadertron. From the game code, the byte at offset 114087 does this. No game file uses it. ${UNVERIFIED}`,
  weapon:
    `Select the first weapon of each computer agent. From the game code, the game fills its ammunition again in each turn. With 0 the game selects the best weapon that the human player has researched. ${UNVERIFIED}`,
});

// name is the name of a target bit of parsers/game-setup.js, for example "civilians"
export const targetBitHint = (name) =>
  `Let the computer agents shoot at this kind of pedestrian: ${name}. From the game code, it is one bit of the byte at offset 114088. ${UNVERIFIED}`;

const SAMPLE_TARGET = "civilians";

export const listDifficultyHintTexts = () => [DIFFICULTY_PANEL_HINT, ...Object.values(SETUP_FIELD_HINTS), targetBitHint(SAMPLE_TARGET)];
