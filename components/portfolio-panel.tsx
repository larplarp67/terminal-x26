'use client';

import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import type { Holding, PortfolioPerformance, PortfolioRange } from '@/lib/portfolio/types';
import { money, percent, rangeLabel } from '@/lib/format';
import { TrendChart } from './trend-chart';
import { BigNumber, ChangePill, Panel, Segmented, stagger } from './ui';
import { setPortfolioCode } from './use-portfolio-code';

export type PortfolioResponse = { holdings: Holding[]; performance: PortfolioPerformance | null };

const RANGE_OPTIONS: { value: PortfolioRange; label: string }[] = [
  { value: '1w', label: '1W' },
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '1y', label: '1Y' },
];
const RANGE_DAYS: Record<PortfolioRange, number> = { '1w': 7, '1m': 30, '3m': 91, '1y': 366 };

const signedMoney = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${money(Math.abs(v))}`;

export function PortfolioPanel({
  code,
  refreshKey,
  onAsk,
}: {
  code: string | null;
  refreshKey: string;
  onAsk: (text: string) => void;
}) {
  const requestKey = code ? `${code}:${refreshKey}` : null;
  const [result, setResult] = useState<{ key: string; data?: PortfolioResponse; error?: string } | null>(null);
  const [range, setRange] = useState<PortfolioRange>('1m');
  const [symbol, setSymbol] = useState('');
  const [shares, setShares] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!code || !requestKey) return;
    const ctrl = new AbortController();
    fetch('/api/portfolio', { headers: { 'x-portfolio-code': code }, signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        setResult({ key: requestKey, data: body as PortfolioResponse });
      })
      .catch((error: Error) => {
        if (!ctrl.signal.aborted) setResult({ key: requestKey, error: error.message || 'Your portfolio couldn’t load.' });
      });
    return () => ctrl.abort();
  }, [code, requestKey]);

  const data = result?.data ?? null;
  const loading = requestKey !== null && result?.key !== requestKey;
  const perf = data?.performance ?? null;
  const holdings = data?.holdings ?? [];

  const save = async (sym: string, count: number) => {
    if (!code || !requestKey) return;
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch('/api/portfolio', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-portfolio-code': code },
        body: JSON.stringify({ symbol: sym, shares: count }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'Couldn’t save that.');
      setResult({ key: requestKey, data: body as PortfolioResponse });
      return true;
    } catch (error) {
      setFormError((error as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const onAdd = async (e: FormEvent) => {
    e.preventDefault();
    const count = Number(shares);
    if (!symbol.trim() || !Number.isFinite(count) || count <= 0) {
      setFormError('Enter a ticker or name and a number of shares above 0.');
      return;
    }
    const existing = holdings.find((h) => h.symbol === symbol.trim().toUpperCase());
    if (await save(symbol.trim(), (existing?.shares ?? 0) + count)) {
      setSymbol('');
      setShares('');
    }
  };

  const asOf = perf ? new Date(perf.asOf).getTime() : 0;
  const points = perf?.series?.filter((p) => new Date(p.t).getTime() >= asOf - RANGE_DAYS[range] * 86_400_000) ?? [];
  const period = perf?.periods.find((p) => p.range === range) ?? null;

  return (
    <Panel
      id="portfolio"
      eyebrow="My portfolio"
      title={perf ? 'Your holdings' : 'Track what you own'}
      actions={
        perf ? <Segmented label="Portfolio period" options={RANGE_OPTIONS} value={range} onChange={setRange} /> : null
      }
    >
      {perf ? (
        <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
            <BigNumber value={perf.totalValue} prefix="$" className="text-4xl sm:text-5xl" />
            <ChangePill value={perf.dayChangePercent} className="mb-1.5" />
            <span className="tabular mb-1.5 text-xs text-dim">{signedMoney(perf.dayChange)} today</span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {perf.periods.map((p) => (
              <button
                key={p.range}
                type="button"
                onClick={() => setRange(p.range)}
                aria-pressed={p.range === range}
                className={`rounded-2xl border p-3 text-left transition-colors ${
                  p.range === range ? 'border-accent/50 bg-panel-soft' : 'border-border hover:bg-panel-soft'
                }`}
              >
                <div className="eyebrow text-[10px]">{rangeLabel(p.range)}</div>
                <div className={`tabular mt-1 text-lg font-light ${p.change > 0 ? 'text-up' : p.change < 0 ? 'text-down' : 'text-muted'}`}>
                  {percent(p.changePercent)}
                </div>
                <div className="tabular text-[11px] text-dim">{signedMoney(p.change)}</div>
              </button>
            ))}
          </div>

          <div className="mt-6">
            <TrendChart
              points={points}
              range={range === '1w' ? '1m' : range}
              currency="USD"
              label={`Portfolio value over the ${rangeLabel(range)}: ${period ? percent(period.changePercent) : ''}`}
            />
          </div>

          <ul className="mt-6 divide-y divide-border">
            {perf.holdings.map((h, i) => (
              <li key={h.symbol} className="rise-in flex items-center gap-3 py-3" style={stagger(i)}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-medium tracking-wide">{h.symbol}</span>
                    <span className="tabular text-xs text-dim">
                      {h.shares} × {money(h.price, h.currency)}
                    </span>
                  </div>
                  <div className="truncate text-xs text-muted">{h.name}</div>
                </div>
                <div className="text-right">
                  <div className="tabular text-sm">{money(h.value, h.currency)}</div>
                  <div className={`tabular text-[11px] ${(h.returns[range] ?? 0) >= 0 ? 'text-up' : 'text-down'}`}>
                    {percent(h.returns[range])} <span className="text-dim">{range.toUpperCase()}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save(h.symbol, 0)}
                  aria-label={`Remove ${h.symbol}`}
                  className="grid size-8 shrink-0 place-items-center rounded-full text-dim transition-colors hover:bg-panel-soft hover:text-down"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
          {perf.mixedCurrency ? (
            <p className="mt-2 text-[11px] text-dim">Some holdings trade in other currencies, so the total mixes currencies.</p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm leading-relaxed text-muted">
          {loading
            ? 'Loading your portfolio…'
            : result?.error
              ? result.error
              : 'Add the stocks or funds you own (or want to practice with). The dashboard will show how they’ve done over the past week, month, 3 months and year.'}
        </p>
      )}

      <form onSubmit={onAdd} className="mt-5 flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="pf-symbol">
          Ticker or name
        </label>
        <input
          id="pf-symbol"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          placeholder="Ticker or name, e.g. VOO"
          maxLength={60}
          autoComplete="off"
          className="min-w-0 flex-[2] rounded-full border border-border bg-shell px-4 py-2 text-sm placeholder:text-dim focus:border-accent/50 focus:outline-none"
        />
        <label className="sr-only" htmlFor="pf-shares">
          Shares
        </label>
        <input
          id="pf-shares"
          value={shares}
          onChange={(e) => setShares(e.target.value)}
          placeholder="Shares"
          inputMode="decimal"
          className="tabular w-24 min-w-0 flex-1 rounded-full border border-border bg-shell px-4 py-2 text-sm placeholder:text-dim focus:border-accent/50 focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving || !code}
          className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-opacity disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Add'}
        </button>
      </form>
      {formError ? <p className="mt-2 text-xs text-down">{formError}</p> : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-[11px] text-dim">Tracking only. This app never buys or sells anything.</p>
        {perf ? (
          <button
            type="button"
            onClick={() => onAsk('How is my portfolio doing?')}
            className="rounded-full border border-border px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent/50 hover:text-foreground"
          >
            Explain my portfolio
          </button>
        ) : null}
      </div>

      <VoiceOsLink code={code} />
    </Panel>
  );
}

const noSubscribe = () => () => {};

/**
 * One-time VoiceOS setup for this computer: the MCP address to add as a custom app, this
 * browser’s link code for its Authorization field, and switching to another computer’s code.
 */
function VoiceOsLink({ code }: { code: string | null }) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  const address = origin ? `${origin}/api/mcp` : null;
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState<'address' | 'code' | null>(null);
  const [other, setOther] = useState('');
  const [error, setError] = useState<string | null>(null);

  const copy = async (what: 'address' | 'code') => {
    const text = what === 'address' ? address : code && `Bearer ${code}`; // pasted as-is into VoiceOS
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      if (what === 'code') setRevealed(true);
    }
  };

  const useOther = (e: FormEvent) => {
    e.preventDefault();
    if (setPortfolioCode(other.trim().replace(/^Bearers+/i, ''))) {
      setOther('');
      setError(null);
    } else {
      setError('That doesn’t look like a link code.');
    }
  };

  const field = 'tabular min-w-0 flex-1 truncate rounded-full border border-border bg-shell px-3 py-2 font-mono text-[11px] text-silver';
  const copyButton = 'shrink-0 rounded-full bg-accent px-3 py-2 font-medium text-accent-foreground';
  const step = 'flex size-5 shrink-0 items-center justify-center rounded-full bg-panel text-[11px] text-foreground';

  return (
    <details className="group mt-4 rounded-2xl bg-panel-soft/60 px-4 py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between text-xs text-muted">
        <span>Set up VoiceOS on this computer</span>
        <span className="text-dim transition-transform group-open:rotate-45">+</span>
      </summary>
      <div className="mt-3 space-y-4 text-xs leading-relaxed text-muted">
        <p>Do this once on each computer that has VoiceOS. Each browser has its own private link code and portfolio.</p>
        <ol className="space-y-4">
          <li className="flex gap-3">
            <span className={step}>1</span>
            <div className="min-w-0 flex-1 space-y-2">
              <p>
                In VoiceOS, open <span className="text-foreground">Apps → App Store → Custom → Build anything → Create</span>,
                paste this address and press <span className="text-foreground">Generate</span>. Name the app{' '}
                <span className="text-foreground">project T3M</span>.
              </p>
              <div className="flex items-center gap-2">
                <code className={field}>{address ?? '…'}</code>
                <button type="button" onClick={() => void copy('address')} className={copyButton}>
                  {copied === 'address' ? 'Copied' : 'Copy address'}
                </button>
              </div>
            </div>
          </li>
          <li className="flex gap-3">
            <span className={step}>2</span>
            <div className="min-w-0 flex-1 space-y-2">
              <p>
                Copy your link code, then in VoiceOS open <span className="text-foreground">My Apps → project T3M → Edit</span>,
                paste it into <span className="text-foreground">Authorization</span> and Save. Keep it private: anyone with it can
                see your holdings.
              </p>
              <div className="flex items-center gap-2">
                <code className={field}>{code ? (revealed ? code : `${'•'.repeat(14)}${code.slice(-4)}`) : '…'}</code>
                <button type="button" onClick={() => setRevealed((v) => !v)} className="shrink-0 rounded-full border border-border px-3 py-2 hover:text-foreground">
                  {revealed ? 'Hide' : 'Show'}
                </button>
                <button type="button" onClick={() => void copy('code')} className={copyButton}>
                  {copied === 'code' ? 'Copied' : 'Copy for VoiceOS'}
                </button>
              </div>
            </div>
          </li>
          <li className="flex gap-3">
            <span className={step}>3</span>
            <p className="min-w-0 flex-1">
              Install this dashboard as an app (<span className="text-foreground">Install app</span> at the top, in Chrome or Edge) so
              VoiceOS can bring it up. Then hold your Agent Mode shortcut and say “Pull up my portfolio”.
            </p>
          </li>
        </ol>
        <form onSubmit={useOther} className="space-y-2 border-t border-border pt-3">
          <p>Want the portfolio from another computer here? Paste that computer’s code, then copy it into this computer’s VoiceOS again (step 2).</p>
          <div className="flex items-center gap-2">
            <input
              value={other}
              onChange={(e) => setOther(e.target.value)}
              placeholder="Link code from another computer"
              aria-label="Link code from another computer"
              className="min-w-0 flex-1 rounded-full border border-border bg-shell px-3 py-2 font-mono text-[11px] placeholder:font-sans placeholder:text-dim focus:outline-none"
            />
            <button type="submit" className="shrink-0 rounded-full border border-border px-3 py-2 hover:text-foreground">
              Use
            </button>
          </div>
        </form>
        {error ? <p className="text-down">{error}</p> : null}
      </div>
    </details>
  );
}
