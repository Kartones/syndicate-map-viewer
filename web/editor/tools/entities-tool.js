import { hasPosition, stepPosition } from "../../../parsers/game-scripts.js";
import { toEntityOffset } from "../../projection.js";
import { offsetPosition, planMove } from "../entity-tools.js";
import { pickStepMarker } from "../level-overlay.js";
import { HIT_ENTITY, HIT_MARKER, HIT_STEP, pickEntity } from "../picking.js";
import { EDIT_STEP_POSITION } from "../script-edits.js";
import { defineTool } from "./tool.js";

const NO_TEXT = "";
const TOOL_ID = "entities";
const REASON_NO_POSITION = "only a step with a position can move";

const pickEntityAt = ({ visibleEntities, scene, point }) =>
  pickEntity(visibleEntities, scene.composedFrames, scene.map, point)?.entity ?? null;

// The markers of the scripts are drawn over the entities, so a marker wins
const pickMarkerAt = ({ stepMarkers, scene, point }) => pickStepMarker(stepMarkers, scene.map, point);

// A marker of a panel that carries an edit, for example the position of an order. It is drawn after the scripts.
const pickEditMarkerAt = ({ editMarkers, scene, point }) => pickStepMarker(editMarkers, scene.map, point);

const pickHit = (session) => {
  if (pickEditMarkerAt(session) !== null) {
    return { kind: HIT_MARKER };
  }

  const marker = pickMarkerAt(session);

  if (marker !== null) {
    return { kind: HIT_STEP, marker };
  }

  const entity = pickEntityAt(session);

  return entity === null ? null : { kind: HIT_ENTITY, entity };
};

const startGesture = (session, target) => ({
  toolId: TOOL_ID,
  source: session.present,
  state: session.present,
  startPoint: session.point,
  ...target,
});

// The edit of the Script panel that puts a step at a position in entity units (see script-edits.js)
const planStepPosition = (session, level, step, position) =>
  hasPosition(step) ? session.planEdit(level, { type: EDIT_STEP_POSITION, index: step.index, position }) : { level, reason: REASON_NO_POSITION };

// A press on the marker of a step starts a drag of that step. It keeps the selection, which shows the script.
const pressMarker = (session, marker) => {
  const { step } = marker;
  const { reason } = planStepPosition(session, session.present.level, step, stepPosition(step));

  return reason === null ? { notice: NO_TEXT, gesture: startGesture(session, { marker }) } : { notice: `Cannot move step ${step.index}: ${reason}` };
};

// A press selects the entity under the pointer, or nothing. A drag then moves that entity.
const pressEntity = (session) => {
  const entity = pickEntityAt(session);
  const selection = { selection: entity, notice: NO_TEXT };

  return entity === null ? selection : { ...selection, gesture: startGesture(session, { entity }) };
};

const pressStepOrEntity = (session) => {
  const marker = pickMarkerAt(session);

  return marker === null ? pressEntity(session) : pressMarker(session, marker);
};

// A press on a marker of a panel starts a drag of that marker. It keeps the selection.
const press = (session) => {
  const editMarker = pickEditMarkerAt(session);

  return editMarker === null ? pressStepOrEntity(session) : { notice: NO_TEXT, gesture: startGesture(session, { editMarker }) };
};

const dragOffset = ({ gesture, point }) =>
  toEntityOffset({ x: point.x - gesture.startPoint.x, y: point.y - gesture.startPoint.y });

const applyPlan = (gesture, { level, reason }) => {
  if (reason !== null) {
    return { notice: `Cannot move it there: ${reason}` };
  }

  const { source } = gesture;

  return { notice: NO_TEXT, gesture: { ...gesture, state: level === source.level ? source : { ...source, level } } };
};

// The entity moves from its position at the start of the drag, on the plane of its altitude
const dragEntity = (session) => {
  const { gesture, scene } = session;
  const position = offsetPosition(gesture.entity, dragOffset(session));

  return applyPlan(gesture, planMove(gesture.source.level, scene.map, gesture.entity, position));
};

// The step moves from its position at the start of the drag to the half tile under the pointer, on its level
const dragMarker = (session) => {
  const { gesture } = session;
  const { step } = gesture.marker;

  return applyPlan(gesture, planStepPosition(session, gesture.source.level, step, offsetPosition(stepPosition(step), dragOffset(session))));
};

// The marker moves from its position at the start of the drag, and its edit gets the new position
const dragEditMarker = (session) => {
  const { gesture } = session;
  const { position, edit } = gesture.editMarker;

  return applyPlan(gesture, session.planEdit(gesture.source.level, { ...edit, position: offsetPosition(position, dragOffset(session)) }));
};

const dragStepOrEntity = (session) => (session.gesture.marker === undefined ? dragEntity(session) : dragMarker(session));

const drag = (session) => (session.gesture.editMarker === undefined ? dragStepOrEntity(session) : dragEditMarker(session));

/*
  Selects an entity of the level and moves it with a drag. A drag of the marker of a walk step of a script moves
  that step, and a drag of a marker of a panel sends the edit of that marker. It does not act on tiles.
*/
export const entitiesTool = defineTool({
  id: TOOL_ID,
  label: "Entities",
  key: "n",
  pick: pickHit,
  press,
  drag,
});
