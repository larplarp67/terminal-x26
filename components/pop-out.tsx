'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PortfolioResponse } from './portfolio-panel';
import { money } from '@/lib/format';
import { BigNumber, ChangePill } from './ui';
import { INSTALL_CHANGE_EVENT } from '@/lib/install-app';

// The floating mini dashboard: Chrome's Document Picture-in-Picture window stays on top of every
// other window, so what VoiceOS pulls up stays visible while the student works elsewhere.
// https://developer.chrome.com/docs/web-platform/document-picture-in-picture

type DocumentPip = { requestWindow(options?: { width?: number; height?: number }): Promise<Window> };
const documentPip = () => (window as Window & { documentPictureInPicture?: DocumentPip }).documentPictureInPicture;

const noSubscribe = () => () => {};

/** Whether this browser can open the floating window (Chrome and Edge 116+ on desktop). */
export function usePopOutSupported(): boolean {
  return useSyncExternalStore(noSubscribe, () => !!documentPip(), () => false);
}

/** Open the floating window with the page's styles. Call it from a click handler. */
export async function openPopOut(): Promise<Window | null> {
  let pip: Window | undefined;
  try {
    pip = await documentPip()?.requestWindow({ width: 420, height: 640 });
  } catch {
    return null; // blocked (no click, popups off) or the browser refused
  }
  if (!pip) return null;
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      if (sheet.href) {
        const link = pip.document.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        pip.document.head.append(link);
      } else {
        const style = pip.document.createElement('style');
        style.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
        pip.document.head.append(style);
      }
    } catch {
      // a stylesheet from another origin can't be read; skip it
    }
  }
  pip.document.title = 'terminal x26';
  pip.document.documentElement.className = document.documentElement.className;
  pip.document.body.className = 'min-h-full overflow-y-auto scroll-thin';
  return pip;
}

/** Render children into the floating window. */
export function PopOutPortal({ pip, children }: { pip: Window; children: ReactNode }) {
  return createPortal(children, pip.document.body);
}

/** Compact portfolio card for the floating window. */
export function MiniPortfolio({ code, refreshKey }: { code: string | null; refreshKey: string }) {
  const requestKey = code ? `${code}:${refreshKey}` : null;
  const [result, setResult] = useState<{ key: string; data?: PortfolioResponse; error?: boolean } | null>(null);

  useEffect(() => {
    if (!code || !requestKey) return;
    const ctrl = new AbortController();
    fetch('/api/portfolio', { headers: { 'x-portfolio-code': code }, signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        setResult({ key: requestKey, data: (await res.json()) as PortfolioResponse });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setResult({ key: requestKey, error: true });
      });
    return () => ctrl.abort();
  }, [code, requestKey]);

  const perf = result?.key === requestKey ? (result.data?.performance ?? null) : null;
  return (
    <section className="panel p-4">
      <div className="eyebrow mb-2">My portfolio</div>
      {perf ? (
        <>
          <div className="mb-3 flex flex-wrap items-end gap-x-3 gap-y-1">
            <BigNumber value={perf.totalValue} prefix="$" className="text-3xl" />
            <ChangePill value={perf.dayChangePercent} className="mb-1" />
            <span className="mb-1 text-xs text-dim">today</span>
          </div>
          <ul className="divide-y divide-border text-sm">
            {perf.holdings.slice(0, 8).map((h) => (
              <li key={h.symbol} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate">
                  <span className="font-medium">{h.symbol}</span>
                  <span className="ml-2 text-dim">{h.shares} sh</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="tabular-nums text-muted">{money(h.value, h.currency)}</span>
                  <ChangePill value={h.dayChangePercent} />
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted">
          {!code
            ? 'Your portfolio isn’t linked in this browser.'
            : result?.key === requestKey && result.error
              ? 'Your portfolio couldn’t load.'
              : result?.key === requestKey
                ? 'Your portfolio is empty. Say “Add 3 shares of Apple to my portfolio”.'
                : 'Loading your portfolio…'}
        </p>
      )}
    </section>
  );
}

type InstallPromptEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type InstallWindow = Window & { __x26Install?: { prompt: InstallPromptEvent | null; installed: boolean } };

// The prompt is captured by INSTALL_CAPTURE_SCRIPT (lib/install-app.ts), which app/layout.tsx runs before React loads.
const installState = () => (window as InstallWindow).__x26Install;

function subscribeInstall(onChange: () => void) {
  const standalone = window.matchMedia('(display-mode: standalone)');
  window.addEventListener(INSTALL_CHANGE_EVENT, onChange);
  standalone.addEventListener('change', onChange);
  return () => {
    window.removeEventListener(INSTALL_CHANGE_EVENT, onChange);
    standalone.removeEventListener('change', onChange);
  };
}

/** 'hidden': not Chrome/Edge, already the installed app, or just installed. 'prompt': Chrome's dialog is ready. 'manual': use Chrome's menu. */
function installSnapshot(): 'hidden' | 'prompt' | 'manual' {
  if (!('onbeforeinstallprompt' in window)) return 'hidden';
  if (window.matchMedia('(display-mode: standalone)').matches) return 'hidden';
  const state = installState();
  if (state?.installed) return 'hidden';
  return state?.prompt ? 'prompt' : 'manual';
}

/**
 * Installing the dashboard as its own app (Chrome and Edge). `show` says whether to offer it;
 * `install()` opens Chrome's install dialog and returns false when Chrome has none ready
 * (then point the student to Chrome's menu).
 */
export function useInstallApp(): { show: boolean; install: () => Promise<boolean> } {
  const mode = useSyncExternalStore(subscribeInstall, installSnapshot, () => 'hidden' as const);
  return {
    show: mode !== 'hidden',
    install: async () => {
      const state = installState();
      const event = state?.prompt;
      if (!state || !event) return false;
      state.prompt = null; // a prompt event can only be used once
      await event.prompt();
      window.dispatchEvent(new Event(INSTALL_CHANGE_EVENT));
      return true;
    },
  };
}
