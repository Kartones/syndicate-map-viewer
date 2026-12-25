const LOCAL_HOST_NAMES = ["127.0.0.1", "localhost"];
const DEFAULT_HTTP_PORT = 80;

const listOwnHosts = (port) =>
  LOCAL_HOST_NAMES.flatMap((name) => (port === DEFAULT_HTTP_PORT ? [name, `${name}:${port}`] : [`${name}:${port}`]));

/*
  With DNS rebinding, a page of another site uses its own host name for 127.0.0.1, and the Host header shows that name
*/
export const isOwnHost = (request) => listOwnHosts(request.socket.localPort).includes(request.headers.host);
