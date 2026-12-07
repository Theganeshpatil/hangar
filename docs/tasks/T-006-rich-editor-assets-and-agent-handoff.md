---
id: T-006
title: Rich Markdown editor, asset paste, and 1-click agent handoff
status: not_started
priority: medium
milestone: "M2: Hub & Web UI"
tags: [ui, editor, assets]
depends_on: [T-005]
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Make writing rich task specs, viewing architecture/ADR docs, attaching screenshots, and handing tasks off to AI coding agents seamless directly inside Hangar's UI.

## Implementation Details

- Build a split Markdown Editor / Preview drawer or page for `project.md`, task specs (`tasks/T-NNN-*.md`), ADRs (`decisions/ADR-NNN-*.md`), and general project docs from the **Docs** tab, with sanitized HTML preview and Mermaid diagram rendering.
- Implement **soft-lock UX on `in_progress` tasks** (using `getTaskEditState()`): display a prominent read-only banner (*"In progress — send mid-task changes in chat, or unlock to edit"*) with an explicit **Unlock** override button before allowing edits.
- Pass `expectedHash` on every save and handle HTTP `409 Conflict` gracefully—prompting the user to reload the latest disk version instead of silently overwriting an agent's edits.
- Support clipboard image paste and drag-and-drop upload in the editor:
  - POST binary image to `/api/projects/:id/assets` (stored in `<docsPath>/assets/<timestamp>-<slug>.png`).
  - Insert the context-accurate relative Markdown link (`../assets/...` for tasks, `assets/...` for `project.md`) and render images cleanly in preview via `/api/projects/:id/assets/:file`.
- Add **1-Click Agent Handoff** button on every task card and detail view:
  - `in-repo` mode copies: `Read docs/tasks/T-NNN-slug.md, implement it, verify acceptance criteria, fill Implementation Notes, and run hangar done T-NNN.`
  - `shadow-symlink` mode uses `.hangar/tasks/T-NNN-slug.md`.
  - `shadow` mode uses the canonical `~/.hangar/shadow/.../tasks/T-NNN-slug.md` absolute path.

## Acceptance Criteria

- [ ] Pasting an image into a task editor saves the PNG to `<docsPath>/assets/`, inserts `../assets/...`, and renders the preview immediately.
- [ ] `in_progress` tasks default to a soft-locked read-only view with an explicit Unlock override, and stale saves receiving HTTP `409` prompt to reload rather than overwriting disk changes.
- [ ] Saving edits preserves YAML frontmatter cleanly and updates disk atomically across tasks, ADRs, `project.md`, and Docs tab files.
- [ ] 1-Click Agent Handoff copies the exact mode-appropriate file path and closeout instructions to the clipboard.

## Implementation Notes

<!-- Filled when task is completed -->
