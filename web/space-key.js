const KEY_DOWN = "keydown";

/*
  True when the space key counts as down after a key event of that key. A press in a form field types a space, so it
  does not count. A release always counts, because the focus can move to a form field while the key is down.
*/
export const isSpaceDownAfter = (wasDown, { type, isInFormField }) => type === KEY_DOWN && (wasDown || !isInFormField);
