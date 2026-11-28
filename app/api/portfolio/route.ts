import { loadPortfolio, setHolding } from '@/lib/portfolio/service';
import { isValidCode } from '@/lib/portfolio/store';

// The link code travels in a header (never the URL) so it stays out of logs and history.
const codeOf = (request: Request) => request.headers.get('x-portfolio-code');
const badCode = () => Response.json({ error: 'Missing or invalid link code' }, { status: 401 });

export async function GET(request: Request) {
  const code = codeOf(request);
  if (!isValidCode(code)) return badCode();
  try {
    return Response.json(await loadPortfolio(code, { includeSeries: true }));
  } catch (error) {
    console.error('[api/portfolio] GET', error);
    return Response.json({ error: 'Your portfolio couldn’t load right now.' }, { status: 502 });
  }
}

/** Body: { symbol: "VOO" or "vanguard s&p 500", shares: number }. shares 0 removes the holding. */
export async function POST(request: Request) {
  const code = codeOf(request);
  if (!isValidCode(code)) return badCode();
  const body = (await request.json().catch(() => null)) as { symbol?: unknown; shares?: unknown } | null;
  const symbol = typeof body?.symbol === 'string' ? body.symbol.trim() : '';
  const shares = Number(body?.shares);
  if (!symbol || symbol.length > 60) return Response.json({ error: 'Enter a ticker or name.' }, { status: 400 });
  try {
    const result = await setHolding(code, symbol, shares, { includeSeries: true });
    if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
    return Response.json({ holdings: result.holdings, performance: result.performance });
  } catch (error) {
    console.error('[api/portfolio] POST', error);
    return Response.json({ error: 'Couldn’t save that right now.' }, { status: 502 });
  }
}
