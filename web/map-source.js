const EDITED_PREFIX = "edited/";
const EDITED_LABEL_SUFFIX = " (edited)";

/*
  A map source is the value of the Map selector: the file name for the original in the data folder,
  or "edited/" + the file name for the copy that the editor saved
*/
export const editedMapSource = (name) => `${EDITED_PREFIX}${name}`;

export const parseMapSource = (source) =>
  source.startsWith(EDITED_PREFIX)
    ? { name: source.slice(EDITED_PREFIX.length), isEdited: true }
    : { name: source, isEdited: false };

const optionsOfMap = (name, editedMaps) => {
  const original = { label: name, value: name };
  const edited = { label: `${name}${EDITED_LABEL_SUFFIX}`, value: editedMapSource(name) };

  return editedMaps.includes(name) ? [original, edited] : [original];
};

export const listMapOptions = ({ maps, editedMaps }) => maps.flatMap((name) => optionsOfMap(name, editedMaps));
