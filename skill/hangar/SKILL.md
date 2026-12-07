---
name: hangar
description: >-
  Use when working in a Hangar-tracked repository (docs/tasks/, .hangar/tasks/,
  or ~/.hangar/shadow/<id>/tasks/) or when the user references a T-NNN task,
  hangar CLI, or local Markdown milestone tracking.
---

# Hangar Task & Milestone Workflow

Interact with Hangar synchronously in the main thread (hot prompt cache).

## Paths & Resolution
- **in-repo:** `docs/tasks/T-NNN-*.md`, `docs/tasks/archive/`, `docs/progress.md`
- **shadow-symlink:** `.hangar/tasks/T-NNN-*.md`, `.hangar/tasks/archive/`, `.hangar/progress.md`
- **shadow (external):** `~/.hangar/shadow/<id>/tasks/T-NNN-*.md`
- Prefer the `hangar` CLI (auto-resolves the project from `cwd` via `~/.hangar/config.json`). If `hangar` is not on `PATH`, apply the same file edits directly.

## Guardrails
- **Never start unrequested tasks:** Do not pick up `not_started` backlog tasks unless the user explicitly asks.
- **No async sync subagents or tracking MCPs:** Do not spawn background sync subagents or call Notion/external tracker MCPs for Hangar repos.
- **Minimal context reads:** Never bulk-read task bodies. Skip `hangar list` when the user already names a task ID or path, and read **only** that single `T-NNN-*.md` once (`read_file` if path is known, else `hangar show T-NNN` — not both).
- **Repo-relative doc paths & single record:** In `T-NNN-*.md` and `progress.md`, use plain repo-relative backtick paths (e.g., `` `src/server/hub.ts` ``) — never `file://` URLs. Treat `T-NNN-*.md` as the canonical record and skip redundant `walkthrough.md` artifacts unless asked.

## Task Lifecycle
1. **Discover (only if task unknown):** Run `hangar list` (or `--status not_started,in_progress`; fallback: read frontmatter of `docs/tasks/*.md` or `.hangar/tasks/*.md`).
2. **Read target spec:** Read **only** the requested task (`read_file` on known path or `hangar show T-NNN`). Check `depends_on` if present.
3. **Refine sparse specs before coding:** If `## Implementation Details` or `## Acceptance Criteria` are missing, vague, or leave open design decisions:
   - Inspect relevant code, propose a concrete plan + acceptance criteria (ask brief clarifying questions if needed).
   - After user approval, write the finalized details into `T-NNN-*.md` via `edit_file` **before** setting `status: in_progress` or editing code.
4. **Implement & verify:** Run `hangar status T-NNN in_progress` (also soft-locks the task in Hangar UI), implement the work, and run `typecheck`, `test`, and `build` as separate fast synchronous commands to verify every Acceptance Criterion. If blocked, run `hangar status T-NNN blocked`.
5. **Close out synchronously:**
   - Use `edit_file` on the active task file to check off verified `- [x]` boxes and fill `## Implementation Notes` (repo-relative paths, verification results).
   - Run `hangar done T-NNN --note "<concise verified summary>"` (optional `--commit <sha>`). This atomically sets `status: done` + `completed`, rewrites `../assets/` to `../../assets/`, moves the file to `tasks/archive/`, and prepends `progress.md`.
   - Keep Git commits 1:1 per task (when committing: in `in-repo`, commit code + closeout right after `hangar done`; in `shadow`/`shadow-symlink`, commit code first and pass `--commit <sha>`).
   - For standalone milestones without a task ID, run `hangar log "<summary>"`.

## Quick CLI & Fallback Reference
- `hangar list [--status ...] [--milestone ...] [--json]` — frontmatter-only task list
- `hangar show <T-NNN>` — print single task spec
- `hangar new "<title>" [--priority low|medium|high] [--milestone "..."] [--tags a,b]` — create `not_started` task (only when asked)
- `hangar status <T-NNN> <not_started|in_progress|blocked|done>` — atomic frontmatter status update
- `hangar done <T-NNN> [--note "..."] [--commit <sha>] [--no-archive]` — archive + prepend `progress.md`
- `hangar log "<summary>" [-t T-NNN] [-c <sha>]` — prepend dated entry to `progress.md`
- **No-CLI fallback:** Update frontmatter (`status: done`, `updated`, `completed`), rewrite `(../assets/` to `(../../assets/`, move to `tasks/archive/`, and prepend `- **YYYY-MM-DD** — (\`T-NNN\`) <summary>` under `# Progress Log` in `progress.md`.
