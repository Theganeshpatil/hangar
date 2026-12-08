---
id: T-014
title: Mobile-first navigation ergonomics, touch targets & collapsible doc drawers
status: not_started
priority: low
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - ux
  - mobile
  - a11y
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Improve mobile (`390px`) and tablet (`768px`) ergonomics across Hangar's project views. While horizontal overflow and wrapping bugs are resolved, `Docs` and `Archive` place their file trees above the content viewer on small screens (requiring long scrolling to reach content), and several compact controls sit below recommended touch-target sizes (`>= 36px`–`44px` on touch pointers).

## Implementation Details

1. **Collapsible file/list drawer on mobile (`ui/src/components/DocsTab.tsx`, `ui/src/components/ArchiveTab.tsx`)**
   - Below `lg` (`< 1024px`), render the Docs tree and Archive list inside a collapsible disclosure/drawer toggle (`Files & Decisions` / `Archived Tasks (N)`) showing the active document path in a sticky bar so users can jump straight to content and switch files without scrolling past the full sidebar.
2. **Coarse-pointer touch targets (`ui/src/styles/app.css`, `ui/src/components/TaskCard.tsx`, `ui/src/components/MarkdownEditor.tsx`)**
   - Use `@media (pointer: coarse)` or responsive sizing utilities to expand compact icon buttons (`CopyHandoffButton`, `RefreshCw`, editor toolbar buttons, close buttons) to comfortable touch hit areas (`min-height: 36px` / `min-width: 36px`) without bloating desktop density.
3. **Scrollable tablist edge affordance (`ui/src/styles/app.css`, `ui/src/views/ProjectWorkspace.tsx`)**
   - Add subtle gradient edge fade hints on `.hangar-tabs-scroller` when horizontal tabs overflow on narrow screens, and auto-scroll the selected tab into view (`scrollIntoView({ block: 'nearest', inline: 'nearest' })`).

## Acceptance Criteria

- [ ] On viewports `< 1024px`, `DocsTab` and `ArchiveTab` collapse the sidebar list behind a clean switcher control while keeping the selected document immediately visible.
- [ ] On `@media (pointer: coarse)` / mobile viewports, interactive icon buttons meet `>= 36px` minimum hit targets with no overlapping controls.
- [ ] Tablist overflows show scroll affordance hints and keep the active tab visible without wrapping onto two rows.
- [ ] UI tests in `tests/ui/ui.test.tsx` verify the mobile file-switcher toggle in `DocsTab` and `ArchiveTab`.

## Implementation Notes

<!-- Filled when task is completed -->
