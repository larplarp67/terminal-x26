import { APP_BUILD } from '@/lib/build';
import { isValidCode, latestResearch, pollCommand, recentVoiceExchanges } from '@/lib/portfolio/store';

// Polled by an open dashboard every few seconds (only while the tab is visible, and right away
// when it becomes visible) to pick up "show me ..." commands that VoiceOS sent through the MCP
// server with the same link code. Each poll also marks the dashboard as on screen.
// `?voice=1` returns the recent questions asked by voice and their answers instead;
// `?research=1` returns the latest stock research asked for by voice.
export async function GET(request: Request) {
  const code = request.headers.get('x-portfolio-code');
  if (!isValidCode(code)) return Response.json({ error: 'Missing or invalid link code' }, { status: 401 });
  const headers = { 'cache-control': 'no-store' };
  const params = new URL(request.url).searchParams;
  try {
    if (params.get('voice') === '1') {
      return Response.json({ exchanges: await recentVoiceExchanges(code) }, { headers });
    }
    if (params.get('research') === '1') {
      return Response.json({ research: await latestResearch(code) }, { headers });
    }
    // `build` lets the dashboard notice a new deploy and reload itself.
    return Response.json(
      { message: await pollCommand(code, request.headers.get('x-app-build')), build: APP_BUILD },
      { headers },
    );
  } catch (error) {
    console.error('[api/link]', error);
    return Response.json({ message: null, exchanges: [], research: null }, { status: 502 });
  }
}
