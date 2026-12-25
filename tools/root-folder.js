import { mkdir, realpath } from "node:fs/promises";
import { dirname, join, sep } from "node:path";

/*
  Returns the real path of a file or folder below rootFolder, or null when a symlink leads out of rootFolder.
  Throws the error of realpath when the path does not exist.
*/
export const resolveInsideRoot = async (rootFolder, relativePath) => {
  const realRoot = await realpath(rootFolder);
  const realFilePath = await realpath(join(rootFolder, relativePath));

  return realFilePath.startsWith(realRoot + sep) ? realFilePath : null;
};

/*
  Creates the folder when it is missing and returns its real path, or null when a symlink leads out of rootFolder.
  It checks each level before it creates the next one, so it never creates a folder outside rootFolder.
*/
export const ensureFolderInsideRoot = async (rootFolder, relativeFolder) => {
  const parentFolder = dirname(relativeFolder);

  if (parentFolder !== "." && (await ensureFolderInsideRoot(rootFolder, parentFolder)) === null) {
    return null;
  }

  await mkdir(join(rootFolder, relativeFolder), { recursive: true });

  return resolveInsideRoot(rootFolder, relativeFolder);
};
