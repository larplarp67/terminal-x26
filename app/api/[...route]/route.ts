import app from '@/src/index';

// Runs the team's Hono API (src/index.ts) inside Next.js: /api/analyze, /api/usage,
// /api/tracker, /api/debug/:symbol, /api/hello, /api/health and its CORS and JSON 404s.
// Routes that have their own folder under app/api (chat, market, portfolio, link, mcp) win
// over this catch-all, so add new Hono routes under a path that isn't taken.
const handler = (request: Request) => app.fetch(request);

export { handler as GET, handler as HEAD, handler as POST, handler as PUT, handler as PATCH, handler as DELETE, handler as OPTIONS };
