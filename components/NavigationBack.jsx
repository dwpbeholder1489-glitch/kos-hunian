'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ensureNavigation, navigation, subscribeNavigation } from '@/lib/navigation-runtime';

const currentView = () => navigation()?.entry().view ?? null;
const noView = () => null;
const hasBack = () => navigation()?.canBack() || false;
const noBack = () => false;

export function useNavigationBack(fallback) {
  const router = useRouter();
  return () => ensureNavigation()?.back(fallback, href => router.replace(href));
}

export function BackLink({ href, children, onClick, ...props }) {
  const back = useNavigationBack(href);
  return <a href={href} aria-label="Kembali" {...props} onClick={event => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    back();
  }}>{children}</a>;
}

export function HeaderBack({ fallback, className }) {
  const enabled = useSyncExternalStore(subscribeNavigation, hasBack, noBack);
  const path = usePathname();
  const back = useNavigationBack(fallback);
  if (!enabled && (!fallback || path === fallback)) return null;
  return <button type="button" className={className} title="Kembali" aria-label="Kembali" onClick={back}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 5-7 7 7 7M5 12h14" /></svg>
  </button>;
}

// onClose is kept current without unregistering the layer on every render.
export function useBackLayer(onClose, enabled = true) {
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);
  const requestClose = useRef(null);
  useLayoutEffect(() => {
    if (!enabled) return;
    const release = ensureNavigation()?.register(() => close.current?.());
    requestClose.current = release?.dismiss;
    return () => { requestClose.current = null; release?.(); };
  }, [enabled]);
  return () => { if (requestClose.current) requestClose.current(); else close.current?.(); };
}

// Explicit opt-in for serializable UI fields only: no server data, auth, files or secrets.
export function useNavigationState(key, initial, { carry = false } = {}) {
  const path = usePathname();
  const viewVersion = useSyncExternalStore(subscribeNavigation, currentView, noView);
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const init = () => typeof initialRef.current === 'function' ? initialRef.current() : initialRef.current;
  const getView = () => {
    const entry = navigation()?.entry();
    return entry?.href.split(/[?#]/)[0] === path ? entry.view : null;
  };
  const viewRef = useRef(null);
  const [value, setState] = useState(() => {
    const view = getView();
    const saved = view == null ? undefined : navigation()?.read(view, key);
    viewRef.current = view;
    return saved === undefined ? init() : saved;
  });
  useLayoutEffect(() => {
    const view = getView();
    if (view == null) return;
    if (viewRef.current !== view) {
      const hadView = viewRef.current !== null;
      viewRef.current = view;
      const saved = navigation()?.read(view, key);
      const next = saved !== undefined ? saved : hadView && !carry ? init() : value;
      if (!Object.is(next, value)) { setState(next); return; }
    }
    navigation()?.write(view, key, value);
  }, [key, path, value, viewVersion, carry]);
  return [value, setState];
}

// Same-route submodules are real navigation; list filters should instead use
// useNavigationState or replaceState so typing never fills browser history.
export function pushNavigationQuery(changes) {
  ensureNavigation();
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === undefined || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  }
  if (url.href !== window.location.href) window.history.pushState(null, '', url);
}
