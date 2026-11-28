import { Hono } from 'hono';
import { logger } from 'hono/logger';

const app = new Hono();

app.use(logger());

// Landing page at `/`. Replace with a real frontend when you have one.
app.get('/', (c) =>
  c.html(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>terminal-x26</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; background: #0a0a0a; color: #ededed; }
    main { text-align: center; padding: 16px; }
    p { color: #a1a1a1; }
    a { color: #ededed; }
  </style>
</head>
<body>
  <main>
    <h1>terminal-x26</h1>
    <p>Hono backend on Vercel. Try <a href="/api/health">/api/health</a>.</p>
  </main>
</body>
</html>
`),
);

// JSON API, mounted at /api.
const api = new Hono();

api.get('/health', (c) =>
  c.json({
    status: 'ok',
    time: new Date().toISOString(),
    // Set by Vercel at runtime; undefined locally unless pulled with `vercel env pull`.
    env: process.env.VERCEL_ENV ?? 'local',
  }),
);

api.get('/hello', (c) => {
  const name = c.req.query('name')?.trim() || 'world';
  return c.json({ message: `Hello, ${name}!` });
});

app.route('/api', api);

app.notFound((c) => c.json({ error: 'Not found', path: c.req.path }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
