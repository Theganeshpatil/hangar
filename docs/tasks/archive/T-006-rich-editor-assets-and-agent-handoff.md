---
id: T-006
title: Rich Markdown editor, asset paste, and 1-click agent handoff
status: done
priority: medium
milestone: "M2: Hub & Web UI"
tags: [ui, editor, assets]
depends_on: [T-005]
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Make writing rich task specs, viewing architecture/ADR docs, attaching screenshots, and handing tasks off to AI coding agents seamless directly inside Hangar's UI.

## Implementation Details

- Build a split Markdown Editor / Preview (enhanced `<textarea>` + formatting toolbar with Edit / Split / Preview modes and `Cmd/Ctrl+S` save) for `project.md`, task specs (`tasks/T-NNN-*.md`), ADRs (`decisions/ADR-NNN-*.md`, surfaced inside the **Docs** tab alongside General Docs), and general project docs, with sanitized URL/HTML preview and lazy-loaded Mermaid diagram rendering.
- Use a **Markdown body editor by default with preserved YAML frontmatter**, paired with structured metadata controls and an optional **Raw YAML** toggle for contract files (`tasks`, `project.md`, `decisions`).
- Include **+ New Doc** and **+ New ADR** creation flows in the **Docs** tab (`PUT /api/projects/:id/docs/*` with `expectedHash: null`).
- Implement **soft-lock UX on `in_progress` tasks** (using `getTaskEditState()`): display a prominent read-only banner (*"In progress — send mid-task changes in chat, or unlock to edit"*) with an explicit **Unlock** override button before allowing edits.
- Pass `expectedHash` on every save and handle HTTP `409 Conflict` gracefully—prompting the user to reload the latest disk version (with a "Copy My Draft" action) instead of silently overwriting an agent's edits.
- Support clipboard image paste, drag-and-drop, and file-picker upload in the editor:
  - POST binary image to `/api/projects/:id/assets` (with MIME-extension fallback for extensionless clipboard blobs, stored in `<docsPath>/assets/`).
  - Insert the context-accurate relative Markdown link (`../assets/...` for tasks/ADRs/nested docs, `assets/...` for `project.md`/root docs) and render images cleanly in preview via `/api/projects/:id/assets/:file`.
- Add **1-Click Agent Handoff** button on every task card, table row, and detail view:
  - `in-repo` mode copies: `Read docs/tasks/T-NNN-slug.md, implement it, verify acceptance criteria, fill Implementation Notes, and run hangar done T-NNN.`
  - `shadow-symlink` mode uses `.hangar/tasks/T-NNN-slug.md`.
  - `shadow` mode uses the canonical `~/.hangar/shadow/.../tasks/T-NNN-slug.md` absolute path.

## Acceptance Criteria

- [x] Pasting or dropping an image into a task, ADR, `project.md`, or general doc editor saves the file to `<docsPath>/assets/`, inserts the context-accurate relative link (`../assets/...` or `assets/...`), and renders the preview immediately.
- [x] `in_progress` tasks default to a soft-locked read-only view (*"In progress — send mid-task changes in chat, or unlock to edit"*) with an explicit Unlock override, and stale saves receiving HTTP `409` prompt to reload (with a Copy My Draft option) rather than overwriting disk changes.
- [x] Saving edits preserves YAML frontmatter cleanly (body-first + structured controls + optional Raw YAML toggle) and updates disk atomically across tasks, ADRs, `project.md`, and Docs tab files, with `+ New Doc` / `+ New ADR` creation working via `expectedHash: null`.
- [x] Markdown preview sanitizes unsafe URLs/HTML and renders fenced `mermaid` diagrams safely.
- [x] 1-Click Agent Handoff on task cards, table rows, and detail views copies the exact mode-appropriate file path (`docs/...`, `.hangar/...`, or canonical `~/.hangar/shadow/...`) and closeout instructions to the clipboard.

## Implementation Notes

- **Dependencies & Server Asset Fallback:** Added `mermaid`, `dompurify`, and `@types/dompurify` (`package.json`). Updated `POST /api/projects/:id/assets` in `src/server/hub.ts` with `EXT_BY_ALLOWED_MIME` fallback so extensionless clipboard blobs succeed cleanly.
- **UI Client & Utilities:**
  - `ui/src/types/hub.ts` & `ui/src/api/client.ts`: added `hubApi.putDoc()`, `hubApi.uploadAsset()` (`FormData`), and `depends_on` patch typing.
  - `ui/src/utils/frontmatter.ts`: AST-preserving YAML frontmatter patching (`patchContractDocument`), `splitFrontmatter()`, `allocateNextAdrId()`, `buildNewAdrDocument()`, and `getTaskEditState()`.
  - `ui/src/utils/handoff.ts`: `resolveTaskHandoffPath()`, `buildAgentHandoffPrompt()`, and `copyTextToClipboard()` with focus-restoring fallback.
  - `ui/src/utils/sanitize.ts`: `sanitizeMarkdownUrl()` and DOMPurify-backed `sanitizeMermaidSvg()`.
- **Editor, Preview & Handoff Components:**
  - `ui/src/components/MarkdownView.tsx` & `ui/src/components/MermaidDiagram.tsx`: sanitized Markdown URL transforms, `./assets/`..`../../assets/` rewriting, and lazy-loaded Mermaid diagram rendering.
  - `ui/src/components/MarkdownEditor.tsx`: accessible toolbar (`role="toolbar"`, `focusgroup` + roving-tabindex fallback), Edit/Split/Preview modes, clipboard image paste & drag-drop upload, `Raw YAML` toggle, `Cmd/Ctrl+S` save, `409 Conflict` reload/copy-draft recovery, and non-destructive external SSE update alerts.
  - `ui/src/components/CopyHandoffButton.tsx`: 1-Click Agent Handoff button with adjacent `role="status"` announcement.
- **Workspace Integrations:**
  - `ui/src/components/TaskDetailDrawer.tsx`, `TaskCard.tsx`, `KanbanBoard.tsx`, `TaskTableView.tsx`: soft-lock UX (*"In progress — send mid-task changes in chat, or unlock to edit"*), structured metadata + body-first split editor, and 1-Click Agent Handoff buttons.
  - `ui/src/components/ProjectOverviewTab.tsx`: inline `project.md` split editor with structured frontmatter controls.
  - `ui/src/components/DocsTab.tsx`, `NewDocModal.tsx`, `Badges.tsx`, `ProjectWorkspace.tsx`, `App.tsx`: ADRs sidebar section alongside General Docs, `+ New ADR` / `+ New Doc` creation, and `AdrStatusBadge`.
- **Verification:**
  - `npm run typecheck`: passed (`tsc --noEmit && tsc -p tsconfig.ui.json --noEmit`).
  - `npm test`: passed (12/12 files, 62/62 tests including new `tests/ui/editor-utils.test.tsx`, expanded `tests/ui/ui.test.tsx`, and `tests/server/hub.test.ts`).
  - `npm run build`: passed (`tsc -p tsconfig.build.json` + `vite build`).
