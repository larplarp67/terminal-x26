import 'server-only';
import { getQuotes, searchSymbols } from '@/lib/market';
import { getPortfolioPerformance } from './performance';
import { readHoldings, writeHoldings } from './store';
import { MAX_HOLDINGS, type Holding, type PortfolioPerformance } from './types';

export type PortfolioState = { holdings: Holding[]; performance: PortfolioPerformance | null };

export async function loadPortfolio(code: string, { includeSeries = false } = {}): Promise<PortfolioState> {
  const holdings = await readHoldings(code);
  return {
    holdings,
    performance: holdings.length ? await getPortfolioPerformance(holdings, { includeSeries }) : null,
  };
}

const TICKER = /^[\^A-Za-z0-9.=-]{1,15}$/;

/** Turn "VOO" or "vanguard s&p 500" into a ticker that has a live quote. */
async function resolve(input: string): Promise<{ symbol: string; name: string } | null> {
  const text = input.trim();
  if (TICKER.test(text)) {
    const q = (await getQuotes([text]).catch(() => null))?.quotes[0];
    if (q?.price != null) return { symbol: q.symbol.toUpperCase(), name: q.name };
  }
  const match = (await searchSymbols(text).catch(() => null))?.matches[0];
  if (!match) return null;
  const q = (await getQuotes([match.symbol]).catch(() => null))?.quotes[0];
  return q?.price != null ? { symbol: q.symbol.toUpperCase(), name: q.name } : null;
}

export type SetHoldingResult =
  | ({ ok: true; symbol: string; name: string; shares: number; previousShares: number } & PortfolioState)
  | { ok: false; error: string };

/** Set how many shares of one symbol the portfolio tracks. 0 removes it. */
export function setHolding(code: string, symbolOrName: string, shares: number, options: { includeSeries?: boolean } = {}) {
  return updateHolding(code, symbolOrName, () => shares, options);
}

/**
 * Change one holding. `nextShares` gets the shares held now (0 if none) and returns the new
 * total, or an error message. A total of 0 removes the holding.
 */
export async function updateHolding(
  code: string,
  symbolOrName: string,
  nextShares: (current: number, symbol: string) => number | { error: string },
  { includeSeries = false } = {},
): Promise<SetHoldingResult> {
  const holdings = await readHoldings(code);
  const upper = symbolOrName.trim().toUpperCase();
  const existing = holdings.find((h) => h.symbol === upper);
  const resolved = existing ? { symbol: existing.symbol, name: existing.symbol } : await resolve(symbolOrName);
  if (!resolved) return { ok: false, error: `Couldn’t find a stock or fund called “${symbolOrName.trim()}”.` };

  const previousShares = holdings.find((h) => h.symbol === resolved.symbol)?.shares ?? 0;
  const result = nextShares(previousShares, resolved.symbol);
  if (typeof result !== 'number') return { ok: false, error: result.error };
  if (!Number.isFinite(result) || result < 0 || result > 1e9) {
    return { ok: false, error: 'Shares must be a number from 0 up.' };
  }
  const shares = Math.round(result * 1e6) / 1e6;

  const next = holdings.filter((h) => h.symbol !== resolved.symbol);
  if (shares > 0) next.push({ symbol: resolved.symbol, shares });
  if (next.length > MAX_HOLDINGS) return { ok: false, error: `A portfolio can track up to ${MAX_HOLDINGS} holdings.` };

  await writeHoldings(code, next);
  const performance = next.length ? await getPortfolioPerformance(next, { includeSeries }) : null;
  const name = performance?.holdings.find((h) => h.symbol === resolved.symbol)?.name ?? resolved.name;
  return { ok: true, symbol: resolved.symbol, name, shares, previousShares, holdings: next, performance };
}

/** Compact version for an AI model: no daily series, rounded numbers. */
export function summarizeForModel(state: PortfolioState) {
  const p = state.performance;
  if (!p) {
    return {
      empty: true,
      message:
        'The portfolio is empty. The student can add holdings in the My portfolio panel, or by saying something like "add 2 shares of VOO to my portfolio".',
    };
  }
  const r2 = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);
  return {
    totalValueUSD: r2(p.totalValue),
    todayChangeUSD: r2(p.dayChange),
    todayChangePercent: r2(p.dayChangePercent),
    periods: p.periods.map((x) => ({
      period: x.range,
      changeUSD: r2(x.change),
      changePercent: r2(x.changePercent),
    })),
    holdings: p.holdings.map((h) => ({
      symbol: h.symbol,
      name: h.name,
      shares: h.shares,
      price: r2(h.price),
      valueUSD: r2(h.value),
      todayPercent: r2(h.dayChangePercent),
      returnsPercent: { '1w': r2(h.returns['1w']), '1m': r2(h.returns['1m']), '3m': r2(h.returns['3m']), '1y': r2(h.returns['1y']) },
    })),
    note: 'Period changes compare today’s value with what the same shares were worth then; they ignore purchase prices and dividends.',
    asOf: p.asOf,
    source: p.source,
  };
}
