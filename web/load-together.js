/*
  Takes a list of promises and returns one promise for each: it has the same result or the same error, but it settles
  only when all loads of the list have settled. Thus the page can show the results in one frame.
*/
export const loadTogether = (loads) => {
  const allSettled = Promise.allSettled(loads);

  return loads.map((load) => allSettled.then(() => load));
};
