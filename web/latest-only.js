const OUTDATED = Object.freeze({ isLatest: false, value: undefined });

/*
  Returns a function that runs async tasks and tells if a newer task started while one was running.
  The result (or the error) of an outdated task is dropped, so an old load cannot replace a newer selection.
*/
export const createLatestOnly = () => {
  let latestId = 0;

  return async (task) => {
    const id = ++latestId;
    const isLatest = () => id === latestId;

    try {
      const value = await task();

      return isLatest() ? { isLatest: true, value } : OUTDATED;
    } catch (error) {
      if (isLatest()) {
        throw error;
      }

      return OUTDATED;
    }
  };
};
