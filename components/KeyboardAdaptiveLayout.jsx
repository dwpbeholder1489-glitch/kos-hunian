'use client';

import { useEffect } from 'react';
import { installKeyboardLayout } from '@/lib/keyboard-layout';

export default function KeyboardAdaptiveLayout() {
  useEffect(installKeyboardLayout, []);
  return null;
}
