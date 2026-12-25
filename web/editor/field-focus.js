const ENTER_KEY = "Enter";

let isPointerInUse = false;

document.addEventListener("pointerdown", () => { isPointerInUse = true; }, true);
document.addEventListener("keydown", () => { isPointerInUse = false; }, true);

/*
  A keydown handler for a field with a typed value: Enter sends the value, because the field then loses the focus and
  the browser fires its change event. The keys of the tools work again after that.
*/
export const leaveFieldOnEnter = (event) => {
  if (event.key === ENTER_KEY) {
    event.target.blur();
  }
};

/*
  Takes the focus from a selector or a checkbox that the pointer changed, so that the keys of the tools work again.
  A user of the keyboard keeps the focus and goes on with Tab.
*/
export const releasePointerFocus = (element) => {
  if (isPointerInUse) {
    element.blur();
  }
};
