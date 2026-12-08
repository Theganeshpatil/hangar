---
id: T-018
title: Polish slide-over drawer transitions, handoff tooltip, swimlane a11y, and Quick Log state
status: not_started
priority: low
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - a11y
  - polish
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Desktop E2E QA identified several low-severity UI polish and accessibility refinements across the slide-over task inspector, Kanban milestone swimlanes, and Progress Log tab.

## Implementation Details

- **Slide-over expand button label**: In `ui/src/components/TaskDetailDrawer.tsx`, change the non-expanded header button label from `Edit` to `Expand` (matching `aria-label="Expand to full-width editor"` and its `Collapse` counterpart, since the slide-over inspector is already editable).
- **Drawer close transition blank frame**: In `ui/src/components/TaskDetailDrawer.tsx`, retain the last rendered `task` snapshot while `ModalDialog` finishes its `200ms` exit transition instead of immediately flashing an empty `"Task Details"` panel when `task` becomes `null`.
- **Handoff `"Copied"` tooltip overlap**: In `ui/src/components/CopyHandoffButton.tsx` (and `ui/src/styles/app.css`), prevent `.hangar-copy-tip` from overlapping the `Medium` priority badge in `TaskDetailDrawer` (e.g., omit the floating visual tooltip on `variant="labeled"` since the button text already changes to `Copied Handoff` + fires a toast, while keeping an `sr-only` status announcement).
- **Milestone swimlane accessibility**: In `ui/src/components/KanbanBoard.tsx`, place `aria-expanded` on the interactive swimlane header `<button>` instead of the outer wrapper `<div>`, and make column `<section>`/`region` accessible names consistently include the milestone prefix for both empty and non-empty swimlane columns.
- **Progress Log Quick Log button state**: In `ui/src/components/ProgressTab.tsx`, disable the `Log Entry` submit button when the entry text input is empty or whitespace-only.

## Acceptance Criteria

- [ ] Opening a task in the slide-over drawer shows `Expand` (not `Edit`) in the header, and closing the drawer slides out cleanly without flashing a blank `"Task Details"` frame.
- [ ] Clicking `Copy Agent Handoff` in `TaskDetailDrawer` shows `Copied Handoff` + toast without overlapping any metadata badge.
- [ ] Swimlane header `<button>` carries `aria-expanded`, and every swimlane column region includes its milestone name regardless of task count.
- [ ] In `ProgressTab`, the `Log Entry` button is disabled until non-whitespace text is entered.

## Implementation Notes

<!-- Filled when task is completed -->
