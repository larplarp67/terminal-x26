import { getNews } from '@/lib/market';

// Used when the dashboard refreshes headlines (e.g. after "how is the market today").
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q')?.trim() || null;
  if (q && q.length > 80) return Response.json({ error: 'Query is too long' }, { status: 400 });
  try {
    return Response.json(await getNews(q, 6));
  } catch (error) {
    console.error('[api/market/news]', error);
    return Response.json({ error: 'News is unavailable right now' }, { status: 502 });
  }
}
