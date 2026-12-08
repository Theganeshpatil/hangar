---
id: T-016
title: Fix Notion block editor popovers, Mermaid source leak, and interactive checklist sync
status: done
priority: high
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - editor
  - bug
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Real-browser desktop E2E testing after `T-012` and `T-015` surfaced three functional/visual regressions inside the TipTap v3 Notion-style block editor when used in slide-over drawers and Docs/Overview editors.

## Implementation Details

- **Slash menu & Link popover positioning in slide-over drawer**: `dialog.hangar-dialog[data-variant="drawer"][open]` in `ui/src/styles/app.css` sets `transform: translateX(0)`, which establishes a containing block for `position: fixed` descendants and causes `SlashCommandMenu` (`ui/src/components/editor/SlashCommandMenu.tsx`) and `LinkPopover` (`ui/src/components/editor/LinkPopover.tsx`) to offset by the drawer's `left` coordinate (rendering off-screen at `x > 1440px`) or overflow past the dialog bottom in expanded mode. Render these floating overlays in the top layer via `popover="manual"` (with fallback containing-block coordinate conversion) and flip upward when near the bottom edge of the viewport/dialog.
- **Escape key isolation**: Stop `Escape` propagation in `SlashCommandMenu` and `LinkPopover` (and ensure `ModalDialog` in `ui/src/components/ModalDialog.tsx` ignores `Escape` already consumed by an editor overlay) so dismissing a menu/popover never triggers `TaskDetailDrawer`'s unsaved-changes close guard.
- **Mermaid raw source text leak**: In `ui/src/components/editor/CodeBlockNodeView.tsx`, when `isMermaid` is true, TipTap's `ReactNodeViewRenderer` mounts `<div data-node-view-content-react="">` with raw Mermaid code visibly above the rendered diagram card. Mount `<NodeViewContent className="hidden" />` (or hide `[data-block-type="mermaid"] [data-node-view-content-react]` in CSS) while preserving Edit-mode textarea updates.
- **Interactive checklist clean auto-save sync**: `TASK_LIST_LINE_RE` in `ui/src/utils/markdownChecklists.ts` requires `\S.*`, skipping empty task items (`- [ ]` / `- [ ] `) created by the default task template, while `getTaskItemIndex` in `ui/src/components/editor/markdownExtensions.ts` counts every ProseMirror `taskItem`. Align `TASK_LIST_LINE_RE` with GFM/TipTap so empty checklist items are indexed identically, and ensure `handleCleanCheckboxToggle` (`ui/src/components/MarkdownEditor.tsx`) only intercepts (`return true`) when `toggleMarkdownCheckbox` actually changes the markdown (falling back to ProseMirror attribute update + dirty state otherwise so DOM and document never diverge).

## Acceptance Criteria

- [x] Typing `/` inside the `680px` slide-over `TaskDetailDrawer` renders the Slash Command Menu cleanly inside the viewport in both Light and Dark themes, flipping upward when triggered near the bottom edge.
- [x] Clicking a link inside the slide-over `TaskDetailDrawer` renders `LinkPopover` anchored to the link inside the viewport.
- [x] Pressing `Escape` while `SlashCommandMenu` or `LinkPopover` is open closes only the overlay without opening the dirty-close confirmation guard.
- [x] Mermaid code blocks in Tasks, Overview, and Docs render only the diagram card (no raw Mermaid text leaked above it) while `Edit` mode still updates the live preview.
- [x] Clicking any checklist checkbox in a clean task (including tasks containing empty `- [ ]` placeholder items) persists the toggle to disk and survives page reload.
- [x] Unit/UI tests cover empty-checkbox index alignment, Escape isolation, Mermaid hidden content DOM, and overlay positioning.

## Implementation Notes

- **Top-layer popover positioning & upward flip**: Added `ui/src/components/editor/overlayPosition.ts` (`supportsManualPopover`, `getFixedContainingBlockOffset`, `getOverlayBoundaryRect`, `computeFloatingOverlayPosition`, `useFloatingOverlayPosition`) and `.hangar-editor-popover` styles in `ui/src/styles/app.css`. Updated `ui/src/components/editor/SlashCommandMenu.tsx`, `ui/src/components/editor/LinkPopover.tsx`, and `ui/src/components/editor/BlockEditorCanvas.tsx` to promote overlays into the browser top layer via `popover="manual"` (with ancestor containing-block offset fallback when Popover API is absent), clamp horizontally inside the drawer/viewport, and flip upward (`data-placement="top"`) near the bottom edge.
- **Escape key & pointer isolation**: Updated `SlashCommandMenu` (`onKeyDown` handles `Escape` before empty-items check), `LinkPopover` (capture-phase `keydown` listener calling `preventDefault()` + `stopPropagation()`), `CodeBlockNodeView` (target-phase native `keydown` listener on the Mermaid textarea), and `ui/src/components/ModalDialog.tsx` (`handleKeyDown` skips `defaultPrevented` events; `outside()` ignores pointer clicks inside descendant `[popover]` overlays).
- **Mermaid hidden content DOM**: Mounted `<NodeViewContent className="hidden" aria-hidden="true" />` inside the Mermaid branch of `ui/src/components/editor/CodeBlockNodeView.tsx` and added CSS defense-in-depth rules in `ui/src/styles/app.css` so TipTap's `[data-node-view-content-react]` slot never leaks raw Mermaid syntax above the rendered diagram card while Edit mode continues updating live preview.
- **Interactive checklist clean auto-save sync**: Updated `TASK_LIST_LINE_RE` in `ui/src/utils/markdownChecklists.ts` to match empty `- [ ] ` items identically to TipTap/GFM `taskItem` indexing, and updated `handleCleanCheckboxToggle` in `ui/src/components/MarkdownEditor.tsx` to verify `toggleMarkdownCheckbox(...).changed` before intercepting, falling back to ProseMirror attribute updates + dirty state otherwise.
- **Tests & Build**: Updated/added unit and UI tests in `tests/ui/editor-utils.test.tsx`, `tests/ui/markdown-roundtrip.test.tsx` (also pointing its archived `T-015` fixture path to `docs/tasks/archive/`), and `tests/ui/ui.test.tsx`. Verified `npm run typecheck` (exit 0), `npm test` (14/14 files, 99/99 tests passed), and `npm run build` (exit 0).
- **Real-browser verification (`1440×900`)**: Verified against a temporary isolated sandbox Hub instance (`http://127.0.0.1:4749`):
  - `SlashCommandMenu` in `680px` slide-over drawer (`760..1440`) opened via `:popover-open` in Light (`left=814, top=434, right=1070, bottom=690, data-placement="bottom"`) and Dark themes, flipped upward near the bottom (`top=561, bottom=817, data-placement="top"`), and dismissed on `Escape` while dirty without opening `[data-confirm-discard]`.
  - `LinkPopover` anchored inside the drawer (`left=844, top=426, right=1164, bottom=508`, `:popover-open`) and dismissed on `Escape` without opening `[data-confirm-discard]`.
  - Mermaid cards in Tasks, Overview, and Docs hid `[data-node-view-content-react]` (`isVisible=false`, `boundingBox=null`), while Edit mode live-updated the SVG and collapsed on `Escape`.
  - Clean checklist toggles on an empty `- [ ] ` placeholder item and named item auto-saved (`PUT` 200 OK) without dirtying the drawer and persisted across page reload.
