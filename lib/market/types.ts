// Normalized market data shapes. Every value is JSON-safe (dates are ISO strings)
// so results can be cached, streamed to the browser, and returned over MCP.

export type DataSource = 'Yahoo Finance' | 'Finnhub';

export type Quote = {
  symbol: string;
  name: string;
  /** EQUITY, ETF, INDEX, MUTUALFUND, CRYPTOCURRENCY, ... */
  type: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  currency: string | null;
  /** REGULAR, PRE, POST, CLOSED, ... */
  marketState: string | null;
  time: string | null;
  dayLow: number | null;
  dayHigh: number | null;
  fiftyTwoWeekLow: number | null;
  fiftyTwoWeekHigh: number | null;
  marketCap: number | null;
  peRatio: number | null;
  /** Percent, e.g. 0.4 means 0.4% */
  dividendYield: number | null;
  /** Funds only: year-to-date return in percent */
  ytdReturn: number | null;
  volume: number | null;
};

export type IndexQuote = Quote & { label: string; about: string };

export type MarketOverview = {
  marketState: string | null;
  indices: IndexQuote[];
  gainers: Quote[];
  losers: Quote[];
  mostActive: Quote[];
  source: DataSource;
  asOf: string;
};

export type MoverKind = 'gainers' | 'losers' | 'most_active';

export type Movers = {
  kind: MoverKind;
  quotes: Quote[];
  source: DataSource;
  asOf: string;
};

export type Quotes = {
  quotes: Quote[];
  source: DataSource;
  asOf: string;
};

export type SearchMatch = {
  symbol: string;
  name: string;
  type: string;
  exchange: string | null;
};

export type SearchResults = {
  query: string;
  matches: SearchMatch[];
  source: DataSource;
  asOf: string;
};

export type NewsItem = {
  title: string;
  publisher: string | null;
  url: string;
  publishedAt: string | null;
};

export type News = {
  query: string | null;
  items: NewsItem[];
  source: DataSource;
  asOf: string;
};

export type HistoryRange = '1w' | '1m' | '3m' | '6m' | '1y' | '5y';

export type PricePoint = { t: string; close: number };

export type PriceHistory = {
  symbol: string;
  name: string;
  range: HistoryRange;
  currency: string | null;
  points: PricePoint[];
  startPrice: number | null;
  endPrice: number | null;
  changePercent: number | null;
  high: number | null;
  low: number | null;
  source: DataSource;
  asOf: string;
};

export type Trending = {
  quotes: Quote[];
  source: DataSource;
  asOf: string;
};
