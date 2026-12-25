import { planClone, planDelete, planMove, offsetPosition } from "./entity-tools.js";
import { commit } from "./history.js";

const NO_TEXT = "";

/*
  The edits of the selected entity that do not need the pointer: move by an offset, delete and clone.
  Each one takes the session of the editor (see buildSession in editor-state.js) and returns a patch of the editor
  state. A refused edit changes nothing but the notice, which gives the reason.
*/
const editSelection = (session, verb, plan) => {
  const { selectedEntity, present, history } = session;

  if (selectedEntity === null || session.gesture !== null) {
    return {};
  }

  const { level, ref, reason } = plan(present.level, selectedEntity);

  if (reason !== null) {
    return { notice: `Cannot ${verb} ${selectedEntity.kind} ${selectedEntity.index}: ${reason}` };
  }

  if (level === present.level) {
    return { notice: NO_TEXT };
  }

  return {
    notice: NO_TEXT,
    saveNote: NO_TEXT,
    history: commit(history, { ...present, level }),
    ...(ref === undefined ? {} : { selection: ref }),
  };
};

// offset is { tileI, tileJ, tileK }, each one optional
export const moveSelection = (session, offset) =>
  editSelection(session, "move", (level, entity) => planMove(level, session.scene.map, entity, offsetPosition(entity, offset)));

export const deleteSelection = (session) => editSelection(session, "delete", (level, entity) => planDelete(level, entity));

// The copy becomes the selection, so that the user can drag it at once
export const cloneSelection = (session) =>
  editSelection(session, "clone", (level, entity) => planClone(level, session.scene.map, entity));
