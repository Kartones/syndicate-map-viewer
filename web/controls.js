import { zoomActionForKey } from "./view-state.js";

const PANNING_CLASS = "panning";
const WHEEL_THROTTLE_MS = 60;
const ZOOM_IN = 1;
const ZOOM_OUT = -1;
const FORM_FIELD_SELECTOR = "select, input, textarea";

const attachPan = (canvas, onPan) => {
  let lastPosition = null;

  const handlePointerDown = (event) => {
    lastPosition = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add(PANNING_CLASS);
  };

  const handlePointerMove = (event) => {
    if (lastPosition === null) {
      return;
    }

    onPan(event.clientX - lastPosition.x, event.clientY - lastPosition.y);
    lastPosition = { x: event.clientX, y: event.clientY };
  };

  const handlePointerEnd = () => {
    lastPosition = null;
    canvas.classList.remove(PANNING_CLASS);
  };

  canvas.addEventListener("pointerdown", handlePointerDown);
  canvas.addEventListener("pointermove", handlePointerMove);
  canvas.addEventListener("pointerup", handlePointerEnd);
  canvas.addEventListener("pointercancel", handlePointerEnd);
};

const attachWheelZoom = (canvas, onWheelZoom) => {
  let lastZoomTime = -Infinity;

  const handleWheel = (event) => {
    event.preventDefault();

    if (event.deltaY === 0 || event.timeStamp - lastZoomTime < WHEEL_THROTTLE_MS) {
      return;
    }

    lastZoomTime = event.timeStamp;
    onWheelZoom(event.deltaY < 0 ? ZOOM_IN : ZOOM_OUT, { x: event.offsetX, y: event.offsetY });
  };

  canvas.addEventListener("wheel", handleWheel, { passive: false });
};

const isShortcutBlocked = (event) =>
  event.ctrlKey || event.metaKey || event.altKey || event.target.matches?.(FORM_FIELD_SELECTOR);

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

/*
  onPan(deltaX, deltaY) in CSS pixels, onWheelZoom(direction, pointer) with the pointer in canvas CSS pixels,
  onZoomAction(action) with one of the ZOOM_ACTION_* values of view-state.js
*/
export const attachControls = (canvas, { onPan, onWheelZoom, onZoomAction, onResize }) => {
  attachPan(canvas, onPan);
  attachWheelZoom(canvas, onWheelZoom);
  attachKeyboardZoom(onZoomAction);
  window.addEventListener("resize", onResize);
};
