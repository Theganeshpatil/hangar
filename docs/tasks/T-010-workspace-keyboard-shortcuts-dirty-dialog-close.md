---
id: T-010
title: Workspace keyboard shortcuts & dirty-dialog close guards
status: not_started
priority: high
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - keyboard
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Make Hangar's local web hub fast and safe for keyboard-driven workflows. Currently only `Cmd/Ctrl+K` (global search) and `Cmd/Ctrl+S` (save inside Markdown textarea) exist, and closing a modal (`TaskDetailDrawer`, `DocsTab`, or `ProjectOverviewTab`) while `isDirty` is true silently discards unsaved edits on `Esc` or backdrop click.

## Implementation Details

1. **Dirty-dialog close guard (`ui/src/components/ModalDialog.tsx`, `ui/src/components/TaskDetailDrawer.tsx`)**
   - Add optional `hasUnsavedChanges?: boolean` prop to `ModalDialog`.
   - When `hasUnsavedChanges` is `true`, intercept the `<dialog>` `cancel` event, close button, and backdrop light-dismiss; show an inline non-shifting confirmation bar (`Keep Editing` / `Discard Changes`) inside the dialog header/footer with `aria-describedby` rather than silently discarding edits.
2. **Global & workspace keyboard shortcuts (`ui/src/App.tsx`, `ui/src/views/ProjectWorkspace.tsx`)**
   - Add single-key shortcuts when focus is outside `<input>`, `<textarea>`, `<select>`, and `[contenteditable]`:
     - `c` on a project workspace opens `NewTaskModal`.
     - `1`–`6` switch workspace tabs (`Board`, `Table`, `Overview`, `Docs`, `Archive`, `Progress Log`).
     - `?` opens a lightweight keyboard shortcut cheat-sheet dialog.
   - Add `Cmd/Ctrl+S` handling inside `TaskDetailDrawer` and `DocsTab` structured metadata inputs as well as the Markdown textarea.

## Acceptance Criteria

- [ ] Pressing `Esc`, clicking `Close`, or clicking the backdrop on `TaskDetailDrawer` when `isDirty` is `true` prompts an inline Keep/Discard confirmation without shifting button positions.
- [ ] Single-key workspace shortcuts (`c`, `1`–`6`, `?`) work when no text input is focused and never trigger while typing in search, editor, or form fields.
- [ ] Shortcut help dialog lists all active shortcuts and closes cleanly on `Esc`.
- [ ] Unit tests in `tests/ui/ui.test.tsx` verify dirty close protection and workspace shortcuts.

## Implementation Notes

<!-- Filled when task is completed -->
