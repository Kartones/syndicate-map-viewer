import { KIND_PEDESTRIAN, KIND_VEHICLE, TILE_I_OFFSET, TILE_J_OFFSET, TILE_K_OFFSET, UNITS_PER_LEVEL, UNITS_PER_TILE, arrayOfKind } from "../../parsers/game-layout.js";
import { entityOffset, entityRefAt, isUsed, readUint16 } from "../../parsers/game-links.js";
import {
  END_STANDING,
  END_WANDER,
  MIN_WAIT_COUNT,
  MOVE_DOWN,
  MOVE_UP,
  checkAddStep,
  checkCreateScript,
  checkDeleteScript,
  checkMoveStep,
  checkRemoveStep,
  checkStepType,
  countFreeEntries,
  endsMission,
  findIgnoredReason,
  hasStandingStatus,
  listScriptProblems,
} from "../../parsers/game-script-edit.js";
import {
  MAX_WAIT_COUNT,
  STEP_GO_TO_PEDESTRIAN,
  STEP_TYPES,
  STEP_USE_VEHICLE,
  STEP_WAIT,
  STEP_WAIT_FOR_AGENT,
  STEP_WAIT_ON_TILE,
  STEP_WALK,
  hasPosition,
  readScript,
  stepCount,
  stepPosition,
  stepTypeName,
} from "../../parsers/game-scripts.js";
import {
  scriptAddAfterHint,
  scriptAddHint,
  scriptCountHint,
  scriptCreateHint,
  scriptDeleteHint,
  scriptDownHint,
  scriptPedestrianHint,
  scriptPlaceHint,
  scriptRemoveHint,
  scriptTypeHint,
  scriptUpHint,
  scriptVehicleHint,
  scriptZoneHint,
} from "../hints/script.js";
import {
  EDIT_CREATE,
  EDIT_DELETE,
  EDIT_STEP_ADD,
  EDIT_STEP_COUNT,
  EDIT_STEP_MOVE,
  EDIT_STEP_PLACE,
  EDIT_STEP_POSITION,
  EDIT_STEP_REMOVE,
  EDIT_STEP_TARGET,
  EDIT_STEP_TYPE,
} from "./script-edits.js";

/*
  What the Script panel shows for the selected pedestrian, as plain data (see the contract of the panels in
  web/editor/panels.js), and what the editor draws over the map for the zones of its script.
*/
const NOTE_NO_SCRIPT = "This pedestrian has no script.";
const LINE_REPEATS = "The script repeats from its first step.";
const LINE_NOT_SOUND = "The chain of steps does not end correctly.";
const LINE_CURRENT_OUTSIDE = "The current step is not in this chain.";
const LINE_STATUS = "This pedestrian has the status 0. From the game code, it never starts its script.";
const LINE_ENDS_MISSION = "This step ends the mission at once.";
const MARK_CURRENT = "current";
const MARK_DANGER = "danger";
const NO_VALUE = "";
const SCRIPT_ENTRIES = 2047;
const ZONE_TILES_X = 5;
const ZONE_TILES_Z = 7;
const HALF_TILES_PER_TILE_SHIFT = 1;
const ZONE_COLOR = Object.freeze([0.8, 0.45, 1]);
const NO_OVERLAY = Object.freeze({ lines: Object.freeze([]), markers: Object.freeze([]), rings: Object.freeze([]) });

const CONTROL_DEFAULTS = Object.freeze({ reason: null, value: null, min: null, max: null, options: null, valueName: null, picks: false });

const control = (fields) => ({ ...CONTROL_DEFAULTS, ...fields });

const describeTile = ({ tileI, tileJ }) => `tile ${Math.floor(tileI / UNITS_PER_TILE)}, ${Math.floor(tileJ / UNITS_PER_TILE)}`;

const describePlace = (position) => `${describeTile(position)}, level ${Math.floor(position.tileK / UNITS_PER_LEVEL)}`;

const readPlace = (level, ref) => {
  const offset = entityOffset(ref);

  return {
    tileI: readUint16(level, offset + TILE_I_OFFSET),
    tileJ: readUint16(level, offset + TILE_J_OFFSET),
    tileK: readUint16(level, offset + TILE_K_OFFSET),
  };
};

const TYPE_OPTIONS = Object.freeze(STEP_TYPES.map(({ type, name }) => Object.freeze({ value: type, text: `${type} ${name}` })));

const menuOptions = (title) => [{ value: NO_VALUE, text: title }, ...TYPE_OPTIONS];

// A step with a type that the game does not handle keeps its type in the list, so that the selector shows it
const typeOptionsOf = (type) => (TYPE_OPTIONS.some(({ value }) => value === type) ? TYPE_OPTIONS : [...TYPE_OPTIONS, { value: type, text: `${type} no handler` }]);

const typeControl = (level, step) => {
  const reason = checkStepType(level, step.index, STEP_WALK);

  return control({
    id: `script-step-${step.index}-type`,
    kind: "select",
    label: "Type",
    hint: scriptTypeHint(reason),
    reason,
    value: step.type,
    options: typeOptionsOf(step.type),
    edit: { type: EDIT_STEP_TYPE, index: step.index },
    valueName: "stepType",
  });
};

const placeControl = (step, reason) =>
  control({
    id: `script-step-${step.index}-place`,
    kind: "text",
    label: "x, z, level",
    hint: (step.type === STEP_WAIT_FOR_AGENT ? scriptZoneHint : scriptPlaceHint)(reason),
    reason,
    value: `${step.x}, ${step.z}, ${step.level}`,
    edit: { type: EDIT_STEP_PLACE, index: step.index },
    valueName: "text",
  });

const countControl = (step, reason) =>
  control({
    id: `script-step-${step.index}-count`,
    kind: "number",
    label: "Count",
    hint: scriptCountHint(reason),
    reason,
    value: stepCount(step),
    min: MIN_WAIT_COUNT,
    max: MAX_WAIT_COUNT,
    edit: { type: EDIT_STEP_COUNT, index: step.index },
    valueName: "count",
  });

const listUsedIndexes = (level, kind) =>
  Array.from({ length: arrayOfKind(kind).count }, (_, index) => index).filter((index) => isUsed(level, entityOffset({ kind, index })));

const TARGETS = Object.freeze({
  [STEP_USE_VEHICLE]: Object.freeze({ kind: KIND_VEHICLE, label: "Vehicle", hint: scriptVehicleHint }),
  [STEP_WAIT_ON_TILE]: Object.freeze({ kind: KIND_PEDESTRIAN, label: "Pedestrian", hint: scriptPedestrianHint }),
  [STEP_GO_TO_PEDESTRIAN]: Object.freeze({ kind: KIND_PEDESTRIAN, label: "Pedestrian", hint: scriptPedestrianHint }),
});

const targetControl = (level, owner, step, reason) => {
  const { kind, label, hint } = TARGETS[step.type];
  const target = entityRefAt(step.link);
  const indexes = listUsedIndexes(level, kind).filter((index) => kind !== owner.kind || index !== owner.index);

  return control({
    id: `script-step-${step.index}-target`,
    kind: "select",
    label,
    hint: hint(reason),
    reason,
    value: target?.kind === kind ? target.index : NO_VALUE,
    options: [{ value: NO_VALUE, text: `Select a ${kind}...` }, ...indexes.map((index) => ({ value: index, text: `${kind} ${index}` }))],
    edit: { type: EDIT_STEP_TARGET, index: step.index },
    valueName: "target",
  });
};

const listFieldControls = (level, owner, step, reason) => {
  if (hasPosition(step)) {
    return [placeControl(step, reason)];
  }

  if (step.type === STEP_WAIT) {
    return [countControl(step, reason)];
  }

  return step.type in TARGETS ? [targetControl(level, owner, step, reason)] : [];
};

const button = (id, label, hint, reason, edit) => control({ id, kind: "button", label, hint: hint(reason), reason, edit });

const moveButton = (level, step, direction, label, hint) => {
  const suffix = direction === MOVE_UP ? "up" : "down";

  return button(`script-step-${step.index}-${suffix}`, label, hint, checkMoveStep(level, step.index, direction), {
    type: EDIT_STEP_MOVE,
    index: step.index,
    direction,
  });
};

const addMenu = (id, title, hint, reason, after) =>
  control({
    id,
    kind: "select",
    label: NO_VALUE,
    hint: hint(reason),
    reason,
    value: NO_VALUE,
    options: menuOptions(title),
    edit: { type: EDIT_STEP_ADD, after },
    valueName: "stepType",
  });

const listStepControls = (level, owner, step) => {
  const typed = typeControl(level, step);

  return [
    typed,
    ...listFieldControls(level, owner, step, typed.reason),
    moveButton(level, step, MOVE_UP, "Up", scriptUpHint),
    moveButton(level, step, MOVE_DOWN, "Down", scriptDownHint),
    button(`script-step-${step.index}-remove`, "Remove", scriptRemoveHint, checkRemoveStep(level, step.index), { type: EDIT_STEP_REMOVE, index: step.index }),
    addMenu(`script-step-${step.index}-add`, "Add after...", scriptAddAfterHint, checkAddStep(level, step.index, STEP_WALK), step.index),
  ];
};

const targetOfStep = (step) => {
  if (hasPosition(step)) {
    return { position: stepPosition(step) };
  }

  const ref = step.type in TARGETS ? entityRefAt(step.link) : null;

  return ref === null ? null : { ref };
};

const markOf = (step, current) => {
  if (endsMission(step)) {
    return MARK_DANGER;
  }

  return step.index === current ? MARK_CURRENT : null;
};

const describeStepText = (step, order) => {
  const place = hasPosition(step) ? `, x ${step.x}, z ${step.z}, level ${step.level}` : "";

  return `${order + 1}. entry ${step.index}: type ${step.type}, ${stepTypeName(step)}${place}`;
};

const describeStep = (level, owner, { current }, problems, step, order) => ({
  text: describeStepText(step, order),
  mark: markOf(step, current),
  target: targetOfStep(step),
  notes: step.index === current ? ["This is the current step."] : [],
  warnings: [...(endsMission(step) ? [LINE_ENDS_MISSION] : []), ...(problems.find(({ index }) => index === step.index)?.texts ?? [])],
  controls: listStepControls(level, owner, step),
});

const describeFree = (level) => `Free script entries: ${countFreeEntries(level)} of ${SCRIPT_ENTRIES}.`;

// The first point and the place of the pedestrian, so that a pedestrian that moved away from its script is easy to see
const listNotes = (level, ref, { start, current, steps }) => {
  const firstPoint = steps.find(hasPosition);

  return [
    `Start: entry ${start}. Current: entry ${current}.`,
    LINE_REPEATS,
    ...(firstPoint === undefined ? [] : [`First point: ${describePlace(stepPosition(firstPoint))}.`]),
    `Pedestrian: ${describePlace(readPlace(level, ref))}.`,
    describeFree(level),
  ];
};

const listIgnored = (level, ref) => {
  const ignored = findIgnoredReason(level, ref);

  return ignored === null ? [] : [ignored];
};

const listWarnings = (level, ref, { current, isSound, steps }) => [
  ...(isSound ? [] : [LINE_NOT_SOUND]),
  ...(steps.some((step) => step.index === current) ? [] : [LINE_CURRENT_OUTSIDE]),
  ...listIgnored(level, ref),
  ...(hasStandingStatus(level, ref) ? [LINE_STATUS] : []),
];

const END_OPTIONS = Object.freeze([
  Object.freeze({ value: NO_VALUE, text: "Delete script..." }),
  Object.freeze({ value: END_STANDING, text: "and stand (status 0)" }),
  Object.freeze({ value: END_WANDER, text: "and walk around (status 29)" }),
]);

const deleteMenu = (level, ref) => {
  const reason = checkDeleteScript(level, ref, END_STANDING);

  return control({
    id: "script-delete",
    kind: "select",
    label: NO_VALUE,
    hint: scriptDeleteHint(reason),
    reason,
    value: NO_VALUE,
    options: END_OPTIONS,
    edit: { type: EDIT_DELETE },
    valueName: "endState",
  });
};

const listScriptControls = (level, ref, { steps }) => {
  const last = steps.at(-1);
  const addReason = last === undefined ? LINE_NOT_SOUND : checkAddStep(level, last.index, STEP_WALK);

  return [addMenu("script-add", "Add a step...", scriptAddHint, addReason, last?.index ?? 0), deleteMenu(level, ref)];
};

const describeScript = (level, ref, script) => {
  const problems = listScriptProblems(level, ref);

  return {
    notes: listNotes(level, ref, script),
    warnings: listWarnings(level, ref, script),
    sections: [
      {
        title: null,
        notes: [],
        warnings: [],
        items: script.steps.map((step, order) => describeStep(level, ref, script, problems, step, order)),
        controls: listScriptControls(level, ref, script),
      },
    ],
  };
};

const createMenu = (level, ref) => {
  const reason = checkCreateScript(level, ref, STEP_WALK);

  return control({
    id: "script-create",
    kind: "select",
    label: NO_VALUE,
    hint: scriptCreateHint(reason),
    reason,
    value: NO_VALUE,
    options: menuOptions("Create a script..."),
    edit: { type: EDIT_CREATE },
    valueName: "stepType",
  });
};

const describeNoScript = (level, ref) => ({
  notes: [NOTE_NO_SCRIPT, describeFree(level)],
  warnings: listIgnored(level, ref),
  sections: [{ title: null, notes: [], warnings: [], items: [], controls: [createMenu(level, ref)] }],
});

const selectedPedestrian = (level, selection) =>
  selection?.kind === KIND_PEDESTRIAN && isUsed(level, entityOffset(selection)) ? { kind: selection.kind, index: selection.index } : null;

/*
  The Script panel for the selected pedestrian, or null when the selection is not a pedestrian. With a script, each
  step is an item with the controls of its type. Without one, the panel has the menu that creates a script.
  context is { selection, map, animation, tileTypes, loaded }.
*/
export const describeScriptPanel = (level, { selection }) => {
  const ref = selectedPedestrian(level, selection);

  if (ref === null) {
    return null;
  }

  const script = readScript(level, ref);

  return script === null ? describeNoScript(level, ref) : describeScript(level, ref, script);
};

const listSelectedSteps = (level, selection) => {
  const ref = selectedPedestrian(level, selection);

  return ref === null ? [] : readScript(level, ref)?.steps ?? [];
};

/*
  The edit that a drag of the marker of a step sends, for each step of the selected script that has a position:
  [{ stepIndex, edit }]. The page adds the new position in entity units to the edit.
*/
export const listScriptMarkerEdits = (level, selection) =>
  listSelectedSteps(level, selection)
    .filter(hasPosition)
    .map((step) => ({ stepIndex: step.index, edit: { type: EDIT_STEP_POSITION, index: step.index } }));

// The four sides of the zone of a step of type 8: 5 tiles along x and 7 tiles along z from the tile of the step
const zoneLines = ({ x, z, level }) => {
  const [minI, minJ] = [x, z].map((halfTile) => (halfTile >> HALF_TILES_PER_TILE_SHIFT) * UNITS_PER_TILE);
  const [maxI, maxJ] = [minI + ZONE_TILES_X * UNITS_PER_TILE, minJ + ZONE_TILES_Z * UNITS_PER_TILE];
  const corner = (tileI, tileJ) => ({ tileI, tileJ, tileK: level * UNITS_PER_LEVEL });
  const corners = [corner(minI, minJ), corner(maxI, minJ), corner(maxI, maxJ), corner(minI, maxJ)];

  return corners.map((from, position) => ({ from, to: corners[(position + 1) % corners.length], color: ZONE_COLOR, isOnTop: true }));
};

/*
  What the editor adds to the map for the script of the selected pedestrian: the zone of each step of type 8, as a
  rectangle of four lines at the level of the step
*/
export const describeScriptOverlay = (level, { selection }) => {
  const zones = listSelectedSteps(level, selection).filter((step) => step.type === STEP_WAIT_FOR_AGENT);

  return zones.length === 0 ? NO_OVERLAY : { lines: zones.flatMap(zoneLines), markers: [], rings: [] };
};
