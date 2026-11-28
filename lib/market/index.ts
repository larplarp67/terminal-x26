import 'server-only';
import { cached } from './cache';
import * as finnhub from './finnhub';
import * as yahoo from './yahoo';
import type {
  DataSource,
  HistoryRange,
  IndexQuote,
  MarketOverview,
  MoverKind,
  Movers,
  News,
  PriceHistory,
  PricePoint,
  Quotes,
  SearchResults,
  Trending,
} from './types';

export type * from './types';

/** Try Yahoo first; if it throws and Finnhub is configured, use Finnhub. */
async function withFallback<T>(
  label: string,
  primary: () => Promise<T>,
  backup?: () => Promise<T>,
): Promise<{ data: T; source: DataSource }> {
  try {
    return { data: await primary(), source: 'Yahoo Finance' };
  } catch (error) {
    console.error(`[market] Yahoo ${label} failed`, error);
    if (!backup || !finnhub.finnhubEnabled()) throw error;
    return { data: await backup(), source: 'Finnhub' };
  }
}

const now = () => new Date().toISOString();

// Plain-language descriptions shown next to each index for beginners.
const INDICES: { symbol: string; label: string; about: string }[] = [
  { symbol: '^GSPC', label: 'S&P 500', about: '500 of the biggest US companies. The most common way to say "the market".' },
  { symbol: '^DJI', label: 'Dow Jones', about: '30 large, well-known US companies.' },
  { symbol: '^IXIC', label: 'Nasdaq', about: 'Thousands of stocks, heavy on tech companies.' },
  { symbol: '^RUT', label: 'Russell 2000', about: '2,000 smaller US companies.' },
  { symbol: '^VIX', label: 'VIX (fear gauge)', about: 'How much big swings investors expect. Higher means more nervous.' },
];

export function getMarketOverview(): Promise<MarketOverview> {
  return cached('overview:v1', 60, async () => {
    const { data: indexQuotes, source } = await withFallback(
      'overview indices',
      () => yahoo.quotes(INDICES.map((i) => i.symbol)),
      () => finnhub.quotes(INDICES.map((i) => i.symbol)),
    );
    const indices: IndexQuote[] = INDICES.flatMap((meta) => {
      const q = indexQuotes.find((x) => x.symbol === meta.symbol);
      return q ? [{ ...q, label: meta.label, about: meta.about }] : [];
    });

    // Movers are Yahoo-only; if they fail, the overview still has the indices.
    const moverList = async (kind: MoverKind) => {
      try {
        return await yahoo.movers(kind, 5);
      } catch (error) {
        console.error(`[market] Yahoo movers ${kind} failed`, error);
        return [];
      }
    };
    const [gainers, losers, mostActive] = await Promise.all([
      moverList('gainers'),
      moverList('losers'),
      moverList('most_active'),
    ]);

    return {
      marketState: indices.find((i) => i.symbol === '^GSPC')?.marketState ?? null,
      indices,
      gainers,
      losers,
      mostActive,
      source,
      asOf: now(),
    };
  });
}

export function getQuotes(symbols: string[]): Promise<Quotes> {
  const list = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))].slice(0, 6);
  return cached(`quotes:${list.join(',')}`, 60, async () => {
    const { data, source } = await withFallback(
      'quotes',
      () => yahoo.quotes(list),
      () => finnhub.quotes(list),
    );
    return { quotes: data, source, asOf: now() };
  });
}

export function getMovers(kind: MoverKind, count = 5): Promise<Movers> {
  return cached(`movers:${kind}:${count}`, 120, async () => ({
    kind,
    quotes: await yahoo.movers(kind, count),
    source: 'Yahoo Finance' as const,
    asOf: now(),
  }));
}

export function searchSymbols(query: string): Promise<SearchResults> {
  const q = query.trim();
  return cached(`search:${q.toLowerCase()}`, 3600, async () => {
    const { data, source } = await withFallback(
      'search',
      () => yahoo.search(q),
      () => finnhub.search(q),
    );
    return { query: q, matches: data, source, asOf: now() };
  });
}

export function getNews(query: string | null, count = 6): Promise<News> {
  const q = query?.trim() || null;
  return cached(`news:${(q ?? 'market').toLowerCase()}:${count}`, 300, async () => {
    const { data, source } = await withFallback(
      'news',
      () => yahoo.news(q ?? 'stock market today', count),
      // Finnhub company news needs a ticker; anything else gets general market news.
      () => finnhub.news(q && /^[A-Za-z.]{1,6}$/.test(q) ? q.toUpperCase() : null, count),
    );
    return { query: q, items: data, source, asOf: now() };
  });
}

/** Keep at most `max` points so payloads stay small, always keeping the last point. */
function downsample<T>(points: T[], max: number): T[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

export function getPriceHistory(symbol: string, range: HistoryRange): Promise<PriceHistory> {
  const sym = symbol.trim().toUpperCase();
  return cached(`history:${sym}:${range}`, range === '1w' ? 300 : 3600, async () => {
    const { name, currency, points } = await yahoo.history(sym, range);
    const closes = points.map((p) => p.close);
    const startPrice = closes[0] ?? null;
    const endPrice = closes.at(-1) ?? null;
    return {
      symbol: sym,
      name,
      range,
      currency,
      points: downsample(points, 60),
      startPrice,
      endPrice,
      changePercent:
        startPrice && endPrice ? ((endPrice - startPrice) / startPrice) * 100 : null,
      high: closes.length ? Math.max(...closes) : null,
      low: closes.length ? Math.min(...closes) : null,
      source: 'Yahoo Finance',
      asOf: now(),
    };
  });
}

/** About 13 months of daily closes for one symbol, used to compute portfolio returns. */
export function getDailySeries(symbol: string): Promise<{ symbol: string; name: string; currency: string | null; points: PricePoint[] }> {
  const sym = symbol.trim().toUpperCase();
  return cached(`daily:${sym}`, 1800, async () => ({ symbol: sym, ...(await yahoo.dailyCloses(sym, 400)) }));
}

export function getTrending(count = 6): Promise<Trending> {
  return cached(`trending:${count}`, 300, async () => {
    const symbols = await yahoo.trendingSymbols(count + 4);
    // Skip indices; students asking "what's trending" want things they can look up.
    const picks = symbols.filter((s) => !s.startsWith('^')).slice(0, count);
    return {
      quotes: picks.length ? await yahoo.quotes(picks) : [],
      source: 'Yahoo Finance' as const,
      asOf: now(),
    };
  });
}
