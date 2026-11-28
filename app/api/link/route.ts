import { isValidCode, pollCommand } from '@/lib/portfolio/store';

// Polled by an open dashboard every few seconds (only while the tab is visible, and right away
// when it becomes visible) to pick up "show me ..." commands that VoiceOS sent through the MCP
// server with the same link code. Each poll also marks the dashboard as on screen.
export async function GET(request: Request) {
  const code = request.headers.get('x-portfolio-code');
  if (!isValidCode(code)) return Response.json({ error: 'Missing or invalid link code' }, { status: 401 });
  try {
    return Response.json({ message: await pollCommand(code) }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[api/link]', error);
    return Response.json({ message: null }, { status: 502 });
  }
}
