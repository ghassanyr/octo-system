# Octo Android App Plan

location: octo-system/apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
## Status

Phases 1-5 are implemented. Android SDK is at `~/android-sdk`, debug APK builds successfully, and Android launcher icons are generated from the web favicon via `pnpm mobile:sync`. Signed release build, ABI splits, and a final device pass remain.

## Decision

Build a standalone Android APK with:

- Capacitor shell around the existing React app.
- On-device IndexedDB storage through Dexie.
- No server connection.
- No login or auth flow.
- Empty local database on first launch.
- Full feature parity with the current web app.
- Android only.

The existing web and server apps must keep working unchanged.

## Why This Approach

- The current UI is already responsive, with mobile navigation, safe-area handling, and touch drag support.
- All HTTP access is isolated in `apps/web/src/lib/api.ts`. The screens, hooks, and components do not call `fetch` directly.
- `packages/shared` already contains the domain schemas and TypeScript types.
- The login screen is server-side only. An offline build does not need to remove any client-side login UI.
- Capacitor uses the Android system WebView, so the APK does not bundle a browser engine. This keeps the APK small.
- IndexedDB avoids a native SQLite plugin, which keeps the APK and toolchain simpler.

## Goals

- Produce an installable Android APK.
- Run fully offline with no API server and no network dependency.
- Preserve the current Inbox, Projects, Review, and Archived experiences.
- Preserve undo, redo, search, drag reorder, sub-items, notes, links, and status changes.
- Persist data across app restarts.
- Keep the APK lightweight, targeting roughly 4-8 MB.
- Keep the existing web and server behavior untouched.

## Non-Goals

- iOS support.
- Server sync or multi-device sync.
- User accounts or login.
- Cloud backup.
- Push notifications.
- Play Store release in the first version.
- Importing the current `data/octo.db`.
- Changing the server data model or API.

## Feature Parity Scope

The Android app should include:

- Inbox with capture, search, filters, undo, redo, and order reset.
- Project list with create, rename, archive, delete, restore, and drag reorder.
- Project stream with chronological and manual order.
- Composer with task, note, and link kinds.
- Composer parsing for `#tag` and `!project`.
- Automatic link detection.
- Item status cycling and direct status selection.
- Item rename, note editing, delete, and move between projects.
- One level of task sub-items with add, rename, complete, delete, and collapse.
- Weekly review digest and stale entries with finish, snooze, and archive actions.
- Archived project list and restore.
- Empty, loading, error, and toast states.
- Optional haptic feedback for supported interactions.
- Android hardware back behavior.

## Architecture

```text
apps/web/
  src/lib/api.ts                 typed API facade with local or remote backend
  src/lib/remote-api.ts          current fetch implementation, server build only
  src/lib/offline/
    db.ts                        Dexie schema and database instance
    repository.ts                local project, item, event, and review logic
    snapshot.ts                  local export and import
    index.ts                     local API implementation
apps/mobile/
  package.json                   Capacitor dependencies and scripts
  capacitor.config.ts            app id, app name, web directory
  android/                       generated Android project
packages/shared/                 reused schemas and types
```

### API Facade

`apps/web/src/lib/api.ts` becomes a typed facade with the same public methods the UI already uses. It selects a backend at build time:

- Default build: remote backend using the existing `fetch` implementation.
- Mobile build: local backend using IndexedDB.

The offline build must not load the remote backend, call `/api`, or redirect to `/login`.

A build flag such as `VITE_DATA_SOURCE=local` controls the selection. The mobile build sets it automatically.

### Storage

Use Dexie over IndexedDB.

Tables:

- `projects`
- `items`
- `events`
- `settings`

Use the same field names and value shapes as the server SQLite schema, so the shared schemas and export format remain compatible.

Keep the append-only event log. The event log is required for undo, redo, and a complete backup. Apply each event to the item projection inside a Dexie transaction.

Use ISO timestamps and `crypto.randomUUID()` for IDs. Reuse `fractional-indexing` for rank changes.

### Local Repository Behavior

Port the current server repository behavior into `apps/web/src/lib/offline/repository.ts`:

- Project list, create, update, reorder, archive, restore, delete.
- Item list by project or Inbox.
- Item search across title, body, and tags.
- Append event and update the projection.
- Undo and redo by inverse events.
- Weekly digest by completion date.
- Stale entries by last update date.
- Inbox and project order modes.
- Attachment of sub-items to parents.
- Purge behavior for deleted parents remains consistent with the existing event model.

No SQLite, Drizzle, or server code runs on the device.

## Android Shell

Add `apps/mobile` as the Capacitor project.

Defaults:

- App name: `Octo`
- App ID: `com.octosystem.app`
- Web directory: build output from `apps/web`
- Theme color: `#221526`
- Orientation: follow device settings
- Minimum Android version: Capacitor default

Required Capacitor plugins:

- `@capacitor/app` for hardware back handling and app lifecycle.
- `@capacitor/status-bar` for matching the app theme.
- `@capacitor/splash-screen` for launch presentation.
- `@capacitor/filesystem` for writing backups.
- `@capacitor/share` for sharing backups.
- `@capacitor/haptics` for optional touch feedback.

Use the existing logo for the app icon and splash screen. Generate the required Android density assets.

### Back Navigation

- If the WebView has history, hardware back navigates back.
- If there is no history, the app exits normally.
- Close open sheets, menus, and editors before navigating when practical.

### Touch Behavior

- Keep dnd-kit pointer sensors for item and project reorder.
- Verify that drag handles do not conflict with scrolling.
- Verify inline inputs, long press, and context menus on a real device.
- Keep safe-area padding for the status bar and gesture navigation area.

## Data Safety

Data is stored only on the device. Clearing app storage or uninstalling removes it.

The app should include a backup feature:

- Export a `snapshot.json` file compatible with the existing server export schema.
- Optionally wrap it in the same zip structure as the server export.
- Import a previously exported `snapshot.json` or zip through a file picker.
- Share the exported file through Android.

Use a small zip library such as `fflate` only if zip compatibility is required. A plain JSON snapshot is acceptable for the first version.

Request persistent browser storage with `navigator.storage.persist()` when available, but do not rely on it as the only protection.

## Build and Packaging

Add root scripts for:

- Building the web app in local mode.
- Syncing Capacitor assets.
- Building a debug APK.
- Building a release APK.

Expected outputs:

- Debug APK for emulator and device testing.
- Release APK for sideloading.
- Release signing through a local keystore.
- Keystore and signing properties excluded from git.

The release APK should target `arm64-v8a`. A universal debug APK can include additional architectures for emulator testing.

Do not add a SQLite plugin in the first version. Revisit only if IndexedDB proves insufficient.

## Testing

### Automated

- Add Vitest coverage for the offline repository using `fake-indexeddb`.
- Cover project creation, item creation, status changes, reorder, move, delete, undo, redo, search, digest, and stale queries.
- Reuse shared event fixtures so local behavior stays aligned with server behavior.
- Keep existing server and web tests passing.
- Keep `pnpm typecheck`, `pnpm test`, and `pnpm build` passing.

### Manual Device Checks

Run with airplane mode enabled and no server running:

1. Fresh install opens the app with an empty Inbox.
2. Create a project.
3. Add a task, note, and link.
4. Add tags and route an entry with `!project`.
5. Change statuses and verify completion timestamps.
6. Reorder items and projects by touch.
7. Add, rename, complete, and delete sub-items.
8. Search Inbox and project history.
9. Open Review and verify digest and stale entries.
10. Undo and redo several actions.
11. Archive and restore a project.
12. Force-stop and reopen the app, then verify all data persisted.
13. Export a backup, clear app data, reinstall, and import the backup.
14. Press hardware back from different screens and open states.
15. Confirm no network requests are made.

## Risks

- WebView drag and animation smoothness may be below native Flutter or Compose quality. Test on a midrange device before release.
- IndexedDB is not a user-visible file and can be removed with app data. Backup is important.
- The existing UI is responsive but desktop-first in a few controls. Expect small touch and spacing adjustments.
- The environment currently has Java and Flutter, but no Android SDK or `adb` was found. Android build tools must be installed before the shell phase.
- Local-only data means desktop and phone data stay separate unless exported and imported manually.

## Phased Plan

### Phase 0: Confirm defaults

Deliverables:

- Confirm app name, app ID, package version, and minimum Android version.
- Confirm sideload-only distribution for the first release.
- Confirm backup/export format for the first release.

Acceptance:

- Defaults are recorded in this file or a linked decision note.

### Phase 1: Offline data layer

Status: Complete.

Deliverables:

- Add Dexie and local database schema.
- Add local repository for projects, items, events, settings, search, digest, and stale queries.
- Port undo and redo.
- Add Vitest tests with `fake-indexeddb`.
- Add snapshot export and import logic.

Acceptance:

- Local repository tests pass.
- Event flows match server behavior for the covered cases.
- No server code is imported into the web client.

### Phase 2: API facade and offline web build

Status: Complete.

Deliverables:

- Split the current API into remote and local backends.
- Add the typed API facade.
- Add `VITE_DATA_SOURCE=local`.
- Ensure the local build does not load remote API code or the login redirect in practice.
- Verify the full app in a desktop browser using only IndexedDB.

Acceptance:

- The app runs with no server running.
- No `/api` requests are made in local mode.
- Existing server behavior remains unchanged in the default build.
- Typecheck, tests, and production build pass.

### Phase 3: Capacitor Android shell

Status: Complete. Android project generated and synced, SDK uses `~/android-sdk`, and `assembleDebug` succeeds. `@capacitor/app/haptics/status-bar/splash-screen/filesystem/share` installed in mobile/web integration work where applicable; rebuild web (`pnpm web:local`) then `pnpm mobile:sync` before Gradle build. Launcher icons come from `apps/mobile/icons/android` and are installed by `scripts/mobile-icons.mjs` during `mobile:sync`.

Deliverables:

- Add `apps/mobile` with Capacitor.
- Configure app ID, app name, web directory, theme, icon, and splash screen.
- Generate the Android project.
- Add hardware back, status bar, and splash handling.
- Build and install a debug APK.

Acceptance:

- Debug APK installs and launches.
- The app works in airplane mode.
- Data persists across force-stop and restart.
- No server or login is required.

### Phase 4: Mobile polish

Status: Implemented. Added `apps/web/src/lib/capacitor.ts` (native checks + haptics wrappers), `useCapacitorInit` (non-overlay StatusBar, StatusBar/SplashScreen on native), `useCapacitorBack` (hardware back closes menus via Escape when possible, else navigate back or exit on root). Wired into `Layout`; haptics on status toggles and drag-end (items/projects). `index.html` uses `viewport-fit=cover`; CSS uses top/bottom safe-area insets, removes native tap/focus boxes, reorders mobile nav, and suppresses scrolling for empty or single-entry streams. Web typecheck/build pass. Local web builds via `pnpm web:local`, then `pnpm mobile:sync`.

Deliverables:

- Tune touch drag, long press, inline editors, and scrolling.
- Verify safe-area padding and keyboard behavior.
- Add optional haptics for status changes and reorder.
- Add app icon and splash assets.
- Tune mobile spacing, menus, and sheets.

Acceptance:

- Manual device checklist passes.
- No blocked scrolling or accidental drags.
- Back navigation closes menus and sheets before leaving the app.

### Phase 5: Backup, release build, and hardening

Status: Backup export/import (JSON snapshot) in sidebar for local builds (`apps/web/src/components/Layout.tsx` uses `api.exportSnapshotJson`/`api.importSnapshot`). Android `versionName` 1.0, `versionCode` 1 (`apps/mobile/android/app/build.gradle`). Scripts: root `mobile:apk:debug`, `mobile:apk:release`; mobile `build:apk:debug`, `build:apk:release` (Gradle). Debug APK builds at `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Release unsigned unless signing configured; `arm64-v8a`/ABI splits, size audit, and final device pass pending.

Deliverables:

- Add backup export and import.
- Add release signing setup.
- Build a signed release APK for `arm64-v8a`.
- Add version code and version name handling.
- Review APK size and remove unused assets.
- Complete final test pass.

Acceptance:

- Backup export and import round-trip correctly.
- Signed release APK installs on a clean device.
- APK is within the target size range or the deviation is documented.
- App works offline with no network requests.
- All automated checks pass.


## Definition of Done

- A signed Android APK is available for installation.
- The app opens with an empty local database and no login.
- All web app features are available offline.
- Data survives app restarts.
- Backup and restore work.
- No server process or network connection is required.
- Existing web and server builds are unaffected.
- Documentation covers build, install, backup, and restore.

## Open Items

- Final app ID and package naming.
- Release keystore ownership and storage.
- Whether the first backup format should be JSON only or the full zip export.
- Whether a Play Store release is planned later.
