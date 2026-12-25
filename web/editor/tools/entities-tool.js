import { toEntityOffset } from "../../projection.js";
import { offsetPosition, planMove } from "../entity-tools.js";
import { HIT_ENTITY, pickEntity } from "../picking.js";
import { defineTool } from "./tool.js";

const NO_TEXT = "";

const pickEntityAt = ({ visibleEntities, scene, point }) =>
  pickEntity(visibleEntities, scene.composedFrames, scene.map, point)?.entity ?? null;

const pickEntityHit = (session) => {
  const entity = pickEntityAt(session);

  return entity === null ? null : { kind: HIT_ENTITY, entity };
};

// A press selects the entity under the pointer, or nothing. A drag then moves that entity.
const pressEntity = (session) => {
  const entity = pickEntityAt(session);
  const selection = { selection: entity, notice: NO_TEXT };

  if (entity === null) {
    return selection;
  }

  const gesture = { toolId: "entities", source: session.present, state: session.present, entity, startPoint: session.point };

  return { ...selection, gesture };
};

// The entity moves from its position at the start of the drag, on the plane of its altitude
const dragEntity = (session) => {
  const { gesture, point, scene } = session;
  const { source, entity, startPoint } = gesture;
  const offset = toEntityOffset({ x: point.x - startPoint.x, y: point.y - startPoint.y });
  const { level, reason } = planMove(source.level, scene.map, entity, offsetPosition(entity, offset));

  if (reason !== null) {
    return { notice: `Cannot move it there: ${reason}` };
  }

  return { notice: NO_TEXT, gesture: { ...gesture, state: level === source.level ? source : { ...source, level } } };
};

/*
  Selects an entity of the level and moves it with a drag. It does not act on tiles.
*/
export const entitiesTool = defineTool({
  id: "entities",
  label: "Entities",
  key: "n",
  pick: pickEntityHit,
  press: pressEntity,
  drag: dragEntity,
});
