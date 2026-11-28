import { connection } from 'next/server';
import { getMarketOverview } from '@/lib/market';

// Fetched by the dashboard to refresh the overview (every minute while the market is open).
export async function GET() {
  await connection(); // live data: never prerender at build time
  try {
    return Response.json(await getMarketOverview());
  } catch (error) {
    console.error('[api/market/overview]', error);
    return Response.json({ error: 'Market data is unavailable right now' }, { status: 502 });
  }
}
