# Hangar System Architecture

Hangar is split into two decoupled layers that share a single **Markdown + YAML frontmatter file contract**:

1. **Project Layer (Repo & Agent Side):** Deterministic files on disk, a small `hangar` CLI, and a lightweight Antigravity skill.
2. **Central Hub (Local App Side):** A stateless localhost daemon + browser UI that indexes registered projects, watches disk changes, reads Git metadata, and writes atomic updates.

---

## Full System Architecture

```mermaid
flowchart TD
    subgraph Hub["Layer 2: Central Hub (127.0.0.1:4747, Zero LLM Tokens)"]
        CFG["~/.hangar/config.json\n(Project Registry)"]
        WATCH["Canonical File Watcher\n(chokidar on docsPath)"]
        INDEX["In-Memory Frontmatter Indexer"]
        GIT["Read-Only Git Reader\n(branch, porcelain, last commit)"]
        API["REST API + Atomic Writer\n(Frontmatter & Assets)"]
        SSE["SSE Live Event Stream"]
        UI["Fleet Dashboard / Kanban / Editor / Search UI"]

        CFG --> WATCH
        CFG --> GIT
        WATCH --> INDEX
        INDEX --> API
        GIT --> API
        WATCH --> SSE
        GIT --> SSE
        SSE --> UI
        UI --> API
    end

    subgraph Storage["Layer 1: Project Storage Modes"]
        REPO_A["Solo Repo\n<repo-a>/docs/ (in-repo)"]
        SHADOW["Private Shadow Hub\n~/.hangar/shadow/<id>/"]
        REPO_B["Shared Team Repo\n<repo-b>/.hangar -> symlink\n(.git/info/exclude)"]

        SHADOW -. "symlink target" .- REPO_B
    end

    subgraph Agent["Coding Agent Workflow"]
        SKILL["Antigravity Skill (SKILL.md)"]
        CLI["hangar CLI\n(list / show / new / done)"]
        SKILL --> CLI
    end

    WATCH --> REPO_A
    WATCH --> SHADOW
    API --> REPO_A
    API --> SHADOW
    GIT --> REPO_A
    GIT --> REPO_B
    CLI --> REPO_A
    CLI --> REPO_B
```

---

## Layer 1: Project Layer (Repo Side)

Every imported project exposes the exact same internal layout inside its `docsPath`:
- `project.md` — Project overview, stack, status, and links.
- `tasks/T-NNN-<slug>.md` — Active and backlog tasks; one file per task with structured YAML frontmatter and free-form implementation specs.
- `tasks/archive/T-NNN-<slug>.md` — Completed task records preserved in full without polluting active context.
- `decisions/ADR-NNN-<slug>.md` — Architecture Decision Records.
- `progress.md` — Append-only chronological milestone summary.
- `assets/` — Local screenshots, diagrams, and pasted media.

### Storage Modes

All components resolve `docsPath` from `~/.hangar/config.json` rather than assuming `<repo>/docs`:

1. **`in-repo`:** `docsPath` is `<repoPath>/docs`. Ideal for solo projects where specs and task closeouts belong in the same Git commits as the code.
2. **`shadow`:** `docsPath` is `~/.hangar/shadow/<project-id>`. No files or symlinks are created inside `repoPath` at all. Agent handoff prompts pass the absolute path inside `~/.hangar/shadow/`.
3. **`shadow-symlink`:** Canonical files live in `~/.hangar/shadow/<project-id>` (which can be backed up in a private Git repo), while `<repoPath>/.hangar` symlinks to it and `.hangar` is appended to `<repoPath>/.git/info/exclude`. Workspace agents read `.hangar/tasks/T-NNN.md` natively, and `git status` stays clean.

### `hangar` CLI Commands

| Command | Role |
|---|---|
| `hangar init [--mode in-repo\|shadow\|shadow-symlink]` | Scaffolds project contract, creates symlink + `.git/info/exclude` if needed, registers in `~/.hangar/config.json` |
| `hangar import <path>` | Registers an existing `docs/` or `.hangar/` project into `~/.hangar/config.json` |
| `hangar list [--status ...] [--json]` | Parses YAML frontmatter only across `tasks/*.md` for fast, low-token discovery |
| `hangar new "<title>" [--priority ...]` | Allocates next `T-NNN` ID and creates `tasks/T-NNN-<slug>.md` |
| `hangar show <T-NNN>` | Prints the single task file (frontmatter + body) |
| `hangar status <T-NNN> <status>` | Atomically updates `status` and `updated` in frontmatter |
| `hangar done <T-NNN> [--note "..."]` | Updates frontmatter (`status: done`, `completed`), rewrites relative `assets/` links, moves file to `tasks/archive/`, and appends a line to `progress.md` |
| `hangar log "<summary>"` | Appends a dated entry to `progress.md` |
| `hangar doctor` | Verifies config paths, symlinks, `.git/info/exclude`, and frontmatter validity |
| `hangar sync` | Commits/pushes `~/.hangar/` shadow store if configured as a private Git repo |
| `hangar ui [--port 4747]` | Starts the Central Hub daemon and opens the web UI |

---

## Layer 2: Central Hub Application

The Central Hub is a stateless local daemon + browser SPA. Restarting it discards only its in-memory cache, which rebuilds in milliseconds from disk.

1. **Project Registry (`~/.hangar/config.json`):** Authoritative map of imported projects (`id`, `name`, `repoPath`, `docsPath`, `mode`).
2. **Canonical File Watcher (`chokidar`):** Always watches the canonical `docsPath` (e.g., `~/.hangar/shadow/<id>` rather than the `.hangar` symlink) so OS file events fire reliably across macOS FSEvents.
3. **In-Memory Frontmatter Indexer:** Re-parses only modified `.md` files on change events and computes per-project task counts, milestone rollups, general non-task `.md` docs under `<docsPath>` (for the **Docs** tab, plus an optional read-only root `README.md` link on Overview), and search indices.
4. **Read-Only Git Status Reader:** Runs `git status --porcelain`, `git rev-parse --abbrev-ref HEAD`, and `git log -1 --format=%ct|%s` on focus or periodic intervals—never mutating the target repository.
5. **Atomic Markdown & Asset Writer (with Soft-Lock & `409` Guard):**
   - Kanban card moves update only YAML frontmatter keys (`status`, `updated`) while preserving the Markdown body byte-for-byte.
   - `in_progress` tasks are soft-locked in the UI (read-only banner + explicit *Unlock* override) to avoid mid-task drift or write collisions with an active coding agent.
   - All Hub document/frontmatter writes validate `expectedHash` (SHA-256) and reject stale writes with HTTP `409 Conflict`.
   - Image uploads/pastes write directly to `<docsPath>/assets/` and return the context-appropriate relative path (`../assets/...` for active tasks, `../../assets/...` for archived tasks, `assets/...` for `project.md`).
6. **SSE Live Push:** Pushes incremental index/Git updates over `/api/events` so edits made by an AI agent or IDE appear immediately in the browser.

---

## Agent Task Lifecycle (Zero Cache-Miss Flow)

```mermaid
sequenceDiagram
    actor User
    participant Hub as Hangar Web UI
    participant Agent as Coding Agent (Main Thread)
    participant CLI as hangar CLI & Disk

    User->>Hub: Create or pick task T-016
    User->>Hub: Click "Copy Agent Handoff"
    User->>Agent: Paste prompt referencing T-016
    Agent->>CLI: read_file(tasks/T-016-slug.md)
    Note over Agent,CLI: Loads ONLY T-016 (~500-1,500 tokens)
    Agent->>Agent: Implement & verify in hot prompt cache
    Agent->>CLI: edit_file (fill ## Implementation Notes)
    Agent->>CLI: hangar done T-016 --note "Verified"
    CLI->>CLI: Move to tasks/archive/, append progress.md
    CLI-->>Hub: File watcher triggers SSE refresh (0 LLM tokens)
    Agent-->>User: Final summary in same hot-cache turn
```

---

## Token Budget & Performance Design

Measured against a real 1 hr 40 min coding session (`collab_101`, 5 milestones):
- **Notion MCP + async subagent baseline:** `4,327,986` prompt tokens (`1,407,781` uncached input tokens) and ~5 minutes of wall-clock waiting—driven by `~21K` subagent cold starts, MCP schema reads, validation retries, and `1.15M` uncached tokens from main-chat prompt-cache misses on async wakeups.
- **Hangar model:**
  - `hangar list` reads frontmatter only (~20 tokens per active task).
  - Working a task loads only 1 file (`~500–1,500` tokens).
  - Closing a task via `edit_file` + `hangar done` executes synchronously in `<1s` while the main-chat cache is hot (`~500` tokens, **0** async subagents, **0** cache-miss wakeups).
  - Monitoring all projects in the Hub UI uses **0 LLM tokens**.

---

## Security & Localhost Guarantees

1. **Loopback Only:** The Hub server binds strictly to `127.0.0.1` (default port `4747`) with no external exposure.
2. **Path-Traversal Guard:** Every file read, write, move, and asset request resolves `realpath` and verifies the target resides strictly inside a registered `docsPath` root.
3. **No Arbitrary Execution:** Markdown content is sanitized before rendering in the browser; Hangar never executes shell snippets found inside task specs.
4. **Atomic Writes & Optimistic Concurrency:** Frontmatter and config updates write to a same-directory temporary file and `rename()` atomically, and Hub document writes verify `expectedHash` (`409 Conflict` on mismatch) so concurrent agent/editor writes never silently clobber each other.
