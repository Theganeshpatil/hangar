---
id: T-017
title: Refine block editor keyboard handling, sticky table controls, and GFM serialization
status: not_started
priority: medium
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - editor
  - ux
  - keyboard
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Real-browser desktop E2E testing found keyboard authoring friction, table toolbar scrolling issues, and minor GFM round-trip serialization quirks in the new Notion-style editor and workspace shortcuts.

## Implementation Details

- **Slash menu `Enter` cursor placement**: In `ui/src/components/editor/SlashCommandMenu.tsx` and `ui/src/components/editor/slashCommandExtension.ts`, ensure selecting block commands (`/h2`, `/bullet`, `/check`, `/quote`, etc.) via `Enter` consumes the keystroke cleanly and keeps focus inside the newly created block rather than creating a trailing `<p>`.
- **List & checklist `Enter` continuation**: Verify TipTap v3 `StarterKit` / `HangarTaskItem` (`ui/src/components/editor/markdownExtensions.ts`) keymap ordering so pressing `Enter` at the end of a non-empty Bullet List or Checklist item creates a new sibling list/checklist item instead of exiting to a plain paragraph.
- **macOS `Cmd+S` save & `c` shortcut key leak**: Investigate and fix `Meta+s` not triggering save inside TipTap on macOS (`ui/src/components/editor/BlockEditorCanvas.tsx`, `ui/src/components/TaskDetailDrawer.tsx`, `ui/src/utils/keyboard.ts`) so both `Cmd+S` and `Ctrl+S` save reliably. Fix pressing `c` in `ui/src/views/ProjectWorkspace.tsx` / `ui/src/components/ModalDialog.tsx` leaking `"c"` into the auto-focused Title input of `NewTaskModal` (e.g., defer autofocus to `requestAnimationFrame` after `keydown` completes).
- **Sticky `TableControlsBar` & unambiguous labels**: In `ui/src/components/editor/TableControlsBar.tsx` and `ui/src/components/editor/BlockEditorCanvas.tsx`, make the table toolbar sticky (`sticky top-0 z-20`) within the scrollable editor viewport (or anchored near the active table) so it stays accessible for tables lower in long documents, and give buttons explicit accessible labels (`Add row`, `Remove row`, `Add column`, `Remove column`, `Delete table`).
- **GFM serialization cleanup**: In `ui/src/components/editor/markdownCodec.ts` / `ui/src/components/editor/markdownExtensions.ts`, prevent `&` in headings/text from serializing as `&amp;` and avoid emitting `&nbsp;` lines for empty paragraphs in `Raw Markdown` view.

## Acceptance Criteria

- [ ] Filtering and pressing `Enter` on `/h2`, `/bullet`, and `/check` places the caret inside the newly inserted block so immediate typing populates that block.
- [ ] Pressing `Enter` inside a non-empty bullet or checklist item creates a second list/checklist item; pressing `Enter` on an empty item exits the list.
- [ ] Both `Cmd+S` (`Meta+s`) and `Ctrl+S` save dirty tasks/docs from inside the Block editor without triggering the browser Save Page dialog.
- [ ] Pressing `c` on the workspace opens `NewTaskModal` with an empty focused Title input (no leaked `"c"`).
- [ ] `TableControlsBar` remains visible when editing a table scrolled below the fold, and `- Row` / `- Col` buttons have distinct accessible names (`Remove row` / `Remove column`).
- [ ] Switching `Block` -> `Raw Markdown` preserves literal `&` in headings and emits clean blank lines instead of `&nbsp;`.

## Implementation Notes

<!-- Filled when task is completed -->
