// One ledger per document. Browser history remains the source of traversal;
 // this metadata distinguishes real routes, Next replacements and overlay slots.
export const HISTORY_KEY = '__prasaraNavigationV1';
export const hrefOf = url => url.pathname + url.search + url.hash;
export function safeFallback(href, base) {
  if (!href) return null;
  try {
    const current = new URL(base), next = new URL(href, current);
    return next.origin === current.origin && /^https?:$/.test(next.protocol) && hrefOf(next) !== hrefOf(current)
      ? hrefOf(next) : null;
  } catch { return null; }
}

export function createLedger(documentId, href) {
  let serial = 0, boundary = 0;
  const entries = new Map();
  const store = entry => { entries.set(entry.index, entry); return entry; };
  const first = store({ documentId, boundary, index: 0, view: ++serial, href, layers: [] });
  const addressable = entry => entry?.documentId === documentId && entries.get(entry.index)?.view === entry.view;
  return {
    first,
    stamp(current, href, kind, layers = []) {
      const push = kind === 'page' || kind === 'layer';
      const index = current.index + (push ? 1 : 0);
      if (push) for (const old of entries.keys()) { if (old >= index) entries.delete(old); }
      return store({ documentId, boundary, index, href, layers,
        view: kind === 'page' || kind === 'boundary' || (kind === 'replace' && current.href.split(/[?#]/)[0] !== href.split(/[?#]/)[0])
          ? ++serial : current.view });
    },
    newBoundary() { boundary++; },
    resolve(entry) { return addressable(entry) ? entries.get(entry.index) : null; },
    previous(entry) {
      for (let i = entry.index - 1; i >= 0; i--) {
        const candidate = entries.get(i);
        if (!candidate || candidate.boundary !== entry.boundary) break;
        if (candidate.view !== entry.view) return candidate;
      }
      return null;
    },
    step(entry, dir) {
      const next = entries.get(entry.index + dir);
      return next?.boundary === entry.boundary ? next : null;
    },
  };
}
