'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

// Browser Web Speech API: free, no API key. Speech-to-text works in Chrome, Edge and Safari
// (Chrome and Edge send audio to their own cloud recognizer). Firefox has no recognition,
// so the UI falls back to typing. Text-to-speech works in all modern browsers.

type RecognitionResultList = ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;

type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: { resultIndex: number; results: RecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type RecognitionCtor = new () => RecognitionLike;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => {};

/** True only in browsers that support speech recognition; false during SSR. */
export function useRecognitionSupported(): boolean {
  return useSyncExternalStore(noopSubscribe, () => getRecognitionCtor() !== null, () => false);
}

const ERROR_MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser’s site settings, or type instead.',
  'service-not-allowed': 'Voice input isn’t available in this browser. Try Chrome, Edge or Safari, or type instead.',
  'no-speech': 'I didn’t hear anything. Tap the mic and try again.',
  'audio-capture': 'No microphone found. Plug one in or type your question.',
  network: 'Voice recognition needs an internet connection. Try again or type instead.',
};

export function useSpeechRecognition(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const transcriptRef = useRef('');
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor || recognitionRef.current) return;

    const recognition = new Ctor();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false; // stop after the student pauses
    recognition.maxAlternatives = 1;
    transcriptRef.current = '';

    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) finalText += result[0].transcript;
        else interimText += result[0].transcript;
      }
      transcriptRef.current = finalText;
      setInterim((finalText + interimText).trim());
    };

    recognition.onerror = (event) => {
      if (event.error !== 'aborted') {
        setError(ERROR_MESSAGES[event.error] ?? 'Voice input stopped unexpectedly. Try again or type instead.');
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
      setInterim('');
      const text = transcriptRef.current.trim();
      if (text) onFinalRef.current(text);
    };

    setError(null);
    setListening(true);
    recognitionRef.current = recognition;
    recognition.start();
  }, []);

  const stop = useCallback(() => recognitionRef.current?.stop(), []);

  return { listening, interim, error, start, stop };
}

// --- Text to speech ---

/** Turn the assistant's markdown-ish answer into something pleasant to hear. */
function toSpeakable(text: string): string {
  return text
    .replace(/\*\*|__|`|#+\s/g, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\^GSPC/g, 'S and P 500')
    .replace(/\bS&P\b/g, 'S and P')
    .replace(/(\d)%/g, '$1 percent')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speak(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const utterance = new SpeechSynthesisUtterance(toSpeakable(text));
  utterance.lang = 'en-US';
  utterance.rate = 1.02;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

const SPEAK_KEY = 'terminal-x26:speak-answers';

// Tiny external store so the toggle survives reloads without setState-in-effect.
let speakOverride: boolean | null = null; // used when localStorage is blocked
const speakListeners = new Set<() => void>();

function readSpeak(): boolean {
  if (speakOverride !== null) return speakOverride;
  try {
    return window.localStorage.getItem(SPEAK_KEY) !== '0';
  } catch {
    return true;
  }
}

function subscribeSpeak(listener: () => void) {
  speakListeners.add(listener);
  return () => speakListeners.delete(listener);
}

function writeSpeak(next: boolean) {
  try {
    window.localStorage.setItem(SPEAK_KEY, next ? '1' : '0');
  } catch {
    speakOverride = next; // storage blocked (private mode)
  }
  if (!next) stopSpeaking();
  speakListeners.forEach((l) => l());
}

/** Current value of the toggle, for use inside callbacks. */
export const isSpeakAnswersOn = () => (typeof window === 'undefined' ? false : readSpeak());

/** "Read answers aloud" toggle, remembered per browser. Defaults to on. */
export function useSpeakAnswers(): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(subscribeSpeak, readSpeak, () => true);
  return [value, writeSpeak];
}
