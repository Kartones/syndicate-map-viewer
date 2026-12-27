/*
  Which files a save writes, for a history whose states are { map, level } (level is null without a level):
  the files that differ from the saved state. With no change, a save writes a copy of each loaded file.
*/
export const planSave = ({ present, saved }) => {
  const isMapDirty = present.map !== saved.map;
  const isLevelDirty = present.level !== saved.level;

  if (!isMapDirty && !isLevelDirty) {
    return { map: true, level: present.level !== null };
  }

  return { map: isMapDirty, level: isLevelDirty };
};
