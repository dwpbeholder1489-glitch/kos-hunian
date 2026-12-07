'use client';

import { useSyncExternalStore } from 'react';
import { getKeyboardViewport, subscribeKeyboardViewport } from './keyboard-layout';

const empty = () => null;

export function useKeyboardViewport(active = true) {
  const viewport = useSyncExternalStore(subscribeKeyboardViewport, getKeyboardViewport, empty);
  return active ? viewport : null;
}
