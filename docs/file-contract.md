# Hangar Formal File & Frontmatter Contract (v1)

This document defines the exact on-disk formats shared by the `hangar` CLI, the Central Hub server, and AI coding agents. All implementations MUST conform to these schemas.

---

## 1. Central Registry (`~/.hangar/config.json`)

Location defaults to `~/.hangar/config.json` (overridable via `HANGAR_HOME` environment variable for testing and isolation).

```json
{
  "version": 1,
  "defaults": {
    "port": 4747,
    "shadowRoot": "~/.hangar/shadow",
    "archiveOnDone": true
  },
  "projects": [
    {
      "id": "hangar",
      "name": "Hangar",
      "repoPath": "/Users/ganesh/Desktop/playground/hangar",
      "docsPath": "/Users/ganesh/Desktop/playground/hangar/docs",
      "mode": "in-repo",
      "addedAt": "2026-12-08T01:00:00Z"
    },
    {
      "id": "shared-team-repo",
      "name": "Shared Team Repo",
      "repoPath": "/Users/ganesh/code/shared-team-repo",
      "docsPath": "/Users/ganesh/.hangar/shadow/shared-team-repo",
      "mode": "shadow-symlink",
      "addedAt": "2026-12-08T01:05:00Z"
    }
  ]
}
```

### Field Rules
- `version`: Integer `1`.
- `defaults.port`: Integer TCP port (`4747` default); server binds strictly to `127.0.0.1`.
- `defaults.shadowRoot`: Directory containing private shadow docs. Stored paths may use `~` or absolute paths; runtime resolves `~` against `$HOME`.
- `projects[].id`: Lowercase URL-safe slug (`^[a-z0-9][a-z0-9-]*$`), unique across `projects`.
- `projects[].mode`: Enum `"in-repo" | "shadow" | "shadow-symlink"`.
- `projects[].repoPath`: Canonical absolute path to the Git repository root.
- `projects[].docsPath`: Canonical absolute path to the project's docs directory (for `shadow` and `shadow-symlink`, this points inside `shadowRoot`, **not** through the symlink).

---

## 2. Project Folder Layout (`<docsPath>`)

```text
<docsPath>/
├── project.md                    # Required: project metadata & overview
├── progress.md                   # Required: append-only dated milestone log
├── tasks/
│   ├── T-001-core-parser.md      # Active / open / in-progress tasks
│   └── archive/
│       └── T-000-example.md      # Completed tasks moved here
├── decisions/
│   └── ADR-001-example.md        # Architecture Decision Records
└── assets/                       # Pasted screenshots, diagrams, attachments
```

Note: In `in-repo` mode, `<docsPath>` is `<repoPath>/docs` and other repository documentation files may coexist alongside Hangar's files without interference. All other `.md` files recursively under `<docsPath>` (excluding `project.md`, `progress.md`, `tasks/`, `decisions/`, and hidden dotfiles) are surfaced and editable in the Hub's **Docs** tab; source code outside `<docsPath>` is never shown.

---

## 3. YAML Frontmatter Schemas

All frontmatter blocks MUST be delimited by `---` on line 1 and a closing `---` line. Dates use ISO `YYYY-MM-DD`.

### 3.1 `project.md`

| Key | Required | Type / Allowed Values | Notes |
|---|---|---|---|
| `id` | Yes | `string` (slug) | Matches `config.json` project `id` |
| `name` | Yes | `string` | Human display name |
| `status` | Yes | `backlog \| planning \| active \| paused \| complete \| archived` | Displayed on Fleet Dashboard |
| `priority` | Yes | `low \| medium \| high` | Sorting & filtering |
| `stack` | No | `string[]` | e.g., `[typescript, node, react]` |
| `repo` | No | `string` (URL or path) | Upstream Git URL |
| `created` | Yes | `YYYY-MM-DD` | Creation date |
| `updated` | Yes | `YYYY-MM-DD` | Updated on project metadata edits |

### 3.2 Task Files (`tasks/T-NNN-<slug>.md` and `tasks/archive/T-NNN-<slug>.md`)

Filename pattern: `^T-(\d{3,})-([a-z0-9-]+)\.md$`

| Key | Required | Type / Allowed Values | Notes |
|---|---|---|---|
| `id` | Yes | `string` (`T-001`, ...) | Matches filename prefix |
| `title` | Yes | `string` | Short actionable title |
| `status` | Yes | `not_started \| in_progress \| blocked \| done` | Controls Kanban column |
| `priority` | Yes | `low \| medium \| high` | Card badge & sort order |
| `milestone` | No | `string` | e.g., `"M1: Core & CLI"` |
| `tags` | No | `string[]` | Free-form lowercase tags |
| `depends_on` | No | `string[]` | List of task IDs, e.g., `[T-001]` |
| `created` | Yes | `YYYY-MM-DD` | Creation date |
| `updated` | Yes | `YYYY-MM-DD` | Last status/spec change |
| `completed` | No | `YYYY-MM-DD` | Set automatically by `hangar done` |
| `commit` | No | `string` | Optional Git short SHA recorded on completion |

Recommended Markdown body sections for tasks:
- `## Goal & Context`
- `## Implementation Details`
- `## Acceptance Criteria`
- `## Implementation Notes` (populated by the developer/agent when finishing the task)

**Edit Ownership Lifecycle:**
- `not_started` and `blocked`: User-owned and freely editable in the Hub UI.
- `in_progress`: Agent-owned and **soft-locked** in the Hub UI (shown with a read-only banner and an explicit manual *Unlock* override) to prevent mid-task drift and write collisions.
- `done` (archived): Read-only historical record unless explicitly un-archived.

### 3.3 Architecture Decision Records (`decisions/ADR-NNN-<slug>.md`)

Filename pattern: `^ADR-(\d{3,})-([a-z0-9-]+)\.md$`

| Key | Required | Type / Allowed Values |
|---|---|---|
| `id` | Yes | `string` (`ADR-001`, ...) |
| `title` | Yes | `string` |
| `status` | Yes | `proposed \| accepted \| superseded \| deprecated` |
| `date` | Yes | `YYYY-MM-DD` |

---

## 4. `progress.md` Format

Append-only Markdown list under `# Progress Log`:

```markdown
# Progress Log

- **2026-12-08** — (`T-001`) Scaffolded Hangar core parser and registry (`abc1234`).
```

New entries are inserted at the top (directly below `# Progress Log`) or appended chronologically—implementations MUST tolerate reading entries in either order and insert newest-first below the heading by default.

---

## 5. ID Allocation Rule

There is **no separate counter file** (avoiding Git merge conflicts across branches).

When creating a new task (`hangar new` or via the Hub UI):
1. Scan filenames and frontmatter `id` values across **both** `<docsPath>/tasks/*.md` and `<docsPath>/tasks/archive/*.md`.
2. Extract the numeric suffix `N` from every `T-<N>` ID.
3. Allocate `nextId = (max(N) || 0) + 1`, zero-padded to at least 3 digits (`T-001`, `T-009`, `T-1000`).
4. Slugify the title (`lowercase`, non-alphanumeric runs replaced with `-`, trimmed to <= 48 chars) to form `T-NNN-<slug>.md`.

---

## 6. Atomic Write & Body-Preservation Contract

Whenever the CLI or Hub updates frontmatter (e.g., Kanban drag-and-drop changing `status`):
1. Parse the leading YAML frontmatter and split the remaining Markdown body **verbatim** (preserving line endings, comments, and formatting).
2. Mutate only the targeted frontmatter keys (`status`, `updated`, etc.).
3. Serialize YAML + original body to a temporary file inside the **same directory** (e.g., `.T-001-core-parser.md.tmp.<pid>`).
4. Atomically `rename()` the temp file over the destination path.

The same temp-file + `rename()` pattern applies to `~/.hangar/config.json`.

**Optimistic Concurrency Guard (`409 Conflict`):**
- Document read helpers return a SHA-256 `contentHash` of the on-disk file bytes.
- Core write helpers (`updateFrontmatter`, `writeMarkdownFile`) accept an optional `expectedHash` and verify the current disk hash immediately before writing. If the file changed underneath, they throw a typed `ConflictError` (mapped by the Hub REST API to HTTP `409 Conflict`) so the UI never silently overwrites an agent's changes.

---

## 7. Archive & Relative Asset Path Rule

Assets live in `<docsPath>/assets/`. Because task files move one directory deeper when archived, relative image links differ by one `../`:
- Active task (`tasks/T-NNN-slug.md`): references `../assets/<file>`
- Archived task (`tasks/archive/T-NNN-slug.md`): references `../../assets/<file>`
- `project.md` / `progress.md`: references `assets/<file>`

When `hangar done` (or UI archive) moves a task from `tasks/` to `tasks/archive/`:
1. Set `status: done`, `updated: YYYY-MM-DD`, `completed: YYYY-MM-DD` (and `commit` if provided).
2. Rewrite Markdown image/link targets matching `(../assets/` → `(../../assets/`.
3. Move the file atomically into `tasks/archive/`.

When un-archiving back to `tasks/`, reverse `(../../assets/` → `(../assets/` and update `status` + remove `completed`.

---

## 8. Shadow & Symlink Mechanics

When initializing or repairing a project in **`shadow-symlink`** mode:
1. Create canonical directory `<shadowRoot>/<project-id>/` with the standard layout.
2. Create symlink `<repoPath>/.hangar` pointing to `<shadowRoot>/<project-id>`.
   - If `<repoPath>/.hangar` already exists as a non-empty real directory (not a symlink), abort with a clear diagnostic error (`hangar doctor` reports the conflict).
3. Ensure `<repoPath>/.git/info/exclude` exists (if `<repoPath>/.git` exists) and idempotently append `.hangar` on its own line if not already present.
4. Store the **canonical** `<shadowRoot>/<project-id>` path as `docsPath` in `~/.hangar/config.json` so file watchers receive reliable native filesystem events.
