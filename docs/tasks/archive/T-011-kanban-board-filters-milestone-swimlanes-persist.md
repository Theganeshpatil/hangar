---
id: T-011
title: Kanban board filters, milestone swimlanes & persisted view preferences
status: done
priority: high
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - kanban
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Bring parity between `TaskTableView` and `KanbanBoard` as projects scale past 10+ tasks and multiple milestones. Currently `KanbanBoard` displays all tasks in flat columns with no filtering, milestone grouping, or persisted layout preferences.

## Implementation Details

1. **Shared task filter toolbar (`ui/src/utils/taskFilters.ts`, `ui/src/components/TaskFilterBar.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/KanbanBoard.tsx`, `ui/src/components/TaskTableView.tsx`)**
   - Lift in-memory `search`, `priority`, `milestone` (including `Unassigned`), and `tag` filter state into `ProjectWorkspace` so switching between `Board` and `Table` preserves active filters (resetting when switching projects).
   - Keep the `status` filter `Table`-only (preserved in `ProjectWorkspace` when returning to `Table`, ignored by `Board`).
   - Show active filtered counts (`Showing X of Y`) and a `Clear` button in the shared compact filter bar.
2. **Milestone swimlanes & cross-lane drag-and-drop (`ui/src/components/KanbanBoard.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/styles/app.css`)**
   - Add a `Group by: None | Milestone` segmented toggle and a `Collapse all` / `Expand all` button (when grouped) to `KanbanBoard`.
   - Render collapsible `<details>` milestone bands sorted naturally (`M1`, `M2`, …) with `Unassigned` last, showing per-milestone `done / total` progress counts; hide 0-match swimlanes when filters are active and show an empty-filter state with `Clear filters`.
   - Extend `ProjectWorkspace`'s `handlePatchTask` to accept `milestone?: string | null` so dropping a card into another swimlane column updates `status` and/or `milestone` (`null` for `Unassigned`) in one atomic `PATCH` while honoring `in_progress` soft-locks.
3. **Persisted UI preferences (`ui/src/utils/preferences.ts`, `ui/src/views/FleetDashboard.tsx`, `ui/src/components/KanbanBoard.tsx`, `ui/src/components/MarkdownEditor.tsx`)**
   - Safely persist `hangar.ui.fleetLayout` (`cards` | `table`), `hangar.ui.boardGroupBy` (`none` | `milestone`, global), and `hangar.ui.editorViewMode` (`edit` | `split` | `preview`) in `localStorage` with runtime validation and `try/catch` fallback.
   - Save `MarkdownEditor` view mode only on explicit toolbar button clicks, apply it to editable editors (falling back to caller `defaultViewMode` when unset), keep `readOnly` files in `preview`, and keep Raw YAML's `preview -> edit` switch local-only.

## Acceptance Criteria

- [x] `KanbanBoard` supports filtering by search text, priority, milestone (including `Unassigned`), and tag without losing filters when switching between `Board` and `Table` (resetting on project switch), while `status` filtering remains `Table`-only.
- [x] `Group by: None | Milestone` renders collapsible milestone bands with accurate `done / total` counts, `Expand all` / `Collapse all`, hides 0-match lanes when filtered, and supports cross-swimlane drag-and-drop updating `status` and `milestone` (`null` for `Unassigned`) while respecting `in_progress` soft-locks.
- [x] Fleet layout (`cards`/`table`), Board grouping (`none`/`milestone`), and `MarkdownEditor` preferred view mode (`edit`/`split`/`preview`) persist safely across reloads via `localStorage` with graceful fallback when storage is restricted.
- [x] UI tests in `tests/ui/ui.test.tsx` cover board/table shared filtering, milestone swimlane grouping + cross-lane drag-and-drop, and persisted preferences (`FleetDashboard`, `KanbanBoard`, `MarkdownEditor`).

## Implementation Notes

- **Shared task filters & filter bar (`ui/src/utils/taskFilters.ts`, `ui/src/components/TaskFilterBar.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/TaskTableView.tsx`)**:
  - Extracted `filterTasks`, `extractTaskFilterOptions`, `hasActiveTaskFilters`, and `groupTasksByMilestone` into `ui/src/utils/taskFilters.ts` (natural numeric milestone ordering with `Unassigned` last).
  - Lifted ephemeral `search`, `priority`, `milestone` (including `UNASSIGNED_MILESTONE`), and `tag` state plus Table-only `statusFilter` into `ProjectWorkspace.tsx`, resetting them when `project.entry.id` changes.
  - Replaced duplicated Table filter markup with shared `TaskFilterBar.tsx` displaying `Showing X of Y` and `Clear` when filters are active.
- **Milestone swimlanes & cross-lane drag-and-drop (`ui/src/components/KanbanBoard.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/styles/app.css`)**:
  - Added `Group by: None | Milestone` segmented control and `Collapse all` / `Expand all` toggle (`aria-expanded`) on `KanbanBoard.tsx`.
  - Rendered collapsible native `<details>` swimlanes (`hangar-swimlane`) with `done / total` and task count pills, hidden 0-match bands during active filtering, and an empty-filter fallback with `Clear filters`.
  - Extended `handlePatchTask` in `ProjectWorkspace.tsx` to support `milestone?: string | null` so cross-lane drops update `status` and `milestone` (or `null` for `Unassigned`) in one atomic `PATCH` while honoring `in_progress` soft-locks.
- **Safe persisted UI preferences (`ui/src/utils/preferences.ts`, `ui/src/views/FleetDashboard.tsx`, `ui/src/components/KanbanBoard.tsx`, `ui/src/components/MarkdownEditor.tsx`)**:
  - Added `try/catch`-guarded `localStorage` helpers with runtime validation for `hangar.ui.fleetLayout`, `hangar.ui.boardGroupBy`, and `hangar.ui.editorViewMode`.
  - Updated `FleetDashboard.tsx`, `KanbanBoard.tsx`, and `MarkdownEditor.tsx` (saving editor mode on explicit toolbar clicks, falling back to `defaultViewMode` when unset, keeping `readOnly` files in `preview`, and keeping Raw YAML's `preview -> edit` fallback local-only).
- **Verification**:
  - `npm run typecheck`: passed (`tsc --noEmit && tsc -p tsconfig.ui.json --noEmit`).
  - `npm test`: 13 test files, 79 tests passed (`tests/ui/ui.test.tsx` includes 3 new tests covering shared Board/Table filters, Milestone swimlanes + cross-lane DnD, and `localStorage` persistence + `SecurityError` fallback).
  - `npm run build`: passed (`dist/` server and `dist/ui/` Vite production bundle).
