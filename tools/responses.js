const TEXT_CONTENT_TYPE = "text/plain; charset=utf-8";
const COMMON_HEADERS = Object.freeze({
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
});

export const isHeadRequest = (request) => request.method === "HEAD";

export const writeHeaders = (response, status, contentType, contentLength, extraHeaders = {}) =>
  response.writeHead(status, {
    ...COMMON_HEADERS,
    "Content-Type": contentType,
    "Content-Length": contentLength,
    ...extraHeaders,
  });

export const sendBody = (request, response, status, contentType, body, extraHeaders) => {
  writeHeaders(response, status, contentType, Buffer.byteLength(body), extraHeaders);
  response.end(isHeadRequest(request) ? undefined : body);
};

export const sendStatus = (request, response, status, message, extraHeaders) =>
  sendBody(request, response, status, TEXT_CONTENT_TYPE, message, extraHeaders);
