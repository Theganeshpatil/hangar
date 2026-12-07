---
id: T-004
title: Central Hub HTTP server, canonical watcher, and Git indexer
status: done
priority: high
milestone: "M2: Hub & Web UI"
tags: [server, watcher, git, sse]
depends_on: [T-002]
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Build the `hangar ui` local daemon (`127.0.0.1:4747`) that indexes every registered project's `docsPath`, watches disk changes live, reads read-only Git status, and exposes a safe REST + SSE API for the web UI.

## Implementation Details

- Bind HTTP server (Hono on Node 24) strictly to `127.0.0.1` (configurable port via `--port` or `config.json`); `hangar ui` prints the `http://127.0.0.1:<port>` URL and never auto-opens the browser.
- Build in-memory `ProjectIndex` per registered project:
  - Parse `project.md`, `tasks/*.md`, `tasks/archive/*.md`, `decisions/*.md`, `progress.md`, and general non-task `.md` docs via `listGeneralDocs(docsPath)` (plus optional read-only root `README.md` metadata).
  - Compute summary metrics (open count, in-progress count, blocked count, archived count, completion %).
- Watch every project's **canonical** `docsPath` using `chokidar` (never watching `.hangar` symlinks directly) and debounce incremental re-indexing; also watch `config.json`'s parent directory for live project add/remove.
- Implement read-only `GitStatusReader` (`git rev-parse --abbrev-ref HEAD`, `git status --porcelain`, `git log -1 --format=%ct|%s`) with concurrency limit 4, 30s periodic polling, on-demand refresh (`POST /api/projects/:id/git/refresh`), and non-git-repo graceful fallback.
- Expose REST endpoints (`GET /api/health`, `GET /api/projects`, `POST /api/projects/import`, `GET /api/projects/:id`, `POST /api/projects/:id/git/refresh`, `POST /api/projects/:id/tasks`, `GET /api/projects/:id/tasks/:taskId`, `PATCH /api/projects/:id/tasks/:taskId`, `POST /api/projects/:id/tasks/:taskId/archive`, `POST /api/projects/:id/tasks/:taskId/unarchive`, `GET /api/projects/:id/docs`, `GET/PUT /api/projects/:id/docs/*`, `GET /api/projects/:id/readme` read-only, `POST /api/projects/:id/assets`, `GET /api/projects/:id/assets/:file`, `GET /api/events` SSE).
  - `GET /api/projects/:id/docs` lists general non-task docs (`listGeneralDocs`); `GET/PUT /api/projects/:id/docs/*` handles any `.md` file inside `docsPath` with Zod frontmatter validation on contract files (`project.md`, `tasks/*.md`, `decisions/*.md`).
- Require `expectedHash` across all document/task write endpoints (`400` if omitted, `409 Conflict` on mismatch; `expectedHash: null` allowed on `PUT /docs/*` only when creating a brand-new file). Keep `in_progress` soft-lock as UI metadata (`editState`), while rejecting direct `PATCH`/`PUT` edits to archived tasks (`tasks/archive/*.md`) with HTTP `409` (`ARCHIVED_READONLY`).
- `POST /api/projects/:id/assets` accepts `multipart/form-data` (10 MB max; `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg`, `.pdf`), generates collision-safe sanitized filenames, and returns context-aware relative Markdown paths (`../assets/...`, `../../assets/...`, `assets/...`). `GET /api/projects/:id/assets/:file` serves with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'` for `.svg`.
- Enforce strict `realpath`-based path-traversal guards confining all reads/writes/uploads inside registered `docsPath` directories.

## Acceptance Criteria

- [x] Server binds exclusively to `127.0.0.1` and serves SSE events when a `.md` file changes on disk (including inside `~/.hangar/shadow/<id>`).
- [x] Path-traversal attempts (e.g., `../` escaping `docsPath` or symlinks pointing outside) return HTTP `403`.
- [x] API tests verify project listing, task creation, atomic frontmatter status updates, archiving, general doc reads/writes, `409 Conflict` on stale `expectedHash`, and asset upload/serving.

## Implementation Notes

- **Core updates:**
  - `src/core/errors.ts`: Added `PathTraversalError` (`PATH_TRAVERSAL`) and `ArchivedReadOnlyError` (`ARCHIVED_READONLY`).
  - `src/core/operations.ts`: Added optional `body` / `contentHash` / `editState` support in `createTask`, `expectedHash` support in `setTaskStatus` and `completeTask`, and new `patchTask` and `unarchiveTask` operations.
- **Central Hub server (`src/server/`):**
  - `src/server/security.ts`: Implemented `normalizeRelativePath`, `resolveSafePath`, `resolveSafeAssetPath`, `resolveSafeRepoReadme`, and `hasRawTraversalSegment` enforcing strict `realpath`-confined paths and pre-URL-normalization traversal detection.
  - `src/server/git.ts`: Implemented read-only `GitStatusReader` (`git rev-parse --is-inside-work-tree`, `--abbrev-ref HEAD`, `symbolic-ref`, `git status --porcelain`, `git log -1 --format=%ct|%s`) with concurrency limit 4 and non-repo/unborn-repo fallbacks.
  - `src/server/indexer.ts`: Implemented `HubIndex` with full + incremental `reindexFile` updates across `project.md`, `tasks/`, `tasks/archive/`, `decisions/`, `progress.md`, general docs, and `README.md` metadata, preserving config project order.
  - `src/server/events.ts` & `src/server/watcher.ts`: Implemented `EventBus` and `chokidar`-based `HubWatcher` watching canonical `docsPath` directories and `config.json`'s parent directory with debouncing.
  - `src/server/hub.ts` & `src/server/index.ts`: Implemented `HubService`, Hono REST + SSE `createHubApp`, and `startHubServer` strictly bound to `127.0.0.1`.
- **CLI wiring:** `src/cli/program.ts` adds `hangar ui [--port <port>]` printing `http://127.0.0.1:<port>` without auto-opening the browser.
- **Verification:** `npm run typecheck`, `npm run build`, and `npm test` all passed (`10` test files, `47` tests, including `tests/server/security.test.ts`, `tests/server/git.test.ts`, `tests/server/hub.test.ts`, and extended `tests/cli/cli.test.ts`).
