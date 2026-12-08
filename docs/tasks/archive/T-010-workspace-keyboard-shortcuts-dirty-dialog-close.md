---
id: T-010
title: Workspace keyboard shortcuts & dirty-dialog close guards
status: done
priority: high
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - keyboard
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Make Hangar's local web hub fast and safe for keyboard-driven workflows. Currently only `Cmd/Ctrl+K` (global search) and `Cmd/Ctrl+S` (save inside Markdown textarea) exist, and closing `TaskDetailDrawer` on `Esc` or backdrop click, clicking `Close Editor` in `ProjectOverviewTab`, or switching documents in `DocsTab` while `isDirty` is true silently discards unsaved edits.

## Implementation Details

1. **Shared keyboard helpers (`ui/src/utils/keyboard.ts`)**
   - Provide `isEditableElement`, `isShortcutTargetEditable` (checks event target and `document.activeElement` for `<input>`, `<textarea>`, `<select>`, and `[contenteditable]`), `hasOpenModalDialog` (`dialog[open]`), and `isSaveShortcut` (`Cmd/Ctrl+S`).
2. **Dirty-dialog & inline dirty-exit guards (`ui/src/components/ModalDialog.tsx`, `ui/src/components/TaskDetailDrawer.tsx`, `ui/src/components/ProjectOverviewTab.tsx`, `ui/src/components/DocsTab.tsx`)**
   - Add optional `hasUnsavedChanges?: boolean` prop to `ModalDialog` (`closedby="none"` when dirty, `"any"` when clean).
   - When `hasUnsavedChanges` is `true`, intercept `<dialog>` `cancel`, `Escape` `keydown`, `Close dialog` button, and backdrop outside `pointerdown`/`pointerup`; show a non-shifting stacked confirmation footer (`Keep Editing` / `Discard Changes`) with `aria-describedby` linked to the unsaved-changes message, without moving buttons under the pointer.
   - Pass `hasUnsavedChanges={isDirty}` from `TaskDetailDrawer` to `ModalDialog`.
   - Guard inline dirty exits in `ProjectOverviewTab` (`Close Editor`) and `DocsTab` (switching docs/ADRs in the sidebar) with the same non-shifting inline `Keep Editing` / `Discard Changes` bar with `aria-describedby`.
3. **Global & workspace keyboard shortcuts (`ui/src/App.tsx`, `ui/src/components/AppHeader.tsx`, `ui/src/components/KeyboardShortcutsModal.tsx`, `ui/src/views/ProjectWorkspace.tsx`)**
   - Global / workspace shortcuts (suppressed when focus is in an editable element or when a modal dialog is open):
     - `Cmd/Ctrl+K`: Toggle global search palette (`GlobalSearchPalette`).
     - `?`: Toggle lightweight `KeyboardShortcutsModal` cheat-sheet (also reachable via a compact `?` icon button in `AppHeader`).
     - `c` (project workspace): Open `NewTaskModal`.
     - `1`–`6` (project workspace): Switch workspace tabs (`Board`, `Table`, `Overview`, `Docs`, `Archive`, `Progress Log`).
     - `Esc`: Close dialogs / palettes cleanly (honoring dirty-close guard when unsaved changes exist).
   - Add `Cmd/Ctrl+S` save handling on editor containers in `TaskDetailDrawer`, `DocsTab`, and `ProjectOverviewTab` so structured metadata inputs (`<input>`, `<select>`) save just like the Markdown textarea without double-firing.

## Acceptance Criteria

- [x] Pressing `Esc`, clicking `Close dialog`, or clicking the backdrop on `TaskDetailDrawer` when `isDirty` is `true` prompts an inline `Keep Editing` / `Discard Changes` confirmation (`aria-describedby` linked) without shifting button positions, and preserves edits on Keep or closes on Discard.
- [x] Closing the `ProjectOverviewTab` editor (`Close Editor`) or switching documents/ADRs in `DocsTab` while `isDirty` is `true` prompts an inline `Keep Editing` / `Discard Changes` confirmation before discarding unsaved edits.
- [x] `Cmd/Ctrl+S` saves changes from structured metadata inputs as well as the Markdown textarea in `TaskDetailDrawer`, `DocsTab`, and `ProjectOverviewTab`.
- [x] Single-key workspace shortcuts (`c`, `1`–`6`, `?`) work when no editable input or modal dialog blocks them, and never trigger while typing in search, editor, or form fields.
- [x] `KeyboardShortcutsModal` (opened via `?` key or `AppHeader` button) lists all active shortcuts and closes cleanly on `Esc`.
- [x] Unit tests in `tests/ui/ui.test.tsx` verify dirty-close/exit guards, `Cmd/Ctrl+S` metadata saving, workspace shortcuts, and the shortcut help dialog.

## Implementation Notes

- Added shared keyboard guard utilities in `ui/src/utils/keyboard.ts` (`isEditableElement` ignoring closed `<dialog:not([open])>` elements, `isShortcutTargetEditable`, `hasOpenModalDialog`, and `isSaveShortcut`).
- Updated `ui/src/components/ModalDialog.tsx` with `hasUnsavedChanges?: boolean`, toggling `closedby="none"` when dirty and `"any"` when clean, intercepting `cancel`, `Escape` `keydown`, `Close dialog` clicks, and backdrop outside `pointerdown`/`pointerup` to show a non-shifting stacked `Keep Editing` / `Discard Changes` bar with `aria-describedby`.
- Wired `hasUnsavedChanges={isDirty}` and container-level `Cmd/Ctrl+S` saving in `ui/src/components/TaskDetailDrawer.tsx`, plus container-level `Cmd/Ctrl+S` saving and non-shifting inline dirty-exit guards in `ui/src/components/ProjectOverviewTab.tsx` (`Close Editor`) and `ui/src/components/DocsTab.tsx` (doc/ADR switching).
- Added `ui/src/components/KeyboardShortcutsModal.tsx` and wired the compact `?` button in `ui/src/components/AppHeader.tsx`, global `?` shortcut handling in `ui/src/App.tsx`, and workspace single-key shortcuts (`c`, `1`–`6`) in `ui/src/views/ProjectWorkspace.tsx`.
- Added 3 UI unit tests in `tests/ui/ui.test.tsx` covering dirty-close/exit guards, `Cmd/Ctrl+S` metadata saving, workspace shortcuts, input/dialog suppression, and `KeyboardShortcutsModal`.
- Verification: `npm run typecheck` exited 0 (`tsc --noEmit && tsc -p tsconfig.ui.json --noEmit`), `npm test` exited 0 (13 test files, 76/76 tests passed), and `npm run build` exited 0 (`build:server` + `vite build`).
