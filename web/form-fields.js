const FORM_FIELD_SELECTOR = "select, input, textarea";

/*
  True for a keyboard event whose target is a selector or a field: the key then belongs to that control
*/
export const isFormField = (event) => event.target.matches?.(FORM_FIELD_SELECTOR) ?? false;
