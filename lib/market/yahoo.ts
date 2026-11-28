import 'server-only';
import YahooFinance from 'yahoo-finance2';
import type {
  HistoryRange,
  MoverKind,
  NewsItem,
  PricePoint,
  Quote,
  SearchMatch,
} from './types';

// Unofficial Yahoo Finance client (github.com/gadicc/yahoo-finance2). No API key.
// Server-only: Yahoo blocks browser calls (CORS + cookies).
const yf = new YahooFinance({ suppressNotices: ['yahooSurvey'], versionCheck: false });

/** Fresh per call: an 8s timeout, and don't throw if Yahoo's schema drifts. */
const moduleOptions = () => ({
  fetchOptions: { signal: AbortSignal.timeout(8_000) },
  validateResult: false as const,
});

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

const iso = (v: unknown): string | null => {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === 'number') return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  if (typeof v === 'string') return v;
  return null;
};

// With validateResult: false the library returns `unknown`, and dates may be raw
// epoch seconds. These are the few fields we read; everything else is ignored.
type RawQuote = Record<string, unknown>;
type RawScreener = { quotes: RawQuote[] };
type RawTrending = { quotes: { symbol: string }[] };
type RawSearch = {
  quotes: RawQuote[];
  news: { title: string; publisher?: string; link: string; providerPublishTime?: unknown }[];
};
type RawChart = { meta: RawQuote; quotes: { date: unknown; close: number | null }[] };

export function normalizeQuote(q: RawQuote): Quote {
  const symbol = String(q.symbol ?? '');
  return {
    symbol,
    name: String(q.longName ?? q.shortName ?? q.displayName ?? symbol),
    type: String(q.quoteType ?? 'UNKNOWN'),
    price: num(q.regularMarketPrice),
    change: num(q.regularMarketChange),
    changePercent: num(q.regularMarketChangePercent),
    currency: typeof q.currency === 'string' ? q.currency : null,
    marketState: typeof q.marketState === 'string' ? q.marketState : null,
    time: iso(q.regularMarketTime),
    dayLow: num(q.regularMarketDayLow),
    dayHigh: num(q.regularMarketDayHigh),
    fiftyTwoWeekLow: num(q.fiftyTwoWeekLow),
    fiftyTwoWeekHigh: num(q.fiftyTwoWeekHigh),
    marketCap: num(q.marketCap),
    peRatio: num(q.trailingPE),
    dividendYield: num(q.dividendYield),
    ytdReturn: num(q.ytdReturn),
    volume: num(q.regularMarketVolume),
  };
}

export async function quotes(symbols: string[]): Promise<Quote[]> {
  const raw = (await yf.quote(symbols, {}, moduleOptions())) as unknown as RawQuote[];
  return raw.map(normalizeQuote);
}

const screenerIds = {
  gainers: 'day_gainers',
  losers: 'day_losers',
  most_active: 'most_actives',
} as const;

export async function movers(kind: MoverKind, count: number): Promise<Quote[]> {
  const result = (await yf.screener(
    { scrIds: screenerIds[kind], count },
    undefined,
    moduleOptions(),
  )) as RawScreener;
  return result.quotes.map(normalizeQuote);
}

export async function trendingSymbols(count: number): Promise<string[]> {
  const result = (await yf.trendingSymbols('US', { count }, moduleOptions())) as RawTrending;
  return result.quotes.map((q) => q.symbol).filter(Boolean);
}

export async function search(query: string): Promise<SearchMatch[]> {
  const result = (await yf.search(
    query,
    { quotesCount: 6, newsCount: 0 },
    moduleOptions(),
  )) as RawSearch;
  return result.quotes
    .filter((q) => typeof q.symbol === 'string' && q.isYahooFinance !== false)
    .map((q) => ({
      symbol: String(q.symbol),
      name: String(q.longname ?? q.shortname ?? q.symbol),
      type: String(q.quoteType ?? 'UNKNOWN'),
      exchange: typeof q.exchDisp === 'string' ? q.exchDisp : typeof q.exchange === 'string' ? q.exchange : null,
    }));
}

export async function news(query: string, count: number): Promise<NewsItem[]> {
  const result = (await yf.search(
    query,
    { quotesCount: 0, newsCount: count },
    moduleOptions(),
  )) as RawSearch;
  return result.news.map((n) => ({
    title: n.title,
    publisher: n.publisher ?? null,
    url: n.link,
    publishedAt: iso(n.providerPublishTime),
  }));
}

const DAY = 86_400_000;
const rangeConfig: Record<HistoryRange, { days: number; interval: '60m' | '1d' | '1wk' | '1mo' }> = {
  '1w': { days: 7, interval: '60m' },
  '1m': { days: 31, interval: '1d' },
  '3m': { days: 92, interval: '1d' },
  '6m': { days: 183, interval: '1d' },
  '1y': { days: 366, interval: '1wk' },
  '5y': { days: 5 * 366, interval: '1mo' },
};

export function history(symbol: string, range: HistoryRange) {
  const { days, interval } = rangeConfig[range];
  return chartSeries(symbol, days, interval);
}

/** Daily closes for the past `days` days (used for portfolio returns). */
export function dailyCloses(symbol: string, days: number) {
  return chartSeries(symbol, days, '1d');
}

async function chartSeries(symbol: string, days: number, interval: '60m' | '1d' | '1wk' | '1mo') {
  const chart = (await yf.chart(
    symbol,
    { period1: new Date(Date.now() - days * DAY), interval },
    moduleOptions(),
  )) as RawChart;
  const points: PricePoint[] = chart.quotes
    .filter((p) => typeof p.close === 'number')
    .map((p) => ({ t: iso(p.date) ?? '', close: p.close as number }));
  const meta = chart.meta;
  return {
    name: String(meta.longName ?? meta.shortName ?? symbol),
    currency: typeof meta.currency === 'string' ? meta.currency : null,
    points,
  };
}
