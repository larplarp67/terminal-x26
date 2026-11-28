import 'server-only';
import { getDailySeries, getQuotes } from '@/lib/market';
import type { PricePoint, Quote } from '@/lib/market/types';
import {
  MAX_HOLDINGS,
  PORTFOLIO_RANGES,
  type Holding,
  type HoldingPerformance,
  type PortfolioPerformance,
  type PortfolioRange,
} from './types';

const DAY = 86_400_000;
const RANGE_DAYS: Record<PortfolioRange, number> = { '1w': 7, '1m': 30, '3m': 91, '1y': 365 };

const dayKey = (iso: string) => iso.slice(0, 10);

/** Last close on or before `time`; if the series starts later (new listing), its first close. */
function closeAt(points: PricePoint[], time: number): number | null {
  let found: number | null = null;
  for (const p of points) {
    if (new Date(p.t).getTime() > time) break;
    found = p.close;
  }
  return found ?? points[0]?.close ?? null;
}

async function quotesFor(symbols: string[]): Promise<Map<string, Quote>> {
  const chunks: string[][] = [];
  for (let i = 0; i < symbols.length; i += 6) chunks.push(symbols.slice(i, i + 6));
  const results = await Promise.all(chunks.map((c) => getQuotes(c).catch(() => null)));
  const map = new Map<string, Quote>();
  for (const r of results) for (const q of r?.quotes ?? []) map.set(q.symbol.toUpperCase(), q);
  return map;
}

/**
 * Live value and past performance of a list of holdings, from Yahoo quotes plus a year of
 * daily closes. Period returns compare today's value with what the same shares were worth
 * N days ago, so they answer "how has my portfolio done" without needing purchase prices.
 */
export async function getPortfolioPerformance(
  holdings: Holding[],
  { includeSeries = false } = {},
): Promise<PortfolioPerformance> {
  const symbols = holdings.map((h) => h.symbol);
  const [quoteMap, seriesList] = await Promise.all([
    quotesFor(symbols),
    Promise.all(symbols.map((s) => getDailySeries(s).catch(() => null))),
  ]);
  const now = Date.now();

  const rows: HoldingPerformance[] = holdings.map((h, i) => {
    const q = quoteMap.get(h.symbol);
    const points = seriesList[i]?.points ?? [];
    const price = q?.price ?? points.at(-1)?.close ?? null;
    const returns = {} as Record<PortfolioRange, number | null>;
    for (const range of PORTFOLIO_RANGES) {
      const base = closeAt(points, now - RANGE_DAYS[range] * DAY);
      returns[range] = price != null && base ? ((price - base) / base) * 100 : null;
    }
    return {
      symbol: h.symbol,
      name: q?.name ?? seriesList[i]?.name ?? h.symbol,
      type: q?.type ?? 'UNKNOWN',
      shares: h.shares,
      price,
      currency: q?.currency ?? seriesList[i]?.currency ?? null,
      value: price != null ? price * h.shares : null,
      dayChange: q?.change != null ? q.change * h.shares : null,
      dayChangePercent: q?.changePercent ?? null,
      returns,
    };
  });

  let totalValue = 0;
  let dayChange = 0;
  for (const r of rows) {
    totalValue += r.value ?? 0;
    dayChange += r.dayChange ?? 0;
  }
  const yesterday = totalValue - dayChange;

  const periods = PORTFOLIO_RANGES.map((range) => {
    let startValue = 0;
    holdings.forEach((h, i) => {
      const base = closeAt(seriesList[i]?.points ?? [], now - RANGE_DAYS[range] * DAY);
      startValue += (base ?? rows[i].price ?? 0) * h.shares;
    });
    const change = totalValue - startValue;
    return { range, startValue, change, changePercent: startValue > 0 ? (change / startValue) * 100 : null };
  });

  const currencies = new Set(rows.map((r) => r.currency).filter(Boolean));

  return {
    holdings: rows,
    totalValue,
    dayChange,
    dayChangePercent: yesterday > 0 ? (dayChange / yesterday) * 100 : null,
    periods,
    series: includeSeries ? valueSeries(holdings, seriesList.map((s) => s?.points ?? []), totalValue) : undefined,
    mixedCurrency: currencies.size > 1,
    source: 'Yahoo Finance',
    asOf: new Date(now).toISOString(),
  };
}

/** Daily total value over the past year, carrying each symbol's last close forward. */
function valueSeries(holdings: Holding[], seriesList: PricePoint[][], liveTotal: number) {
  const cutoff = Date.now() - 366 * DAY;
  const days = new Map<string, string>(); // day -> timestamp
  for (const points of seriesList) {
    for (const p of points) if (new Date(p.t).getTime() >= cutoff && !days.has(dayKey(p.t))) days.set(dayKey(p.t), p.t);
  }
  const ordered = [...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  const byDay = seriesList.map((points) => new Map(points.map((p) => [dayKey(p.t), p.close])));
  const last = seriesList.map(() => null as number | null);
  // Start once every holding has a price, so a newer listing doesn't create a fake jump.
  const firstDays = seriesList.map((points) => (points[0] ? dayKey(points[0].t) : '9999'));
  const start = firstDays.reduce((a, b) => (a > b ? a : b), '');

  const out: { t: string; close: number }[] = [];
  for (const [day, t] of ordered) {
    byDay.forEach((m, i) => {
      const c = m.get(day);
      if (c != null) last[i] = c;
    });
    if (day < start) continue;
    let total = 0;
    holdings.forEach((h, i) => (total += (last[i] ?? 0) * h.shares));
    out.push({ t, close: Math.round(total * 100) / 100 });
  }
  if (out.length && liveTotal > 0) out.push({ t: new Date().toISOString(), close: Math.round(liveTotal * 100) / 100 });
  return out;
}

/** Validate and normalise holdings sent by a browser or a voice tool. */
export function cleanHoldings(input: unknown): Holding[] | null {
  if (!Array.isArray(input)) return null;
  const merged = new Map<string, number>();
  for (const item of input) {
    if (!item || typeof item !== 'object') return null;
    const symbol = String((item as Holding).symbol ?? '').trim().toUpperCase();
    const shares = Number((item as Holding).shares);
    if (!/^[\^A-Z0-9.=-]{1,15}$/.test(symbol) || !Number.isFinite(shares) || shares < 0 || shares > 1e9) return null;
    merged.set(symbol, (merged.get(symbol) ?? 0) + shares);
  }
  const holdings = [...merged.entries()].filter(([, s]) => s > 0).map(([symbol, shares]) => ({ symbol, shares }));
  return holdings.length <= MAX_HOLDINGS ? holdings : null;
}
