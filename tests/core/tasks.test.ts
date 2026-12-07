import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  allocateNextTaskId,
  buildTaskFilename,
  formatTaskId,
  getTaskEditState,
  rewriteAssetLinks,
  slugifyTitle,
} from '../../src/core/index.js';

async function writeTaskStub(
  dir: string,
  filename: string,
  id: string,
): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, filename),
    `---\nid: ${id}\ntitle: Stub\nstatus: not_started\npriority: medium\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n`,
    'utf8',
  );
}

describe('task utilities, ID allocation & edit ownership', () => {
  let docsDir: string;

  beforeEach(async () => {
    docsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-tasks-test-'));
  });

  afterEach(async () => {
    await fs.rm(docsDir, { recursive: true, force: true });
  });

  it('allocates T-001 on empty project and handles missing/empty archive', async () => {
    expect(await allocateNextTaskId(docsDir)).toBe('T-001');

    await fs.mkdir(path.join(docsDir, 'tasks', 'archive'), { recursive: true });
    expect(await allocateNextTaskId(docsDir)).toBe('T-001');
  });

  it('returns T-009 when T-001..T-008 exist across active and archive folders', async () => {
    const tasksDir = path.join(docsDir, 'tasks');
    const archiveDir = path.join(tasksDir, 'archive');

    await writeTaskStub(archiveDir, 'T-001-one.md', 'T-001');
    await writeTaskStub(archiveDir, 'T-002-two.md', 'T-002');
    await writeTaskStub(archiveDir, 'T-008-eight.md', 'T-008');
    await writeTaskStub(tasksDir, 'T-003-three.md', 'T-003');
    await writeTaskStub(tasksDir, 'T-007-seven.md', 'T-007');

    expect(await allocateNextTaskId(docsDir)).toBe('T-009');
  });

  it('handles ID gaps, 4-digit rollover, frontmatter IDs, and ignores invalid YAML files', async () => {
    const tasksDir = path.join(docsDir, 'tasks');
    await writeTaskStub(tasksDir, 'T-001-first.md', 'T-001');
    await writeTaskStub(tasksDir, 'T-005-fifth.md', 'T-005');
    // Corrupt file should not crash ID allocation
    await fs.writeFile(path.join(tasksDir, 'notes.md'), 'not frontmatter', 'utf8');

    expect(await allocateNextTaskId(docsDir)).toBe('T-006');

    // Frontmatter ID higher than filename
    await writeTaskStub(tasksDir, 'custom-name.md', 'T-012');
    expect(await allocateNextTaskId(docsDir)).toBe('T-013');

    // 4-digit rollover
    await writeTaskStub(path.join(tasksDir, 'archive'), 'T-999-big.md', 'T-999');
    expect(await allocateNextTaskId(docsDir)).toBe('T-1000');
  });

  it('slugifies titles <= 48 chars without trailing hyphens and formats task filenames', () => {
    expect(slugifyTitle('Project scaffold & core parser!')).toBe(
      'project-scaffold-core-parser',
    );
    const longSlug = slugifyTitle(
      'This is an extraordinarily long task title that definitely exceeds forty eight characters',
    );
    expect(longSlug.length).toBeLessThanOrEqual(48);
    expect(longSlug.endsWith('-')).toBe(false);
    expect(slugifyTitle('Café & Résumé')).toBe('cafe-resume');
    expect(slugifyTitle('---!!!---')).toBe('task');
    expect(formatTaskId(42)).toBe('T-042');
    expect(buildTaskFilename('T-042', 'Add CLI command')).toBe(
      'T-042-add-cli-command.md',
    );
  });

  it('classifies task edit ownership accurately across all statuses', () => {
    expect(getTaskEditState({ status: 'not_started' })).toBe('editable');
    expect(getTaskEditState({ status: 'blocked' })).toBe('editable');
    expect(getTaskEditState({ status: 'in_progress' })).toBe('soft_locked');
    expect(getTaskEditState({ status: 'done' })).toBe('archived_readonly');
    expect(getTaskEditState({ status: 'not_started', archived: true })).toBe(
      'archived_readonly',
    );
  });

  it('rewrites relative asset links cleanly in both directions', () => {
    const active =
      'See ![diagram](../assets/arch.png) and [spec](../assets/spec.pdf) and ![root](assets/logo.png).';
    const archived = rewriteAssetLinks(active, 'to-archive');
    expect(archived).toBe(
      'See ![diagram](../../assets/arch.png) and [spec](../../assets/spec.pdf) and ![root](assets/logo.png).',
    );
    // Re-running to-archive does not corrupt ../../assets/
    expect(rewriteAssetLinks(archived, 'to-archive')).toBe(archived);
    // Un-archiving restores original links
    expect(rewriteAssetLinks(archived, 'from-archive')).toBe(active);
  });
});
