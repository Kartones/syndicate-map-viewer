const DEFAULT_PORT = 8080;
const MIN_PORT = 1;
const MAX_PORT = 65535;
const DIGITS_PATTERN = /^\d+$/;

/*
  Returns the port for the value of the PORT variable, or throws a RangeError when the value is not a port
*/
export const parsePort = (value = "") => {
  if (value === "") {
    return DEFAULT_PORT;
  }

  const port = DIGITS_PATTERN.test(value) ? Number(value) : NaN;

  if (port >= MIN_PORT && port <= MAX_PORT) {
    return port;
  }

  throw new RangeError(`PORT must be an integer from ${MIN_PORT} to ${MAX_PORT}, got "${value}"`);
};
