---
id: T-013
title: Structural skeleton loaders, action toast stack & design token scale
status: done
priority: medium
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - design-system
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Elevate visual polish, perceived performance, and feedback consistency across Hangar. Currently initial data fetches render plain text (`Loading registered projects…`, `Loading document…`), mutating actions (task creation, Git refresh, doc saves, status moves) lack unified confirmation toasts, and spacing/radius/typography tokens are scattered across ad-hoc Tailwind classes.

## Implementation Details

1. **Standardized design token scale (`ui/src/styles/app.css`, `ui/src/components/Badges.tsx`)**
   - Define `:root` CSS custom properties with light/dark parity (`light-dark()` and `color-mix(in oklab, ...)`): surface elevation & shadows (`--bg-elevated`, `--shadow-sm`, `--shadow-md`, `--shadow-lg`), radii (`--radius-xs`, `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-full`), focus ring (`--focus-ring-color`, `--focus-ring-width`, `--focus-ring-offset`), semantic borders & badge tokens (`--accent-border`, `--success-border`, `--warning-border`, `--danger-border`, `--info-border`, `--badge-radius`, `--badge-px`, `--badge-py`, `--badge-font-size`), compact spacing/typography ramp (`--space-1`..`--space-6`, `--text-2xs`..`--text-xl`), and skeleton tones (`--skeleton-tone`, `--skeleton-highlight`).
   - Adopt tokens across `ui/src/styles/app.css`, `.hangar-badge` in `ui/src/components/Badges.tsx`, `ui/src/components/ToastStack.tsx`, `ui/src/components/Skeletons.tsx`, and touched views (`ui/src/views/FleetDashboard.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/DocsTab.tsx`).
2. **Non-intrusive toast notification stack (`ui/src/components/ToastStack.tsx`, `ui/src/App.tsx`, mutation/copy sites)**
   - Provide `ToastProvider` + `useToast()` hook (`show`, `success`, `info`, `warning`, `error`, `dismiss`, `clear`).
   - Render a bottom-right `role="region"` (`aria-label="Notifications"`, `aria-live="polite"`) with progressive `popover="manual"` top-layer promotion when `HTMLElement.prototype.showPopover` is supported (graceful fixed-position fallback otherwise), respecting `safe-area-inset-bottom` / `safe-area-inset-right` and `prefers-reduced-motion`.
   - Auto-dismiss `success`/`info` toasts after 4000ms (pausing countdown on hover/focus; max 4 visible), and keep `warning`/`error` toasts persistent until manually dismissed.
   - Emit toasts for task create/move/priority/archive/unarchive, doc/ADR/`project.md`/task saves, Git refresh, progress log entries, project import/init, and copy actions (preserving existing inline `unarchiveNotice` banner and `CopyHandoffButton` icon feedback).
3. **Structural skeleton loaders (`ui/src/components/Skeletons.tsx`, `ui/src/views/FleetDashboard.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/DocsTab.tsx`, secondary doc loaders)**
   - Replace plain-text loading placeholders (`Loading registered projects…`, `Loading project workspace…`, `Loading document…`, `Loading README.md…`, `Loading progress.md…`) with layout-matched `aria-busy="true"` structural skeletons (`FleetKpiSkeleton`, `FleetCardsSkeleton`, `FleetTableSkeleton`, `ProjectWorkspaceSkeleton`, `DocumentViewerSkeleton`) and an external `LoadingAnnouncer` live region.
   - Gate shimmer/pulse animation on `@media (prefers-reduced-motion: no-preference)`, disable under `prefers-reduced-motion: reduce`, and support `forced-colors: active`.

## Acceptance Criteria

- [x] Fleet Dashboard, Workspace, and Docs show structural skeletons during initial loading without layout jump when data arrives.
- [x] Creating a task, saving a doc, refreshing Git, or archiving emits a concise dismissible toast in an accessible live region.
- [x] All toast animations respect `@media (prefers-reduced-motion: reduce)` and mobile `safe-area-inset-bottom`.
- [x] UI tests in `tests/ui/ui.test.tsx` verify skeleton rendering during pending fetches and toast confirmation on save/create actions.

## Implementation Notes

- **Design token scale (`ui/src/styles/app.css`, `ui/src/components/Badges.tsx`)**: Added `:root` custom properties for surface elevation/shadows (`--bg-elevated`, `--shadow-sm`, `--shadow-md`, `--shadow-lg`), radii (`--radius-xs`..`--radius-full`), focus rings (`--focus-ring-*`), semantic borders & badge tokens (`--*-border`, `--badge-*`), compact spacing/typography ramp (`--space-1`..`--space-6`, `--text-2xs`..`--text-xl`), and skeleton tones (`--skeleton-tone`, `--skeleton-highlight`). Updated `Badges.tsx` (`StorageModeBadge`, `PriorityBadge`, `ProjectStatusBadge`, `TaskStatusBadge`, `AdrStatusBadge`, `GitStatusBadges`) to use `.hangar-badge` + `data-tone`.
- **Action toast stack (`ui/src/components/ToastStack.tsx`, `ui/src/App.tsx`, mutation/copy components)**: Added `ToastProvider` + `useToast()` rendering a bottom-right `role="region"` (`aria-label="Notifications"`, `aria-live="polite"`) with progressive `popover="manual"` top-layer promotion, `safe-area-inset-bottom`/`safe-area-inset-right` spacing, 4000ms auto-dismiss for `success`/`info` (paused on hover/focus, max 4 visible), and persistent `warning`/`error` toasts. Wired triggers across `ui/src/App.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/DocsTab.tsx`, `ui/src/components/ProjectOverviewTab.tsx`, `ui/src/components/TaskDetailDrawer.tsx`, `ui/src/components/ProgressTab.tsx`, `ui/src/components/CopyHandoffButton.tsx`, and `ui/src/components/MarkdownEditor.tsx`.
- **Structural skeleton loaders (`ui/src/components/Skeletons.tsx`, `ui/src/views/FleetDashboard.tsx`, `ui/src/views/ProjectWorkspace.tsx`, `ui/src/components/DocsTab.tsx`, `ui/src/components/ProjectOverviewTab.tsx`, `ui/src/components/ProgressTab.tsx`)**: Replaced plain-text loading messages with layout-matched `aria-busy="true"` skeleton views (`FleetKpiSkeleton`, `FleetCardsSkeleton`, `FleetTableSkeleton`, `ProjectWorkspaceSkeleton`, `DocumentViewerSkeleton`) and an external `LoadingAnnouncer` live region, respecting `prefers-reduced-motion` and `forced-colors: active`.
- **Verification**:
  - `npm run typecheck` passed (0 errors across server & UI).
  - `npm test` passed (`13` test files, `73` tests passed, including new skeleton, toast trigger/timer/hover/focus/cap, and CSS token tests in `tests/ui/ui.test.tsx`).
  - `npm run build` passed (`build:server` and `build:ui`).
