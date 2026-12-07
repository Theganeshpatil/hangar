---
id: T-003
title: Antigravity agent skill and workspace rule template
status: done
priority: high
milestone: "M1: Core & CLI"
tags: [skill, agent]
depends_on: [T-002]
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Create a minimal Antigravity skill (`SKILL.md`) and global rule template so coding agents interact with Hangar synchronously in hot prompt cache (~500 tokens per closeout) instead of spawning async subagents or MCP servers.

## Implementation Details

- Author a concise `SKILL.md` (<60 lines) packaged inside the repo (e.g., `skill/hangar/SKILL.md` with an install snippet/command) covering:
  - Discovering open tasks via `hangar list` (or reading frontmatter in `docs/tasks/` / `.hangar/tasks/`).
  - Guardrail: never start `not_started` tasks unless explicitly requested by the user.
  - Implementing a requested task by reading **only** that task's `.md` file.
  - Sparse-spec refinement: if `## Implementation Details` or `## Acceptance Criteria` are missing, rough, or leave open design decisions, inspect the codebase, propose a concrete plan + acceptance criteria (asking quick clarifying questions if needed), and write the approved details back into `T-NNN.md` before setting `status: in_progress` and coding.
  - Closing out synchronously after verification: fill `## Implementation Notes` via `edit_file`, then run `hangar done T-NNN --note "..."`.
- Provide an example Antigravity user rule snippet showing how Hangar replaces heavy Notion sync rules.

## Acceptance Criteria

- [x] `SKILL.md` is under 60 lines and clearly covers both `in-repo` (`docs/`) and `shadow-symlink` (`.hangar/`) paths.
- [x] Explicitly forbids starting unrequested backlog tasks or spawning background sync subagents.
- [x] Defines the refine-before-implement step for sparse tasks (propose & persist `## Implementation Details` + `## Acceptance Criteria` before flipping to `in_progress`).
- [x] Documented install instructions place the skill cleanly into `~/.gemini/config/skills/hangar/SKILL.md` (or plugin path).

## Implementation Notes

- Added the 43-line Antigravity skill at `skill/hangar/SKILL.md` covering `in-repo` (`docs/`), `shadow-symlink` (`.hangar/`), and `shadow` (`~/.hangar/shadow/<id>/`) paths, unrequested-task and async-subagent guardrails, sparse-spec refinement before `in_progress`, and synchronous `edit_file` + `hangar done` closeout (with a no-CLI fallback).
- Added global/workspace rule template `skill/GEMINI.md.example`, setup/migration guide `skill/README.md`, and navigation link in `README.md`.
- Added contract validation tests in `tests/skill/skill.test.ts` and symlinked `skill/hangar` into `~/.gemini/config/skills/hangar`.
- Verified with `npm run typecheck`, `npm test` (7 files, 32 tests passing), `npm run build`, and `wc -l skill/hangar/SKILL.md` (43 lines).
