import { checkSetupField, checkSetupTargetBit, setSetupField, setSetupTargetBit } from "../../parsers/game-setup.js";
import { planChange } from "./plan-change.js";

/*
  The edits of the Difficulty panel: the setup of the computer players (see parsers/game-setup.js).
  Each plan returns { level, reason }: with a reason the level is the one that came in.
*/
export const EDIT_SETUP_FIELD = "setup-field";
export const EDIT_SETUP_TARGET_BIT = "setup-target-bit";

const NOT_A_NUMBER = "";

// A checkbox gives true or false, a selector can give a text, and a number field gives a number
const toByte = (value) => {
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }

  return value === NOT_A_NUMBER ? NaN : Number(value);
};

const planField = (level, { field, value }) => {
  const byte = toByte(value);

  return planChange(level, checkSetupField(level, field, byte), () => setSetupField(level, field, byte));
};

const planTargetBit = (level, { bit, value }) =>
  planChange(level, checkSetupTargetBit(level, bit), () => setSetupTargetBit(level, bit, Boolean(value)));

export const DIFFICULTY_EDITS = Object.freeze({
  [EDIT_SETUP_FIELD]: Object.freeze({ verb: "change the setup", plan: planField }),
  [EDIT_SETUP_TARGET_BIT]: Object.freeze({ verb: "change the targets", plan: planTargetBit }),
});
