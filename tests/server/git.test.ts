import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  GitStatusReader,
  parseGitLastCommit,
  parseGitPorcelain,
} from '../../src/server/git.js';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Hangar Test',
      GIT_AUTHOR_EMAIL: 'test@hangar.local',
      GIT_COMMITTER_NAME: 'Hangar Test',
      GIT_COMMITTER_EMAIL: 'test@hangar.local',
    },
  });
}

describe('GitStatusReader', () => {
  let rootDir: string;
  let repoDir: string;
  let plainDir: string;

  beforeEach(async () => {
    rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-git-test-'));
    repoDir = path.join(rootDir, 'git-repo');
    plainDir = path.join(rootDir, 'non-git');
    await fs.mkdir(repoDir, { recursive: true });
    await fs.mkdir(plainDir, { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(rootDir, { recursive: true, force: true });
  });

  it('parses porcelain lines and last commit format accurately', () => {
    const porcelain = [
      'M  staged.ts',
      ' M unstaged.ts',
      'MM both.ts',
      '?? untracked.md',
    ].join('\n');
    expect(parseGitPorcelain(porcelain)).toEqual({
      dirty: true,
      changedCount: 4,
      stagedCount: 2,
      unstagedCount: 2,
      untrackedCount: 1,
    });

    expect(parseGitLastCommit('1765160000|feat: initial hub\n')).toEqual({
      lastCommitTimestamp: 1765160000,
      lastCommitSubject: 'feat: initial hub',
    });
    expect(parseGitLastCommit('')).toEqual({
      lastCommitTimestamp: null,
      lastCommitSubject: null,
    });
  });

  it('falls back gracefully for non-git directories and unborn repos', async () => {
    const reader = new GitStatusReader({ maxConcurrency: 2 });

    const nonGit = await reader.readStatus(plainDir);
    expect(nonGit.isGitRepo).toBe(false);
    expect(nonGit.branch).toBeNull();
    expect(nonGit.dirty).toBe(false);
    expect(nonGit.lastCommitTimestamp).toBeNull();

    git(repoDir, 'init', '-b', 'main');
    const unborn = await reader.readStatus(repoDir);
    expect(unborn.isGitRepo).toBe(true);
    expect(unborn.branch).toBe('main');
    expect(unborn.dirty).toBe(false);
    expect(unborn.lastCommitTimestamp).toBeNull();
  });

  it('reads branch, clean/dirty counts, and last commit across concurrent calls', async () => {
    git(repoDir, 'init', '-b', 'main');
    await fs.writeFile(path.join(repoDir, 'index.ts'), 'export const x = 1;\n');
    git(repoDir, 'add', 'index.ts');
    git(repoDir, 'commit', '-m', 'Initial commit');

    const reader = new GitStatusReader({ maxConcurrency: 2 });
    const clean = await reader.readStatus(repoDir);
    expect(clean.isGitRepo).toBe(true);
    expect(clean.branch).toBe('main');
    expect(clean.dirty).toBe(false);
    expect(clean.changedCount).toBe(0);
    expect(clean.lastCommitSubject).toBe('Initial commit');
    expect(typeof clean.lastCommitTimestamp).toBe('number');

    await fs.writeFile(path.join(repoDir, 'index.ts'), 'export const x = 2;\n');
    await fs.writeFile(path.join(repoDir, 'notes.md'), '# Notes\n');

    const results = await Promise.all([
      reader.readStatus(repoDir),
      reader.readStatus(repoDir),
      reader.readStatus(plainDir),
      reader.readStatus(repoDir),
    ]);

    expect(results[0]!.dirty).toBe(true);
    expect(results[0]!.unstagedCount).toBe(1);
    expect(results[0]!.untrackedCount).toBe(1);
    expect(results[2]!.isGitRepo).toBe(false);
  });
});
