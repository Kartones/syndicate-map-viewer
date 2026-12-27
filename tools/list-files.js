import { readdir } from "node:fs/promises";

import { resolveInsideRoot } from "./root-folder.js";

/*
  Returns the names of the regular files of a folder. The list is empty when a symlink leads out of rootFolder.
*/
export const listFileNames = async (rootFolder, relativeFolder) => {
  const folder = await resolveInsideRoot(rootFolder, relativeFolder);

  if (folder === null) {
    return [];
  }

  const entries = await readdir(folder, { withFileTypes: true });

  return entries.filter((entry) => entry.isFile()).map(({ name }) => name);
};
