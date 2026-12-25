import { readPosition } from "../../parsers/game-edit.js";
import { KIND_PEDESTRIAN, KIND_VEHICLE, SUBTYPE_OFFSET, arrayOfKind } from "../../parsers/game-layout.js";
import { entityOffset, isUsed } from "../../parsers/game-links.js";
import { ROLE_DRIVER, checkEnterVehicle, listSeatWarnings, readOccupants, readSeat } from "../../parsers/game-occupants.js";
import { vehicleFamilyName } from "../../parsers/game-vehicles.js";
import { ENTITY_UNITS_PER_TILE } from "../constants.js";
import { seatEnterHint, seatLeaveHint } from "../hints/seat.js";
import { CONTROL_BUTTON, CONTROL_SELECT, MENU_VALUE, createControl, createItem, createSection } from "./panel-control.js";
import { checkLeaveNear } from "./seat-edits.js";

/*
  What the page shows about the seat of the selected entity (see parsers/game-occupants.js), as plain data: the
  vehicle of a pedestrian, a menu that puts a pedestrian in a vehicle, and the occupants of a vehicle.
*/
const EDIT_ENTER = "seat-enter";
const EDIT_LEAVE = "seat-leave";
const TITLE_VEHICLE = "Vehicle";
const TITLE_OCCUPANTS = "Occupants";
const MENU_TEXT = "Put in vehicle...";
const NOTE_ON_MAP = "This pedestrian is not inside a vehicle.";
const NOTE_EMPTY = "No pedestrian is inside this vehicle.";
const WARNING_BROKEN = "The seat links of this vehicle are broken.";
const REASON_NO_VEHICLE = "the level has no vehicle";
const UNKNOWN_FAMILY = "vehicle of a subtype that is not known";
const DISTANCE_DIGITS = 1;

// The menu holds the nearest vehicles: the column of the panels is narrow
const MENU_VEHICLES = 12;

const describeRef = ({ kind, index }) => `${kind} ${index}`;

const describeVehicle = (level, ref) => `${describeRef(ref)}, ${vehicleFamilyName(level[entityOffset(ref) + SUBTYPE_OFFSET]) ?? UNKNOWN_FAMILY}`;

const listVehicles = (level) =>
  Array.from({ length: arrayOfKind(KIND_VEHICLE).count }, (_, index) => ({ kind: KIND_VEHICLE, index })).filter((ref) =>
    isUsed(level, entityOffset(ref))
  );

const distanceInTiles = (level, a, b) => {
  const from = readPosition(level, entityOffset(a));
  const to = readPosition(level, entityOffset(b));

  return Math.hypot(to.tileI - from.tileI, to.tileJ - from.tileJ) / ENTITY_UNITS_PER_TILE;
};

const describeNextRole = ({ driver, passengers }) => (driver === null ? "as driver" : `as passenger ${passengers.length + 1}`);

// The vehicles of the level from the nearest one, each with the reason why the pedestrian cannot get in, or null
const listCandidates = (level, ref) =>
  listVehicles(level)
    .map((vehicle) => ({ vehicle, distance: distanceInTiles(level, ref, vehicle), reason: checkEnterVehicle(level, ref, vehicle) }))
    .sort((a, b) => a.distance - b.distance);

const toOption = (level, { vehicle, distance }) => ({
  value: vehicle.index,
  text: `${describeVehicle(level, vehicle)}, ${distance.toFixed(DISTANCE_DIGITS)} tiles, ${describeNextRole(readOccupants(level, vehicle))}`,
});

const describeEnterMenu = (level, candidates) => {
  const usable = candidates.filter(({ reason }) => reason === null).slice(0, MENU_VEHICLES);
  const reason = usable.length > 0 ? null : candidates[0]?.reason ?? REASON_NO_VEHICLE;

  return createControl({
    id: EDIT_ENTER,
    kind: CONTROL_SELECT,
    label: "Put in vehicle",
    hint: seatEnterHint(reason),
    reason,
    value: MENU_VALUE,
    options: [{ value: MENU_VALUE, text: MENU_TEXT }, ...usable.map((candidate) => toOption(level, candidate))],
    edit: { type: EDIT_ENTER },
    valueName: "vehicle",
  });
};

// The warning about a driver needs a vehicle: the first vehicle of the menu where the pedestrian becomes the driver
const findEmptyVehicle = (level, candidates) =>
  candidates.find(({ vehicle, reason }) => reason === null && readOccupants(level, vehicle).driver === null)?.vehicle ?? null;

const describeOnMap = (level, ref) => {
  const candidates = listCandidates(level, ref);

  return createSection({
    title: TITLE_VEHICLE,
    notes: [NOTE_ON_MAP],
    warnings: listSeatWarnings(level, ref, findEmptyVehicle(level, candidates)),
    controls: [describeEnterMenu(level, candidates)],
  });
};

const describeLeaveButton = (level, ref, map, id) => {
  const reason = checkLeaveNear(level, ref, map);

  return createControl({
    id,
    kind: CONTROL_BUTTON,
    label: "Take out",
    hint: seatLeaveHint(reason),
    reason,
    edit: { type: EDIT_LEAVE, pedestrian: ref.index },
  });
};

const describeRole = (level, ref, { vehicle, role }) => {
  const place = readOccupants(level, vehicle).passengers.findIndex(({ index }) => index === ref.index) + 1;

  return role === ROLE_DRIVER ? "Driver" : `Passenger ${place}`;
};

const describeSeated = (level, ref, seat, map) => {
  const text = seat.vehicle === null ? "Inside a vehicle that the seat links do not reach" : `${describeRole(level, ref, seat)} of ${describeVehicle(level, seat.vehicle)}`;
  const target = seat.vehicle === null ? null : { ref: seat.vehicle };

  return createSection({
    title: TITLE_VEHICLE,
    warnings: listSeatWarnings(level, ref),
    items: [createItem({ text, target, controls: [describeLeaveButton(level, ref, map, EDIT_LEAVE)] })],
  });
};

const describePedestrian = (level, ref, map) => {
  const seat = readSeat(level, ref);

  return seat === null ? describeOnMap(level, ref) : describeSeated(level, ref, seat, map);
};

const describeOccupant = (level, ref, place, map) =>
  createItem({
    text: `${place === 0 ? "Driver" : `Passenger ${place}`}: ${describeRef(ref)}`,
    target: { ref },
    warnings: listSeatWarnings(level, ref),
    controls: [describeLeaveButton(level, ref, map, `${EDIT_LEAVE}-${ref.index}`)],
  });

const listOccupantNotes = (items, isSound) => (items.length === 0 && isSound ? [NOTE_EMPTY] : []);

const describeOccupants = (level, ref, map) => {
  const { driver, passengers, isSound } = readOccupants(level, ref);
  const occupants = driver === null ? [] : [driver, ...passengers];
  const items = occupants.map((occupant, place) => describeOccupant(level, occupant, place, map));

  return createSection({
    title: TITLE_OCCUPANTS,
    notes: listOccupantNotes(items, isSound),
    warnings: isSound ? [] : [WARNING_BROKEN],
    items,
  });
};

const SECTIONS = Object.freeze({ [KIND_PEDESTRIAN]: describePedestrian, [KIND_VEHICLE]: describeOccupants });

/*
  The seat panel for the selected entity, or null with no selection and for an object or a weapon:
  { notes, warnings, sections } in the shape of panel-control.js. context is { selection, map }.
  A pedestrian on the map gets the menu "Put in vehicle", with the edit seat-enter { vehicle }. A pedestrian inside
  a vehicle and each occupant of a selected vehicle get the button "Take out", with the edit seat-leave { pedestrian }.
*/
export const describeSeatPanel = (level, { selection, map }) => {
  const describeSection = selection === null ? undefined : SECTIONS[selection.kind];

  if (describeSection === undefined || !isUsed(level, entityOffset(selection))) {
    return null;
  }

  return { notes: [], warnings: [], sections: [describeSection(level, { kind: selection.kind, index: selection.index }, map)] };
};
