# Hangar

**Hangar** is a local-first, filesystem-backed project and task control tower for solo and team repositories—designed specifically for AI coding agents with near-zero LLM token overhead.

Instead of storing project specs and task boards in a remote SaaS database behind heavy MCP tool calls, Hangar treats plain Markdown + YAML frontmatter on disk as the single source of truth.

## Architecture at a Glance

Hangar splits into two clean layers:

1. **Project Layer (Per-Repo Contract + CLI + Skill):** Every project uses a uniform Markdown contract (`project.md`, `tasks/T-NNN-*.md`, `tasks/archive/`, `decisions/`, `progress.md`, `assets/`). Coding agents read only the single task file they are working on and close it out synchronously via the `hangar` CLI—avoiding static MCP tool bloat and async cache-miss wakeups.
2. **Central Hub (Local Daemon + Web UI):** A zero-database local server (`127.0.0.1:4747`) imports repositories into `~/.hangar/config.json`, watches canonical `docsPath` directories, polls read-only `git` metadata, and serves a live multi-project fleet dashboard, Kanban board, Markdown/asset editor, and 1-click agent handoff.

### Storage Modes

| Mode | Where Docs Live | Best For | Git Behavior |
|---|---|---|---|
| `in-repo` | `<repo>/docs/` | Solo & vibecoding repos | Committed alongside code |
| `shadow` | `~/.hangar/shadow/<id>/` | Shared/team repos (external only) | Zero files inside repo |
| `shadow-symlink` | `~/.hangar/shadow/<id>/` + `<repo>/.hangar` symlink | Shared/team repos + in-workspace agent reads | `.hangar` added to `.git/info/exclude` |

## Documentation & Navigation

| Document | Purpose |
|---|---|
| [docs/project.md](docs/project.md) | Dogfooded project overview, principles, and stack |
| [docs/architecture.md](docs/architecture.md) | Two-layer system design, data flows, token math, and security model |
| [docs/file-contract.md](docs/file-contract.md) | Formal schemas for `config.json`, YAML frontmatter, ID allocation, and symlinks |
| [docs/mvp-plan.md](docs/mvp-plan.md) | 3-milestone MVP roadmap, explicit non-goals, and verification criteria |
| [docs/progress.md](docs/progress.md) | Append-only dated engineering milestone log |
| [docs/tasks/](docs/tasks/) | Active MVP tasks (`T-001` through `T-008`) tracked inside Hangar's own contract |
| [docs/decisions/](docs/decisions/) | Architecture Decision Records (`ADR-001` through `ADR-003`) |
| [skill/README.md](skill/README.md) | Antigravity agent skill (`skill/hangar/SKILL.md`) and global rule template (`skill/GEMINI.md.example`) |
