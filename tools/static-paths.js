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

const isAllowed = (path) =>
  ALLOWED_FILES.includes(path) ||
  ALLOWED_FOLDERS.some((folder) => path.startsWith(folder));

/*
  Returns the file path relative to the repository root, or null when the request must be rejected.
  The check is lexical on the decoded path: node_modules/three is a symlink, so a realpath check would reject it.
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

export const getContentType = (filePath) =>
  CONTENT_TYPES[extname(filePath).toLowerCase()] ?? DEFAULT_CONTENT_TYPE;

const selectFiles = (fileNames, pattern) =>
  fileNames.filter((name) => pattern.test(name)).sort();

export const groupDataFiles = (fileNames) => ({
  maps: selectFiles(fileNames, MAP_FILE_PATTERN),
  palettes: selectFiles(fileNames, PALETTE_FILE_PATTERN),
  games: selectFiles(fileNames, GAME_FILE_PATTERN),
});
