---
id: ADR-002
title: Deterministic CLI and Short Skill Over MCP Server and Async Subagents
status: accepted
date: 2026-12-08
---

## Context

In prior real-world measurement on a 1 hr 40 min coding session (`collab_101`, 5 milestones), tracking project state through an external MCP server + async subagents consumed **4.33M total prompt tokens** and **1.41M uncached input tokens** (~24.4% of all uncached tokens in the session), driven by:
- Static MCP tool schemas injected into every turn of every conversation.
- Cold-start subagent spawns (~21K system prompt each) re-reading schemas and retrying payload validation errors.
- **1.15M uncached input tokens** burned on main-chat prompt-cache misses whenever an async subagent woke up a 190K–474K context thread 42–108 seconds later.

## Decision

Hangar will **not** expose an MCP server or rely on background sync subagents. Instead, coding agents interact with Hangar synchronously through:
1. A tiny deterministic **`hangar` CLI** (`list`, `show`, `new`, `status`, `done`, `log`).
2. One concise **Antigravity skill (`SKILL.md`, <60 lines)** activated only when working with Hangar tasks.

## Consequences

- **Positive:** Eliminates static MCP schema overhead across unrelated chats, eliminates async cache-invalidation wakeups in the main coding thread, and cuts per-milestone tracking cost by ~99% (`~500` hot-cache tokens in `<1s`).
- **Positive:** `hangar list` parses only YAML frontmatter (~20 tokens/task), and agents read only the single `tasks/T-NNN-*.md` file they are assigned.
- **Trade-off:** Agents need `hangar` installed on `PATH` (or fallback to standard `read_file`/`edit_file` directly on the Markdown contract, which remains 100% valid).
