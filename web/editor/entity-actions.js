import {
  offsetPosition,
  planClone,
  planDelete,
  planField,
  planGiveWeapon,
  planMove,
  planRemoveWeapon,
  planRetarget,
} from "./entity-tools.js";
import { commit } from "./history.js";

const NO_TEXT = "";

/*
  The edits of the selected entity that do not need the pointer: move by an offset, delete, clone, a change of a
  field, the weapons of a pedestrian and the target of an objective.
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

// field is a FIELD_* name of parsers/game-fields.js
export const setSelectionField = (session, { field, value }) =>
  editSelection(session, "change", (level, entity) => planField(level, entity, field, value, session.scene.animation));

export const giveSelectionWeapon = (session, { subtype }) =>
  editSelection(session, "give a weapon to", (level, entity) => planGiveWeapon(level, entity, subtype));

export const removeSelectionWeapon = (session, { index }) =>
  editSelection(session, "remove a weapon of", (level, entity) => planRemoveWeapon(level, entity, index));

// The selected entity becomes the target of the objective
export const retargetObjective = (session, { index }) =>
  editSelection(session, `make objective ${index} name`, (level, entity) => planRetarget(level, index, entity));
