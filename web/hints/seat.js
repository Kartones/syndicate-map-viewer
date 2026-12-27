/*
  The hint texts of the controls that put a pedestrian in a vehicle and take it out. The rules come from the code
  of the game and from the 112 drivers and 20 passengers of the game files (see parsers/game-occupants.js).
*/
const UNVERIFIED = "This change is unverified in the game.";

export const SEAT_ENTER_HINT =
  `Put the selected pedestrian in a vehicle of this list. The nearest vehicle is first. The first pedestrian of a vehicle becomes its driver, and each later one a passenger. The pedestrian and its weapons get the position of the vehicle. From the game code, a passenger gets the status 8. ${UNVERIFIED}`;

export const SEAT_LEAVE_HINT =
  `Take this pedestrian out of its vehicle and put it on a tile next to the vehicle. A driver keeps its status. From the game code, a passenger then walks around, runs its script or stands. Take the passengers out before the driver. ${UNVERIFIED}`;

const withReason = (hint, label) => (reason) => (reason === null ? hint : `${label} is not possible: ${reason}.`);

// reason is null when the action is possible. A refusal reason of the editor starts with a small letter.
export const seatEnterHint = withReason(SEAT_ENTER_HINT, "Put in vehicle");
export const seatLeaveHint = withReason(SEAT_LEAVE_HINT, "Take out");

const SAMPLE_REASON = "it is dead";

export const listSeatHintTexts = () => [seatEnterHint, seatLeaveHint].flatMap((hint) => [hint(null), hint(SAMPLE_REASON)]);
