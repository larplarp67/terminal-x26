// Nick's stock research (POST /api/analyze in src/index.ts), as the dashboard and VoiceOS use it.
// Shared by the server and the browser.

export type ResearchMetric = 'revenueGrowth' | 'margin' | 'pe';

export type ResearchChart = {
  dates: string[];
  closes: number[];
  trend: 'uptrend' | 'downtrend' | 'sideways';
  returns: { '1M': number | null; '3M': number | null; '6M': number | null };
  rsi: number | null;
  support: number;
  resistance: number;
  volatility: number | null;
  maxDrawdown: number;
  /** Plain-English reading of the chart, a few sentences. */
  summary: string[];
};

export type ResearchTicker = {
  symbol: string;
  name: string;
  price: number;
  /** Percent, e.g. 24.1 */
  revenueGrowth: number;
  /** Net profit margin, percent */
  margin: number;
  pe: number;
  bull: string[];
  bear: string[];
  stats?: Partial<{ marketCap: number; changePct: number; yearLow: number; yearHigh: number; dividendYield: number }>;
  chart?: ResearchChart;
  /** 'sample' means demo fundamentals, not live figures. */
  dataSource: 'live' | 'partly live' | 'sample';
};

export type Research = {
  id: string;
  at: string;
  /** The student's words. */
  question: string;
  type: 'chat' | 'advice' | 'analysis';
  /** Set when no company was found: a conversational reply instead of a comparison. */
  message: string | null;
  /** For "should I invest in X?": what to weigh (never a buy or sell call). */
  guidance: string[];
  tickers: ResearchTicker[];
  winnerByMetric: Partial<Record<ResearchMetric, string>>;
  verdict: string;
  sources: string[];
};
