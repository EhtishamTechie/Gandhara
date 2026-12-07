/**
 * index.html starts the first data request of some pages (see the
 * earlyData plugin in vite.config.js) while the app's code is still
 * downloading. A query uses that response once, then fetches normally.
 */
export const earlyOr = async (path, fetcher) => {
  const early = window.__early?.[path];
  if (early) {
    delete window.__early[path];
    try {
      return await early;
    } catch {
      /* the early request failed: fetch normally */
    }
  }
  return fetcher();
};
