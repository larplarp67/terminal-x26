import { AsyncLocalStorage } from 'node:async_hooks';
import { createMcpHandler } from 'mcp-handler';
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
import type { Quote } from '@/lib/market/types';
import { compact, marketStateLabel, money, number, percent, timeAgo } from '@/lib/format';
import { loadPortfolio, summarizeForModel, updateHolding } from '@/lib/portfolio/service';
import { COMMAND_TTL_MINUTES, isValidCode, pushCommand, saveVoiceExchange } from '@/lib/portfolio/store';
import { askAssistant } from '@/lib/agent/ask';
import type { DashboardCommand, PortfolioPerformance } from '@/lib/portfolio/types';
import { clip, delta, glanceResult, toneOf, type GlanceBlock } from '@/lib/voiceos/glance';

// Market data and the student's portfolio over MCP (Streamable HTTP). VoiceOS connects here
// directly (Apps → Custom → paste this URL) with "Authorization: Bearer <link code>", or via
// the local bridge in /voiceos, which sends an `x-portfolio-code` header.
// No LLM runs here: VoiceOS's own agent reads the JSON and speaks the answer.
//
// With a link code, every tool also tells the dashboard open in the student's browser to
// show the same thing (see /api/link), so "pull up my portfolio" changes the screen too.

const linkCode = new AsyncLocalStorage<string | null>();

const NOT_LINKED =
  'No dashboard is linked. Open the terminal-x26 dashboard, press My portfolio → Connect VoiceOS → Copy for VoiceOS, then in VoiceOS open Apps → Custom → Terminal X26 → Edit and paste it into Authorization.';

/** Glance card: total, today / past month / past year, and the first holdings. */
function portfolioCard(title: string, p: PortfolioPerformance): GlanceBlock[] {
  const byRange = Object.fromEntries(p.periods.map((x) => [x.range, x]));
  const stat = (label: string, change: number | null, pct: number | null) => ({
    label,
    value: clip(money(change), 20),
    delta: delta(pct),
    tone: toneOf(change),
  });
  return [
    { type: 'header', icon: 'star', title: clip(title, 60), trailing: clip(money(p.totalValue), 40) },
    {
      type: 'stats',
      items: [
        stat('Today', p.dayChange, p.dayChangePercent),
        stat('Past month', byRange['1m'].change, byRange['1m'].changePercent),
        stat('Past year', byRange['1y'].change, byRange['1y'].changePercent),
      ],
    },
    {
      type: 'list',
      rows: p.holdings.slice(0, 6).map((h) => ({
        title: clip(h.symbol, 60),
        subtitle: clip(`${h.shares} × ${money(h.price, h.currency)}`, 72),
        trailing: clip(`${money(h.value, h.currency)} ${delta(h.dayChangePercent) ?? ''}`, 24),
      })),
    },
  ];
}

const ON_SCREEN = "The student's terminal-x26 dashboard is on screen and switches to this within a few seconds.";
const OFF_SCREEN =
  'No terminal-x26 dashboard is on screen right now (closed, minimized or behind another window). To show it, open the ' +
  'desktop app named "terminal x26" (the dashboard installed from Chrome); it switches to this as soon as it is in front, ' +
  `for the next ${COMMAND_TTL_MINUTES} minutes. If that app isn't installed, tell the student to bring the terminal-x26 ` +
  'browser tab to the front, or install the dashboard as an app from Chrome.';

/**
 * Best effort: the voice answer must not fail because the dashboard link did.
 * Returns `{ dashboard }`, a sentence for the voice agent about what the screen shows, so it
 * doesn't have to guess whether the panel opened.
 */
async function showOnDashboard(command: DashboardCommand): Promise<{ dashboard?: string }> {
  const code = linkCode.getStore();
  if (!code) return {};
  try {
    const { onScreen } = await pushCommand(code, command);
    return { dashboard: onScreen ? ON_SCREEN : OFF_SCREEN };
  } catch (error) {
    console.error('[api/mcp] dashboard link failed', error);
    return {};
  }
}

const NOTE =
  'Audience: students new to investing. Explain terms in plain words, mention when the data is from, ' +
  'and do not tell the user to buy, sell or hold anything. This is educational, not financial advice.';

const TICKER = /^[\^A-Za-z0-9.=-]{1,12}$/;

/** Accept a ticker ("AAPL") or a name ("apple", "vanguard s&p 500"). */
async function resolveSymbol(input: string): Promise<string | null> {
  const text = input.trim();
  if (TICKER.test(text) && text === text.toUpperCase()) return text;
  const { matches } = await searchSymbols(text);
  return matches[0]?.symbol ?? (TICKER.test(text) ? text.toUpperCase() : null);
}

const quoteRow = (q: Quote) => ({
  title: clip(q.symbol, 60),
  subtitle: clip(q.name || q.symbol, 72),
  trailing: clip(`${money(q.price, q.currency)} ${delta(q.changePercent) ?? ''}`, 24),
});

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      'ask_terminal_x26',
      {
        title: 'Ask terminal-x26',
        description:
          "Answer the student's question with the terminal-x26 assistant, the AI behind their dashboard (live prices, indexes, " +
          "movers, news, price history and their own portfolio, explained for beginners). Use this FIRST for any question about the " +
          "stock market, a company, stock, fund, ETF, crypto, financial news, investing basics or 'my portfolio'. Pass the student's " +
          'exact words. Then say the returned `answer` to the student as written, without adding facts of your own; the same answer ' +
          'appears on their dashboard. If it returns an error, use the other terminal-x26 tools instead. To add, remove or change ' +
          'holdings, use update_portfolio.',
        inputSchema: z.object({ question: z.string().min(1).max(500).describe("The student's exact words") }),
        annotations: { readOnlyHint: false, openWorldHint: false },
      },
      async ({ question }) => {
        const code = linkCode.getStore() ?? null;
        const result = await askAssistant(question, code);
        if (!result.ok) {
          return glanceResult(
            { error: `${result.error} Answer with the other terminal-x26 tools instead.` },
            [{ type: 'header', icon: 'sparkle', title: 'terminal-x26 assistant is off' }],
          );
        }
        let shown: { dashboard?: string } = {};
        if (code) {
          await saveVoiceExchange(code, {
            id: result.question.id,
            at: new Date().toISOString(),
            messages: [result.question, result.answer],
          }).catch((error) => console.error('[api/mcp] saving voice exchange failed', error));
          shown = await showOnDashboard({ kind: 'chat' });
        }
        return glanceResult({ answer: result.text, ...shown, note: 'Say `answer` to the student as written.' }, [
          { type: 'header', icon: 'sparkle', title: clip(question, 60), trailing: 'terminal-x26' },
        ]);
      },
    );

    server.registerTool(
      'market_overview',
      {
        title: 'How is the market today',
        description:
          'How the US stock market is doing right now: S&P 500, Dow, Nasdaq, Russell 2000 and VIX, whether the market is open, ' +
          "today's biggest gainers, losers and most traded stocks, and the latest market headlines. " +
          "Use for 'how is the market today', 'is the market up', 'what happened in stocks today'.",
        inputSchema: z.object({}),
      },
      async () => {
        const [data, news, shown] = await Promise.all([
          getMarketOverview(),
          getNews(null, 5).catch(() => null),
          showOnDashboard({ kind: 'market' }),
        ]);
        const { label } = marketStateLabel(data.marketState);
        const main = data.indices.filter((i) => ['^GSPC', '^IXIC', '^DJI'].includes(i.symbol));
        const headlines = (news?.items ?? []).map((n) => ({ title: n.title, publisher: n.publisher, publishedAt: n.publishedAt }));
        return glanceResult({ ...data, headlines, ...shown, note: NOTE }, [
          { type: 'header', icon: 'chart', title: 'Stock market', trailing: clip(label, 40) },
          {
            type: 'stats',
            items: main.map((i) => ({
              label: clip(i.label, 48),
              value: clip(number(i.price), 20),
              delta: delta(i.changePercent),
              tone: toneOf(i.changePercent),
            })),
          },
          ...(headlines.length
            ? [
                {
                  type: 'list' as const,
                  header: 'Latest headlines',
                  rows: headlines.slice(0, 3).map((n) => ({
                    title: clip(n.title, 60),
                    subtitle: clip([n.publisher, timeAgo(n.publishedAt)].filter(Boolean).join(' · ') || 'News', 72),
                  })),
                },
              ]
            : data.gainers.length
              ? [{ type: 'list' as const, header: 'Biggest gainers', rows: data.gainers.slice(0, 3).map(quoteRow) }]
              : []),
        ]);
      },
    );

    server.registerTool(
      'stock_quote',
      {
        title: 'Look up a stock or fund',
        description:
          'Live price and key facts for one stock, ETF, mutual fund, index or crypto. Accepts a ticker (AAPL, VOO, BTC-USD) or a name (Apple, Vanguard S&P 500).',
        inputSchema: z.object({
          symbol: z.string().min(1).max(80).describe('Ticker symbol or company/fund name'),
        }),
      },
      async ({ symbol }) => {
        const resolved = await resolveSymbol(symbol);
        const q = resolved ? (await getQuotes([resolved])).quotes[0] : undefined;
        if (!q) {
          return glanceResult({ error: `No match for "${symbol}".`, note: NOTE }, [
            { type: 'header', icon: 'dollar', title: clip(`No match for ${symbol}`, 60) },
          ]);
        }
        const shown = await showOnDashboard({ kind: 'quote', symbols: [q.symbol] });
        const range =
          q.fiftyTwoWeekLow != null && q.fiftyTwoWeekHigh != null
            ? `${money(q.fiftyTwoWeekLow)}–${money(q.fiftyTwoWeekHigh)}`
            : null;
        return glanceResult({ quote: q, ...shown, note: NOTE }, [
          { type: 'header', icon: 'dollar', title: clip(q.name, 60), trailing: clip(q.symbol, 40) },
          {
            type: 'stats',
            items: [
              { label: 'Price', value: clip(money(q.price, q.currency), 20), delta: delta(q.changePercent), tone: toneOf(q.changePercent) },
              ...(range ? [{ label: '52-week range', value: clip(range, 20) }] : []),
              ...(q.marketCap != null ? [{ label: 'Market cap', value: clip(compact(q.marketCap, '$'), 20) }] : []),
            ].slice(0, 3),
          },
        ]);
      },
    );

    server.registerTool(
      'price_history',
      {
        title: 'How has it done over time',
        description:
          "How a stock, fund or index moved over a period, e.g. 'how has Tesla done this year' or 'the S&P 500 over 5 years'. Accepts a ticker or a name.",
        inputSchema: z.object({
          symbol: z.string().min(1).max(80).describe('Ticker symbol or company/fund name'),
          range: z.enum(['1w', '1m', '3m', '6m', '1y', '5y']).default('1y').describe('Time period'),
        }),
      },
      async ({ symbol, range }) => {
        const resolved = await resolveSymbol(symbol);
        if (!resolved) {
          return glanceResult({ error: `No match for "${symbol}".`, note: NOTE }, [
            { type: 'header', icon: 'chart', title: clip(`No match for ${symbol}`, 60) },
          ]);
        }
        const [data, shown] = await Promise.all([
          getPriceHistory(resolved, range),
          showOnDashboard({ kind: 'history', symbol: resolved, range }),
        ]);
        const closes = data.points.map((p) => p.close);
        return glanceResult({ ...data, points: undefined, pointCount: closes.length, ...shown, note: NOTE }, [
          { type: 'header', icon: 'chart', title: clip(data.name, 60), trailing: clip(`${data.symbol} · ${range}`, 40) },
          ...(closes.length >= 2
            ? [
                {
                  type: 'line' as const,
                  points: closes.slice(-60),
                  start: clip(range === '1w' ? '1 week ago' : `${range} ago`, 16),
                  end: 'Now',
                  unit: data.currency === 'USD' ? '$' : undefined,
                  tone: toneOf(data.changePercent),
                },
              ]
            : []),
          {
            type: 'stats',
            items: [
              { label: 'Change', value: clip(percent(data.changePercent), 20), tone: toneOf(data.changePercent) },
              { label: 'Now', value: clip(money(data.endPrice, data.currency), 20) },
            ],
          },
        ]);
      },
    );

    server.registerTool(
      'market_movers',
      {
        title: "Today's biggest movers",
        description: "Today's biggest percentage gainers, biggest losers, or most traded US stocks.",
        inputSchema: z.object({
          kind: z.enum(['gainers', 'losers', 'most_active']).default('gainers'),
        }),
      },
      async ({ kind }) => {
        const [data, shown] = await Promise.all([getMovers(kind, 5), showOnDashboard({ kind: 'movers', moverKind: kind })]);
        const title = { gainers: 'Biggest gainers', losers: 'Biggest losers', most_active: 'Most traded' }[kind];
        return glanceResult(
          { ...data, ...shown, note: `${NOTE} Big one-day movers are often small, risky companies.` },
          [
            { type: 'header', icon: 'list', title: `${title} today` },
            ...(data.quotes.length ? [{ type: 'list' as const, rows: data.quotes.slice(0, 6).map(quoteRow) }] : []),
          ],
        );
      },
    );

    server.registerTool(
      'market_news',
      {
        title: 'Market news',
        description: 'Recent financial news headlines, for the whole market or about one company or topic.',
        inputSchema: z.object({
          query: z.string().max(80).optional().describe('Company, ticker or topic. Omit for general market news.'),
        }),
      },
      async ({ query }) => {
        const [data, shown] = await Promise.all([
          getNews(query ?? null, 5),
          showOnDashboard({ kind: 'news', query: query?.trim() || null }),
        ]);
        return glanceResult({ ...data, ...shown, note: NOTE }, [
          { type: 'header', icon: 'file', title: clip(query ? `News: ${query}` : 'Market news', 60) },
          ...(data.items.length
            ? [
                {
                  type: 'list' as const,
                  rows: data.items.slice(0, 5).map((n) => ({
                    title: clip(n.title, 60),
                    subtitle: clip([n.publisher, timeAgo(n.publishedAt)].filter(Boolean).join(' · ') || 'News', 72),
                  })),
                },
              ]
            : []),
        ]);
      },
    );

    server.registerTool(
      'trending_stocks',
      {
        title: "What's trending",
        description: 'The stocks and coins people are searching for and talking about most right now.',
        inputSchema: z.object({}),
      },
      async () => {
        const [data, shown] = await Promise.all([getTrending(), showOnDashboard({ kind: 'trending' })]);
        return glanceResult(
          { ...data, ...shown, note: `${NOTE} Trending means popular, not a good investment.` },
          [
            { type: 'header', icon: 'sparkle', title: 'Trending right now' },
            ...(data.quotes.length ? [{ type: 'list' as const, rows: data.quotes.slice(0, 6).map(quoteRow) }] : []),
          ],
        );
      },
    );

    server.registerTool(
      'my_portfolio',
      {
        title: 'Pull up my portfolio',
        description:
          "The student's own portfolio saved in the terminal-x26 dashboard: total value, today's change, and performance over the past " +
          "week, month, 3 months and year, plus each holding. Also opens the portfolio on their dashboard. Use for 'pull up my portfolio', " +
          "'how is my portfolio doing', 'how did my stocks do this month'.",
        inputSchema: z.object({}),
      },
      async () => {
        const code = linkCode.getStore();
        if (!code) {
          return glanceResult({ error: NOT_LINKED, note: NOTE }, [{ type: 'header', icon: 'star', title: 'Link your dashboard first' }]);
        }
        const [state, shown] = await Promise.all([loadPortfolio(code), showOnDashboard({ kind: 'portfolio' })]);
        const summary = { ...summarizeForModel(state), ...shown };
        const p = state.performance;
        if (!p) {
          return glanceResult({ ...summary, guidance: NOTE }, [
            { type: 'header', icon: 'star', title: 'Your portfolio is empty' },
          ]);
        }
        return glanceResult({ ...summary, guidance: NOTE }, portfolioCard('My portfolio', p));
      },
    );

    server.registerTool(
      'update_portfolio',
      {
        title: 'Add to or change my portfolio',
        description:
          "Add, remove or change a holding in the student's terminal-x26 portfolio. It only records what they own; nothing is bought " +
          "or sold. Use for 'add 3 shares of Apple to my portfolio', 'I bought 2 more VOO', 'I sold 1 share of Nvidia', 'remove Tesla " +
          "from my portfolio', 'set my Microsoft to 5 shares'. Afterwards the dashboard shows the updated portfolio.",
        inputSchema: z.object({
          symbol: z.string().min(1).max(60).describe('Ticker or name, e.g. AAPL, Apple, VOO, Vanguard S&P 500, BTC-USD'),
          action: z
            .enum(['add', 'remove', 'set'])
            .default('add')
            .describe('add: more shares; remove: fewer shares, or the whole holding when shares is left out; set: exact total'),
          shares: z.number().positive().max(1e9).optional().describe('Number of shares (fractions allowed)'),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      },
      async ({ symbol, action, shares }) => {
        const code = linkCode.getStore();
        if (!code) {
          return glanceResult({ error: NOT_LINKED, note: NOTE }, [{ type: 'header', icon: 'star', title: 'Link your dashboard first' }]);
        }
        if (action !== 'remove' && shares == null) {
          const error = `How many shares of ${symbol}? Ask the student, then call again with shares.`;
          return glanceResult({ error }, [{ type: 'header', icon: 'star', title: 'How many shares?' }]);
        }
        const result = await updateHolding(code, symbol, (current, sym) => {
          if (action === 'add') return current + shares!;
          if (action === 'set') return shares!;
          if (current === 0) return { error: `${sym} isn't in the portfolio.` };
          if (shares == null) return 0;
          if (shares > current) return { error: `The portfolio only has ${number(current)} shares of ${sym}.` };
          return current - shares;
        });
        if (!result.ok) {
          return glanceResult({ error: result.error }, [{ type: 'header', icon: 'star', title: clip(result.error, 60) }]);
        }
        const shown = await showOnDashboard({ kind: 'portfolio' });

        const change = result.shares - result.previousShares;
        const did =
          result.shares === 0
            ? `Removed ${result.symbol}`
            : action === 'set'
              ? `Set ${result.symbol} to ${number(result.shares)} shares`
              : change >= 0
                ? `Added ${number(change)} ${result.symbol}`
                : `Removed ${number(-change)} ${result.symbol}`;
        const summary = {
          done: `${did}. ${result.symbol} is now ${number(result.shares)} shares (was ${number(result.previousShares)}).`,
          ...summarizeForModel(result),
          ...shown,
        };
        const p = result.performance;
        const title = result.shares === 0 || action === 'set' ? did : `${did} · ${number(result.shares)} shares`;
        return glanceResult(summary, p ? portfolioCard(title, p) : [{ type: 'header', icon: 'star', title: clip(title, 60) }]);
      },
    );
  },
  {
    serverInfo: { name: 'terminal-x26-market', version: '1.0.0' },
    instructions: NOTE,
  },
);

/** Run the MCP handler with the caller's link code available to tools. */
// VoiceOS connects to this URL directly and sends the code from the app's "Authorization"
// setting ("Bearer <code>"); the local bridge sends it as x-portfolio-code.
function codeFrom(request: Request): string | null {
  // Accept "<code>", "Bearer <code>" and "Bearer Bearer <code>" (a client adding its own prefix).
  const bearer = request.headers.get('authorization')?.trim().replace(/^(Bearer\s+)+/i, '');
  const code = request.headers.get('x-portfolio-code') ?? bearer ?? null;
  return isValidCode(code) ? code : null;
}

function withLinkCode(request: Request) {
  return linkCode.run(codeFrom(request), () => handler(request));
}

// ask_terminal_x26 runs the dashboard's AI agent, which can take a few tool calls.
export const maxDuration = 60;
export { withLinkCode as GET, withLinkCode as POST, withLinkCode as DELETE };
