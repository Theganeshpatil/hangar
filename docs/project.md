---
id: hangar
name: Hangar
status: planning
priority: high
stack: [typescript, node, react, vite, tailwind]
repo: https://github.com/Theganeshpatil/hangar
created: 2026-12-08
updated: 2026-12-08
---

## Overview & Problem

External project trackers (such as Notion accessed via MCP + async subagents) impose a steep token and latency tax on AI-assisted coding sessions: tool schemas bloat every turn, async subagent wakeups invalidate large main-chat prompt caches, and project specs drift from the codebase.

**Hangar** solves this by flipping the model:
- **Files live on disk** in human- and Git-friendly Markdown + YAML frontmatter.
- **Agents talk to the filesystem** through a small deterministic CLI (`hangar`) and a tiny skill—only loading the single task spec being implemented.
- **Humans get a unified Notion-like UI** across all imported repositories via a local-first web hub running at **zero LLM token cost**.

## Core Principles

1. **Filesystem as Database:** No SQLite, no Postgres, no proprietary cloud lock-in. All state is plain `.md` files and `~/.hangar/config.json`.
2. **Lazy-Loaded Per-Task Context:** One Markdown file per task (`tasks/T-NNN-slug.md`) ensures listing tasks reads only tiny frontmatter headers (~20 tokens/task), while implementing a task loads only that single spec.
3. **Zero-Pollution Shared Repos:** First-class `shadow` and `shadow-symlink` modes keep private specs and notes out of shared team Git histories while still letting workspace agents read `.hangar/tasks/...` natively.
4. **Zero-LLM Monitoring:** Fleet rollups, Kanban sorting, Git status/branch badges, and archive search run deterministically in the local daemon.

## Recommended Tech Stack

- **Language & Runtime:** TypeScript on **Node.js 24** (`node` v24.7.0 + `npm` 10.9.0 verified locally), sharing strict **Zod** schemas across the CLI, server, and UI.
- **Server / Hub Daemon:** **Hono** (or Fastify) bound to `127.0.0.1:4747` with `chokidar` file watching and Server-Sent Events (SSE) for instant UI updates.
- **Web UI:** **React + Vite + Tailwind CSS** bundled into static assets served directly by `hangar ui`.
- **Optional Alternative:** Python 3.12 + `uv` + FastAPI (can be swapped prior to `T-001` if preferred, though single-language TypeScript avoids multi-runtime packaging).

## Key Links & Docs

- [System Architecture](architecture.md)
- [Formal File & Frontmatter Contract](file-contract.md)
- [MVP Implementation Plan](mvp-plan.md)
- [Progress Log](progress.md)
- [Architecture Decision Records](decisions/)
- [Active Tasks](tasks/)

## Current Focus

**Milestone 1 — Core Contract, Storage Modes & CLI (`T-001` to `T-003`):** Finalizing concept docs and preparing to scaffold the core parser, config registry, storage modes, and `hangar` CLI so Hangar can self-manage its own remaining MVP tasks.
