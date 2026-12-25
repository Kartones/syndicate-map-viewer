import { extname } from "node:path";

const INDEX_PATH = "web/index.html";
const ALLOWED_FILES = ["/constants.js"];
const ALLOWED_FOLDERS = [
  "/web/",
  "/parsers/",
  "/entities/",
  "/utils/",
  "/node_modules/three/build/",
  "/data/",
];
const HIDDEN_SEGMENT_PREFIX = ".";
const TEST_FILE_SUFFIX = ".test.js";
const FORBIDDEN_CHARACTERS = /[\\\0]/;

const DEFAULT_CONTENT_TYPE = "application/octet-stream";
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const MAP_FILE_PATTERN = /^MAP\d+\.DAT$/;
const PALETTE_FILE_PATTERN = /^HPAL\d+\.DAT$/;
const GAME_FILE_PATTERN = /^GAME\d+\.DAT$/;

// The only names that the editor can save and read back
const EDITED_MAP_FILE_PATTERN = /^MAP\d{2}\.DAT$/;
const EDITED_GAME_FILE_PATTERN = /^GAME\d{2}\.DAT$/;
const EDITABLE_FILE_PATTERNS = Object.freeze([EDITED_MAP_FILE_PATTERN, EDITED_GAME_FILE_PATTERN]);

const decodePath = (urlPath) => {
  try {
    return decodeURIComponent(urlPath);
  } catch {
    return null;
  }
};

// Empty segments, "." and ".." (traversal) and dotfiles such as .DS_Store
const isForbiddenSegment = (segment) =>
  segment === "" || segment.startsWith(HIDDEN_SEGMENT_PREFIX);

const isLexicallySafe = (path) => {
  if (!path.startsWith("/") || FORBIDDEN_CHARACTERS.test(path)) {
    return false;
  }

  const segments = path.slice(1).split("/");

  return !segments.some(isForbiddenSegment);
};

// The page never loads a test file
const isTestFile = (path) => path.toLowerCase().endsWith(TEST_FILE_SUFFIX);

const isAllowed = (path) =>
  ALLOWED_FILES.includes(path) ||
  (ALLOWED_FOLDERS.some((folder) => path.startsWith(folder)) && !isTestFile(path));

/*
  Returns the file path relative to the repository root, or null when the request must be rejected.
  The check is lexical on the decoded path and does not read the disk, so it does not see symlinks:
  resolveInsideRoot of root-folder.js refuses a symlink that leads out of the repository.
*/
export const resolveRequestPath = (urlPath) => {
  if (urlPath === "/") {
    return INDEX_PATH;
  }

  const path = decodePath(urlPath);

  if (path === null || !isLexicallySafe(path) || !isAllowed(path)) {
    return null;
  }

  return path.slice(1);
};

/*
  Returns the name of an edited file for a URL path of the form prefix + name, or null when the request must be rejected.
  The name is decoded one time and must match one of the editable name patterns as a whole,
  so it cannot hold a path separator, a traversal or a second extension.
*/
export const resolveEditedFileName = (urlPath, prefix) => {
  if (!urlPath.startsWith(prefix)) {
    return null;
  }

  const name = decodePath(urlPath.slice(prefix.length));
  const isEditable = name !== null && EDITABLE_FILE_PATTERNS.some((pattern) => pattern.test(name));

  return isEditable ? name : null;
};

export const isEditedGameFileName = (name) => EDITED_GAME_FILE_PATTERN.test(name);

export const getContentType = (filePath) =>
  CONTENT_TYPES[extname(filePath).toLowerCase()] ?? DEFAULT_CONTENT_TYPE;

const selectFiles = (fileNames, pattern) =>
  fileNames.filter((name) => pattern.test(name)).sort();

export const groupDataFiles = (fileNames, editedFileNames = []) => ({
  maps: selectFiles(fileNames, MAP_FILE_PATTERN),
  palettes: selectFiles(fileNames, PALETTE_FILE_PATTERN),
  games: selectFiles(fileNames, GAME_FILE_PATTERN),
  editedMaps: selectFiles(editedFileNames, EDITED_MAP_FILE_PATTERN),
  editedGames: selectFiles(editedFileNames, EDITED_GAME_FILE_PATTERN),
});
