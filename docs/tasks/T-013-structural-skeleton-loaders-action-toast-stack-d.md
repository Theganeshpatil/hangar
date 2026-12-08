---
id: T-013
title: Structural skeleton loaders, action toast stack & design token scale
status: not_started
priority: medium
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - design-system
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Elevate visual polish, perceived performance, and feedback consistency across Hangar. Currently initial data fetches render plain text (`Loading registered projects…`, `Loading document…`), mutating actions (task creation, Git refresh, doc saves, status moves) lack unified confirmation toasts, and spacing/radius/typography tokens are scattered across ad-hoc Tailwind classes.

## Implementation Details

1. **Structural skeleton loaders (`ui/src/views/FleetDashboard.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/DocsTab.tsx`)**
   - Replace plain text loading placeholders with layout-matched structural skeletons (`animate-pulse`, respecting `prefers-reduced-motion`) for Fleet KPI cards, Project cards, Kanban columns, and document viewers to prevent cumulative layout shift (CLS).
2. **Non-intrusive toast notification stack (`ui/src/components/ToastStack.tsx`, `ui/src/App.tsx`)**
   - Add a lightweight accessible toast region (`role="status"` / `aria-live="polite"`) in the bottom-right corner (respecting `safe-area-inset`) confirming task creation, status changes, saves, Git refresh results, and copy actions with auto-dismiss and manual close.
3. **Standardized design tokens (`ui/src/styles/app.css`)**
   - Consolidate surface elevation, border radii (`--radius-sm`, `--radius-md`, `--radius-lg`), focus ring, and badge semantics into CSS custom properties with consistent light/dark contrast.

## Acceptance Criteria

- [ ] Fleet Dashboard, Workspace, and Docs show structural skeletons during initial loading without layout jump when data arrives.
- [ ] Creating a task, saving a doc, refreshing Git, or archiving emits a concise dismissible toast in an accessible live region.
- [ ] All toast animations respect `@media (prefers-reduced-motion: reduce)` and mobile `safe-area-inset-bottom`.
- [ ] UI tests in `tests/ui/ui.test.tsx` verify skeleton rendering during pending fetches and toast confirmation on save/create actions.

## Implementation Notes

<!-- Filled when task is completed -->
