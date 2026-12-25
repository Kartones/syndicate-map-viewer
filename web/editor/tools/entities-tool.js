import { stepPosition } from "../../../parsers/game-scripts.js";
import { toEntityOffset } from "../../projection.js";
import { offsetPosition, planMove, planWalkPoint } from "../entity-tools.js";
import { pickStepMarker } from "../level-overlay.js";
import { HIT_ENTITY, HIT_STEP, pickEntity } from "../picking.js";
import { defineTool } from "./tool.js";

const NO_TEXT = "";
const TOOL_ID = "entities";
const UNITS_PER_HALF_TILE_SHIFT = 7;

const pickEntityAt = ({ visibleEntities, scene, point }) =>
  pickEntity(visibleEntities, scene.composedFrames, scene.map, point)?.entity ?? null;

// The markers of the scripts are drawn over the entities, so a marker wins
const pickMarkerAt = ({ stepMarkers, scene, point }) => pickStepMarker(stepMarkers, scene.map, point);

const pickHit = (session) => {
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

const toHalfTile = ({ tileI, tileJ }) => ({ x: tileI >> UNITS_PER_HALF_TILE_SHIFT, z: tileJ >> UNITS_PER_HALF_TILE_SHIFT });

// A press on the marker of a step starts a drag of that step. It keeps the selection, which shows the script.
const pressMarker = (session, marker) => {
  const { step } = marker;
  const { reason } = planWalkPoint(session.present.level, session.scene.map, step.index, { x: step.x, z: step.z });

  return reason === null ? { notice: NO_TEXT, gesture: startGesture(session, { marker }) } : { notice: `Cannot move step ${step.index}: ${reason}` };
};

// A press selects the entity under the pointer, or nothing. A drag then moves that entity.
const pressEntity = (session) => {
  const entity = pickEntityAt(session);
  const selection = { selection: entity, notice: NO_TEXT };

  return entity === null ? selection : { ...selection, gesture: startGesture(session, { entity }) };
};

const press = (session) => {
  const marker = pickMarkerAt(session);

  return marker === null ? pressEntity(session) : pressMarker(session, marker);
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
  const { gesture, scene } = session;
  const { step } = gesture.marker;
  const halfTile = toHalfTile(offsetPosition(stepPosition(step), dragOffset(session)));

  return applyPlan(gesture, planWalkPoint(gesture.source.level, scene.map, step.index, halfTile));
};

const drag = (session) => (session.gesture.marker === undefined ? dragEntity(session) : dragMarker(session));

/*
  Selects an entity of the level and moves it with a drag. A drag of the marker of a walk step of a script moves
  that step. It does not act on tiles.
*/
export const entitiesTool = defineTool({
  id: TOOL_ID,
  label: "Entities",
  key: "n",
  pick: pickHit,
  press,
  drag,
});
