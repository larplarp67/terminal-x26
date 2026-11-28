import 'server-only';
import { tool } from 'ai';
import { z } from 'zod';
import {
  getMarketOverview,
  getMovers,
  getNews,
  getPriceHistory,
  getQuotes,
  getTrending,
  searchSymbols,
} from '@/lib/market';
import { loadPortfolio, setHolding, summarizeForModel } from '@/lib/portfolio/service';

// Each tool's output also drives a dashboard panel (see components/dashboard.tsx),
// so tools return structured data and the model writes the plain-language summary.
export const marketTools = {
  getMarketOverview: tool({
    description:
      'Get how the overall US stock market is doing right now: the major indexes (S&P 500, Dow, Nasdaq, Russell 2000, VIX), ' +
      "today's biggest gainers, losers and most-traded stocks, whether the market is open, and the latest market headlines. " +
      'Use for "how is the market today", "is the market up or down", "what happened in stocks today".',
    inputSchema: z.object({}),
    execute: async () => {
      const [overview, news] = await Promise.all([getMarketOverview(), getNews(null, 5).catch(() => null)]);
      return { ...overview, headlines: news?.items ?? [] };
    },
  }),

  getQuote: tool({
    description:
      'Get the live price and key facts for up to 6 stocks, ETFs, mutual funds, indexes or crypto by ticker symbol ' +
      '(e.g. AAPL, VOO, ^GSPC, BTC-USD). If you only know a company or fund name, call searchSymbol first.',
    inputSchema: z.object({
      symbols: z.array(z.string().min(1).max(15)).min(1).max(6).describe('Ticker symbols, e.g. ["AAPL", "MSFT"]'),
    }),
    execute: ({ symbols }) => getQuotes(symbols),
  }),

  searchSymbol: tool({
    description:
      'Find the ticker symbol for a company, fund or crypto by name (e.g. "apple" -> AAPL, "vanguard s&p 500" -> VOO). ' +
      'Use before getQuote or getPriceHistory when the user says a name instead of a ticker.',
    inputSchema: z.object({
      query: z.string().min(1).max(80).describe('Company, fund or coin name'),
    }),
    execute: ({ query }) => searchSymbols(query),
  }),

  getPriceHistory: tool({
    description:
      'Get how one stock, fund or index has moved over a period, for questions like "how has Tesla done this year" ' +
      'or "show me the S&P 500 over 5 years". Returns a price series for a chart plus the total change.',
    inputSchema: z.object({
      symbol: z.string().min(1).max(15).describe('Ticker symbol, e.g. AAPL or ^GSPC'),
      range: z.enum(['1w', '1m', '3m', '6m', '1y', '5y']).describe('Time period. Use 1y if the user does not say.'),
    }),
    execute: ({ symbol, range }) => getPriceHistory(symbol, range),
  }),

  getMarketMovers: tool({
    description:
      "Get today's biggest percentage gainers, biggest losers, or most actively traded US stocks.",
    inputSchema: z.object({
      kind: z.enum(['gainers', 'losers', 'most_active']),
      count: z.number().int().min(3).max(10).default(5),
    }),
    execute: ({ kind, count }) => getMovers(kind, count),
  }),

  getNews: tool({
    description:
      'Get recent financial news headlines. Pass a company name or ticker for company news, or leave query empty for general market news.',
    inputSchema: z.object({
      query: z.string().max(80).optional().describe('Company, ticker or topic. Omit for general market news.'),
    }),
    execute: ({ query }) => getNews(query ?? null),
  }),

  getTrending: tool({
    description: 'Get the stocks and coins that people are searching for and talking about most right now.',
    inputSchema: z.object({}),
    execute: () => getTrending(),
  }),
};

/** Tools for the student's own saved portfolio, bound to this browser's link code. */
export function portfolioTools(code: string | null) {
  const noCode = { error: 'No portfolio is linked in this browser yet. Ask the student to reload the page.' };
  return {
    getPortfolio: tool({
      description:
        "Get the student's own saved portfolio (the holdings they track in this app): total value, today's change, " +
        'and how it has done over the past week, month, 3 months and year, plus each holding. ' +
        'Use for "pull up my portfolio", "how is my portfolio doing", "how are my stocks doing this month".',
      inputSchema: z.object({}),
      execute: async () => (code ? summarizeForModel(await loadPortfolio(code)) : noCode),
    }),

    updatePortfolio: tool({
      description:
        "Add, change or remove one holding in the student's tracked portfolio. Only use when the student explicitly asks to " +
        'add, remove or change the shares they track. This only updates a tracking list; it never buys or sells anything. ' +
        '`shares` is the new TOTAL to track (0 removes it); for "add 2 more", call getPortfolio first and add to the current amount.',
      inputSchema: z.object({
        symbol: z.string().min(1).max(60).describe('Ticker or company/fund name, e.g. "VOO" or "Apple"'),
        shares: z.number().min(0).max(1e9).describe('New total number of shares to track; 0 removes the holding'),
      }),
      execute: async ({ symbol, shares }) => {
        if (!code) return noCode;
        const result = await setHolding(code, symbol, shares);
        if (!result.ok) return { error: result.error };
        return {
          updated: { symbol: result.symbol, name: result.name, shares: result.shares },
          portfolio: summarizeForModel(result),
        };
      },
    }),
  };
}
