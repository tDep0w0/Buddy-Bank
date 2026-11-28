/** Apply results only from the newest request for a view. */
export function createLatestRequest() {
  let generation = 0;
  return {
    start() {
      const started = ++generation;
      return () => started === generation;
    },
    invalidate() { generation += 1; },
  };
}
