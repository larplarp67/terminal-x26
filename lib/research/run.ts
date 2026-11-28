import 'server-only';
import { randomUUID } from 'node:crypto';
import nickApi from '@/src/index';
import type { Research, ResearchChart, ResearchTicker } from './types';

// Runs Nick's analyst (POST /api/analyze in src/index.ts) in-process, without an HTTP round trip,
// and keeps only what the dashboard and VoiceOS use (drops the 20-day average line, raw field lists).

type Raw = Omit<Research, 'id' | 'at' | 'question' | 'tickers'> & {
  tickers?: (ResearchTicker & { chart?: ResearchChart & { sma20?: unknown; sma50?: unknown }; history?: unknown; liveFields?: unknown })[];
};

const pick = <T extends object, K extends keyof T>(obj: T | undefined, keys: K[]) =>
  obj ? (Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]])) as Pick<T, K>) : undefined;

export async function runResearch(question: string, previousTickers: string[] = []): Promise<Research> {
  const res = await nickApi.request('/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: question, previousTickers }),
  });
  if (!res.ok) throw new Error(`analyze returned ${res.status}`);
  const raw = (await res.json()) as Raw;
  return {
    id: randomUUID(),
    at: new Date().toISOString(),
    question,
    type: raw.type,
    message: raw.message ?? null,
    guidance: raw.guidance ?? [],
    winnerByMetric: raw.winnerByMetric ?? {},
    verdict: raw.verdict ?? '',
    sources: raw.sources ?? [],
    tickers: (raw.tickers ?? []).map((t) => ({
      symbol: t.symbol,
      name: t.name,
      price: t.price,
      revenueGrowth: t.revenueGrowth,
      margin: t.margin,
      pe: t.pe,
      bull: t.bull ?? [],
      bear: t.bear ?? [],
      stats: pick(t.stats, ['marketCap', 'changePct', 'yearLow', 'yearHigh', 'dividendYield']),
      chart: t.chart
        ? pick(t.chart, ['dates', 'closes', 'trend', 'returns', 'rsi', 'support', 'resistance', 'volatility', 'maxDrawdown', 'summary'])
        : undefined,
      dataSource: t.dataSource,
    })),
  };
}
