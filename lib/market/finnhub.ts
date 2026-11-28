import 'server-only';
import type { NewsItem, Quote, SearchMatch } from './types';

// Backup source when Yahoo fails. Free key from https://finnhub.io (about 60 calls/minute).
// Set FINNHUB_API_KEY in the Vercel project; without it this module is skipped.
const BASE = 'https://finnhub.io/api/v1';

export const finnhubEnabled = () => Boolean(process.env.FINNHUB_API_KEY);

// Finnhub's free plan has no index quotes, so use the ETFs that track each index.
const INDEX_PROXIES: Record<string, string> = {
  '^GSPC': 'SPY',
  '^DJI': 'DIA',
  '^IXIC': 'QQQ',
  '^RUT': 'IWM',
};

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = process.env.FINNHUB_API_KEY;
  if (!key) throw new Error('FINNHUB_API_KEY is not set');
  const url = `${BASE}${path}?${new URLSearchParams(params)}`;
  const res = await fetch(url, {
    headers: { 'X-Finnhub-Token': key },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Finnhub ${path} failed: ${res.status}`);
  return (await res.json()) as T;
}

type FinnhubQuote = { c: number; d: number | null; dp: number | null; h: number; l: number; t: number };

export async function quotes(symbols: string[]): Promise<Quote[]> {
  const results = await Promise.all(
    symbols
      .filter((s) => s !== '^VIX') // no free equivalent
      .map(async (symbol): Promise<Quote | null> => {
        const lookup = INDEX_PROXIES[symbol] ?? symbol;
        const q = await get<FinnhubQuote>('/quote', { symbol: lookup });
        if (!q.c) return null; // Finnhub returns zeros for unknown symbols
        return {
          symbol,
          name: lookup === symbol ? symbol : `${lookup} (tracks ${symbol})`,
          type: lookup === symbol ? 'EQUITY' : 'ETF',
          price: q.c,
          change: q.d,
          changePercent: q.dp,
          currency: 'USD',
          marketState: null,
          time: q.t ? new Date(q.t * 1000).toISOString() : null,
          dayLow: q.l || null,
          dayHigh: q.h || null,
          fiftyTwoWeekLow: null,
          fiftyTwoWeekHigh: null,
          marketCap: null,
          peRatio: null,
          dividendYield: null,
          ytdReturn: null,
          volume: null,
        };
      }),
  );
  return results.filter((q): q is Quote => q !== null);
}

export async function search(query: string): Promise<SearchMatch[]> {
  const r = await get<{ result: { symbol: string; description: string; type: string }[] }>(
    '/search',
    { q: query },
  );
  return r.result.slice(0, 6).map((m) => ({
    symbol: m.symbol,
    name: m.description,
    type: m.type || 'UNKNOWN',
    exchange: null,
  }));
}

type FinnhubNews = { headline: string; source: string; url: string; datetime: number };

export async function news(symbol: string | null, count: number): Promise<NewsItem[]> {
  const today = new Date();
  const weekAgo = new Date(today.getTime() - 7 * 86_400_000);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const items = symbol
    ? await get<FinnhubNews[]>('/company-news', { symbol, from: day(weekAgo), to: day(today) })
    : await get<FinnhubNews[]>('/news', { category: 'general' });
  return items.slice(0, count).map((n) => ({
    title: n.headline,
    publisher: n.source || null,
    url: n.url,
    publishedAt: n.datetime ? new Date(n.datetime * 1000).toISOString() : null,
  }));
}
