import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseFrontmatter } from '../../src/core/index.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

describe('Antigravity skill and rule template contract (T-003)', () => {
  it('keeps skill/hangar/ containing only SKILL.md', async () => {
    const entries = await fs.readdir(path.join(REPO_ROOT, 'skill', 'hangar'));
    expect(entries).toEqual(['SKILL.md']);
  });

  it('validates skill/hangar/SKILL.md frontmatter, <60 line limit, and required rules', async () => {
    const skillPath = path.join(REPO_ROOT, 'skill', 'hangar', 'SKILL.md');
    const raw = await fs.readFile(skillPath, 'utf8');
    const lines = raw.trimEnd().split(/\r?\n/);

    expect(lines.length).toBeLessThan(60);

    const parsed = parseFrontmatter<{ name?: string; description?: string }>(
      raw,
      undefined,
      skillPath,
    );
    expect(parsed.data.name).toBe('hangar');
    expect(typeof parsed.data.description).toBe('string');
    expect((parsed.data.description ?? '').trim().length).toBeGreaterThan(20);

    // Covers all storage paths
    expect(raw).toContain('docs/tasks/');
    expect(raw).toContain('.hangar/tasks/');
    expect(raw).toContain('~/.hangar/shadow/');

    // Guardrails against unrequested backlog work & background subagents
    expect(raw).toMatch(/not_started/i);
    expect(raw).toMatch(/never start unrequested/i);
    expect(raw).toMatch(/background sync subagents/i);

    // Sparse-spec refinement before coding & synchronous closeout
    expect(raw).toContain('## Implementation Details');
    expect(raw).toContain('## Acceptance Criteria');
    expect(raw).toContain('in_progress');
    expect(raw).toContain('## Implementation Notes');
    expect(raw).toContain('hangar done');

    // Context hygiene, doc path rules, and 1:1 per-task commits
    expect(raw).toMatch(/Skip `hangar list`/i);
    expect(raw).toContain('file://');
    expect(raw).toContain('walkthrough.md');
    expect(raw).toContain('1:1');
  });

  it('validates skill/GEMINI.md.example rule template', async () => {
    const rulePath = path.join(REPO_ROOT, 'skill', 'GEMINI.md.example');
    const raw = await fs.readFile(rulePath, 'utf8');
    const lines = raw.trimEnd().split(/\r?\n/);

    expect(lines.length).toBeLessThan(40);
    expect(raw).toContain('hangar');
    expect(raw).toMatch(/background sync subagents/i);
    expect(raw).toMatch(/Notion/i);
    expect(raw).toContain('not_started');
    expect(raw).toContain('## Implementation Details');
    expect(raw).toContain('## Acceptance Criteria');
    expect(raw).toContain('in_progress');
    expect(raw).toContain('hangar done');
  });

  it('documents global installation into ~/.gemini/config/skills/hangar/SKILL.md', async () => {
    const readmePath = path.join(REPO_ROOT, 'skill', 'README.md');
    const raw = await fs.readFile(readmePath, 'utf8');

    expect(raw).toContain('~/.gemini/config/skills/hangar/SKILL.md');
    expect(raw).toContain('GEMINI.md');
  });
});
