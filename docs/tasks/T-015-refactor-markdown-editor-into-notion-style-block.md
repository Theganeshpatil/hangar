---
id: T-015
title: Refactor Markdown editor into Notion-style block editor
status: not_started
priority: medium
milestone: "M4: UI/UX Upgrade"
tags:
  - ui
  - editor
  - markdown
created: 2026-12-08
updated: 2026-12-08
---

## Goal & Context

Replace the current Edit / Split / Preview textarea workflow in `ui/src/components/MarkdownEditor.tsx` with a Notion-style block-based WYSIWYG editor across all three editor surfaces (`ui/src/components/TaskDetailDrawer.tsx`, `ui/src/components/DocsTab.tsx`, and `ui/src/components/ProjectOverviewTab.tsx`), while keeping `.md` files and YAML frontmatter as the single source of truth and preserving full compatibility with existing Markdown files, Git diffs, CLI, and coding-agent workflows.

## Implementation Details

- **Frontmatter isolation:** Keep `splitFrontmatter` and AST-preserving `patchContractDocument` in `ui/src/utils/frontmatter.ts` so the block editor only edits the Markdown body; untouched YAML keys, comments, ordering, and line endings stay intact.
- **Editor architecture & Markdown round-trip:** Adopt a ProseMirror-based block editor (e.g., TipTap or BlockNote) with GFM Markdown parsing/serialization so standard `.md` files remain the only on-disk representation (no sidecar JSON/DB).
- **Zero diff churn:** Only serialize and mark `isDirty` on actual user edits; opening or reading an existing `.md` file must never rewrite or reformat it.
- **Hangar-specific blocks & media:** Support interactive GFM task lists (`- [ ]` / `- [x]`), tables, fenced code blocks, custom inline-rendered Mermaid blocks (` ```mermaid `) via `ui/src/components/MermaidDiagram.tsx`, pasted/dropped image & PDF uploads via `hubApi.uploadAsset` serialized as relative `assets/` Markdown links, relative doc link navigation (`onNavigateRelative`), and safe handling of HTML comments (e.g. `<!-- Filled when task is completed -->`).
- **Raw escape hatches & safety rails:** Provide a **Raw Markdown** toggle alongside the existing **Raw YAML** mode, and preserve read-only (`archived_readonly` / `soft_locked`), `Cmd/Ctrl+S` save, optimistic-lock `expectedHash` conflict recovery, and external-update banners.
- **Coordination:** Align checklist and drawer ergonomics with `T-012`.

## Acceptance Criteria

- [ ] `ui/src/components/MarkdownEditor.tsx` renders a Notion-style block-based editor by default across tasks (`ui/src/components/TaskDetailDrawer.tsx`), docs/ADRs (`ui/src/components/DocsTab.tsx`), and project overview (`ui/src/components/ProjectOverviewTab.tsx`).
- [ ] Block authoring supports slash commands (`/`), block drag-and-drop reordering, inline formatting controls, headings, bullet/numbered lists, interactive `- [ ]` / `- [x]` checklists, tables, blockquotes, and fenced code blocks.
- [ ] YAML frontmatter is never corrupted or reformatted on body edits, and opening an existing `.md` file without editing produces zero disk writes or diffs.
- [ ] Existing Hangar `.md` files (tasks, ADRs, `project.md`, and docs containing Mermaid diagrams, HTML comments, tables, and relative `assets/` links) open, edit, and round-trip to valid GFM Markdown without breaking `hangar` CLI or agent workflows.
- [ ] Mermaid (` ```mermaid `) blocks render live inline with click-to-edit source, and pasted/dropped images or PDFs upload to `assets/` via `hubApi.uploadAsset` and serialize to standard relative Markdown links.
- [ ] A **Raw Markdown** source toggle (alongside existing **Raw YAML** mode) is available, and read-only (`archived_readonly` / `soft_locked`), conflict, and external-update banners continue working as before.
- [ ] `npm run typecheck`, `npm test` (including Markdown round-trip and UI editor tests in `tests/ui/`), and `npm run build` pass.

## Implementation Notes

<!-- Filled when task is completed -->
