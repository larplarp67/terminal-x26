import { connection } from 'next/server';
import { getTrending } from '@/lib/market';

export async function GET() {
  await connection(); // live data: never prerender at build time
  try {
    return Response.json(await getTrending());
  } catch (error) {
    console.error('[api/market/trending]', error);
    return Response.json({ error: 'Trending stocks are unavailable right now' }, { status: 502 });
  }
}
