const NO_POINTER = "";

/*
  True for a click that a pointer made. The Enter and Space keys also make a click on a focused button, with a click
  count (detail) of 0 and no pointer type.
*/
export const isPointerClick = ({ detail, pointerType = NO_POINTER }) => detail > 0 || pointerType !== NO_POINTER;
