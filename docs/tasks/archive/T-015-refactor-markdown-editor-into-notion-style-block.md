---
id: T-015
title: Refactor Markdown editor into Notion-style block editor
status: done
priority: medium
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - editor
  - markdown
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Replace the current Edit / Split / Preview textarea workflow in `ui/src/components/MarkdownEditor.tsx` with a Notion-style block-based WYSIWYG editor across all three editor surfaces (`ui/src/components/TaskDetailDrawer.tsx`, `ui/src/components/DocsTab.tsx`, and `ui/src/components/ProjectOverviewTab.tsx`), while keeping `.md` files and YAML frontmatter as the single source of truth and preserving full compatibility with existing Markdown files, Git diffs, CLI, and coding-agent workflows.

## Implementation Details

- **Editor engine & bundle splitting:** Adopt TipTap v3 (`@tiptap/core`, `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/markdown`, `@tiptap/extension-list`, `@tiptap/extension-table`, `@tiptap/extension-image`, `@tiptap/extension-drag-handle`, `@tiptap/extension-drag-handle-react`, `@tiptap/suggestion`, `@tiptap/extensions`) styled with Hangar's Tailwind v4 and `light-dark()` tokens. Lazy-load the TipTap `BlockEditorCanvas` via `React.lazy` + `Suspense` inside `ui/src/components/MarkdownEditor.tsx` so initial dashboard/board loads stay lean.
- **Frontmatter isolation:** Keep `splitFrontmatter` and AST-preserving `patchContractDocument` in `ui/src/utils/frontmatter.ts` so the block editor only edits the Markdown body; untouched YAML keys, comments, ordering, and line endings stay intact.
- **Surfaces & save ergonomics:**
  - `ui/src/components/TaskDetailDrawer.tsx`: Render the live Notion block editor directly inside the slide-over drawer for unlocked tasks; `Expand` widens to modal and reveals Title/Milestone/Tags inputs, while `archived_readonly` and `soft_locked` tasks stay read-only with existing banners.
  - `ui/src/components/DocsTab.tsx`: Open docs and ADRs directly in the live Notion block editor.
  - `ui/src/components/ProjectOverviewTab.tsx`: Keep the `Edit project.md` toggle, opening the live Notion block editor alongside project frontmatter inputs.
  - Use explicit Save (`Cmd/Ctrl+S` + Save button) for edits across all surfaces, while preserving `T-012` 1-click surgical auto-save (`toggleMarkdownCheckbox`) when toggling a checkbox on a clean task.
- **Zero diff churn & HTML comments:** Only serialize and mark `isDirty` on actual user edits; opening an existing `.md` file must never rewrite or reformat it. Preserve HTML comments (e.g. `<!-- Filled when task is completed -->`) verbatim as atomic `htmlComment` nodes, hidden in Block view and editable in Raw Markdown / Raw YAML.
- **Notion chrome, blocks & media:**
  - Minimal top bar (`Block` | `Raw Markdown` mode toggle persisted to `hangar.ui.editorViewMode`, `Raw YAML` toggle on frontmatter docs, `Attach`, dirty badge, `Save`), plus a floating selection bubble menu, `/` slash command menu, contextual table controls, and a left-gutter block drag handle (`⋮⋮`) with keyboard-accessible block actions (`Move Up`, `Move Down`, `Duplicate`, `Delete`).
  - Support interactive GFM task lists (`- [ ]` / `- [x]`), pipe tables, fenced code blocks, and custom inline-rendered Mermaid (` ```mermaid `) blocks via `ui/src/components/MermaidDiagram.tsx` where clicking opens an inline source `<textarea>` + live `<MermaidDiagram />` preview beneath it (`Done` / `Esc` collapses).
  - Pasted/dropped/attached images and PDFs upload via `hubApi.uploadAsset` and serialize as standard relative `assets/` Markdown links (`![label](...)` or `[label](...)`); clicking a link in edit mode opens an inline popover (`Open` / `Edit URL` / `Unlink`), while `Cmd/Ctrl+Click` (and normal click in read-only mode) navigates via `onNavigateRelative` or opens assets/external URLs.
- **Safety rails:** Preserve `archived_readonly` / `soft_locked` read-only enforcement, `Cmd/Ctrl+S` save, optimistic-lock `expectedHash` 409 conflict recovery, and external-update banners.

## Acceptance Criteria

- [x] `ui/src/components/MarkdownEditor.tsx` renders a Notion-style block-based editor by default across tasks (`ui/src/components/TaskDetailDrawer.tsx`), docs/ADRs (`ui/src/components/DocsTab.tsx`), and project overview (`ui/src/components/ProjectOverviewTab.tsx`).
- [x] Block authoring supports slash commands (`/`), block drag-and-drop reordering, inline formatting controls, headings, bullet/numbered lists, interactive `- [ ]` / `- [x]` checklists, tables, blockquotes, and fenced code blocks.
- [x] YAML frontmatter is never corrupted or reformatted on body edits, and opening an existing `.md` file without editing produces zero disk writes or diffs.
- [x] Existing Hangar `.md` files (tasks, ADRs, `project.md`, and docs containing Mermaid diagrams, HTML comments, tables, and relative `assets/` links) open, edit, and round-trip to valid GFM Markdown without breaking `hangar` CLI or agent workflows.
- [x] Mermaid (` ```mermaid `) blocks render live inline with click-to-edit source, and pasted/dropped images or PDFs upload to `assets/` via `hubApi.uploadAsset` and serialize to standard relative Markdown links.
- [x] A **Raw Markdown** source toggle (alongside existing **Raw YAML** mode) is available, and read-only (`archived_readonly` / `soft_locked`), conflict, and external-update banners continue working as before.
- [x] `npm run typecheck`, `npm test` (including Markdown round-trip and UI editor tests in `tests/ui/`), and `npm run build` pass.

## Implementation Notes

- **Editor engine & lazy bundle split:** Built on TipTap v3 (`@tiptap/core`, `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/markdown`, `@tiptap/extension-list`, `@tiptap/extension-table`, `@tiptap/extension-image`, `@tiptap/extension-drag-handle`, `@tiptap/extension-drag-handle-react`, `@tiptap/suggestion`, `@tiptap/extensions`) styled with Tailwind v4 and `light-dark()` tokens in `ui/src/styles/app.css`. `ui/src/components/editor/BlockEditorCanvas.tsx` is code-split via `React.lazy` + `Suspense` inside `ui/src/components/MarkdownEditor.tsx`, keeping the main `index` entry chunk at 716.48 kB (207.08 kB gzipped) while isolating the TipTap canvas in a 784.90 kB (245.31 kB gzipped) async chunk.
- **GFM round-trip, HTML comments & zero diff churn:** Added `ui/src/components/editor/markdownExtensions.ts` and `ui/src/components/editor/markdownCodec.ts` with custom `HtmlComment` (atomic, visually hidden in Block view, preserved verbatim on save), `HangarLink` (sanitizes unsafe schemes), `HangarImage` (stores canonical relative `assets/` paths and renders via `ui/src/components/editor/ImageNodeView.tsx`), `HangarCodeBlock` (dynamic backtick fences + inline `ui/src/components/editor/CodeBlockNodeView.tsx` for Mermaid click-to-edit + live preview), and `HangarTaskItem` (preserves `T-012` accessible labels, `ignoreMutation` on checkbox controls, and clean surgical checkbox auto-save). `normalizeSerializedMarkdown` preserves leading frontmatter body newlines, trailing newlines, and CRLF vs LF line endings.
- **Notion-style chrome & surfaces:** Added `ui/src/components/editor/slashCommandExtension.ts`, `ui/src/components/editor/SlashCommandMenu.tsx`, `ui/src/components/editor/SelectionBubbleMenu.tsx`, `ui/src/components/editor/BlockDragHandle.tsx`, `ui/src/components/editor/TableControlsBar.tsx`, and `ui/src/components/editor/LinkPopover.tsx`. Shared asset/link helpers live in `ui/src/utils/markdownAssets.ts` (reused by `ui/src/components/MarkdownView.tsx`). Updated `EditorViewMode` (`'block' | 'raw'`) in `ui/src/types/hub.ts` and `ui/src/utils/preferences.ts`, and refactored `ui/src/components/TaskDetailDrawer.tsx`, `ui/src/components/DocsTab.tsx`, and `ui/src/components/ProjectOverviewTab.tsx`.
- **Verification:**
  - `npm run typecheck`: passed (0 errors across server & UI).
  - `npm test`: passed — 14 test files, 92 tests total (`tests/ui/markdown-roundtrip.test.tsx` + updated `tests/ui/ui.test.tsx` alongside core, server, CLI, and skill suites).
  - `npm run build`: passed (`build:server` + `build:ui`).
