---
id: T-012
title: Interactive preview checklists & slide-over task inspector
status: not_started
priority: medium
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - editor
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Make reviewing and updating task specs effortless without always switching into split raw-Markdown editing. Currently `- [ ]` acceptance criteria checkboxes in `MarkdownView` are read-only HTML inputs, and `TaskDetailDrawer` opens as a centered modal dialog despite its drawer name.

## Implementation Details

1. **Interactive Acceptance Criteria checkboxes (`ui/src/components/MarkdownView.tsx`, `ui/src/components/TaskDetailDrawer.tsx`)**
   - Add an optional `onToggleCheckbox?: (checkboxIndex: number, nextChecked: boolean) => void` callback on `MarkdownView` (enabled for editable tasks when not soft-locked).
   - Map each rendered GFM task-list checkbox in order to its corresponding `- [ ]` / `- [x]` line outside fenced code blocks, updating `bodyDraft` (or patching via `hubApi.putDoc` with `expectedHash` optimism) cleanly.
2. **Slide-over Task Inspector layout option (`ui/src/styles/app.css`, `ui/src/components/ModalDialog.tsx`, `ui/src/components/TaskDetailDrawer.tsx`)**
   - Support a `variant="drawer"` / right-edge slide-over presentation on wide viewports (`>= 1024px`) for `TaskDetailDrawer` preview mode, with a one-click expand toggle to full-width split editor when writing longer specs.
3. **Clickable task dependency pills (`ui/src/components/TaskCard.tsx`, `ui/src/components/TaskDetailDrawer.tsx`)**
   - Make `depends_on` badges (`T-001`, etc.) clickable links that jump directly to the referenced active or archived task.

## Acceptance Criteria

- [ ] Clicking an acceptance criteria checkbox in an unlocked task's Preview mode toggles `- [ ]` <-> `- [x]` accurately without altering fenced code blocks or YAML frontmatter.
- [ ] Soft-locked (`in_progress` locked) and archived tasks keep preview checkboxes disabled (`disabled` attribute).
- [ ] Clicking a `depends_on` pill opens the target task spec (or jumps to `Archive` if archived).
- [ ] Unit tests in `tests/ui/editor-utils.test.tsx` and `tests/ui/ui.test.tsx` verify checkbox toggling and dependency navigation.

## Implementation Notes

<!-- Filled when task is completed -->
