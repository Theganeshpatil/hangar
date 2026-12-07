import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PathTraversalError } from '../../src/core/errors.js';
import {
  hasRawTraversalSegment,
  normalizeRelativePath,
  resolveSafeAssetPath,
  resolveSafePath,
  resolveSafeRepoReadme,
} from '../../src/server/security.js';

describe('server security path-traversal guards', () => {
  let rootDir: string;
  let docsDir: string;
  let repoDir: string;
  let outsideDir: string;
  let outsideFile: string;

  beforeEach(async () => {
    rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-sec-test-'));
    docsDir = path.join(rootDir, 'repo', 'docs');
    repoDir = path.join(rootDir, 'repo');
    outsideDir = path.join(rootDir, 'outside');
    outsideFile = path.join(outsideDir, 'secret.md');

    await fs.mkdir(path.join(docsDir, 'guides'), { recursive: true });
    await fs.mkdir(path.join(docsDir, 'assets'), { recursive: true });
    await fs.mkdir(outsideDir, { recursive: true });

    await fs.writeFile(path.join(docsDir, 'guides', 'intro.md'), '# Intro\n');
    await fs.writeFile(path.join(docsDir, 'assets', 'ok.png'), 'pngbytes');
    await fs.writeFile(outsideFile, 'TOP SECRET\n');
  });

  afterEach(async () => {
    await fs.rm(rootDir, { recursive: true, force: true });
  });

  it('normalizes valid relative paths and rejects traversal / bad characters', () => {
    expect(normalizeRelativePath('guides/intro.md')).toBe('guides/intro.md');
    expect(normalizeRelativePath('project.md')).toBe('project.md');

    for (const bad of [
      '',
      '/etc/passwd',
      '../secret.md',
      'guides/../../secret.md',
      './project.md',
      'guides/./intro.md',
      'guides\\intro.md',
      'guides/intro.md\0.png',
      'C:/secret.md',
      'guides//intro.md',
    ]) {
      expect(() => normalizeRelativePath(bad)).toThrow(PathTraversalError);
    }
  });

  it('resolves valid paths inside docsDir and blocks symlink escapes + broken symlinks', async () => {
    const resolved = await resolveSafePath(docsDir, 'guides/intro.md');
    expect(resolved).toBe(await fs.realpath(path.join(docsDir, 'guides', 'intro.md')));

    const allowNew = await resolveSafePath(docsDir, 'guides/new-doc.md', {
      allowMissing: true,
    });
    expect(allowNew).toBe(
      path.join(await fs.realpath(docsDir), 'guides', 'new-doc.md'),
    );

    // Symlink pointing outside docsDir
    await fs.symlink(outsideFile, path.join(docsDir, 'escape.md'));
    await expect(resolveSafePath(docsDir, 'escape.md')).rejects.toThrow(
      PathTraversalError,
    );

    // Directory symlink pointing outside docsDir
    await fs.symlink(outsideDir, path.join(docsDir, 'escape-dir'), 'dir');
    await expect(resolveSafePath(docsDir, 'escape-dir/secret.md')).rejects.toThrow(
      PathTraversalError,
    );
    await expect(
      resolveSafePath(docsDir, 'escape-dir/new.md', { allowMissing: true }),
    ).rejects.toThrow(PathTraversalError);

    // Broken symlink
    await fs.symlink(
      path.join(outsideDir, 'missing.md'),
      path.join(docsDir, 'broken.md'),
    );
    await expect(resolveSafePath(docsDir, 'broken.md')).rejects.toThrow(
      PathTraversalError,
    );
  });

  it('confines asset paths strictly to <docsPath>/assets/', async () => {
    const ok = await resolveSafeAssetPath(docsDir, 'ok.png');
    expect(ok).toBe(await fs.realpath(path.join(docsDir, 'assets', 'ok.png')));

    for (const bad of ['', '.', '..', 'sub/ok.png', '..\\ok.png', 'ok\0.png']) {
      await expect(resolveSafeAssetPath(docsDir, bad)).rejects.toThrow(
        PathTraversalError,
      );
    }

    await fs.symlink(outsideFile, path.join(docsDir, 'assets', 'evil.png'));
    await expect(resolveSafeAssetPath(docsDir, 'evil.png')).rejects.toThrow(
      PathTraversalError,
    );
  });

  it('validates repo README.md confinement and rejects escaping symlinks', async () => {
    expect(await resolveSafeRepoReadme(repoDir)).toBeNull();

    await fs.writeFile(path.join(repoDir, 'README.md'), '# Repo\n');
    expect(await resolveSafeRepoReadme(repoDir)).toBe(
      await fs.realpath(path.join(repoDir, 'README.md')),
    );

    await fs.unlink(path.join(repoDir, 'README.md'));
    await fs.symlink(outsideFile, path.join(repoDir, 'README.md'));
    await expect(resolveSafeRepoReadme(repoDir)).rejects.toThrow(
      PathTraversalError,
    );
  });

  it('detects raw and percent-encoded path traversal segments', () => {
    expect(hasRawTraversalSegment('/api/projects/p/docs/guides/intro.md')).toBe(
      false,
    );
    expect(hasRawTraversalSegment('/api/projects/p/docs/../../etc/passwd')).toBe(
      true,
    );
    expect(hasRawTraversalSegment('/api/projects/p/docs/%2e%2e/secret.md')).toBe(
      true,
    );
    expect(hasRawTraversalSegment('/api/projects/p/docs/%5csecret.md')).toBe(
      true,
    );
    expect(hasRawTraversalSegment('/api/projects/p/docs/bad%00.md')).toBe(true);
  });
});
