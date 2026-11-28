# terminal-x26

Shared repo for the team. Code lives on GitHub, deploys run on Vercel.

## How deploys work

- Push to `main` → Vercel deploys to production.
- Push any other branch or open a pull request → Vercel builds a preview deployment and posts the link on the PR.

## Getting started

```sh
git clone https://github.com/larplarp67/terminal-x26.git
cd terminal-x26
```

To run Vercel commands locally, install the CLI and link the project:

```sh
npm install --global vercel@latest
vercel link --project terminal-x26
```
