// Memory only. A new authenticated workspace scope owns a separate instance.
export function createRequestCache({ max = 16, ttl = 30_000, now = Date.now } = {}) {
  const entries = new Map();
  return {
    get(key, load, cacheable = () => true) {
      const existing = entries.get(key);
      if (existing && existing.expires > now()) {
        entries.delete(key);
        entries.set(key, existing);
        return existing.promise;
      }
      if (existing) entries.delete(key);
      const entry = { expires: Infinity, promise: null };
      entry.promise = Promise.resolve().then(load).then((value) => {
        if (cacheable(value)) entry.expires = now() + ttl;
        else if (entries.get(key) === entry) entries.delete(key);
        return value;
      }, (error) => {
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
      });
      entries.set(key, entry);
      while (entries.size > max) entries.delete(entries.keys().next().value);
      return entry.promise;
    },
  };
}
