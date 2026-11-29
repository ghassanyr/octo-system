# Octo

A self-hosted, single-user project log. Multiple projects, one append-only stream each, with task state and review views. See `v1.md` for the build plan.

## Status

Milestone M0 (scaffold) is in progress. The web UI is currently dev-only; serving the built web app from the API is planned for M6.

## Development

Requires Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev
```

- Web app: http://127.0.0.1:5173 (Vite falls back to the next free port if 5173 is in use)
- API health check: http://127.0.0.1:3001/api/health
- `/api` requests from the web app are proxied to the API by Vite.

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
