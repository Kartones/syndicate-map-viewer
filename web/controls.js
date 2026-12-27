import { isPointerClick } from "./focus-return.js";
import { isFormField } from "./form-fields.js";
import { isSpaceDownAfter } from "./space-key.js";
import { GESTURE_EDIT, GESTURE_PAN, ZOOM_IN, ZOOM_OUT, zoomActionForKey } from "./view-state.js";

const PANNING_CLASS = "panning";
const WHEEL_THROTTLE_MS = 60;
const SPACE_KEY = " ";
const BUTTON_SELECTOR = "button";

const toPoint = (event) => ({ x: event.offsetX, y: event.offsetY });

/*
  Returns a function that tells if the space key is down. The default action of the key (scroll, press of the
  focused button) is stopped, because space + drag pans.
*/
const trackSpaceKey = () => {
  let isDown = false;

  const handleKey = (event) => {
    if (event.key !== SPACE_KEY) {
      return;
    }

    const isInFormField = isFormField(event);

    isDown = isSpaceDownAfter(isDown, { type: event.type, isInFormField });

    if (!isInFormField) {
      event.preventDefault();
    }
  };

  window.addEventListener("keydown", handleKey);
  window.addEventListener("keyup", handleKey);
  window.addEventListener("blur", () => { isDown = false; });

  return () => isDown;
};

const attachPointer = (canvas, { onPan, gestureFor, onEditStart, onEditMove, onEditEnd, onHover }) => {
  const isSpaceDown = trackSpaceKey();
  let gesture = null;
  let lastPosition = null;

  const handlePointerDown = (event) => {
    const press = { button: event.button, isSpaceDown: isSpaceDown(), isShiftDown: event.shiftKey };

    gesture = gestureFor(press);

    if (gesture === null) {
      return;
    }

    lastPosition = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    // Takes the keyboard back from a selector, so that the keys of the tools work after a press on the map
    canvas.focus();

    if (gesture === GESTURE_EDIT) {
      return onEditStart(toPoint(event), press);
    }

    canvas.classList.add(PANNING_CLASS);
  };

  const handlePointerMove = (event) => {
    if (gesture === GESTURE_PAN) {
      onPan(event.clientX - lastPosition.x, event.clientY - lastPosition.y);
      lastPosition = { x: event.clientX, y: event.clientY };
    }

    if (gesture === GESTURE_EDIT) {
      onEditMove(toPoint(event));
    }

    onHover(toPoint(event));
  };

  const handlePointerEnd = () => {
    if (gesture === GESTURE_EDIT) {
      onEditEnd();
    }

    gesture = null;
    lastPosition = null;
    canvas.classList.remove(PANNING_CLASS);
  };

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", handlePointerEnd);
  canvas.addEventListener("pointercancel", handlePointerEnd);
  canvas.addEventListener("pointerleave", () => onHover(null));
  // The right button pans, so it does not open the menu
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
};

const attachWheelZoom = (canvas, onWheelZoom) => {
  let lastZoomTime = -Infinity;

  const handleWheel = (event) => {
    event.preventDefault();

    if (event.deltaY === 0 || event.timeStamp - lastZoomTime < WHEEL_THROTTLE_MS) {
      return;
    }

    lastZoomTime = event.timeStamp;
    onWheelZoom(event.deltaY < 0 ? ZOOM_IN : ZOOM_OUT, toPoint(event));
  };

  canvas.addEventListener("wheel", handleWheel, { passive: false });
};

const isShortcutBlocked = (event) => event.ctrlKey || event.metaKey || event.altKey || isFormField(event);

const attachKeyboardZoom = (onZoomAction) => {
  const handleKeyDown = (event) => {
    const action = isShortcutBlocked(event) ? null : zoomActionForKey(event.key);

    if (action === null) {
      return;
    }

    event.preventDefault();
    onZoomAction(action);
  };

  window.addEventListener("keydown", handleKeyDown);
};

// A button that keeps the focus after a click would repeat its action at the next Enter or Space key.
// A click from the keyboard leaves the focus on the button, so that a keyboard user keeps the place.
const attachFocusReturn = (canvas) => {
  document.addEventListener("click", (event) => {
    if (isPointerClick(event) && event.target.closest?.(BUTTON_SELECTOR)) {
      canvas.focus();
    }
  });
};

/*
  Follows each change of the device pixel ratio, for example when the window moves to a different monitor. A query
  matches one ratio only, so each change needs a new query.
*/
const watchPixelRatio = (onChange) => {
  const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);

  const handleChange = () => {
    onChange();
    watchPixelRatio(onChange);
  };

  query.addEventListener("change", handleChange, { once: true });
};

/*
  onPan(deltaX, deltaY) in CSS pixels, onWheelZoom(direction, pointer) with the pointer in canvas CSS pixels,
  onZoomAction(action) with one of the ZOOM_ACTION_* values of view-state.js.
  gestureFor({ button, isSpaceDown, isShiftDown }) tells what a press starts: a pan, an edit gesture or nothing (view-state.js).
  An edit gesture calls onEditStart(pointer, press), onEditMove(pointer), onEditEnd(). onHover(pointer) follows each move, with null when the
  pointer leaves the canvas. onResize() follows a change of the size of the window or of the device pixel ratio.
*/
export const attachControls = (canvas, { onWheelZoom, onZoomAction, onResize, ...pointerHandlers }) => {
  attachPointer(canvas, pointerHandlers);
  attachWheelZoom(canvas, onWheelZoom);
  attachKeyboardZoom(onZoomAction);
  attachFocusReturn(canvas);
  window.addEventListener("resize", onResize);
  watchPixelRatio(onResize);
};
