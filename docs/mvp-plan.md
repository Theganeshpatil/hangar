# Hangar MVP Plan

## MVP Goal

Ship a working local-first project tracker and multi-repo control tower that:
1. Manages **both** `in-repo` projects (`hangar` itself) and `shadow` / `shadow-symlink` projects (shared/team repos) through one unified Markdown contract.
2. Lets AI coding agents discover, inspect, and close out tasks synchronously in `<1s` with **near-zero LLM token overhead** (no MCP server, no async subagent cache-miss tax).
3. Gives the developer a live browser-based **Fleet Dashboard, Kanban board, Markdown/asset editor, and 1-click Agent Handoff** running at zero LLM token cost.

---

## Explicit Non-Goals for v1 (MVP)

To keep v1 focused and fast to ship, Hangar **will NOT** include:
- No cloud backend, multi-user authentication, or real-time collaboration server (shadow backups use standard Git).
- No native mobile app or desktop Electron/Tauri wrapper (runs as a lightweight local web server in the browser).
- No embedded AI/LLM calls or MCP server inside the Hub daemon.
- No bi-directional Notion/Jira/Linear sync.
- No automated `git commit` or `git push` on code repos (Hangar reads Git status read-only; `hangar sync` only operates on the user's private `~/.hangar/` repo when explicitly invoked).

---

## Tech Stack Rationale

- **TypeScript + Node.js 24** across the entire stack (`hangar` CLI + Hono/HTTP local daemon + React/Vite/Tailwind UI):
  - Single language lets the CLI and Central Hub share the exact same Zod schemas, YAML frontmatter parser, ID allocator, and atomic writer.
  - Compiles to a single `hangar` CLI binary/entrypoint (`npm link` or `npx`) serving the prebuilt Vite UI bundle—no second terminal needed in production.
- *(Confirm before `T-001`: Python 3.12 + `uv` + FastAPI is equally viable on this machine if preferred over TypeScript.)*

---

## Shipped Milestones & Dogfooded Backlog

### Milestone 1 — Core Contract, Storage Modes & CLI (`T-001` – `T-003`)
*Outcome: Usable immediately in the terminal and from Antigravity chats.*
- [T-001](tasks/T-001-project-scaffold-and-core-parser.md): Project scaffold, `~/.hangar/config.json` registry, body-preserving YAML frontmatter parser/atomic writer, deterministic `T-NNN` ID allocator, unit tests.
- [T-002](tasks/T-002-storage-modes-and-cli-commands.md): Storage mode setup (`in-repo`, `shadow`, `shadow-symlink` + `.git/info/exclude`) and core CLI commands (`init`, `import`, `list`, `new`, `show`, `status`, `done`, `log`).
- [T-003](tasks/T-003-antigravity-agent-skill.md): Lightweight Antigravity `SKILL.md` (<60 lines) + optional global rule template for on-demand task reading and hot-cache closeout.

### Milestone 2 — Local Hub Daemon & Fleet Web UI (`T-004` – `T-006`)
*Outcome: Live Notion-like visual workspace across all imported repos.*
- [T-004](tasks/T-004-hub-server-watcher-and-git-indexer.md): `hangar ui` daemon (`127.0.0.1:4747`), canonical `docsPath` file watcher, in-memory frontmatter index, read-only Git status reader, REST API with path-traversal guards, and SSE live updates.
- [T-005](tasks/T-005-fleet-dashboard-and-kanban-ui.md): Fleet Dashboard (completion %, active counts, Git branch/dirty badges, storage mode tags, Import Project modal) + per-project Kanban & Table views with drag-and-drop atomic status writes.
- [T-006](tasks/T-006-rich-editor-assets-and-agent-handoff.md): Split Markdown editor/preview for `project.md`, tasks, and ADRs; clipboard/drag image paste into `<docsPath>/assets/`; 1-click Agent Handoff prompt copy.

### Milestone 3 — Archive Search, Diagnostics & Shadow Backup (`T-007` – `T-008`)
*Outcome: Complete daily-driver polish and multi-machine durability.*
- [T-007](tasks/T-007-archive-viewer-and-cross-repo-search.md): Cross-repo instant search across active tasks, `tasks/archive/`, `decisions/`, and `progress.md`, plus Archive & Progress Log viewer with un-archive support.
- [T-008](tasks/T-008-shadow-backup-and-doctor-diagnostics.md): `hangar doctor` health checker (symlinks, `.git/info/exclude`, paths, frontmatter) and `hangar sync` private shadow Git backup helper.

---

## MVP Verification Criteria

Hangar v1 is considered **MVP complete** when:
1. All `T-001`–`T-008` unit and integration tests pass.
2. Hangar itself (`/Users/ganesh/Desktop/playground/hangar`) is registered in `in-repo` mode and used to close out its own MVP tasks (`T-001`..`T-008` archived cleanly into `docs/tasks/archive/`).
3. At least one secondary repository is registered in `shadow-symlink` mode, verified with `git status` remaining completely clean while `.hangar/tasks/...` is readable from inside that repo.
4. `hangar ui` reflects CLI/agent edits live via SSE without a page refresh and copies accurate 1-click handoff prompts for both modes.
