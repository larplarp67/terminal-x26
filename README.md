# terminal-x26

Shared repo for the team. Code lives on GitHub, deploys run on Vercel.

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
```

npm install
```

To run Vercel commands locally, install the CLI and link the project:

```sh
npm install --global vercel@latest
vercel link --project terminal-x26
vercel dev
```

On Windows, `vercel dev` needs Developer Mode turned on (Settings → System → For developers), because it creates symlinks.

## Project layout

| Path | What it is |
| --- | --- |
| `src/index.ts` | Hono app, run as a Vercel Function. It serves the landing page at `/` and the JSON API under `/api`. |
| `public/` | (Optional) Static files such as images, served from Vercel's CDN at their file path. Create it when you need it. |
| `vercel.json` | Tells Vercel this is a Hono project. |

When you add a real frontend (Next.js, Vite and so on), deploy it next to this backend with [Vercel Services](https://vercel.com/docs/services).

## API

| Route | Returns |
| --- | --- |
| `GET /api/health` | `{ status, time, env }`, where `env` is `production`, `preview` or `local` |
| `GET /api/hello?name=you` | `{ message: "Hello, you!" }` |

Add routes in `src/index.ts`. Run `npm run typecheck` before pushing.
