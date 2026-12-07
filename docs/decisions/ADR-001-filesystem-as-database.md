---
id: ADR-001
title: Filesystem-First Markdown + YAML Frontmatter as Single Source of Truth
status: accepted
date: 2026-12-08
---

## Context

Hangar needs to store project metadata, task specs, implementation notes, architecture decisions, and milestone logs in a way that serves both a multi-project web dashboard and AI coding agents.

We evaluated:
1. **External SaaS DB (e.g., Notion):** Rich UI, but causes spec drift from code and high token overhead for agents.
2. **Local SQLite / Embedded DB:** Fast queries, but opaque to Git diffs, GitHub PRs, IDE editors, and coding agents without custom tooling.
3. **Plain Markdown + YAML Frontmatter on Disk (one file per task):** Human-readable, Git-native, and natively supported by every code editor, Obsidian, and AI agent.

## Decision

Hangar uses the **local filesystem**—specifically structured Markdown files with YAML frontmatter and `~/.hangar/config.json`—as the **sole authoritative database**. The Central Hub maintains only an ephemeral in-memory index rebuilt from disk and kept fresh via file watching.

## Consequences

- **Positive:** Zero database migrations, zero sync drift between code and docs (in `in-repo` mode), native Git diffs/history, and lazy-loaded per-task context for AI agents.
- **Positive:** Users are never locked into Hangar; files render cleanly in GitHub, VS Code, and Obsidian.
- **Trade-off:** Mutations from the Hub UI must perform body-preserving frontmatter edits and atomic temp-file + `rename()` writes so user formatting and prose are never clobbered.
- **Trade-off:** Moving completed tasks to `tasks/archive/` is essential to keep active directory scans and agent discovery fast as history grows.
