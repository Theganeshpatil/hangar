---
id: T-012
title: Interactive preview checklists & slide-over task inspector
status: done
priority: medium
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - editor
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Make reviewing and updating task specs effortless without always switching into split raw-Markdown editing. Currently `- [ ]` acceptance criteria checkboxes in `MarkdownView` are read-only HTML inputs, and `TaskDetailDrawer` opens as a centered modal dialog despite its drawer name.

## Implementation Details

1. **Editor-agnostic checklist utility & interactive Preview (`ui/src/utils/markdownChecklists.ts`, `ui/src/components/MarkdownView.tsx`, `ui/src/components/MarkdownEditor.tsx`)**
   - Implement `toggleMarkdownCheckbox` and `extractChecklistLabels` in `ui/src/utils/markdownChecklists.ts` (decoupled from `MarkdownEditor` / `<textarea>` for `T-015` block-editor compatibility). Preserve YAML frontmatter byte-for-byte, original `\r\n`/`\n` line endings, fenced code blocks, and HTML comments while toggling GFM task-list items by 0-based rendered order.
   - Add optional `onToggleCheckbox?: (checkboxIndex: number, nextChecked: boolean) => void` and `checkboxesDisabled?: boolean` on `MarkdownView` (with optional pass-through on `MarkdownEditor`). Keep checkboxes `disabled` whenever `onToggleCheckbox` is omitted or `checkboxesDisabled` is true.
2. **Checkbox persistence (`ui/src/components/TaskDetailDrawer.tsx`)**
   - When the task has no unsaved edits (`!isDirty`), toggling a preview checkbox optimistically updates `bodyDraft`, disables checkboxes during save, patches `updated` + body via `patchContractDocument`, and persists immediately via `hubApi.putDoc` with `expectedHash` (handling `409 Conflict` with the reload banner without discarding the toggled state).
   - When already dirty (`isDirty`), toggling updates `bodyDraft` in memory only until the user saves via Save / `Cmd/Ctrl+S`.
3. **Slide-over Task Inspector shell (`ui/src/styles/app.css`, `ui/src/components/ModalDialog.tsx`, `ui/src/components/TaskDetailDrawer.tsx`)**
   - Extend `ModalDialog` with `variant?: 'modal' | 'drawer'` (`data-variant`), `headerActions`, and `confirmDiscardPrompt` for non-shifting inline confirmation.
   - On `>= 1024px`, `variant="drawer"` docks to the right edge (`100dvh`, `min(92vw, 680px)`) with `@starting-style` slide-in animation.
   - All tasks open in slide-over Preview by default (mounting `MarkdownView` directly without `MarkdownEditor` or inline Title/Milestone/Tags text inputs). A one-click header `Edit` / `Expand` button expands to `variant="modal"` (`size="editor"`) with Split editor + metadata inputs; `Collapse` returns to slide-over without losing draft state.
4. **Clickable `depends_on` pills (`ui/src/components/TaskCard.tsx`, `ui/src/components/KanbanBoard.tsx`, `ui/src/components/TaskDetailDrawer.tsx`, `ui/src/components/ArchiveTab.tsx`, `ui/src/views/ProjectWorkspace.tsx`)**
   - Render each `depends_on` ID as a clickable pill button with tooltip metadata (`resolveTaskRef`).
   - Clicking a pill opens an active task directly (guarding dirty edits in `TaskDetailDrawer` with `confirmDiscardPrompt`) or closes the drawer and switches to `Archive` focused on the archived task.

## Acceptance Criteria

- [x] Clicking an acceptance criteria checkbox in an unlocked task's Preview mode toggles `- [ ]` <-> `- [x]` accurately without altering fenced code blocks or YAML frontmatter.
- [x] Clean unlocked tasks auto-save checkbox toggles immediately via `PUT` (`expectedHash`), while dirty tasks update draft state only until explicit Save.
- [x] Soft-locked (`in_progress` locked), `done`, and archived tasks keep preview checkboxes disabled (`disabled` attribute).
- [x] Tasks open in the right-edge slide-over Preview inspector by default (hiding metadata edit inputs), with a one-click header toggle to expand to the full-width Split editor and collapse back without losing drafts.
- [x] Clicking a `depends_on` pill opens the target active task spec (guarding dirty edits) or closes the drawer and jumps to `Archive` if archived.
- [x] Unit tests in `tests/ui/editor-utils.test.tsx` and `tests/ui/ui.test.tsx` verify checkbox toggling, slide-over/expand inspector behavior, and dependency navigation.

## Implementation Notes

- Added pure editor-agnostic checklist helpers (`toggleMarkdownCheckbox`, `extractChecklistLabels`) in `ui/src/utils/markdownChecklists.ts` that preserve YAML frontmatter, CRLF/LF line endings, fenced code blocks, and HTML comments while matching GFM task-list items by 0-based order.
- Updated `ui/src/components/MarkdownView.tsx` with a `rehypeIndexCheckboxes` plugin, stable module-level component wrappers via `MarkdownViewContext`, `onToggleCheckbox`, `checkboxesDisabled`, and accessible `aria-label` attributes (plus pass-through props on `ui/src/components/MarkdownEditor.tsx`).
- Extended `ui/src/components/ModalDialog.tsx` and `ui/src/styles/app.css` with `variant="drawer"` (right-edge slide-over at `>= 1024px` and `@starting-style` entry animation), `headerActions`, `confirmDiscardPrompt`, and checkbox cursor/disabled styling.
- Updated `ui/src/components/TaskDetailDrawer.tsx` so tasks open in slide-over Preview by default (decoupled from `MarkdownEditor`, hiding inline Title/Milestone/Tags inputs until expanded via the header `Edit`/`Expand` button), auto-saving clean checkbox toggles via `hubApi.putDoc` (`expectedHash`) and updating `bodyDraft` only when dirty, while fixing transient `isDirty` on task switches.
- Added clickable `depends_on` pills with tooltip task metadata (`TaskRefSummary` in `ui/src/types/hub.ts`) across `ui/src/components/TaskCard.tsx`, `ui/src/components/KanbanBoard.tsx`, `ui/src/components/TaskDetailDrawer.tsx` (with dirty discard guard), `ui/src/components/ArchiveTab.tsx`, and `ui/src/views/ProjectWorkspace.tsx`.
- Verified with `npm run typecheck` (0 errors), `npm test` (13 test files, 82/82 tests passing across `tests/ui/editor-utils.test.tsx` and `tests/ui/ui.test.tsx`), and `npm run build` (`build:server` + `build:ui`).
