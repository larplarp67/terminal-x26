import { Hono } from 'hono';
import { logger } from 'hono/logger';

// All API routes live under /api. Everything else is served from public/ by Vercel's CDN.
const app = new Hono().basePath('/api');

app.use(logger());

app.get('/health', (c) =>
  c.json({
    status: 'ok',
    time: new Date().toISOString(),
    // Set by Vercel at runtime; undefined locally unless pulled with `vercel env pull`.
    env: process.env.VERCEL_ENV ?? 'local',
  }),
);

app.get('/hello', (c) => {
  const name = c.req.query('name')?.trim() || 'world';
  return c.json({ message: `Hello, ${name}!` });
});

app.notFound((c) => c.json({ error: 'Not found', path: c.req.path }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
