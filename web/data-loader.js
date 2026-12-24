import { decompressRnc } from "../parsers/rnc-decompressor.js";

const DATA_URL = "/data";
const EDITED_URL = "/edited";
const SAVE_URL = "/api/edited";
const FILE_LIST_URL = "/api/files";
const SAVE_CONTENT_TYPE = "application/octet-stream";

const fetchOk = async (url) => {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Cannot load ${url}: HTTP ${response.status}`);
  }

  return response;
};

/*
  decompressRnc returns the input unchanged when it is not RNC encoded
*/
export const fetchDataFile = async (name) => {
  const response = await fetchOk(`${DATA_URL}/${encodeURIComponent(name)}`);

  return decompressRnc(new Uint8Array(await response.arrayBuffer()));
};

/*
  A file that the editor saved in output/edited. It is never compressed.
*/
export const fetchEditedFile = async (name) => {
  const response = await fetchOk(`${EDITED_URL}/${encodeURIComponent(name)}`);

  return new Uint8Array(await response.arrayBuffer());
};

export const saveEditedFile = async (name, bytes) => {
  const response = await fetch(`${SAVE_URL}/${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: { "Content-Type": SAVE_CONTENT_TYPE },
    body: bytes,
  });

  if (!response.ok) {
    throw new Error(`Cannot save ${name}: HTTP ${response.status}`);
  }
};

export const fetchFileList = async () => (await fetchOk(FILE_LIST_URL)).json();
