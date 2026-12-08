---
id: T-011
title: Kanban board filters, milestone swimlanes & persisted view preferences
status: not_started
priority: high
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - kanban
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Bring parity between `TaskTableView` and `KanbanBoard` as projects scale past 10+ tasks and multiple milestones. Currently `KanbanBoard` displays all tasks in flat columns with no filtering, milestone grouping, or persisted layout preferences.

## Implementation Details

1. **Shared task filter toolbar (`ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/KanbanBoard.tsx`, `ui/src/components/TaskTableView.tsx`)**
   - Extract a shared filter state & compact filter bar (search query, priority, milestone, tag, and `Clear` button) usable across both `Board` and `Table` views so switching between Board and Table preserves active filters.
2. **Milestone swimlanes / grouping toggle (`ui/src/components/KanbanBoard.tsx`)**
   - Add a `Group by: None | Milestone` toggle on `KanbanBoard` with collapsible milestone sections (`M1`, `M2`, `M3`, `M4`, `Unassigned`) showing per-milestone progress counts.
3. **Persisted UI preferences (`ui/src/views/FleetDashboard.tsx`, `ui/src/components/KanbanBoard.tsx`)**
   - Persist `FleetDashboard` layout (`cards` vs `table`), `KanbanBoard` grouping mode, and `MarkdownEditor` preferred view mode (`edit` / `split` / `preview`) in `localStorage` safely (with `try/catch` fallback).

## Acceptance Criteria

- [ ] `KanbanBoard` supports filtering by search text, priority, milestone, and tag without losing filters when switching to `Table`.
- [ ] Optional Milestone swimlane grouping renders collapsible milestone bands above/across status columns with accurate counts.
- [ ] Fleet layout (`cards`/`table`) and Board grouping preferences persist across page reloads via `localStorage`.
- [ ] UI tests in `tests/ui/ui.test.tsx` cover board filtering, milestone swimlane grouping, and persisted layout mode.

## Implementation Notes

<!-- Filled when task is completed -->
