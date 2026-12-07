---
id: T-002
title: Storage modes and core hangar CLI commands
status: done
priority: high
milestone: "M1: Core & CLI"
tags: [cli, storage]
depends_on: [T-001]
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Build the `hangar` CLI covering all three storage modes (`in-repo`, `shadow`, `shadow-symlink`) and fast, low-token task operations for both developers and AI coding agents.

## Implementation Details

- Implement storage-mode bootstrapper used by `hangar init`:
  - `in-repo`: scaffold `<repo>/docs/` (`project.md`, `progress.md`, `tasks/`, `tasks/archive/`, `decisions/`, `assets/`).
  - `shadow`: scaffold `~/.hangar/shadow/<id>/` with zero files created inside `repoPath`.
  - `shadow-symlink`: scaffold `~/.hangar/shadow/<id>/`, create `<repo>/.hangar` symlink, and idempotently append `.hangar` to `<repo>/.git/info/exclude`; abort clearly if a real non-symlink `.hangar/` directory already exists.
- Implement `hangar import <path>` to register an existing `docs/` or `.hangar/` repo into `~/.hangar/config.json`.
- Implement task & log commands (resolving project from `cwd` or `--project <id>`):
  - `hangar list [--status ...] [--milestone ...] [--json]` — reads frontmatter only across `tasks/*.md` (compact table default, JSON option).
  - `hangar new "<title>" [--priority low|medium|high] [--milestone "..."] [--tags a,b]`
  - `hangar show <T-NNN>` — outputs the single task spec.
  - `hangar status <T-NNN> <status>` — updates `status` + `updated`.
  - `hangar done <T-NNN> [--note "..."] [--commit <sha>] [--no-archive]` — sets `status: done` + `completed`, rewrites `../assets/` to `../../assets/`, moves file to `tasks/archive/`, and prepends dated entry to `progress.md`.
  - `hangar log "<summary>"` — prepends dated entry to `progress.md`.

## Acceptance Criteria

- [x] `hangar init` works cleanly in temp git repos for all three modes, and `git status --porcelain` remains empty in `shadow` and `shadow-symlink` modes.
- [x] `hangar list` parses frontmatter only without loading task bodies.
- [x] `hangar done` archives the task, rewrites asset paths, and updates `progress.md` atomically.
- [x] Integration tests cover `init`, `import`, `new`, `list`, `status`, `done`, and `log`.

## Implementation Notes

- Added shared core storage, progress log, and task workflow operations (`src/core/storage.ts`, `src/core/progress.ts`, `src/core/operations.ts`, plus `applyFrontmatterPatch` in `src/core/frontmatter.ts`).
- Implemented `hangar` CLI via `commander` (`src/cli/program.ts`, `src/cli/format.ts`, `src/cli/index.ts`) supporting `init`, `import`, `list`, `new`, `show`, `status`, `done`, and `log`.
- Verified with `tests/core/storage.test.ts` and `tests/cli/cli.test.ts`, linked globally via `npm link`, and dogfooded on this repository (`hangar import .` + `hangar done T-001` + `hangar done T-002`).
