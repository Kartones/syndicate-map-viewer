import { decompressRnc } from "../parsers/rnc-decompressor.js";

const DATA_URL = "/data";
const FILE_LIST_URL = "/api/files";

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

export const fetchFileList = async () => (await fetchOk(FILE_LIST_URL)).json();
