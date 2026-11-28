import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';

// All API routes live under /api. Everything else is served from public/ by Vercel's CDN.
const app = new Hono().basePath('/api');

app.use(logger());
// The Lovable frontend runs on a different domain, so allow cross-origin calls.
app.use('*', cors());

app.get('/health', (c) =>
  c.json({
    status: 'ok',
    time: new Date().toISOString(),
    env: process.env.VERCEL_ENV ?? 'local',
    hasAnthropicKey: Boolean(process.env.ANTHROPIC_API_KEY),
    hasFmpKey: Boolean(process.env.FMP_API_KEY),
  }),
);

app.get('/hello', (c) => {
  const name = c.req.query('name')?.trim() || 'world';
  return c.json({ message: `Hello, ${name}!` });
});

// ---------------------------------------------------------------------------
// Talk to the Market: POST /api/analyze  { query, previousTickers? }
// ---------------------------------------------------------------------------

type Ticker = {
  symbol: string; name: string; price: number;
  revenueGrowth: number; margin: number; pe: number;
  bull: string[]; bear: string[];
};

// Demo dataset: fundamentals used for the comparison. SAMPLE figures for the hackathon demo,
// not real financials. The price gets replaced with a live quote when one can be fetched.
const DEMO: Record<string, Ticker> = {
  SHOP: { symbol: 'SHOP', name: 'Shopify', price: 112.4, revenueGrowth: 24.1, margin: 11.2, pe: 78.5,
    bull: ['Strong merchant growth', 'Expanding AI tools', 'Growing international sales'],
    bear: ['High valuation', 'Competition from Amazon', 'Sensitive to consumer spending'] },
  LSPD: { symbol: 'LSPD', name: 'Lightspeed', price: 18.2, revenueGrowth: 9.3, margin: 14.0, pe: 32.1,
    bull: ['Cheaper valuation', 'Improving margins', 'Restructuring paying off'],
    bear: ['Slower growth', 'Smaller scale', 'Weak hospitality segment'] },
  NVDA: { symbol: 'NVDA', name: 'Nvidia', price: 182.5, revenueGrowth: 56.0, margin: 52.4, pe: 48.3,
    bull: ['Dominant in AI chips', 'Huge data-center demand', 'Very high margins'],
    bear: ['Priced for perfection', 'Export restrictions', 'Customers building their own chips'] },
  AAPL: { symbol: 'AAPL', name: 'Apple', price: 238.1, revenueGrowth: 6.4, margin: 24.3, pe: 36.2,
    bull: ['Loyal customer base', 'Growing services revenue', 'Massive cash flow'],
    bear: ['Slow iPhone growth', 'Regulatory pressure', 'China exposure'] },
  MSFT: { symbol: 'MSFT', name: 'Microsoft', price: 465.0, revenueGrowth: 15.2, margin: 35.8, pe: 35.0,
    bull: ['Azure cloud growth', 'AI built into Office', 'Diverse business'],
    bear: ['Heavy AI spending', 'Antitrust scrutiny', 'Large company, slower growth'] },
  TSLA: { symbol: 'TSLA', name: 'Tesla', price: 340.0, revenueGrowth: 2.0, margin: 6.4, pe: 150.0,
    bull: ['Strong brand', 'Energy storage growth', 'Robotaxi optionality'],
    bear: ['Falling car margins', 'Rising EV competition', 'Very high valuation'] },
};

const NAMES: Record<string, string> = {
  shopify: 'SHOP', lightspeed: 'LSPD', nvidia: 'NVDA', apple: 'AAPL',
  microsoft: 'MSFT', tesla: 'TSLA', amazon: 'AMZN', google: 'GOOGL', alphabet: 'GOOGL',
  meta: 'META', facebook: 'META', netflix: 'NFLX', amd: 'AMD', intel: 'INTC',
  spotify: 'SPOT', uber: 'UBER', airbnb: 'ABNB', palantir: 'PLTR', coinbase: 'COIN',
  costco: 'COST', walmart: 'WMT', disney: 'DIS', nike: 'NKE', starbucks: 'SBUX',
};

// ---------------------------------------------------------------------------
// LIVE fundamentals from Financial Modeling Prep (needs FMP_API_KEY in Vercel).
// Reads price, P/E, profit margin and revenue growth from the internet on every request.
// ---------------------------------------------------------------------------
type Live = Partial<Pick<Ticker, 'name' | 'price' | 'revenueGrowth' | 'margin' | 'pe'>>;

const FMP = 'https://financialmodelingprep.com/stable';
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const pick = (o: any, keys: string[]) => {
  for (const k of keys) if (num(o?.[k]) !== undefined) return o[k] as number;
  return undefined;
};
const round = (v?: number) => (v === undefined ? undefined : Math.round(v * 10) / 10);

async function fmp(path: string): Promise<any> {
  const key = process.env.FMP_API_KEY;
  if (!key) return null;
  try {
    const sep = path.includes('?') ? '&' : '?';
    const res = await fetch(`${FMP}/${path}${sep}apikey=${key}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json) ? json[0] : json;
  } catch {
    return null;
  }
}

async function liveFundamentals(symbol: string): Promise<Live> {
  const [quote, ratios, growth] = await Promise.all([
    fmp(`quote?symbol=${symbol}`),
    fmp(`ratios-ttm?symbol=${symbol}`),
    fmp(`financial-growth?symbol=${symbol}&limit=1`),
  ]);
  const margin = pick(ratios, ['netProfitMarginTTM', 'netProfitMargin']);
  const growthPct = pick(growth, ['revenueGrowth', 'growthRevenue']);
  return {
    name: typeof quote?.name === 'string' ? quote.name : undefined,
    price: pick(quote, ['price']),
    pe: round(pick(ratios, ['priceToEarningsRatioTTM', 'peRatioTTM']) ?? pick(quote, ['pe'])),
    // FMP returns these as decimals (0.24 = 24%)
    margin: round(margin === undefined ? undefined : margin * 100),
    revenueGrowth: round(growthPct === undefined ? undefined : growthPct * 100),
  };
}

// Bull/bear points for companies not in the demo list, written by Claude from the live numbers.
async function aiPoints(t: Ticker): Promise<{ bull: string[]; bear: string[] } | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5',
        max_tokens: 300,
        messages: [{ role: 'user', content:
          `For ${t.name} (${t.symbol}), give 3 short bull points and 3 short bear points (max 6 words each) for a beginner investor. ` +
          `Do not state any numbers. Reply ONLY with JSON: {"bull":[...],"bear":[...]}` }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    const text: string = json?.content?.[0]?.text ?? '';
    const parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    return Array.isArray(parsed.bull) && Array.isArray(parsed.bear) ? parsed : null;
  } catch {
    return null;
  }
}

function findTickers(query: string): string[] {
  const q = query.toLowerCase();
  const found = new Set<string>();
  for (const [name, sym] of Object.entries(NAMES)) if (new RegExp(`\\b${name}\\b`).test(q)) found.add(sym);
  for (const sym of Object.keys(DEMO)) if (new RegExp(`\\b${sym}\\b`, 'i').test(query)) found.add(sym);
  // Typed tickers like "PLTR" or "$AMD" (all caps) work for any US stock once live data is on.
  const STOP = new Set(['I', 'A', 'AI', 'PE', 'P', 'E', 'US', 'CEO', 'EPS', 'IPO', 'ETF', 'AND', 'VS', 'OK', 'Q1', 'Q2', 'Q3', 'Q4']);
  for (const m of query.matchAll(/\$?\b([A-Z]{2,5})\b/g)) if (!STOP.has(m[1])) found.add(m[1]);
  return [...found];
}

// Live price from Yahoo's public chart endpoint; falls back to the demo price if it fails.
async function livePrice(symbol: string): Promise<number | null> {
  try {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`, {
      headers: { 'user-agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    const p = json?.chart?.result?.[0]?.meta?.regularMarketPrice;
    return typeof p === 'number' ? p : null;
  } catch {
    return null;
  }
}

function winners(t: Ticker[]) {
  const best = (key: keyof Ticker, lowerIsBetter = false) =>
    [...t].sort((a, b) => (lowerIsBetter ? 1 : -1) * ((a[key] as number) - (b[key] as number)))[0]?.symbol;
  return { revenueGrowth: best('revenueGrowth'), margin: best('margin'), pe: best('pe', true) };
}

function templateVerdict(t: Ticker[], w: Record<string, string | undefined>): string {
  if (t.length === 1) {
    const x = t[0];
    return `${x.name} is growing revenue ${x.revenueGrowth}% with a ${x.margin}% margin, trading at ${x.pe}x earnings.`;
  }
  const name = (s?: string) => t.find((x) => x.symbol === s)?.name ?? s;
  const labels: Record<string, string> = { revenueGrowth: 'is growing fastest', margin: 'keeps the most profit per dollar of sales', pe: 'is the cheapest on a P/E basis' };
  const byWinner = new Map<string, string[]>();
  for (const [metric, sym] of Object.entries(w)) if (sym) byWinner.set(sym, [...(byWinner.get(sym) ?? []), labels[metric]]);
  const parts = [...byWinner].map(([sym, l]) => `${name(sym)} ${l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l.at(-1) : l[0]}`);
  return parts.join('; ') + '.';
}

// Ask Claude for a plain-English verdict. It only sees our numbers, so it can't invent figures.
async function aiVerdict(query: string, t: Ticker[], w: object): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5',
        max_tokens: 200,
        messages: [{
          role: 'user',
          content:
            `You are a friendly equity analyst for beginner investors. Question: "${query}"\n` +
            `Data (use ONLY these numbers, never invent others): ${JSON.stringify({ tickers: t.map(({ bull, bear, ...r }) => r), winnerByMetric: w })}\n` +
            `Reply with a 1-2 sentence plain-English verdict comparing them. No advice to buy or sell. No markdown.`,
        }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    return json?.content?.[0]?.text?.trim() || null;
  } catch {
    return null;
  }
}

app.post('/analyze', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const query: string = typeof body.query === 'string' ? body.query : '';
  const previous: string[] = Array.isArray(body.previousTickers) ? body.previousTickers : [];

  let symbols = findTickers(query);
  // "Now add Apple" -> keep the previous comparison and add the new one.
  if (/\b(add|also|include|plus)\b/i.test(query) && previous.length) symbols = [...new Set([...previous, ...symbols])];
  if (symbols.length === 0) symbols = previous.length ? previous : ['SHOP', 'LSPD'];
  const liveOn = Boolean(process.env.FMP_API_KEY);
  // Without live data we can only show the demo companies.
  if (!liveOn) symbols = symbols.filter((s) => DEMO[s]);
  symbols = symbols.slice(0, 4);
  if (symbols.length === 0) symbols = ['SHOP', 'LSPD'];

  const results = await Promise.all(
    symbols.map(async (s) => {
      const live: Live = liveOn ? await liveFundamentals(s) : {};
      if (live.price === undefined) live.price = (await livePrice(s)) ?? undefined;
      const demo = DEMO[s];
      if (!demo && live.price === undefined) return null; // unknown symbol, no data at all
      const fields = ['price', 'revenueGrowth', 'margin', 'pe'] as const;
      const t: Ticker = {
        symbol: s,
        name: live.name ?? demo?.name ?? s,
        price: live.price ?? demo?.price ?? 0,
        revenueGrowth: live.revenueGrowth ?? demo?.revenueGrowth ?? 0,
        margin: live.margin ?? demo?.margin ?? 0,
        pe: live.pe ?? demo?.pe ?? 0,
        bull: demo?.bull ?? [],
        bear: demo?.bear ?? [],
      };
      if (!demo) {
        const pts = await aiPoints(t);
        if (pts) { t.bull = pts.bull.slice(0, 3); t.bear = pts.bear.slice(0, 3); }
      }
      const liveFields = fields.filter((f) => live[f] !== undefined);
      return { ...t, liveFields, dataSource: liveFields.length === fields.length ? 'live' : liveFields.length ? 'partly live' : 'sample' };
    }),
  );
  const tickers = results.filter((t): t is NonNullable<typeof t> => t !== null);
  symbols = tickers.map((t) => t.symbol);

  const winnerByMetric = winners(tickers);
  const verdict = (await aiVerdict(query, tickers, winnerByMetric)) ?? templateVerdict(tickers, winnerByMetric);

  return c.json({
    tickers,
    winnerByMetric,
    verdict,
    sources: symbols.map((s) => `https://finance.yahoo.com/quote/${s}`),
    dataSource: tickers.every((t) => t.dataSource === 'live') ? 'live' : tickers.some((t) => t.dataSource !== 'sample') ? 'partly live' : 'sample',
  });
});

// Quick check that live data works: /api/debug/NVDA
app.get('/debug/:symbol', async (c) => {
  const s = c.req.param('symbol').toUpperCase();
  return c.json({ hasFmpKey: Boolean(process.env.FMP_API_KEY), symbol: s, live: await liveFundamentals(s), yahooPrice: await livePrice(s) });
});

app.notFound((c) => c.json({ error: 'Not found', path: c.req.path }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
