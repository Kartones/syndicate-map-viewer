/*
  Returns a function that runs load() at the first call and gives every caller the same promise.
  A failed load is forgotten, so the next call tries again.
*/
export const createLoadOnce = (load) => {
  let pending = null;

  const forgetAndRethrow = (error) => {
    pending = null;
    throw error;
  };

  return () => {
    pending ??= Promise.resolve().then(load).catch(forgetAndRethrow);

    return pending;
  };
};
