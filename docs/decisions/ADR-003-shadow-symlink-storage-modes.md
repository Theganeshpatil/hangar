---
id: ADR-003
title: Unified docsPath Abstraction Supporting In-Repo, Shadow, and Shadow-Symlink Modes
status: accepted
date: 2026-12-08
---

## Context

Keeping `docs/tasks/` inside a repository works great for solo projects, where specs and implementation notes belong alongside code in Git. However, for shared work or open-source repositories, committing personal task specs, scratch notes, or pasted screenshots is unacceptable—and relying solely on `.git/info/exclude` inside the repo risks losing notes if the clone is deleted.

## Decision

Every project registered in `~/.hangar/config.json` specifies an explicit `mode` (`in-repo`, `shadow`, or `shadow-symlink`), `repoPath`, and canonical `docsPath`:
- **`in-repo`:** `docsPath` is `<repoPath>/docs`. Committed with the repo.
- **`shadow`:** `docsPath` is `~/.hangar/shadow/<project-id>`. Zero files touched inside `repoPath`.
- **`shadow-symlink` (recommended for shared repos):** Canonical files live in `~/.hangar/shadow/<project-id>` (backable to a private Git repo), `<repoPath>/.hangar` symlinks to that directory, and `.hangar` is idempotently added to `<repoPath>/.git/info/exclude`.

All Hub watchers, indexers, and writers operate strictly on the canonical `docsPath`.

## Consequences

- **Positive:** One UI, one CLI, and one Markdown contract work identically across solo and team repos without polluting shared Git history.
- **Positive:** In `shadow-symlink` mode, coding agents inside `<repoPath>` can still read `.hangar/tasks/T-NNN.md` natively inside their workspace while notes stay safely backed up in `~/.hangar/shadow/`.
- **Trade-off:** File watchers (`chokidar`) must watch canonical `docsPath` rather than the `.hangar` symlink to guarantee reliable OS file events, and `hangar doctor` is needed to detect broken symlinks or missing `.git/info/exclude` lines.
