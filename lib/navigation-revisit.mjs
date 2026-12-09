// One, tenant-keyed, short-lived in-memory snapshot for quick route revisits.
// The caller must still refresh from the source and reject unauthorized data.
export function createRevisitCache(ttl, clock = Date.now) {
  let snapshot;
  return {
    read(key) {
      if (!snapshot || !key || key !== snapshot.key) return null;
      if (clock() - snapshot.time >= ttl) { snapshot = undefined; return null; }
      return snapshot.value;
    },
    write(key, value) {
      if (key) snapshot = { key, value, time:clock() };
    },
  };
}
