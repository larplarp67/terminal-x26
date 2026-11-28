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
  stats?: Stats;
  history?: { dates: string[]; closes: number[]; changePct: number | null };
  chart?: ChartAnalysis;
};

// Extra key stats (all optional; shown only when the data source has them).
type Stats = Partial<{
  marketCap: number; changePct: number; dayLow: number; dayHigh: number; yearLow: number; yearHigh: number;
  volume: number; avgVolume: number; grossMargin: number; operatingMargin: number; debtToEquity: number;
  dividendYield: number; priceToSales: number; priceToBook: number; eps: number; roe: number; currentRatio: number;
  exchange: string;
}>;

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

// Short display names: "Costco Wholesale Corporation" -> "Costco", "Walmart Inc." -> "Walmart".
const SHORT: Record<string, string> = Object.fromEntries(
  Object.entries(NAMES).map(([n, sym]) => [sym, n.length <= 3 ? n.toUpperCase() : n[0].toUpperCase() + n.slice(1)]),
);
SHORT.GOOGL = 'Alphabet';
function shortName(symbol: string, full?: string): string {
  if (SHORT[symbol]) return SHORT[symbol];
  if (!full) return symbol;
  return full.replace(/,?\s+(Inc\.?|Incorporated|Corporation|Corp\.?|Company|Co\.?|Ltd\.?|Limited|plc|PLC|Holdings?|Group|N\.V\.|S\.A\.|AG|SE)$/g, '')
    .replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Holdings?)$/g, '').trim() || full;
}

// Bull/bear points written from the live numbers (used when there is no AI key).
function numberPoints(t: Ticker): { bull: string[]; bear: string[] } {
  const bull: string[] = [], bear: string[] = [];
  const g = t.revenueGrowth, m = t.margin, pe = t.pe;
  if (g >= 20) bull.push(`Revenue growing fast (${g}% a year)`);
  else if (g >= 5) bull.push(`Steady revenue growth (${g}%)`);
  else bear.push(g < 0 ? `Revenue shrinking (${g}%)` : `Slow revenue growth (${g}%)`);
  if (m >= 20) bull.push(`Very profitable: keeps ${m}¢ of each sales dollar`);
  else if (m >= 8) bull.push(`Solidly profitable (${m}% margin)`);
  else if (m > 0) bear.push(`Thin profit margin (${m}%)`);
  else bear.push('Not currently profitable');
  if (pe > 0 && pe <= 20) bull.push(`Cheap relative to earnings (P/E ${pe})`);
  else if (pe >= 40) bear.push(`Expensive: P/E of ${pe} means high expectations`);
  else if (pe > 0) bull.push(`Reasonably priced (P/E ${pe})`);
  if (bull.length === 0) bull.push('Established business with real revenue');
  if (bear.length === 0) bear.push('Strong numbers can mean high expectations already priced in');
  return { bull: bull.slice(0, 3), bear: bear.slice(0, 3) };
}

// ---------------------------------------------------------------------------
// LIVE fundamentals from Financial Modeling Prep (needs FMP_API_KEY in Vercel).
// Reads price, P/E, profit margin and revenue growth from the internet on every request.
// ---------------------------------------------------------------------------
type Live = Partial<Pick<Ticker, 'name' | 'price' | 'revenueGrowth' | 'margin' | 'pe' | 'stats'>>;

const FMP = 'https://financialmodelingprep.com/stable';
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const pick = (o: any, keys: string[]) => {
  for (const k of keys) if (num(o?.[k]) !== undefined) return o[k] as number;
  return undefined;
};
const round = (v?: number) => (v === undefined ? undefined : Math.round(v * 10) / 10);

// ---------------------------------------------------------------------------
// Private usage tracker for the FMP free plan (250 requests/day).
// Counts every FMP call. Uses Upstash Redis if connected (accurate across all servers),
// otherwise an in-memory count (approximate: resets when Vercel restarts the function).
// ---------------------------------------------------------------------------
const DAILY_LIMIT = Number(process.env.FMP_DAILY_LIMIT ?? 250);
const REDIS_URL = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const memory = { day: '', used: 0, lastStatus: 0, lastAt: '' };
const today = () => new Date().toISOString().slice(0, 10);

async function redis(cmd: string): Promise<any> {
  if (!REDIS_URL || !REDIS_TOKEN) return null;
  try {
    const res = await fetch(`${REDIS_URL}/${cmd}`, { headers: { Authorization: `Bearer ${REDIS_TOKEN}` }, signal: AbortSignal.timeout(2000) });
    return res.ok ? (await res.json())?.result : null;
  } catch {
    return null;
  }
}

async function trackFmp(status: number) {
  const day = today();
  if (memory.day !== day) Object.assign(memory, { day, used: 0 });
  memory.used++;
  memory.lastStatus = status;
  memory.lastAt = new Date().toISOString();
  if (REDIS_URL) {
    await redis(`incr/fmp:${day}`);
    await redis(`expire/fmp:${day}/172800`);
    await redis(`set/fmp:last/${status}`);
  }
}

async function fmpFetch(url: string, timeoutMs: number): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  await trackFmp(res.status);
  return res;
}

async function fmp(path: string): Promise<any> {
  const key = process.env.FMP_API_KEY;
  if (!key) return null;
  try {
    const sep = path.includes('?') ? '&' : '?';
    const res = await fmpFetch(`${FMP}/${path}${sep}apikey=${key}`, 6000);
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json) ? json[0] : json;
  } catch {
    return null;
  }
}

// 15-minute cache so repeat questions (rehearsals, judges) don't use up the FMP daily limit.
const CACHE_MS = 15 * 60 * 1000;
const cache = new Map<string, { at: number; value: any }>();
async function cached<T>(key: string, fn: () => Promise<T>, keep: (v: T) => boolean = () => true): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T;
  const value = await fn();
  if (keep(value)) cache.set(key, { at: Date.now(), value });
  return value;
}

const pct = (v?: number) => (v === undefined ? undefined : round(v * 100));
const r2 = (v?: number) => (v === undefined ? undefined : Math.round(v * 100) / 100);

async function liveFundamentals(symbol: string): Promise<Live> {
  return cached(`fmp:${symbol}`, () => fetchFundamentals(symbol), (v) => v.price !== undefined);
}

async function fetchFundamentals(symbol: string): Promise<Live> {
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
    stats: {
      marketCap: pick(quote, ['marketCap', 'mktCap']),
      changePct: r2(pick(quote, ['changePercentage', 'changesPercentage', 'changePercent'])),
      dayLow: pick(quote, ['dayLow']), dayHigh: pick(quote, ['dayHigh']),
      yearLow: pick(quote, ['yearLow']), yearHigh: pick(quote, ['yearHigh']),
      volume: pick(quote, ['volume']), avgVolume: pick(quote, ['avgVolume', 'averageVolume']),
      eps: r2(pick(quote, ['eps']) ?? pick(ratios, ['netIncomePerShareTTM'])),
      exchange: typeof quote?.exchange === 'string' ? quote.exchange : undefined,
      grossMargin: pct(pick(ratios, ['grossProfitMarginTTM', 'grossProfitMargin'])),
      operatingMargin: pct(pick(ratios, ['operatingProfitMarginTTM', 'operatingProfitMargin'])),
      debtToEquity: r2(pick(ratios, ['debtToEquityRatioTTM', 'debtEquityRatioTTM', 'debtToEquityTTM'])),
      dividendYield: (() => { const v = pick(ratios, ['dividendYieldTTM', 'dividendYield']); return v === undefined ? undefined : r2(v * 100); })(),
      priceToSales: r2(pick(ratios, ['priceToSalesRatioTTM', 'priceToSalesTTM'])),
      priceToBook: r2(pick(ratios, ['priceToBookRatioTTM', 'priceBookValueRatioTTM'])),
      roe: pct(pick(ratios, ['returnOnEquityTTM'])),
      currentRatio: r2(pick(ratios, ['currentRatioTTM'])),
    },
  };
}

// Raw field names from FMP, to check the mapping: /api/debug/NVDA
async function rawKeys(symbol: string) {
  const [quote, ratios] = await Promise.all([fmp(`quote?symbol=${symbol}`), fmp(`ratios-ttm?symbol=${symbol}`)]);
  return { quote: quote ? Object.keys(quote) : null, ratios: ratios ? Object.keys(ratios) : null };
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
  return (await priceHistory(symbol))?.price ?? null;
}

// Free (no FMP requests): current price + last ~30 daily closes from Yahoo, cached 15 min.
type History = { price: number | null; dates: string[]; closes: number[]; changePct: number | null };
async function priceHistory(symbol: string): Promise<History | null> {
  return cached(`yh:${symbol}`, () => fetchHistory(symbol), (v) => v !== null);
}
async function fetchHistory(symbol: string): Promise<History | null> {
  try {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=6mo&interval=1d`, {
      headers: { 'user-agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    const r = json?.chart?.result?.[0];
    const ts: number[] = r?.timestamp ?? [];
    const raw: (number | null)[] = r?.indicators?.quote?.[0]?.close ?? [];
    const dates: string[] = [], closes: number[] = [];
    ts.forEach((t, i) => { const v = raw[i]; if (typeof v === 'number') { dates.push(new Date(t * 1000).toISOString().slice(0, 10)); closes.push(Math.round(v * 100) / 100); } });
    const p = r?.meta?.regularMarketPrice;
    const price = typeof p === 'number' ? p : closes.at(-1) ?? null;
    const m = closes.slice(-22); // ~1 trading month for the sparkline
    const changePct = m.length > 1 && price ? Math.round(((price - m[0]) / m[0]) * 1000) / 10 : null;
    return { price, dates, closes, changePct };
  } catch {
    return null;
  }
}


// ---------------------------------------------------------------------------
// Chart analysis (free: uses the Yahoo price history, no FMP requests).
// Standard indicators computed in code + a plain-English explanation. Educational, never a buy/sell call.
// ---------------------------------------------------------------------------
type ChartAnalysis = {
  dates: string[]; closes: number[]; sma20: (number | null)[]; sma50: (number | null)[];
  trend: 'uptrend' | 'downtrend' | 'sideways';
  returns: { '1M': number | null; '3M': number | null; '6M': number | null };
  rsi: number | null; support: number; resistance: number;
  volatility: number | null; maxDrawdown: number;
  summary: string[];
};

const sma = (xs: number[], n: number) => xs.map((_, i) => (i + 1 < n ? null : Math.round((xs.slice(i + 1 - n, i + 1).reduce((a, b) => a + b, 0) / n) * 100) / 100));
const ret = (xs: number[], back: number) => (xs.length > back ? Math.round(((xs.at(-1)! - xs[xs.length - 1 - back]) / xs[xs.length - 1 - back]) * 1000) / 10 : null);

function rsi14(xs: number[]): number | null {
  if (xs.length < 15) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= 14; i++) { const d = xs[i] - xs[i - 1]; if (d > 0) gain += d; else loss -= d; }
  gain /= 14; loss /= 14;
  for (let i = 15; i < xs.length; i++) {
    const d = xs[i] - xs[i - 1];
    gain = (gain * 13 + Math.max(d, 0)) / 14;
    loss = (loss * 13 + Math.max(-d, 0)) / 14;
  }
  return loss === 0 ? 100 : Math.round(100 - 100 / (1 + gain / loss));
}

function analyzeChart(name: string, dates: string[], closes: number[]): ChartAnalysis | undefined {
  if (closes.length < 25) return undefined;
  const price = closes.at(-1)!;
  const s20 = sma(closes, 20), s50 = sma(closes, 50);
  const a20 = s20.at(-1) ?? null, a50 = s50.at(-1) ?? null;
  const trend: ChartAnalysis['trend'] =
    a50 !== null && a20 !== null && price > a50 && a20 > a50 ? 'uptrend'
    : a50 !== null && a20 !== null && price < a50 && a20 < a50 ? 'downtrend' : 'sideways';
  const last30 = closes.slice(-30);
  const support = Math.min(...last30), resistance = Math.max(...last30);
  const daily = closes.slice(1).map((c, i) => (c - closes[i]) / closes[i]);
  const mean = daily.reduce((a, b) => a + b, 0) / daily.length;
  const volatility = daily.length > 10 ? Math.round(Math.sqrt(daily.reduce((a, b) => a + (b - mean) ** 2, 0) / daily.length) * Math.sqrt(252) * 100) : null;
  let peak = closes[0], maxDrawdown = 0;
  for (const c of closes) { peak = Math.max(peak, c); maxDrawdown = Math.min(maxDrawdown, (c - peak) / peak); }
  maxDrawdown = Math.round(maxDrawdown * 1000) / 10;
  const r = { '1M': ret(closes, 21), '3M': ret(closes, 63), '6M': ret(closes, closes.length - 1) };
  const rsi = rsi14(closes);
  const $ = (v: number) => `$${v.toFixed(2)}`;
  const sign = (v: number) => (v >= 0 ? `up ${v}%` : `down ${Math.abs(v)}%`);

  const summary: string[] = [];
  const sixM = r['6M'];
  const recent = r['1M'];
  summary.push(
    trend === 'uptrend'
      ? (sixM !== null && sixM < 0
        ? `${name} is recovering: still ${sign(sixM)} over 6 months, but now trading above its 50-day average, a sign buyers are coming back.`
        : `${name} is in an uptrend: ${sixM !== null ? `${sign(sixM)} over 6 months, and ` : ''}trading above its 50-day average, which traders read as positive momentum.`)
    : trend === 'downtrend'
      ? (sixM !== null && sixM > 0
        ? `${name} has turned down recently: it's still ${sign(sixM)} over 6 months, but ${recent !== null ? `${sign(recent)} in the last month and ` : ''}now trading below its 50-day average, so sellers have had the upper hand lately.`
        : `${name} is in a downtrend: ${sixM !== null ? `${sign(sixM)} over 6 months, and ` : ''}trading below its 50-day average, so sellers have had the upper hand.`)
    : `${name} is moving sideways${sixM !== null ? ` (${sign(sixM)} over 6 months)` : ''}: no clear trend, with the price hovering around its averages.`);
  if (rsi !== null) summary.push(
    rsi >= 70 ? `It has risen fast recently (RSI ${rsi}). Above 70 is often called "overbought", meaning a pause or pullback wouldn't be surprising.`
    : rsi <= 30 ? `It has fallen hard recently (RSI ${rsi}). Below 30 is often called "oversold", meaning selling may be running out of steam.`
    : `Momentum is neutral (RSI ${rsi}, on a 0–100 scale where above 70 is "overbought" and below 30 "oversold").`);
  const pos = resistance === support ? 0.5 : (price - support) / (resistance - support);
  summary.push(`Over the last 30 trading days it ranged between ${$(support)} (support) and ${$(resistance)} (resistance); today it sits ${pos > 0.75 ? 'near the top of that range' : pos < 0.25 ? 'near the bottom of that range' : 'in the middle of that range'}.`);
  if (volatility !== null) summary.push(volatility >= 50 ? `It's a volatile stock (about ${volatility}% annualized swings), so big daily moves are normal.` : volatility >= 25 ? `Price swings are moderate (about ${volatility}% annualized).` : `It's a relatively calm stock (about ${volatility}% annualized swings).`);
  if (maxDrawdown < -5) summary.push(`Its biggest drop from a peak in the last 6 months was ${maxDrawdown}%.`);
  summary.push('Charts show how the price has moved, not where it will go next.');

  return { dates, closes, sma20: s20, sma50: s50, trend, returns: r, rsi, support, resistance, volatility, maxDrawdown, summary };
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

// ---------------------------------------------------------------------------
// Conversation: greetings, "what can you do", "should I invest?"
// ---------------------------------------------------------------------------
type Intent = 'chat' | 'advice' | 'analysis';

function detectIntent(query: string): Intent {
  const q = query.toLowerCase().trim();
  if (/\b(should i|is it (a )?good (time|idea)|worth (buying|investing)|buy or sell|invest in|good investment|safe to (buy|invest))\b/.test(q)) return 'advice';
  if (/^(hi|hey|hello|yo|sup|hiya|good (morning|afternoon|evening)|thanks|thank you|ty|ok|okay|cool|nice)\b[\s!.?]*$/.test(q)) return 'chat';
  if (/\b(what can you do|who are you|how does this work|help)\b/.test(q)) return 'chat';
  return 'analysis';
}

// "Which one is cheaper?" with companies already on screen -> reuse them.
const isFollowUp = (query: string, previous: string[]) =>
  previous.length > 0 && /\b(which|cheaper|better|stronger|riskier|growth|margin|p\/?e|why|explain|them|it|one)\b/i.test(query);

const chatResponse = (message: string, guidance: string[] = []) => ({
  type: 'chat', message, guidance, tickers: [], winnerByMetric: {}, verdict: message, sources: [], dataSource: 'none',
});

const GENERAL_ADVICE =
  "I can't tell you what to buy, but I can help you research it. Name a company or two, like \"Should I invest in Nvidia?\" or \"Compare Apple and Microsoft\", and I'll pull the live numbers and explain what they mean.";

const GENERAL_CHECKLIST = [
  'Growth: is revenue still rising, and how fast?',
  'Profitability: how much of each sales dollar becomes profit?',
  'Price: a high P/E means investors already expect a lot of growth.',
  'Risk: what could go wrong (competition, debt, regulation)?',
  'You: your time horizon, how much you can afford to lose, and diversification.',
];

function cannedChat(query: string): string {
  const q = query.toLowerCase();
  if (/thank/.test(q)) return 'Anytime! Ask about another stock whenever you like.';
  if (/what can you do|who are you|how does this work|help/.test(q))
    return 'I research stocks for you. Ask in plain English, like "Compare Nvidia and Apple" or "Summarize Tesla", and I pull live prices, growth, profit margins and P/E, then explain who looks stronger and why.';
  if (/^(hi|hey|hello|yo|sup|hiya|good )/.test(q))
    return 'Hi! What company are you curious about? Try "Compare Shopify and Lightspeed" or "Should I invest in Nvidia?"';
  return "I couldn't find a company in that. Try a company name or ticker, like \"Compare Netflix and Disney\" or \"Summarize AMD\".";
}

function adviceChecklist(t: Ticker[]): string[] {
  const out = ["This isn't a buy or sell recommendation. Here's what the numbers say to weigh:"];
  for (const x of t) {
    const growth = x.revenueGrowth >= 20 ? 'growing fast' : x.revenueGrowth >= 5 ? 'growing steadily' : x.revenueGrowth >= 0 ? 'growing slowly' : 'shrinking';
    const price = x.pe >= 40 ? 'priced for a lot of future growth (high P/E), so expectations are high' : x.pe > 0 && x.pe <= 20 ? 'priced cheaply relative to its earnings' : 'priced around a typical level';
    out.push(`${x.name} is ${growth} (${x.revenueGrowth}%) and ${price}.`);
  }
  out.push('Think about your time horizon, how much you could afford to lose, and not putting everything in one stock.');
  return out;
}

// Free-form replies from Claude when the key is set. Never gives buy/sell calls.
async function aiChat(query: string, previous: string[]): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5',
        max_tokens: 200,
        system:
          'You are the assistant inside "Talk to the Market", a voice stock-research app for beginner investors. ' +
          'Reply in 1-3 friendly plain-English sentences. Never tell the user to buy or sell anything and never state specific stock figures. ' +
          'For investing questions, explain what to look at (growth, profit margin, P/E, risks, their own time horizon) and suggest a question they can ask, ' +
          'like "Compare Nvidia and Apple". If they greet you, greet them back and suggest an example question.',
        messages: [{ role: 'user', content: `${query}${previous.length ? `\n(Companies currently on screen: ${previous.join(', ')})` : ''}` }],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    return json?.content?.[0]?.text?.trim() || null;
  } catch {
    return null;
  }
}

// Look up company names we don't have in the list ("Ford", "Snowflake") on FMP. US exchanges only.
async function searchCompanies(query: string, known: string[] = []): Promise<string[]> {
  const SKIP = new Set(['compare', 'summarize', 'summary', 'show', 'tell', 'what', 'how', 'is', 'are', 'should', 'now', 'add', 'and',
    'the', 'vs', 'versus', 'with', 'about', 'stock', 'stocks', 'shares', 'earnings', 'invest', 'buy', 'sell', 'latest', 'quarter',
    'doing', 'did', 'me', 'my', 'i', 'in', 'of', 'a', 'an', 'to', 'for', 'please', 'market', 'company', 'companies', 'which', 'better', 'good', 'hi', 'hello', 'hey']);
  // Only Capitalized words (proper nouns), so ordinary words like "market" don't match random companies.
  const words = [...new Set((query.match(/\b[A-Z][A-Za-z.&'-]{2,}/g) ?? []).filter((w) => !SKIP.has(w.toLowerCase()) && !NAMES[w.toLowerCase()] && !known.includes(w.toUpperCase())))].slice(0, 3);
  const found: string[] = [];
  for (const w of words) {
    const key = process.env.FMP_API_KEY;
    try {
      const res = await fmpFetch(`${FMP}/search-name?query=${encodeURIComponent(w)}&limit=10&apikey=${key}`, 5000);
      if (!res.ok) continue;
      const list: any[] = await res.json();
      const hit = (Array.isArray(list) ? list : []).find((r) =>
        /NASDAQ|NYSE|AMEX/i.test(`${r.exchange ?? ''} ${r.exchangeShortName ?? ''} ${r.exchangeFullName ?? ''}`) &&
        String(r.name ?? '').toLowerCase().includes(w.toLowerCase()));
      if (hit?.symbol) found.push(String(hit.symbol));
    } catch { /* ignore */ }
  }
  return [...new Set(found)];
}

app.post('/analyze', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const query: string = typeof body.query === 'string' ? body.query : '';
  const previous: string[] = Array.isArray(body.previousTickers) ? body.previousTickers : [];

  const liveOn = Boolean(process.env.FMP_API_KEY);
  const intent = detectIntent(query);
  let symbols = findTickers(query);
  // Company names we don't know yet ("Ford", "Snowflake") -> look them up live. Skipped for "hi"/"thanks" (no API calls).
  if (liveOn && intent !== 'chat') symbols = [...new Set([...symbols, ...(await searchCompanies(query, symbols))])];

  // Greetings, thanks, "what can you do", or nothing stock-related -> reply conversationally.
  if (intent === 'chat' || (symbols.length === 0 && intent !== 'advice' && !isFollowUp(query, previous))) {
    return c.json(chatResponse(await aiChat(query, previous) ?? cannedChat(query)));
  }
  // "Should I invest?" with no company named and nothing on screen -> general guidance.
  if (intent === 'advice' && symbols.length === 0 && previous.length === 0) {
    return c.json(chatResponse(await aiChat(query, previous) ?? GENERAL_ADVICE, GENERAL_CHECKLIST));
  }

  // "Now add Apple" -> keep the previous comparison and add the new one.
  if (/\b(add|also|include|plus)\b/i.test(query) && previous.length) symbols = [...new Set([...previous, ...symbols])];
  if (symbols.length === 0) symbols = previous.length ? previous : ['SHOP', 'LSPD'];
  // Without live data we can only show the demo companies.
  if (!liveOn) symbols = symbols.filter((s) => DEMO[s]);
  symbols = symbols.slice(0, 4);
  if (symbols.length === 0) symbols = ['SHOP', 'LSPD'];

  const results = await Promise.all(
    symbols.map(async (s) => {
      const [live, hist] = await Promise.all([liveOn ? liveFundamentals(s) : Promise.resolve({} as Live), priceHistory(s)]);
      if (live.price === undefined && hist?.price != null) live.price = hist.price;
      const demo = DEMO[s];
      if (!demo && live.price === undefined) return null; // unknown symbol, no data at all
      const fields = ['price', 'revenueGrowth', 'margin', 'pe'] as const;
      const t: Ticker = {
        symbol: s,
        name: demo?.name ?? shortName(s, live.name),
        price: live.price ?? demo?.price ?? 0,
        revenueGrowth: live.revenueGrowth ?? demo?.revenueGrowth ?? 0,
        margin: live.margin ?? demo?.margin ?? 0,
        pe: live.pe ?? demo?.pe ?? 0,
        bull: demo?.bull ?? [],
        bear: demo?.bear ?? [],
        stats: Object.fromEntries(Object.entries(live.stats ?? {}).filter(([, v]) => v !== undefined)) as Stats,
        history: hist && hist.closes.length > 1 ? { dates: hist.dates.slice(-22), closes: hist.closes.slice(-22), changePct: hist.changePct } : undefined,
        chart: hist ? analyzeChart(demo?.name ?? shortName(s, live.name), hist.dates, hist.closes) : undefined,
      };
      // Demo companies with a live P/E: drop pre-written valuation opinions and use the live number instead,
      // so the card never says "priced for perfection" next to a low P/E.
      if (demo && live.pe !== undefined) {
        const isVal = (x: string) => /valuation|priced|cheap|expensive/i.test(x);
        const fresh = numberPoints(t);
        const valBull = fresh.bull.filter((x) => /P\/E/.test(x));
        const valBear = fresh.bear.filter((x) => /P\/E/.test(x));
        t.bull = [...valBull, ...t.bull.filter((x) => !isVal(x))].slice(0, 3);
        t.bear = [...valBear, ...t.bear.filter((x) => !isVal(x))].slice(0, 3);
      }
      if (!demo) {
        const pts = (await aiPoints(t)) ?? numberPoints(t);
        t.bull = pts.bull.slice(0, 3); t.bear = pts.bear.slice(0, 3);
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
    type: intent === 'advice' ? 'advice' : 'analysis',
    message: null,
    // For "should I invest in X?": what to look at, based on X's own numbers (never a buy/sell call).
    guidance: intent === 'advice' ? adviceChecklist(tickers) : [],
    tickers,
    winnerByMetric,
    verdict,
    sources: symbols.map((s) => `https://finance.yahoo.com/quote/${s}`),
    dataSource: tickers.every((t) => t.dataSource === 'live') ? 'live' : tickers.some((t) => t.dataSource !== 'sample') ? 'partly live' : 'sample',
  });
});

// ---------------------------------------------------------------------------
// Real candlesticks for the homepage chart (free: Yahoo, no FMP requests). Cached 5 minutes.
// GET /api/candles?symbol=^GSPC&range=6mo&interval=1d
// ---------------------------------------------------------------------------
const CANDLE_RANGES = new Set(['1d', '5d', '1mo', '3mo', '6mo', '1y']);
const CANDLE_INTERVALS = new Set(['5m', '15m', '30m', '1h', '1d', '1wk']);
const INDEX_NAMES: Record<string, string> = { '^GSPC': 'S&P 500', '^IXIC': 'Nasdaq', '^DJI': 'Dow Jones', SPY: 'S&P 500 ETF', QQQ: 'Nasdaq 100 ETF' };

app.get('/candles', async (c) => {
  const symbol = (c.req.query('symbol') || '^GSPC').toUpperCase().slice(0, 12);
  const range = CANDLE_RANGES.has(c.req.query('range') ?? '') ? c.req.query('range')! : '6mo';
  const interval = CANDLE_INTERVALS.has(c.req.query('interval') ?? '') ? c.req.query('interval')! : '1d';
  const data = await cached(`candles:${symbol}:${range}:${interval}`, async () => {
    try {
      const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`, {
        headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const r: any = (await res.json())?.chart?.result?.[0];
      const ts: number[] = r?.timestamp ?? [];
      const q = r?.indicators?.quote?.[0] ?? {};
      const r2c = (v: number) => Math.round(v * 100) / 100;
      const candles = ts.flatMap((t, i) => {
        const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], cl = q.close?.[i];
        return [o, h, l, cl].every((v) => typeof v === 'number')
          ? [{ t: new Date(t * 1000).toISOString(), o: r2c(o), h: r2c(h), l: r2c(l), c: r2c(cl), v: typeof q.volume?.[i] === 'number' ? q.volume[i] : null }]
          : [];
      });
      if (candles.length === 0) return null;
      const last = typeof r?.meta?.regularMarketPrice === 'number' ? r.meta.regularMarketPrice : candles.at(-1)!.c;
      const prev = typeof r?.meta?.chartPreviousClose === 'number' ? r.meta.chartPreviousClose : candles[0].o;
      return {
        symbol, name: INDEX_NAMES[symbol] ?? (typeof r?.meta?.shortName === 'string' ? r.meta.shortName : symbol),
        range, interval, candles, last: r2c(last),
        rangeChangePct: Math.round(((last - prev) / prev) * 1000) / 10,
        marketState: typeof r?.meta?.marketState === 'string' ? r.meta.marketState : null,
        asOf: candles.at(-1)!.t,
      };
    } catch {
      return null;
    }
  }, (v) => v !== null);
  if (!data) return c.json({ error: 'Chart data unavailable', symbol }, 502);
  c.header('Cache-Control', 'public, max-age=60');
  return c.json(data);
});

// Private: GET /api/usage?key=YOUR_SECRET  (set USAGE_SECRET in Vercel). Not linked from the website.
app.get('/usage', async (c) => {
  const secret = process.env.USAGE_SECRET;
  if (!secret || c.req.query('key') !== secret) return c.json({ error: 'Not found', path: c.req.path }, 404);
  const day = today();
  const fromRedis = REDIS_URL ? Number((await redis(`get/fmp:${day}`)) ?? 0) : null;
  const used = fromRedis ?? (memory.day === day ? memory.used : 0);
  const lastStatus = REDIS_URL ? Number((await redis('get/fmp:last')) ?? 0) : memory.lastStatus;
  return c.json({
    day, used, limit: DAILY_LIMIT, left: Math.max(0, DAILY_LIMIT - used),
    questionsLeft: Math.floor(Math.max(0, DAILY_LIMIT - used) / 7),
    blocked: lastStatus === 429 || lastStatus === 402,
    lastStatus, storage: REDIS_URL ? 'redis (accurate)' : 'memory (approximate)',
  });
});

// Private live tracker page: /api/tracker?key=YOUR_SECRET  (404 for anyone without the key)
const TRACKER_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>API usage</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #121117; color: #fff; font-family: Inter, system-ui, sans-serif; }
    .card { width: min(420px, 90vw); padding: 28px; border: 1px solid #2a2833; border-radius: 20px; background: #18171e; }
    .label { color: #9a97a8; font-size: 13px; letter-spacing: .06em; text-transform: uppercase; }
    .big { font-size: 64px; font-weight: 700; margin: 6px 0 2px; }
    .sub { color: #9a97a8; margin-bottom: 18px; }
    .bar { height: 12px; background: #2a2833; border-radius: 99px; overflow: hidden; }
    .fill { height: 100%; width: 0; background: #D9F26B; transition: width .4s, background .4s; }
    .row { display: flex; justify-content: space-between; margin-top: 14px; color: #c9c6d6; font-size: 14px; }
    .warn { margin-top: 16px; padding: 10px 12px; border-radius: 12px; background: #3a1d24; color: #ff9aa8; display: none; }
    .muted { color: #6f6c7c; font-size: 12px; margin-top: 16px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="label">FMP requests left today</div>
    <div class="big" id="left">…</div>
    <div class="sub" id="questions">loading</div>
    <div class="bar"><div class="fill" id="fill"></div></div>
    <div class="row"><span id="used"></span><span id="limit"></span></div>
    <div class="warn" id="warn">FMP is blocking requests (limit reached). The site will show sample data.</div>
    <div class="muted" id="meta"></div>
  </div>
  <script>
    const key = new URLSearchParams(location.search).get('key') || '';
    const $ = (id) => document.getElementById(id);
    async function refresh() {
      try {
        const r = await fetch('/api/usage?key=' + encodeURIComponent(key), { cache: 'no-store' });
        if (!r.ok) { $('left').textContent = '—'; $('questions').textContent = 'Wrong or missing key (add ?key=YOUR_SECRET to the URL)'; return; }
        const d = await r.json();
        const pct = Math.min(100, (d.used / d.limit) * 100);
        $('left').textContent = d.left;
        $('questions').textContent = '≈ ' + d.questionsLeft + ' two-company questions left';
        $('fill').style.width = (100 - pct) + '%';
        $('fill').style.background = d.left < 40 ? '#ff7a8a' : d.left < 100 ? '#f5c86b' : '#D9F26B';
        $('used').textContent = d.used + ' used';
        $('limit').textContent = 'of ' + d.limit + ' (' + d.day + ' UTC)';
        $('warn').style.display = d.blocked ? 'block' : 'none';
        $('meta').textContent = 'Counting: ' + d.storage + ' · updated ' + new Date().toLocaleTimeString();
      } catch (e) { $('meta').textContent = 'Could not reach backend · retrying'; }
    }
    refresh();
    setInterval(refresh, 5000);
  </script>
</body>
</html>
`;
app.get('/tracker', (c) => {
  const secret = process.env.USAGE_SECRET;
  if (!secret || c.req.query('key') !== secret) return c.json({ error: 'Not found', path: c.req.path }, 404);
  return c.html(TRACKER_HTML);
});

// Quick check that live data works: /api/debug/NVDA
app.get('/debug/:symbol', async (c) => {
  const s = c.req.param('symbol').toUpperCase();
  const hist = await priceHistory(s);
  return c.json({ hasFmpKey: Boolean(process.env.FMP_API_KEY), symbol: s, live: await liveFundamentals(s),
    yahoo: hist ? { price: hist.price, days: hist.closes.length, monthChangePct: hist.changePct } : null,
    fmpFieldNames: c.req.query('raw') ? await rawKeys(s) : 'add ?raw=1 to list (uses 2 requests)' });
});

app.notFound((c) => c.json({ error: 'Not found', path: c.req.path }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
