'use client';

import { useSyncExternalStore } from 'react';
import { CODE_PATTERN } from '@/lib/portfolio/types';

// Each browser gets a private random link code. The portfolio is saved on the server under
// that code, and the VoiceOS plugin uses the same code to read it and to drive this dashboard.

const KEY = 'terminal-x26:portfolio-code';
let memoryCode: string | null = null; // used when localStorage is blocked
const listeners = new Set<() => void>();

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Read (and on first use create) this browser's link code. Browser only. */
export function readPortfolioCode(): string {
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored && CODE_PATTERN.test(stored)) return stored;
    const code = memoryCode ?? newCode();
    window.localStorage.setItem(KEY, code);
    return code;
  } catch {
    memoryCode ??= newCode();
    return memoryCode;
  }
}

export function setPortfolioCode(code: string): boolean {
  const value = code.trim();
  if (!CODE_PATTERN.test(value)) return false;
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    memoryCode = value;
  }
  listeners.forEach((l) => l());
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The link code, or null during server render and hydration. */
export function usePortfolioCode(): string | null {
  return useSyncExternalStore(subscribe, readPortfolioCode, () => null);
}
