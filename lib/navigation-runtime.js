import { createLedger, HISTORY_KEY, hrefOf, safeFallback } from './navigation-history.mjs';

let instance;
const observers = new Set();
export const subscribeNavigation = fn => { observers.add(fn); return () => observers.delete(fn); };
let notifying = false;
const publish = () => {
  if (notifying) return;
  notifying = true;
  queueMicrotask(() => { notifying = false; observers.forEach(fn => fn()); });
};
const rel = () => hrefOf(new URL(window.location.href));
export const navigation = () => instance;

export function ensureNavigation() {
  if (instance || typeof window === 'undefined') return instance;
  const h = window.history;
  const push = h.pushState.bind(h), replace = h.replaceState.bind(h);
  const ledger = createLedger(globalThis.crypto?.randomUUID?.() || Math.random().toString(36), rel());
  let current = ledger.first, currentScope, layerSerial = 0, transition = false, timer = 0;
  let restoreView = null, restoreInteraction = null;
  const active = new Map(), state = new Map(), scroll = new Map();
  const marker = (data, entry) => ({ ...(data ?? {}), [HISTORY_KEY]: entry });
  const save = (map, id, value) => {
    if (map.has(id)) map.delete(id);
    map.set(id, value);
    if (map.size > 64) map.delete(map.keys().next().value);
  };
  replace(marker(h.state, current), '', undefined);
  if ('scrollRestoration' in h) h.scrollRestoration = 'manual';

  function clearTravel() { transition = false; clearTimeout(timer); }
  function travel(delta) {
    if (!delta || transition) return false;
    transition = true;
    timer = setTimeout(clearTravel, 1000);
    h.go(delta);
    return true;
  }
  function change(entry) { current = entry; publish(); }
  function wrap(kind, fn) {
    return (data, unused, value) => {
      const href = value == null ? rel() : hrefOf(new URL(value, window.location.href));
      if (href === current.href) return (kind === 'push' ? replace : fn)(marker(data, current), unused, value);
      cancelRestore();
      const old = current;
      const samePath = old.href.split(/[?#]/)[0] === href.split(/[?#]/)[0];
      const next = ledger.stamp(current, href, kind === 'push' ? 'page' : 'replace', kind === 'replace' && samePath ? old.layers : []);
      const result = fn(marker(data, next), unused, value);
      clearTravel();
      closeOutside(old, next);
      change(next);
      return result;
    };
  }
  h.pushState = wrap('push', push);
  h.replaceState = wrap('replace', replace);

  function closeOutside(old, next) {
    for (const id of [...old.layers].reverse()) {
      if (next.layers.includes(id)) continue;
      const close = active.get(id);
      if (close) { active.delete(id); queueMicrotask(close); }
    }
  }
  function cancelRestore() { restoreInteraction?.(); restoreInteraction = null; restoreView = null; }
  function remember(event) {
    if (restoreView === current.view || current.layers.some(id => active.has(id))) return;
    const element = event.target;
    const name = element === document ? 'window' : element?.getAttribute?.('data-nav-scroll');
    if (!name) return;
    const positions = scroll.get(current.view) ?? new Map();
    positions.set(name, name === 'window' ? [window.scrollX, window.scrollY] : [element.scrollLeft, element.scrollTop]);
    save(scroll, current.view, positions);
  }
  document.addEventListener('scroll', remember, { capture: true, passive: true });
  function restore(entry) {
    cancelRestore();
    const positions = scroll.get(entry.view) || new Map([['window', [0, 0]]]);
    restoreView = entry.view;
    let frame, stable = 0;
    const deadline = performance.now() + 3000;
    const release = () => {
      cancelAnimationFrame(frame);
      for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.removeEventListener(name, cancelRestore, true);
    };
    restoreInteraction = release;
    for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(name, cancelRestore, { capture: true, passive: true, once: true });
    const paint = () => {
      if (current.view !== entry.view) return cancelRestore();
      const shell = document.querySelector('[data-nav-path]');
      if (shell && shell.getAttribute('data-nav-path') !== entry.href.split(/[?#]/)[0] && performance.now() < deadline) {
        frame = requestAnimationFrame(paint);
        return;
      }
      let ready = true;
      for (const [name, [x,y]] of positions) {
        if (name === 'window') {
          ready &&= document.documentElement.scrollHeight >= y + window.innerHeight || y === 0;
          window.scrollTo({ left: x, top: y, behavior: 'instant' });
        } else {
          const el = Array.from(document.querySelectorAll('[data-nav-scroll]')).find(el => el.getAttribute('data-nav-scroll') === name);
          if (el) { ready &&= el.scrollHeight >= y + el.clientHeight || y === 0; el.scrollTo({ left: x, top: y, behavior: 'instant' }); }
          else ready = false;
        }
      }
      stable = ready ? stable + 1 : 0;
      if (stable < 6 && performance.now() < deadline) frame = requestAnimationFrame(paint); else cancelRestore();
    };
    frame = requestAnimationFrame(paint);
  }

  window.addEventListener('popstate', event => {
    clearTravel();
    const previous = current;
    const next = ledger.resolve(event.state?.[HISTORY_KEY]);
    if (!next) return; // native behavior at document / external boundary
    if (next.boundary !== previous.boundary) {
      event.stopImmediatePropagation();
      travel(previous.index - next.index); // never re-enter a prior tenant by Back or Forward
      return;
    }
    const direction = Math.sign(next.index - previous.index);
    const livePrevious = previous.layers.some(id => active.has(id));
    const lost = previous.layers.some(id => active.has(id) && !next.layers.includes(id));
    const liveNext = next.layers.some(id => active.has(id));
    closeOutside(previous, next);
    if (next.view === previous.view && next.href === previous.href && !lost) {
      // Only skip known empty duplicate slots. Never skip a live lower layer or exit the app.
      const further = ledger.step(next, direction);
      if (further && (!liveNext || livePrevious)) {
        current = next;
        event.stopImmediatePropagation();
        travel(direction);
        return;
      }
    }
    change(next);
    if (next.view !== previous.view) restore(next);
  }, { capture: true });

  function boundary(scope) {
    if (scope === currentScope) return;
    const initial = currentScope === undefined;
    currentScope = scope;
    if (initial) return;
    cancelRestore();
    state.clear();
    scroll.clear();
    if (current.layers.length) closeOutside(current, { layers: [] });
    ledger.newBoundary();
    const entry = ledger.stamp(current, rel(), 'boundary');
    replace(marker(h.state, entry), '', undefined);
    change(entry);
  }
  instance = {
    entry: () => current,
    canBack: () => current.layers.some(id => active.has(id)) || !!ledger.previous(current),
    boundary,
    register(close) {
      const id = ++layerSerial;
      active.set(id, close);
      const layers = current.layers.filter(layer => active.has(layer));
      const reuse = layers.length !== current.layers.length;
      const next = ledger.stamp(current, rel(), reuse ? 'reuse' : 'layer', [...layers, id]);
      (reuse ? replace : push)(marker(h.state, next), '', undefined);
      change(next);
      const release = () => { if (active.delete(id)) publish(); };
      release.dismiss = () => { if (current.layers.filter(layer => active.has(layer)).at(-1) === id) travel(-1); };
      return release;
    },
    back(fallback, navigate) {
      if (transition) return;
      const live = current.layers.filter(id => active.has(id));
      if (live.length) { travel(-1); return; }
      const target = ledger.previous(current);
      if (target) { travel(target.index - current.index); return; }
      const safe = safeFallback(fallback, window.location.href);
      if (safe) navigate(safe);
    },
    read(view, key) { return state.get(view)?.get(key); },
    write(view, key, value) {
      if (!view) return;
      const record = state.get(view) || new Map();
      record.set(key, value);
      save(state, view, record);
    },
  };
  publish();
  return instance;
}
