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
| `src/index.ts` | Hono API. Every route is under `/api` and runs as a Vercel Function. |
| `public/` | Static frontend files, served from Vercel's CDN. |
| `vercel.json` | Tells Vercel this is a Hono project. |

## API

| Route | Returns |
| --- | --- |
| `GET /api/health` | `{ status, time, env }`, where `env` is `production`, `preview` or `local` |
| `GET /api/hello?name=you` | `{ message: "Hello, you!" }` |

Add routes in `src/index.ts`. Run `npm run typecheck` before pushing.
