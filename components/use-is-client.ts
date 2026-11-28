'use client';

import { useSyncExternalStore } from 'react';

const noopSubscribe = () => () => {};

/** False on the server and during hydration, true afterwards. Use for values that depend on "now". */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
