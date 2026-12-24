const DEFAULT_MAX_UNDO_STEPS = 200;

/*
  Undo history of immutable states. A state is compared by identity: the editor commits one state for each gesture.
  saved is the state that the last save wrote (or the state that was loaded).
*/
export const createHistory = (state) => ({ past: [], present: state, future: [], saved: state });

export const commit = (history, state, maxUndoSteps = DEFAULT_MAX_UNDO_STEPS) => {
  if (state === history.present) {
    return history;
  }

  return {
    ...history,
    past: [...history.past, history.present].slice(-maxUndoSteps),
    present: state,
    future: [],
  };
};

export const canUndo = (history) => history.past.length > 0;

export const canRedo = (history) => history.future.length > 0;

export const undo = (history) => {
  if (!canUndo(history)) {
    return history;
  }

  return {
    ...history,
    past: history.past.slice(0, -1),
    present: history.past.at(-1),
    future: [history.present, ...history.future],
  };
};

export const redo = (history) => {
  if (!canRedo(history)) {
    return history;
  }

  return {
    ...history,
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
};

export const markSaved = (history, state) => ({ ...history, saved: state });

export const isDirty = (history) => history.present !== history.saved;
