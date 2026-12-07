export const editableSelector = [
  'input:not([readonly]):not(:disabled):is(:not([type]), [type=text], [type=search], [type=email], [type=url], [type=tel], [type=password], [type=number])',
  'textarea:not([readonly]):not(:disabled)',
  '[contenteditable]:not([contenteditable=false])',
].join(', ');

const screenSelector = 'dialog[open], [data-keyboard-screen]';
const managedSelector = screenSelector + ', [data-keyboard-form], form';
const viewportKeys = ['width', 'height', 'top', 'left', 'bottom', 'occlusion'];
const actionsSelector = '[data-keyboard-actions], button.primary, button.cta, button[type=submit], form > button:not([type]), footer, .row:has(> button:is(.primary, .cta, [type=submit]))';
const fieldGap = 8;

export function keyboardGeometry({ layoutWidth, layoutHeight, visual, restingHeight, touch, focused, wasOpen }) {
  const height = visual?.height ?? layoutHeight;
  const width = visual?.width ?? layoutWidth;
  const top = visual?.offsetTop ?? 0;
  const left = visual?.offsetLeft ?? 0;
  const bottom = Math.max(0, layoutHeight - top - height);
  const undisplacedHeight = Math.max(layoutHeight, touch && focused ? restingHeight : 0);
  const threshold = Math.max(85, undisplacedHeight * 0.13);
  const keyboard = (focused || wasOpen) && Math.abs((visual?.scale ?? 1) - 1) < 0.02
    && undisplacedHeight - height > threshold;
  return { height, width, top, left, bottom, occlusion: Math.max(0, layoutHeight - height), keyboard };
}

export function scrollDelta(top, bottom, visibleTop, visibleBottom) {
  if (bottom - top > visibleBottom - visibleTop) return top - visibleTop;
  if (top < visibleTop) return top - visibleTop;
  if (bottom > visibleBottom) return bottom - visibleBottom;
  return 0;
}

let snapshot = null;
const listeners = new Set();
export const getKeyboardViewport = () => snapshot;
export const subscribeKeyboardViewport = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function editable(element) {
  const field = element instanceof Element ? element.closest(editableSelector) : null;
  return field?.matches('[inputmode=none]') ? null : field;
}

function scrollParents(element) {
  const screen = element.closest(screenSelector);
  const parents = [];
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (/auto|scroll|overlay/.test(getComputedStyle(parent).overflowY)) parents.push(parent);
    if (parent === screen) break;
  }
  if (!screen && document.scrollingElement) parents.push(document.scrollingElement);
  return parents;
}

function revealField(element, viewport) {
  if (!element?.getClientRects().length) return;
  const root = document.scrollingElement;
  const activeSurface = element.closest(screenSelector) || element.closest('[data-keyboard-form], form') || document;
  const actions = [...activeSurface.querySelectorAll(actionsSelector)].filter((action) => {
    if (action.contains(element) || !action.getClientRects().length) return false;
    const style = getComputedStyle(action);
    return (style.position === 'sticky' || style.position === 'fixed') && style.bottom !== 'auto';
  });
  for (const parent of scrollParents(element)) {
    const rect = parent === root ? { top: viewport.top, bottom: viewport.top + viewport.height } : parent.getBoundingClientRect();
    let bottom = Math.min(rect.bottom, viewport.top + viewport.height);
    const padding = parent === root ? 0 : parseFloat(getComputedStyle(parent).paddingBottom) || 0;
    const actionEdge = bottom - padding - 2;
    for (const action of actions) {
      const area = action.getBoundingClientRect();
      if (area.bottom >= actionEdge && area.top < bottom && area.top > rect.top) bottom = area.top;
    }
    const top = Math.max(rect.top, viewport.top);
    if (bottom - top <= 2 * fieldGap) continue;
    const field = element.getBoundingClientRect();
    const delta = scrollDelta(field.top, field.bottom, top + fieldGap, bottom - fieldGap);
    if (Math.abs(delta) > 1) parent.scrollBy({ top: delta, behavior: 'instant' });
  }
}

export function installKeyboardLayout() {
  const root = document.documentElement;
  const visual = window.visualViewport;
  const touch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  let frame = 0;
  let restoreFrame = 0;
  let restingHeight = window.innerHeight;
  let restingWidth = window.innerWidth;
  let focused = editable(document.activeElement);
  let positions = new Map();
  let mounted = true;
  let observed = null;
  let revealRequested = true;
  let userScrolling = false;
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;

  function observe(field) {
    if (!observer || field === observed) return;
    observed = field;
    observer.disconnect();
    if (!field) return;
    const screen = field.closest(screenSelector);
    for (const parent of scrollParents(field)) {
      if (parent !== document.scrollingElement) observer.observe(parent);
    }
    for (const part of screen?.querySelectorAll('[data-smart-sheet-assist], [data-keyboard-footer]') || []) observer.observe(part);
  }

  function capture(field) {
    if (!field?.closest(managedSelector)) return;
    for (const parent of scrollParents(field)) {
      if (!positions.has(parent)) positions.set(parent, parent.scrollTop);
    }
  }

  function update() {
    const current = editable(document.activeElement);
    if (current !== focused) {
      focused = current;
      capture(focused);
    }
    observe(focused);
    const layoutWidth = window.innerWidth;
    const layoutHeight = window.innerHeight;
    if (Math.abs(layoutWidth - restingWidth) > 60 && Math.abs((visual?.scale ?? 1) - 1) < 0.02) {
      restingWidth = layoutWidth;
      restingHeight = layoutHeight;
    }
    const previous = snapshot;
    const next = keyboardGeometry({ layoutWidth, layoutHeight, visual, restingHeight, touch, focused, wasOpen: previous?.keyboard });
    if (!next.keyboard && !focused) restingHeight = layoutHeight;
    if (!previous || Object.keys(next).some((key) => next[key] !== previous[key])) {
      snapshot = next;
      for (const key of viewportKeys) {
        root.style.setProperty(`--keyboard-viewport-${key}`, `${next[key]}px`);
      }
      root.toggleAttribute('data-keyboard-open', next.keyboard);
      listeners.forEach((notify) => notify());
    }

    if (next.keyboard) {
      cancelAnimationFrame(restoreFrame);
      // A visual-viewport pan is part of scrolling, not a request to move focus back.
      if (!userScrolling && focused?.closest(managedSelector)
        && (revealRequested || !previous?.keyboard || Math.abs(next.height - previous.height) > 1)) {
        capture(focused);
        revealField(focused, next);
      }
    } else if (previous?.keyboard) {
      const restore = positions;
      positions = new Map();
      // Let CSS remove the keyboard insets before restoring the old scroll offsets.
      restoreFrame = requestAnimationFrame(() => {
        if (!mounted || snapshot?.keyboard) return;
        for (const [parent, scrollTop] of restore) {
          if (parent.isConnected) parent.scrollTo({ top: scrollTop, behavior: 'instant' });
        }
      });
    } else if (!focused) {
      positions.clear();
    }
    if (!next.keyboard) userScrolling = false;
    revealRequested = false;
  }

  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  }

  function onUserScroll() {
    if (!snapshot?.keyboard) return;
    userScrolling = true;
    positions.clear();
  }

  function focusChanged(event) {
    if (event.type === 'focusin') {
      revealRequested = true;
      userScrolling = false;
      if (!snapshot?.keyboard) positions.clear();
      focused = editable(event.target);
      capture(focused);
    }
    schedule();
  }

  // A pointer event precedes the browser's automatic scroll on focus.
  function beforeFocus(event) {
    if (snapshot?.keyboard) return;
    const field = editable(event.target) || editable(event.target.closest?.('label')?.control);
    if (!field) return;
    positions.clear();
    capture(field);
    // Preserve the captured offsets when the same field receives focus.
    focused = field;
  }

  function onFocus(event) {
    if (!snapshot?.keyboard && editable(event.target) === focused) {
      schedule();
      return;
    }
    focusChanged(event);
  }

  capture(focused);
  update();
  visual?.addEventListener('resize', schedule);
  visual?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  document.addEventListener('visibilitychange', schedule);
  document.addEventListener('pointerdown', beforeFocus, true);
  document.addEventListener('touchmove', onUserScroll, { passive: true, capture: true });
  document.addEventListener('wheel', onUserScroll, { passive: true, capture: true });
  document.addEventListener('focusin', onFocus);
  document.addEventListener('focusout', focusChanged);
  return () => {
    mounted = false;
    observer?.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(restoreFrame);
    visual?.removeEventListener('resize', schedule);
    visual?.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('pageshow', schedule);
    document.removeEventListener('visibilitychange', schedule);
    document.removeEventListener('pointerdown', beforeFocus, true);
    document.removeEventListener('touchmove', onUserScroll, true);
    document.removeEventListener('wheel', onUserScroll, true);
    document.removeEventListener('focusin', onFocus);
    document.removeEventListener('focusout', focusChanged);
    root.removeAttribute('data-keyboard-open');
    for (const key of viewportKeys) root.style.removeProperty(`--keyboard-viewport-${key}`);
    snapshot = null;
    listeners.forEach((notify) => notify());
  };
}
