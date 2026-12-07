import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listGeneralDocs } from '../../src/core/index.js';

const REPO_DOCS_DIR = path.resolve(process.cwd(), 'docs');

describe('listGeneralDocs', () => {
  let docsDir: string;

  beforeEach(async () => {
    docsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-docs-test-'));
  });

  afterEach(async () => {
    await fs.rm(docsDir, { recursive: true, force: true });
  });

  it('discovers nested non-task .md files while excluding Hangar system paths and dotfiles', async () => {
    const filesToCreate = [
      'project.md',
      'progress.md',
      'architecture.md',
      'guides/getting-started.md',
      'guides/deep/nested.md',
      'guides/project.md', // nested project.md IS a general doc (only root project.md is reserved)
      'tasks/T-001-test.md',
      'tasks/archive/T-000-old.md',
      'decisions/ADR-001-test.md',
      'assets/diagram.png',
      'assets/notes.txt',
      '.hidden.md',
      '.obsidian/workspace.md',
    ];

    for (const rel of filesToCreate) {
      const full = path.join(docsDir, rel);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, `# ${rel}\n`, 'utf8');
    }

    // Also add a symlink that should be skipped
    await fs.symlink(
      path.join(docsDir, 'architecture.md'),
      path.join(docsDir, 'linked.md'),
    );

    const result = await listGeneralDocs(docsDir);
    expect(result.map((d) => d.relativePath)).toEqual([
      'architecture.md',
      'guides/deep/nested.md',
      'guides/getting-started.md',
      'guides/project.md',
    ]);
  });

  it('returns empty array if docsPath does not exist', async () => {
    expect(
      await listGeneralDocs(path.join(docsDir, 'non-existent')),
    ).toEqual([]);
  });

  it('discovers Hangar repository general docs accurately', async () => {
    const repoDocs = await listGeneralDocs(REPO_DOCS_DIR);
    expect(repoDocs.map((d) => d.relativePath)).toEqual([
      'architecture.md',
      'file-contract.md',
      'mvp-plan.md',
    ]);
  });
});
