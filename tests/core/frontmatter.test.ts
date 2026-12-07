import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AdrFrontmatterSchema,
  ConflictError,
  FrontmatterError,
  ProjectFrontmatterSchema,
  TaskFrontmatterSchema,
  parseFrontmatter,
  readAdrDoc,
  readFrontmatterOnly,
  readMarkdownDocument,
  readProjectDoc,
  readTaskDoc,
  serializeFrontmatter,
  splitFrontmatter,
  updateFrontmatter,
  writeMarkdownFile,
} from '../../src/core/index.js';

const REPO_DOCS_DIR = path.resolve(process.cwd(), 'docs');

describe('frontmatter parser, optimistic concurrency & atomic writes', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-fm-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('validates all real dogfooded docs in this repository', async () => {
    const projectDoc = await readProjectDoc(path.join(REPO_DOCS_DIR, 'project.md'));
    expect(projectDoc.data.id).toBe('hangar');
    expect(projectDoc.data.created).toBe('2026-12-08');
    expect(projectDoc.contentHash).toMatch(/^[a-f0-9]{64}$/);

    const activeDir = path.join(REPO_DOCS_DIR, 'tasks');
    const archiveDir = path.join(activeDir, 'archive');
    const activeFiles = (await fs.readdir(activeDir))
      .filter((f) => f.endsWith('.md'))
      .map((f) => path.join(activeDir, f));
    const archiveFiles = (await fs.readdir(archiveDir))
      .filter((f) => f.endsWith('.md'))
      .map((f) => path.join(archiveDir, f));

    const allTaskPaths = [...activeFiles, ...archiveFiles];
    expect(allTaskPaths.length).toBeGreaterThanOrEqual(8);

    for (const taskPath of allTaskPaths) {
      const taskDoc = await readTaskDoc(taskPath);
      expect(taskDoc.data.id).toMatch(/^T-\d{3,}$/);
    }

    const adrFiles = await fs.readdir(path.join(REPO_DOCS_DIR, 'decisions'));
    for (const file of adrFiles.filter((f) => f.endsWith('.md'))) {
      const adrDoc = await readAdrDoc(path.join(REPO_DOCS_DIR, 'decisions', file));
      expect(adrDoc.data.id).toMatch(/^ADR-\d{3,}$/);
    }
  });

  it('preserves unknown frontmatter keys via .passthrough()', () => {
    const raw = `---
id: T-001
title: Custom fields test
status: not_started
priority: medium
created: 2026-12-08
updated: 2026-12-08
obsidian_tag: custom-value
---

Body text.
`;
    const parsed = parseFrontmatter(raw, TaskFrontmatterSchema);
    expect(parsed.data.obsidian_tag).toBe('custom-value');
    expect(parsed.data.created).toBe('2026-12-08');
  });

  it('updates targeted frontmatter keys while preserving comments, formatting, and LF/CRLF bodies verbatim', async () => {
    const bodyLf =
      '\n## Goal & Context\n\nKeep   exact spacing!\n- [ ] Check `code` & [link](../assets/img.png)\n\n<!-- trailing comment -->\n';
    const initialLf = `---
# Leading comment
id: T-010
title: Preserve body test
status: not_started # inline comment
priority: high
tags: [core, parser]
created: 2026-12-08
updated: 2026-12-08
completed: 2026-12-08
---
${bodyLf}`;

    const lfPath = path.join(tmpDir, 'T-010-lf.md');
    await writeMarkdownFile(lfPath, initialLf);
    const read1 = await readTaskDoc(lfPath);

    const updated = await updateFrontmatter(
      lfPath,
      {
        status: 'in_progress',
        updated: '2026-12-09',
        completed: undefined, // delete key
      },
      { expectedHash: read1.contentHash, schema: TaskFrontmatterSchema },
    );

    expect(updated.data.status).toBe('in_progress');
    expect(updated.data.completed).toBeUndefined();

    const read2 = await readTaskDoc(lfPath);
    expect(read2.body).toBe(bodyLf);
    expect(read2.raw).toContain('# Leading comment');
    expect(read2.raw).toContain('tags: [core, parser]');
    expect(read2.raw).not.toContain('completed:');

    // CRLF preservation
    const bodyCrlf = '\r\n## CRLF Body\r\n\r\nLine two.\r\n';
    const initialCrlf =
      '---\r\nid: T-011\r\ntitle: CRLF task\r\nstatus: blocked\r\npriority: low\r\ncreated: 2026-12-08\r\nupdated: 2026-12-08\r\n---\r\n' +
      bodyCrlf;
    const crlfPath = path.join(tmpDir, 'T-011-crlf.md');
    await fs.writeFile(crlfPath, initialCrlf, 'utf8');

    await updateFrontmatter(
      crlfPath,
      { status: 'not_started' },
      { schema: TaskFrontmatterSchema },
    );

    const afterCrlf = await fs.readFile(crlfPath, 'utf8');
    const splitAfter = splitFrontmatter(afterCrlf);
    expect(splitAfter).not.toBeNull();
    expect(splitAfter?.openEol).toBe('\r\n');
    expect(splitAfter?.body).toBe(bodyCrlf);
  });

  it('throws FrontmatterError on invalid YAML, missing delimiters, non-object YAML, and bad dates', () => {
    expect(() => parseFrontmatter('# No frontmatter')).toThrow(FrontmatterError);
    expect(() => parseFrontmatter('---\nid: T-001\n')).toThrow(FrontmatterError);
    expect(() => parseFrontmatter('---\n- item1\n- item2\n---\n')).toThrow(
      FrontmatterError,
    );
    expect(() => parseFrontmatter('---\nbad: [unclosed\n---\n')).toThrow(
      FrontmatterError,
    );
    // Duplicate YAML key rejected by strict mode
    expect(() =>
      parseFrontmatter('---\na: 1\na: 2\n---\n'),
    ).toThrow(FrontmatterError);
    // Invalid calendar date rejected by IsoDateSchema
    expect(() =>
      parseFrontmatter(
        '---\nid: ADR-001\ntitle: Bad date\nstatus: accepted\ndate: 2026-02-30\n---\n',
        AdrFrontmatterSchema,
      ),
    ).toThrow(FrontmatterError);
    // Invalid project status
    expect(() =>
      parseFrontmatter(
        '---\nid: p\nname: P\nstatus: invalid\npriority: high\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n',
        ProjectFrontmatterSchema,
      ),
    ).toThrow(FrontmatterError);
  });

  it('throws ConflictError on stale expectedHash for updateFrontmatter and writeMarkdownFile', async () => {
    const filePath = path.join(tmpDir, 'T-020-conflict.md');
    const content = serializeFrontmatter(
      {
        id: 'T-020',
        title: 'Conflict test',
        status: 'not_started',
        priority: 'medium',
        created: '2026-12-08',
        updated: '2026-12-08',
      },
      '\nInitial body.\n',
    );
    const { contentHash: hash1 } = await writeMarkdownFile(filePath, content);

    // Concurrent external edit changes on-disk hash
    await updateFrontmatter(filePath, { status: 'in_progress' });

    await expect(
      updateFrontmatter(
        filePath,
        { status: 'done' },
        { expectedHash: hash1 },
      ),
    ).rejects.toThrow(ConflictError);

    try {
      await writeMarkdownFile(filePath, 'overwritten', { expectedHash: hash1 });
      expect.fail('Expected ConflictError');
    } catch (err) {
      expect(err).toBeInstanceOf(ConflictError);
      const conflict = err as ConflictError;
      expect(conflict.filePath).toBe(filePath);
      expect(conflict.expectedHash).toBe(hash1);
      expect(conflict.actualHash).not.toBe(hash1);
    }

    // Original file on disk must remain intact
    const current = await readTaskDoc(filePath);
    expect(current.data.status).toBe('in_progress');
    expect(current.body).toBe('\nInitial body.\n');

    // No temp files left in directory
    const dirEntries = await fs.readdir(tmpDir);
    expect(dirEntries.filter((name) => name.includes('.tmp.'))).toEqual([]);
  });

  it('reads frontmatter only from multi-kilobyte documents without parsing body', async () => {
    const filePath = path.join(tmpDir, 'T-030-large.md');
    const hugeBody = '\n' + 'x'.repeat(64 * 1024) + '\n';
    const raw = serializeFrontmatter(
      {
        id: 'T-030',
        title: 'Large doc',
        status: 'not_started',
        priority: 'low',
        created: '2026-12-08',
        updated: '2026-12-08',
      },
      hugeBody,
    );
    await writeMarkdownFile(filePath, raw);

    const headerOnly = await readFrontmatterOnly(filePath, TaskFrontmatterSchema);
    expect(headerOnly.data.id).toBe('T-030');
    expect(headerOnly.data.title).toBe('Large doc');

    const fullDoc = await readMarkdownDocument(filePath, TaskFrontmatterSchema);
    expect(fullDoc.body.length).toBe(hugeBody.length);
  });

  it('cleans up temp file if atomic rename fails (e.g. target is a directory)', async () => {
    const dirAsTarget = path.join(tmpDir, 'existing-dir');
    await fs.mkdir(dirAsTarget);

    await expect(writeMarkdownFile(dirAsTarget, 'hello')).rejects.toThrow();

    const entries = await fs.readdir(tmpDir);
    expect(entries).toEqual(['existing-dir']);
  });
});
