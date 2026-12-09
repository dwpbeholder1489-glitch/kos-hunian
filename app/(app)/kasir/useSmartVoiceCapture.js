'use client';

import { useEffect, useRef, useState } from 'react';
import { createVoiceCapture } from '@/lib/kasir-voice-capture.mjs';

const nativeRecognition = () => typeof window === 'undefined'
  ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null;

export default function useSmartVoiceCapture({ enabled, onCommand, onNotice, canSubmit }) {
  const [supported, setSupported] = useState(null);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const controller = useRef(null);
  const latest = useRef(null);
  latest.current = { enabled, onCommand, onNotice, canSubmit };

  useEffect(() => {
    setSupported(Boolean(nativeRecognition()));
    const instance = createVoiceCapture({
      makeRecognition: () => new (nativeRecognition())(),
      onCommand: (text, alternatives) => { if (latest.current.enabled) latest.current.onCommand?.(text, alternatives); },
      onNotice: (text) => latest.current.onNotice?.(text),
      onTranscript: setTranscript,
      onListening: setListening,
      canSubmit: (text, alternatives) => Boolean(latest.current.enabled && latest.current.canSubmit?.(text, alternatives)),
    });
    controller.current = instance;
    const hide = () => {
      if (document.visibilityState === 'hidden') instance.stop();
    };
    const leave = () => instance.stop();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      controller.current = null;
      instance.stop();
    };
  }, []);

  useEffect(() => {
    if (!enabled) controller.current?.stop();
  }, [enabled]);

  const start = () => {
    if (!latest.current.enabled) return;
    if (!nativeRecognition()) {
      latest.current.onNotice?.('Browser ini tidak mendukung mikrofon Kasir. Gunakan pencarian manual.');
      return;
    }
    controller.current?.start();
  };
  const stop = () => controller.current?.stop();
  const reset = () => controller.current?.reset();

  return { supported, listening, transcript, start, stop, reset };
}
