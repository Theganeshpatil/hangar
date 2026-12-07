---
id: T-009
title: Dashboard worktree agent runners and tiered planner/executor routing
status: not_started
priority: low
milestone: "v2: Autonomous Runners"
tags: [v2, runners, worktree, ideation]
depends_on: [T-004, T-005]
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

**Post-MVP / v2 Ideation Backlog:** Decide scope and whether to build this after `T-001`–`T-008` are implemented and dogfooded.

Antigravity's built-in Plan/Execute orchestrator already splits strong-model planning from faster execution inside an interactive chat. This task explores extending that pattern directly into the Hangar dashboard so you can launch background coding runs in isolated Git worktrees and optionally route planning vs. execution across different model tiers or external/local runners (such as `agy`, OpenCode with local/Colab `qwen3`, Claude Code, or Codex).

## Implementation Details

- **Isolated Worktree Lifecycle:**
  - Triggering **Launch Agent** on a task card creates an isolated worktree & branch (`git worktree add ~/.hangar/worktrees/<project>/T-NNN -b hangar/T-NNN-<slug>`) so `main` stays untouched and multiple tasks can run in parallel.
  - Handle both storage modes cleanly: `in-repo` worktrees inherit `docs/tasks/` on the branch; `shadow-symlink` worktrees automatically link `.hangar` (or pass the canonical `~/.hangar/shadow/<id>/tasks/T-NNN-*.md` path).
- **Two-Stage Tiered Routing (Optional Profile):**
  - **Planner profile (strong model):** Runs *"Refine Spec"* on sparse tasks to populate concrete file paths, edge cases, and automated test commands in `T-NNN.md`.
  - **Executor profile (lower-cost / local model):** Runs *"Implement in Worktree"* against the finalized spec, gated by fast automated checks (typecheck + unit tests) so the cheaper model can self-correct mechanically.
- **Ephemeral Run State & Live Tracking:**
  - Store run metadata, PTY/`tmux` logs, and `git diff --stat` ephemerally under `~/.hangar/runs/` (zero Git pollution) and stream progress to the dashboard over SSE.
  - Flip the task to `in_progress` (soft-locked) during execution; on completion, present a review state with the agent's `## Implementation Notes` and branch diff before merging and running `hangar done T-NNN` + worktree cleanup.

## Acceptance Criteria

- [ ] Decide post-MVP whether to build full worktree orchestration in Hangar or keep orchestration lightweight.
- [ ] If pursued: launching a task creates an isolated worktree without modifying the primary checkout, streams live status over SSE, and cleans up the worktree after merge/archive.
- [ ] Supports configuring distinct Planner and Executor runner commands/profiles per project or global defaults.

## Implementation Notes

<!-- Filled when task is completed -->
