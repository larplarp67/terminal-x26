# project T3M

A voice-first stock market dashboard that makes investing easier to understand for students. Ask a question out loud ("how is the market today?", "compare Apple and Microsoft", "pull up my portfolio") and the app gathers live data, shows it on the dashboard, and explains it in plain English.

Live: https://terminal-x26.vercel.app (the address and repo keep the project's old name, terminal-x26) · Not financial advice: the app explains and tracks, it never buys or sells anything.

## How it works

| Piece | What it does |
| --- | --- |
| Dashboard (`app/page.tsx`, `components/`) | Next.js 16 page: index tiles, a portfolio panel, a trend chart, today's movers, and headlines or lookups. Dark theme in `app/globals.css`. |
| Voice in the browser (`components/use-speech.ts`) | The orb uses the browser's Web Speech API (Chrome, Edge, Safari) to turn speech into a question and can read answers aloud. |
| AI assistant (`lib/agent/`, `app/api/chat`) | An AI SDK `ToolLoopAgent` on Vercel AI Gateway (`anthropic/claude-haiku-5.5`). It calls market and portfolio tools, and each tool result also updates a dashboard panel. |
| Market data (`lib/market/`) | Yahoo Finance via [yahoo-finance2](https://github.com/gadicc/yahoo-finance2) (no key), with Finnhub as a backup when `FINNHUB_API_KEY` is set. Cached for 1–60 minutes in Vercel Runtime Cache. |
| Portfolio (`lib/portfolio/`, `app/api/portfolio`) | Holdings (ticker + shares) saved in Upstash Redis under a private random link code that each browser creates. Shows value plus 1W/1M/3M/1Y performance from daily closes. |
| Research (`src/index.ts`, `lib/research/`, `components/research-panel.tsx`) | Nick's analyst (`POST /api/analyze`): compares companies' growth, margins and P/E, strengths and risks, and reads each chart. VoiceOS research questions run it and open a Research panel on the dashboard. |
| VoiceOS (`voiceos/`, `app/api/mcp`, `app/api/link`) | A VoiceOS plugin. VoiceOS calls the app's MCP server; with your link code, the dashboard you have open switches to show the answer. See [voiceos/README.md](voiceos/README.md). |

## How deploys work

- Push to `main` → Vercel deploys to production.
- Push any other branch or open a pull request → Vercel builds a preview deployment and posts the link on the PR.

## Team workflow

1. Accept the GitHub invite to this repo.
2. Create a branch, push it, and open a pull request against `main`.
3. Check the Vercel preview link on the PR, then merge to ship to production.

## Getting started

```sh
git clone https://github.com/larplarp67/terminal-x26.git
cd terminal-x26
npm install
npm install --global vercel@latest
vercel link --project terminal-x26
vercel env pull .env.local
npm run dev
```

Open http://localhost:3000. `vercel env pull` brings down the AI Gateway token (`VERCEL_OIDC_TOKEN`, valid about 12 hours; pull again when it expires) and the Upstash Redis settings (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). Never commit `.env.local`.

Before pushing, run `npx tsc --noEmit` and `npm run lint`.

## Environment variables

| Name | Needed for | Set by |
| --- | --- | --- |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Saving portfolios and the VoiceOS dashboard link | Upstash integration (already connected) |
| `VERCEL_OIDC_TOKEN` | AI Gateway auth | Vercel automatically |
| `AI_GATEWAY_MODEL` | Optional: a different model ID from https://ai-gateway.vercel.sh/v1/models | You, with `vercel env add` |
| `FINNHUB_API_KEY` | Optional backup data source (free key at finnhub.io) | You, with `vercel env add FINNHUB_API_KEY` |

AI Gateway only answers after a credit card is on file for the Vercel team (this unlocks the free monthly credits). Until then the assistant shows a "not switched on yet" message, and the dashboard data still works.

## API

| Route | Returns |
| --- | --- |
| `POST /api/chat` | AI assistant stream (used by the dashboard) |
| `GET /api/market/overview` | Indexes, movers, market state |
| `GET /api/market/history?symbol=^GSPC&range=1m` | Price history (`1w` `1m` `3m` `6m` `1y` `5y`) |
| `GET /api/market/quote?symbols=AAPL,VOO` | Live quotes (up to 6) |
| `GET /api/market/news?q=apple` | Headlines (omit `q` for market news) |
| `GET /api/market/trending` | Trending tickers |
| `GET/POST /api/portfolio` | Your holdings and performance; header `x-portfolio-code` |
| `GET /api/link` | Latest VoiceOS "show me…" command for your dashboard; header `x-portfolio-code`. `?voice=1` returns recent questions asked by voice and their answers; `?research=1` the latest research |
| `POST /api/mcp` | MCP server (Streamable HTTP) used by VoiceOS |

### Talk to the Market API (Hono)

`src/index.ts` is the team's Hono app. `app/api/[...route]/route.ts` runs it inside Next.js, so every `/api/*` path without its own folder under `app/api` goes to Hono, with open CORS. Edit `src/index.ts` as before; just don't reuse a path that's already taken (`chat`, `market`, `portfolio`, `link`, `mcp`).

| Route | Returns |
| --- | --- |
| `POST /api/analyze` | `{ query, previousTickers? }` → comparison, verdict, guidance (used by the Lovable frontend) |
| `GET /api/candles?symbol=^GSPC&range=6mo&interval=1d` | Candlesticks (open, high, low, close, volume) from Yahoo, cached 5 minutes |
| `GET /api/health` | `{ status, time, env, hasAnthropicKey, hasFmpKey }` |
| `GET /api/debug/NVDA` | Checks live FMP and Yahoo data for one symbol |
| `GET /api/usage?key=…`, `GET /api/tracker?key=…` | Private FMP usage counter and page (`USAGE_SECRET`) |
| `GET /api/hello?name=…` | `{ message }` |

It uses `FMP_API_KEY` for live fundamentals and, when set, `ANTHROPIC_API_KEY` (optional `ANTHROPIC_MODEL`) for the verdict text.
