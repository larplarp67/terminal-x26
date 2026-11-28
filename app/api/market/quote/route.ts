import { getQuotes } from '@/lib/market';

const SYMBOL = /^[\^A-Za-z0-9.=-]{1,15}$/;

// Used when VoiceOS asks the open dashboard to show a quote.
export async function GET(request: Request) {
  const symbols = (new URL(request.url).searchParams.get('symbols') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (symbols.length === 0 || symbols.length > 6 || !symbols.every((s) => SYMBOL.test(s))) {
    return Response.json({ error: 'Pass 1 to 6 ticker symbols' }, { status: 400 });
  }
  try {
    return Response.json(await getQuotes(symbols));
  } catch (error) {
    console.error('[api/market/quote]', error);
    return Response.json({ error: 'Prices are unavailable right now' }, { status: 502 });
  }
}
