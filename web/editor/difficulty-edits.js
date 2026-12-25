import { checkSetupField, checkSetupTargetBit, setSetupField, setSetupTargetBit } from "../../parsers/game-setup.js";

/*
  The edits of the Difficulty panel: the setup of the computer players (see parsers/game-setup.js).
  Each plan returns { level, reason }: with a reason the level is the one that came in.
*/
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
  const reason = checkSetupField(level, field, byte);

  return { level: reason === null ? setSetupField(level, field, byte) : level, reason };
};

const planTargetBit = (level, { bit, value }) => {
  const reason = checkSetupTargetBit(level, bit);

  return { level: reason === null ? setSetupTargetBit(level, bit, Boolean(value)) : level, reason };
};

export const DIFFICULTY_EDITS = Object.freeze({
  "setup-field": Object.freeze({ verb: "change the setup", plan: planField }),
  "setup-target-bit": Object.freeze({ verb: "change the targets", plan: planTargetBit }),
});
