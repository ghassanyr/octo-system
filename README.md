# Octo

A self-hosted, single-user project log. Multiple projects, one append-only stream each, with task state and review views. See `v1.md` for the build plan.

## Status

Milestone M5 (feel and polish) is complete. Changes acknowledge immediately, settle with short transitions, and respect reduced-motion settings. Empty and error states are explicit, mutations report through toasts, and keyboard shortcuts cover `/`, `g i`, `g r`, `Esc`, and `Ctrl+Z`. The web UI is still dev-only; serving the built web app from the API is planned for M6.

## Data

All data lives in one SQLite file at `data/octo.db` (override with `DB_PATH`). Migrations run automatically on startup; generate new ones with `pnpm --filter @octo/server db:generate`.

Back up and restore with `GET /api/export` and `POST /api/import` (both use an `application/zip` export). The zip contains a complete `snapshot.json`, the event log as JSONL, and a readable Markdown file per project.

## Development

Requires Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev
```

- Web app: http://127.0.0.1:5173 (Vite falls back to the next free port if 5173 is in use)
- API health check: http://127.0.0.1:3001/api/health
- `/api` requests from the web app are proxied to the API by Vite.

To load repeatable demo data for review and search, run `pnpm seed`. It adds two projects and ten entries with completion and stale timestamps relative to the current week; running it again skips entries that already exist.

Shortcuts: `/` focuses capture, `g i` opens Inbox, `g r` opens Review, `Esc` clears the composer, and `Ctrl+Z` (or `Cmd+Z`) undoes the last change in the current scope.

## Running with PM2

PM2 supervises the built API only; the web build is still served by Vite in development until M6.

Build, then start the process from `ecosystem.config.cjs`:

```sh
pnpm build
pm2 start ecosystem.config.cjs
```

The process is named `octo-api`. After changing code, rebuild and restart it:

```sh
pnpm build && pm2 restart octo-api
```

`ecosystem.config.cjs` sets `HOST`, `PORT`, and `DB_PATH`; edit those values there for your machine. Useful commands:

```sh
pm2 logs octo-api
pm2 stop octo-api
pm2 delete octo-api
```

To bring it back after a reboot, run `pm2 startup` once and follow its instructions, then run `pm2 save`.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build
```

## Docker

```sh
docker compose up --build
```

Starts the API on port 3001 with a persistent data volume. The built web app will be served here once M6 lands.
