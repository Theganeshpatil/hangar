# Progress Log

- **2026-12-08** — (`T-016`) Fix Notion block editor top-layer popovers, Escape isolation, Mermaid hidden content DOM, and empty checklist auto-save sync
- **2026-12-08** — (`T-015`) Refactored MarkdownEditor into a lazy-loaded TipTap v3 Notion-style block editor across TaskDetailDrawer, DocsTab, and ProjectOverviewTab with GFM round-trip, slash menu, bubble toolbar, drag handle, inline Mermaid editing, relative assets, HTML comment preservation, and Raw Markdown/YAML toggles
- **2026-12-08** — (`T-012`) Added editor-agnostic interactive preview checklists with clean auto-save, right-edge slide-over task inspector shell decoupled from MarkdownEditor, and clickable depends_on task pills with dirty guard.
- **2026-12-08** — (`T-011`) Added shared Board/Table task filters, collapsible Milestone swimlanes with cross-lane drag-and-drop PATCH support, and safe localStorage persistence for Fleet layout, Board grouping, and MarkdownEditor view mode.
- **2026-12-08** — (`T-010`) Added workspace keyboard shortcuts (c, 1-6, ?, Cmd/Ctrl+S in metadata inputs), KeyboardShortcutsModal with AppHeader trigger, and non-shifting dirty-close/exit guards for TaskDetailDrawer, ProjectOverviewTab, and DocsTab; verified via typecheck, 76/76 tests, and production build.
- **2026-12-08** — (`T-013`) Added semantic design token scale, accessible ToastProvider/useToast notification stack, and layout-matched structural skeletons; verified typecheck, 73 tests, and build
- **2026-12-08** — (`T-007`) Shipped Cmd+K cross-repo search (/api/search), split-pane Archive viewer with status-selectable Un-archive modal, and date-grouped Progress Log timeline with Quick Log & raw view (66/66 tests passing)
- **2026-12-08** — (`T-006`) Shipped split Markdown editor/preview with Mermaid & URL sanitization, clipboard/drag-drop image paste, soft-lock & 409 Conflict reload UX, ADR/doc editing & creation in Docs tab, and 1-Click Agent Handoff (62/62 tests passing)
- **2026-12-08** — (`T-005`) Implemented React+Vite+Tailwind Fleet Dashboard, Kanban/Table workspace, Docs tree, live SSE updates, and Hub SPA/init support
- **2026-12-08** — (`T-004`) Implemented Central Hub Hono server on 127.0.0.1, canonical chokidar watcher + config hot-reload, in-memory ProjectIndex, read-only GitStatusReader, REST/SSE API with expectedHash 409 & realpath 403 guards, and hangar ui CLI.
- **2026-12-08** — (`T-003`) Packaged <60-line Antigravity hangar skill, global rule template, install guide, and contract tests.
- **2026-12-08** — (`T-002`) Implemented in-repo, shadow, and shadow-symlink storage modes and core hangar CLI commands with integration tests.
- **2026-12-08** — (`T-001`) Scaffolded TypeScript + Node 24 project, config registry, body-preserving frontmatter parser, atomic writes, and core utilities.
- **2026-12-08** — Drafted initial Hangar architecture, formal file contract, ADRs (ADR-001..003), MVP roadmap, and seeded dogfooded tasks (T-001..T-008) in `docs/`.
