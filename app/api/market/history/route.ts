import { getPriceHistory } from '@/lib/market';
import type { HistoryRange } from '@/lib/market/types';

const RANGES = new Set<HistoryRange>(['1w', '1m', '3m', '6m', '1y', '5y']);
const SYMBOL = /^[\^A-Za-z0-9.=-]{1,15}$/;

// Used by the dashboard's range toggle on the trend chart.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol') ?? '^GSPC';
  const range = (searchParams.get('range') ?? '1m') as HistoryRange;
  if (!SYMBOL.test(symbol) || !RANGES.has(range)) {
    return Response.json({ error: 'Invalid symbol or range' }, { status: 400 });
  }
  try {
    return Response.json(await getPriceHistory(symbol, range));
  } catch (error) {
    console.error('[api/market/history]', error);
    return Response.json({ error: 'Price history is unavailable right now' }, { status: 502 });
  }
}
