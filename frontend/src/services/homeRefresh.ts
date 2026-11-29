/** One controller per mounted actor. A pull during a focus refresh awaits the same result. */
export function createHomeRefresh() {
  let pending: Promise<void> | undefined;
  return (load: () => Promise<void>) => {
    if (!pending) pending = Promise.resolve().then(load).finally(() => { pending = undefined; });
    return pending;
  };
}
