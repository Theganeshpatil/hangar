---
id: T-001
title: Project scaffold, config registry, and core frontmatter parser
status: done
priority: high
milestone: "M1: Core & CLI"
tags: [core, parser, config]
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---

## Goal & Context

Establish the TypeScript + Node 24 project skeleton and shared core library that powers both the `hangar` CLI and the Central Hub server, strictly conforming to [docs/file-contract.md](../file-contract.md).

## Implementation Details

- Initialize `package.json`, `tsconfig.json`, test runner (`vitest` or Node built-in `node:test`), and shared `src/core/` module.
- Implement `HANGAR_HOME` resolution (defaulting to `~/.hangar`) and Zod-validated CRUD for `config.json` (`version: 1`, `defaults`, `projects[]`) using atomic temp-file + `rename()` writes.
- Implement body-preserving YAML frontmatter parser and serializer for `project.md`, `tasks/*.md`, and `decisions/*.md`:
  - Split leading `---` YAML block from Markdown body verbatim without reformatting prose or line endings.
  - Return a SHA-256 `contentHash` on document reads; accept optional `expectedHash` in `updateFrontmatter(filePath, patch, options?)` and `writeMarkdownFile(filePath, content, options?)`, throwing a typed `ConflictError` on mismatch (foundation for the Hub's HTTP `409 Conflict` guard) with atomic temp-file + `rename()` writes.
- Implement recursive general-doc discovery (`listGeneralDocs(docsPath)`) returning all non-task `.md` files inside `<docsPath>` (excluding `project.md`, `progress.md`, `tasks/`, `decisions/`, and dotfiles) for the dashboard **Docs** tab.
- Implement pure `getTaskEditState(task)` helper encoding ownership (`editable` for `not_started` / `blocked`, `soft_locked` for `in_progress`, `archived_readonly` for `done` / archived).
- Implement deterministic ID allocation (`allocateNextTaskId(docsPath)`) scanning both `tasks/*.md` and `tasks/archive/*.md`, plus title slugification (`<= 48` chars).
- Implement relative asset link rewriter (`../assets/` <-> `../../assets/`).

## Acceptance Criteria

- [x] `config.json` reads/writes cleanly under a custom `HANGAR_HOME` temp directory without touching the real `~/.hangar/`.
- [x] `updateFrontmatter()` and `writeMarkdownFile()` mutate targeted keys/content while preserving formatting, and throw `ConflictError` when `expectedHash` mismatches the on-disk file.
- [x] `listGeneralDocs(docsPath)` discovers non-task `.md` files recursively while excluding `project.md`, `progress.md`, `tasks/`, `decisions/`, and dotfiles.
- [x] `getTaskEditState()` returns `editable`, `soft_locked`, or `archived_readonly` accurately across all task statuses.
- [x] `allocateNextTaskId()` returns `T-009` when `T-001`..`T-008` exist across active and archive folders.
- [x] Unit tests cover invalid YAML handling, empty archive, ID gaps, `ConflictError` on stale hash, general-doc exclusions, edit-state classification, and atomic write behavior.

## Implementation Notes

- Initialized TypeScript + Node 24 ESM scaffold (`package.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `.gitignore`) with `zod` (`^3.24.2`) and `yaml` (`^2.7.0`, YAML 1.2 `core` schema + `flowCollectionPadding: false`).
- Implemented `src/core/` (`errors.ts`, `schemas.ts`, `atomic.ts`, `config.ts`, `frontmatter.ts`, `tasks.ts`, `docs.ts`, `index.ts`) and unit suites under `tests/core/` (`21` initial tests; expanded to `28` total tests in `T-002`).
