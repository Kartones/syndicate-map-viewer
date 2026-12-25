export const NO_BYTES = 0;

const MAX_DISCARDED_BYTES = 8 * 1024 * 1024;

/*
  Reads the request to its end and returns the body, or null when it is larger than maxBytes. A client gets the answer
  only after the server read its whole body, so a larger body is read and dropped. Above MAX_DISCARDED_BYTES the
  connection is closed with no answer.
*/
export const readBody = async (request, maxBytes) => {
  const chunks = [];
  let size = 0;

  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;

    if (size > MAX_DISCARDED_BYTES) {
      request.destroy();

      return null;
    }

    if (size <= maxBytes) {
      chunks.push(chunk);
    }
  }

  return size > maxBytes ? null : Buffer.concat(chunks);
};
