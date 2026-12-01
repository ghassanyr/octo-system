# Octo

A self-hosted, single-user project log. Multiple projects, one append-only stream each, with task state and review views. See `docs/v1.md` for the build plan.

## Status

Milestone M6 (harden and ship) is complete. The built web app is served by the API on one port, username and password login is always required, and backup/restore scripts are documented. An offline Capacitor Android app uses the same UI with on-device IndexedDB storage, no server, and no login. Projects can be dragged into order in the sidebar, and each project has a menu for renaming, archiving, or deleting. Entries can be renamed inline, given a note, dragged into order in projects and in the Inbox, and `#tag` labels can be tinted from a small color picker. Top-level entries can hold one level of task sub-items, with inline add, rename, completion, and collapse. Changes acknowledge immediately, settle with short transitions, and respect reduced-motion settings. Empty and error states are explicit, mutations report through toasts, and keyboard shortcuts cover `/`, `g i`, `g r`, `Esc`, and `Ctrl+Z`.

## Quick start with Docker

From a fresh clone:

```sh
cp .env.example .env
```

Set `OCTO_USERNAME` and `OCTO_PASSWORD` in `.env`, then start the app:

```sh
docker compose up -d --build
```

Open http://localhost:3001. Data is stored in the `octo-data` volume at `/app/data/octo.db`.

Docker Compose reads `OCTO_USERNAME`, `OCTO_PASSWORD`, `COOKIE_SECURE`, and `COOKIE_SAME_SITE` from the root `.env`. Set `COOKIE_SECURE=true` only when the app is reached over HTTPS. The server refuses to start if either login value is missing.

## Development

Requires Node 22+ and pnpm 10.26.2. Corepack can install the pinned pnpm version:

```sh
corepack enable
corepack prepare pnpm@10.26.2 --activate
```

From a fresh clone:

```sh
pnpm install
cp .env.example .env
```

Set `OCTO_USERNAME` and `OCTO_PASSWORD` in `.env`, then start both servers:

```sh
pnpm dev
```

The server reads `.env` from `apps/server` first and the repository root second.

- Web app: http://127.0.0.1:5173 (Vite falls back to the next free port if 5173 is in use)
- API health check: http://127.0.0.1:3001/api/health
- Built single-port app: `pnpm build && pnpm start`, then http://127.0.0.1:3001
- `/api` and `/login` requests from the Vite dev server are proxied to the API.

To load repeatable demo data for review and search, run `pnpm seed`. It adds two projects and ten entries with completion and stale timestamps relative to the current week; running it again skips entries that already exist.

Shortcuts: `/` focuses capture, `g i` opens Inbox, `g r` opens Review, `Esc` clears the composer, `Ctrl+Z` (or `Cmd+Z`) undoes the last change in the current scope, and `Ctrl+Shift+Z` (or `Ctrl+Y`) redoes it.

## Environment variables

Copy `.env.example` to `.env` and fill in the credentials. The server refuses to start if `OCTO_USERNAME` or `OCTO_PASSWORD` is missing.

| Variable | Purpose | Default |
| --- | --- | --- |
| `OCTO_USERNAME` | Username for the only account. Required by the server and backup/restore scripts. | none |
| `OCTO_PASSWORD` | Password for the only account. Required by the server and backup/restore scripts. | none |
| `HOST` | Server bind host. Docker and PM2 use `0.0.0.0`. | `127.0.0.1` |
| `PORT` | Server port. | `3001` |
| `DB_PATH` | SQLite database path. Relative values are resolved from `apps/server` when using pnpm scripts. | `../../data/octo.db` |
| `COOKIE_SECURE` | Set to `true` only behind HTTPS/TLS. | `false` |
| `COOKIE_SAME_SITE` | `lax`, `strict`, or `none`. | `lax` |
| `OCTO_URL` | Base URL used by `pnpm run backup` and `pnpm run restore`. | `http://127.0.0.1:3001` |
| `VITE_DATA_SOURCE` | Web backend selection. `remote` uses the server; `local` uses IndexedDB. | `remote` |

`YES=1` can be passed to `pnpm run restore` for non-interactive confirmation. It does not need to be stored in `.env`.

## Offline web build

`pnpm web:local` builds the same React app with `VITE_DATA_SOURCE=local`. That build stores data in IndexedDB, does not call `/api`, and does not show the login screen. Backup export and import are available from the sidebar.

Do not use `vite --mode local` for this build. Vite rejects `local` as a mode name because it conflicts with `.env.local` handling.

## Android app

The Android app is a Capacitor wrapper around the offline web build. It stores data only on the device, needs no server, and has no login screen. Android support is the only mobile target.

Prerequisites:

- Node 22+ and pnpm 10.26.2
- JDK 17+
- Android SDK Platform 35 and Build Tools 35.0.0
- `ANDROID_HOME` pointing at the SDK and `$ANDROID_HOME/platform-tools` on `PATH`

Example SDK environment for this repository:

```sh
export ANDROID_HOME="$HOME/android-sdk"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
```

From the repository root:

```sh
pnpm install
pnpm mobile:apk:debug
```

`pnpm mobile:apk:debug` builds `apps/web/dist`, runs `pnpm mobile:sync`, and then runs Gradle `assembleDebug`. The APK is written to:

```text
apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

Install it with:

```sh
adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

Useful Android commands:

- `pnpm mobile:sync`: create the Android project on first run, rebuild Capacitor assets, and copy launcher icons from `apps/mobile/icons/android` into the generated Android project.
- `pnpm mobile:open`: open the generated Android project in Android Studio. Run `pnpm mobile:sync` once on a fresh clone first.
- `pnpm mobile:apk:release`: run Gradle `assembleRelease`. The output is unsigned unless release signing is configured, so it is not installable on a clean device as-is.

The `apps/mobile/android` directory is generated by `pnpm mobile:sync` and ignored by git. Keep icon changes in `apps/mobile/icons/android`, then run `pnpm mobile:sync`.

## Running with PM2

The API serves the built web app, so PM2 only needs one process.

Set credentials in `.env`, then export them into the shell because `ecosystem.config.cjs` reads from `process.env`:

```sh
pnpm install --frozen-lockfile
set -a
. ./.env
set +a
pnpm build
pm2 start ecosystem.config.cjs
```

Open http://<host>:3001. After changing code:

```sh
pnpm build && pm2 restart octo-system
```

`ecosystem.config.cjs` binds to `0.0.0.0`, sets `PORT` and `DB_PATH`, points the server at `apps/web/dist`, and passes through `OCTO_USERNAME`, `OCTO_PASSWORD`, `COOKIE_SECURE`, and `COOKIE_SAME_SITE` from your shell. Useful commands:

```sh
pm2 logs octo-system
pm2 stop octo-system
pm2 delete octo-system
```

To bring it back after a reboot, run `pm2 startup` once and follow its instructions, then run `pm2 save`.

## Auth and cookies

- Login is always required. Every page except `/login` redirects to the login screen when there is no session, and every API route except `/api/health` returns `401`.
- `OCTO_USERNAME` and `OCTO_PASSWORD` define the only account. There is no registration flow. The server refuses to start if either value is missing.
- `COOKIE_SECURE=true` marks the session cookie as HTTPS-only. Use it behind a TLS reverse proxy.
- `COOKIE_SAME_SITE` accepts `lax` (default), `strict`, or `none`.
- The session cookie is `HttpOnly`, persisted for 30 days, and survives server restarts. Changing the username or password invalidates existing sessions.

Behind a reverse proxy, bind the app locally with `HOST=127.0.0.1` and enable secure cookies. Example Nginx location block:

```nginx
location / {
  proxy_pass http://127.0.0.1:3001;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 25m;
}
```

## Data, export, backup, and restore

All data lives in one SQLite file at `data/octo.db` (override with `DB_PATH`). Migrations run automatically on startup; generate new ones with `pnpm --filter @octo/server db:generate`.

`GET /api/export` returns a complete zip containing `snapshot.json`, the event log as JSONL, the project list as JSONL, and a readable Markdown file per project. `POST /api/import` accepts that zip and **replaces all current data**.

Scripts wrap those endpoints:

```sh
pnpm run backup                         # writes backups/octo-<timestamp>.zip
pnpm run backup backups/today.zip       # writes a chosen path
pnpm run restore backups/today.zip      # asks for confirmation
YES=1 pnpm run restore backups/today.zip # non-interactive confirmation
```

Use `pnpm run` explicitly because `pnpm backup` and `pnpm restore` are built-in pnpm commands.

Point them at another machine with `OCTO_URL`, and supply the login credentials with `OCTO_USERNAME` and `OCTO_PASSWORD`:

```sh
OCTO_URL=https://octo.example.com OCTO_USERNAME=blocksan OCTO_PASSWORD=pass12!@ pnpm run backup
```

## Sub-items

A top-level entry can have task sub-items, one level deep. Sub-items inherit their parent's project, follow it when it moves, and appear under it in list, search, and filter views. The sub-item list stays collapsed until the entry is clicked, while the completion count is always visible. Filters, stale checks, and the weekly review digest consider top-level entries only; matching parents still show their full sub-item list.

Deleting a parent hides its sub-items immediately. Undo brings them back. If the parent stays deleted for two weeks, the sub-items are purged permanently by a reserved `item.purge` event that keeps projection rebuilds consistent.

## Data model summary

- `projects`: names, slugs, archive state, and chronological or manual order.
- `events`: the append-only source of truth. Every capture, status change, move, tag edit, purge, and undo is an event.
- `items`: a rebuildable projection of the latest event state for fast views. `parent_id` links a task sub-item to its top-level entry.
- `settings`: small key/value state such as the Inbox and sidebar display order.
- Restoring a snapshot deletes and rebuilds all four tables in one transaction.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build
```

With the Android SDK configured, also run:

```sh
pnpm mobile:apk:debug
```
