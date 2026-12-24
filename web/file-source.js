const EDITED_PREFIX = "edited/";
const EDITED_LABEL_SUFFIX = " (edited)";

/*
  A source is the value of the Map or Level selector: the file name for the original in the data folder,
  or "edited/" + the file name for the copy that the editor saved
*/
export const editedSource = (name) => `${EDITED_PREFIX}${name}`;

export const parseSource = (source) =>
  source.startsWith(EDITED_PREFIX)
    ? { name: source.slice(EDITED_PREFIX.length), isEdited: true }
    : { name: source, isEdited: false };

const optionsOfFile = (name, editedNames) => {
  const original = { label: name, value: name };
  const edited = { label: `${name}${EDITED_LABEL_SUFFIX}`, value: editedSource(name) };

  return editedNames.includes(name) ? [original, edited] : [original];
};

export const listSourceOptions = (names, editedNames) => names.flatMap((name) => optionsOfFile(name, editedNames));
