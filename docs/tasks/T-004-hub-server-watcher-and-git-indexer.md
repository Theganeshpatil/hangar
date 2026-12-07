---
id: T-004
title: Central Hub HTTP server, canonical watcher, and Git indexer
status: not_started
priority: high
milestone: "M2: Hub & Web UI"
tags: [server, watcher, git, sse]
depends_on: [T-002]
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Build the `hangar ui` local daemon (`127.0.0.1:4747`) that indexes every registered project's `docsPath`, watches disk changes live, reads read-only Git status, and exposes a safe REST + SSE API for the web UI.

## Implementation Details

- Bind HTTP server (Hono on Node 24) strictly to `127.0.0.1` (configurable port via `--port` or `config.json`).
- Build in-memory `ProjectIndex` per registered project:
  - Parse `project.md`, `tasks/*.md`, `tasks/archive/*.md`, `decisions/*.md`, `progress.md`, and general non-task `.md` docs via `listGeneralDocs(docsPath)` (plus optional read-only root `README.md` metadata).
  - Compute summary metrics (open count, in-progress count, blocked count, archived count, completion %).
- Watch every project's **canonical** `docsPath` using `chokidar` (never watching `.hangar` symlinks directly) and debounce incremental re-indexing.
- Implement read-only `GitStatusReader` (`git rev-parse --abbrev-ref HEAD`, `git status --porcelain`, `git log -1 --format=%ct|%s`) with concurrency limits and non-git-repo graceful fallback.
- Expose REST endpoints (`GET /api/projects`, `POST /api/projects/import`, `GET /api/projects/:id`, `POST /api/projects/:id/tasks`, `PATCH /api/projects/:id/tasks/:taskId`, `POST /api/projects/:id/tasks/:taskId/archive`, `GET /api/projects/:id/docs`, `GET/PUT /api/projects/:id/docs/*`, `GET /api/projects/:id/readme` read-only, `POST /api/projects/:id/assets`, `GET /api/projects/:id/assets/:file`, `GET /api/events` SSE).
- Enforce `expectedHash` optimistic concurrency across all document/frontmatter write endpoints, mapping `ConflictError` to HTTP `409 Conflict`.
- Enforce strict `realpath`-based path-traversal guards confining all reads/writes/uploads inside registered `docsPath` directories.

## Acceptance Criteria

- [ ] Server binds exclusively to `127.0.0.1` and serves SSE events when a `.md` file changes on disk (including inside `~/.hangar/shadow/<id>`).
- [ ] Path-traversal attempts (e.g., `../` escaping `docsPath` or symlinks pointing outside) return HTTP `403`.
- [ ] API tests verify project listing, task creation, atomic frontmatter status updates, archiving, general doc reads/writes, `409 Conflict` on stale `expectedHash`, and asset upload/serving.

## Implementation Notes

<!-- Filled when task is completed -->
