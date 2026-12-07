# Hangar Antigravity Skill & Rule Setup

Install the lightweight `hangar` skill (`skill/hangar/SKILL.md`, <60 lines) and global rule snippet (`skill/GEMINI.md.example`) so coding agents work synchronously in hot prompt cache instead of spawning async subagents or loading heavy MCP schemas.

## 1. Prerequisite: Install the `hangar` CLI

From the Hangar repository root:

```bash
npm install
npm run build
npm link
which hangar
```

## 2. Install the `hangar` Skill

### Global Install (Recommended)

Symlink `skill/hangar` so updates in this repository take effect automatically:

```bash
mkdir -p ~/.gemini/config/skills
ln -sfn "$(pwd)/skill/hangar" ~/.gemini/config/skills/hangar
```

Or copy `SKILL.md` as a standalone file:

```bash
mkdir -p ~/.gemini/config/skills/hangar
cp skill/hangar/SKILL.md ~/.gemini/config/skills/hangar/SKILL.md
```

### Per-Workspace Install (Team Repos)

To share the skill inside a specific repository instead of globally, copy `skill/hangar/SKILL.md` to:

```text
<repo>/.agents/skills/hangar/SKILL.md
```

## 3. Add the Global or Workspace Rule

Copy or append [GEMINI.md.example](./GEMINI.md.example) into `~/.gemini/config/GEMINI.md` (global) or `<repo>/GEMINI.md` (per-repo):

```bash
cat skill/GEMINI.md.example >> ~/.gemini/config/GEMINI.md
```

If you are migrating away from Notion-based tracking (`notion-work-tracker`), remove or disable any legacy Notion sync rules in `GEMINI.md` (and optionally remove `~/.gemini/config/skills/notion-work-tracker` once migrated). Because the rule above scopes specifically to Hangar-tracked repositories (`docs/tasks/`, `.hangar/tasks/`), non-Hangar projects are unaffected.

## 4. Verify Setup

```bash
ls -la ~/.gemini/config/skills/hangar/SKILL.md
wc -l skill/hangar/SKILL.md
hangar list
```
