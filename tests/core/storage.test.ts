import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  NotFoundError,
  StorageError,
  ensureGitInfoExclude,
  importProject,
  initProject,
  readConfig,
  readProjectDoc,
  resolveActiveProject,
} from '../../src/core/index.js';

function gitStatusPorcelain(repoDir: string): string {
  return execFileSync('git', ['status', '--porcelain'], {
    cwd: repoDir,
    encoding: 'utf8',
  }).trim();
}

async function createTempGitRepo(parent: string, name: string): Promise<string> {
  const repoDir = path.join(parent, name);
  await fs.mkdir(repoDir, { recursive: true });
  execFileSync('git', ['init'], { cwd: repoDir, stdio: 'ignore' });
  return fs.realpath(repoDir);
}

describe('storage modes (in-repo, shadow, shadow-symlink) & import', () => {
  let rootDir: string;
  let hangarHome: string;

  beforeEach(async () => {
    rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-storage-test-'));
    hangarHome = path.join(rootDir, 'hangar-home');
    await fs.mkdir(hangarHome, { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(rootDir, { recursive: true, force: true });
  });

  it('scaffolds in-repo mode under <repo>/docs and registers canonical paths', async () => {
    const repoDir = await createTempGitRepo(rootDir, 'solo-repo');
    const env = { HANGAR_HOME: hangarHome };

    const res = await initProject(repoDir, {
      mode: 'in-repo',
      configOptions: { env },
    });

    expect(res.project.id).toBe('solo-repo');
    expect(res.project.mode).toBe('in-repo');
    expect(res.project.docsPath).toBe(path.join(repoDir, 'docs'));
    expect(res.created.symlinkCreated).toBe(false);
    expect(res.created.gitExcludeUpdated).toBe(false);

    const projectDoc = await readProjectDoc(
      path.join(res.project.docsPath, 'project.md'),
    );
    expect(projectDoc.data.id).toBe('solo-repo');

    await expect(
      fs.stat(path.join(res.project.docsPath, 'tasks', 'archive')),
    ).resolves.toBeDefined();
    await expect(
      fs.stat(path.join(res.project.docsPath, 'decisions')),
    ).resolves.toBeDefined();
    await expect(
      fs.stat(path.join(res.project.docsPath, 'assets')),
    ).resolves.toBeDefined();
    await expect(
      fs.stat(path.join(res.project.docsPath, 'progress.md')),
    ).resolves.toBeDefined();

    const cfg = await readConfig({ env });
    expect(cfg.projects).toHaveLength(1);
    expect(cfg.projects[0]?.docsPath).toBe(path.join(repoDir, 'docs'));
  });

  it('scaffolds shadow mode with zero files inside repoPath and clean git status', async () => {
    const repoDir = await createTempGitRepo(rootDir, 'team-shadow');
    const env = { HANGAR_HOME: hangarHome };

    const res = await initProject(repoDir, {
      mode: 'shadow',
      configOptions: { env },
    });

    expect(res.project.mode).toBe('shadow');
    expect(res.project.docsPath).toBe(
      path.join(await fs.realpath(hangarHome), 'shadow', 'team-shadow'),
    );
    expect(await fs.readdir(repoDir)).toEqual(['.git']);
    expect(gitStatusPorcelain(repoDir)).toBe('');
  });

  it('scaffolds shadow-symlink mode, updates .git/info/exclude idempotently, and keeps git status clean', async () => {
    const repoDir = await createTempGitRepo(rootDir, 'team-symlink');
    const env = { HANGAR_HOME: hangarHome };

    const res = await initProject(repoDir, {
      mode: 'shadow-symlink',
      configOptions: { env },
    });

    expect(res.project.mode).toBe('shadow-symlink');
    expect(res.created.symlinkCreated).toBe(true);
    expect(res.created.gitExcludeUpdated).toBe(true);

    const dotHangar = path.join(repoDir, '.hangar');
    const linkStat = await fs.lstat(dotHangar);
    expect(linkStat.isSymbolicLink()).toBe(true);
    expect(await fs.realpath(dotHangar)).toBe(res.project.docsPath);
    expect(res.project.docsPath).toBe(
      path.join(await fs.realpath(hangarHome), 'shadow', 'team-symlink'),
    );

    // Git status must remain completely clean
    expect(gitStatusPorcelain(repoDir)).toBe('');

    // Re-running ensureGitInfoExclude must be idempotent
    expect(await ensureGitInfoExclude(repoDir, '.hangar')).toBe(false);
    const excludeContent = await fs.readFile(
      path.join(repoDir, '.git', 'info', 'exclude'),
      'utf8',
    );
    const matches = excludeContent
      .split(/\r?\n/)
      .filter((line) => line.trim() === '.hangar');
    expect(matches).toHaveLength(1);
  });

  it('aborts cleanly if a real non-symlink .hangar directory already exists', async () => {
    const repoDir = await createTempGitRepo(rootDir, 'conflict-repo');
    const env = { HANGAR_HOME: hangarHome };
    await fs.mkdir(path.join(repoDir, '.hangar', 'keep'), { recursive: true });

    await expect(
      initProject(repoDir, {
        mode: 'shadow-symlink',
        configOptions: { env },
      }),
    ).rejects.toThrow(StorageError);

    const cfg = await readConfig({ env });
    expect(cfg.projects).toEqual([]);
  });

  it('imports existing docs/ and .hangar/ symlink projects and resolves cwd accurately', async () => {
    const env = { HANGAR_HOME: hangarHome };
    const repoOne = await createTempGitRepo(rootDir, 'app');
    const repoTwo = await createTempGitRepo(rootDir, 'app2');

    await fs.mkdir(path.join(repoOne, 'docs', 'tasks'), { recursive: true });
    await fs.writeFile(
      path.join(repoOne, 'docs', 'project.md'),
      '---\nid: app-main\nname: App Main\nstatus: active\npriority: high\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n',
      'utf8',
    );

    const importedOne = await importProject(repoOne, { configOptions: { env } });
    expect(importedOne.id).toBe('app-main');
    expect(importedOne.mode).toBe('in-repo');

    // Shadow-symlink layout for repoTwo
    const shadowTarget = path.join(hangarHome, 'shadow', 'app-two');
    await fs.mkdir(path.join(shadowTarget, 'tasks'), { recursive: true });
    await fs.writeFile(
      path.join(shadowTarget, 'project.md'),
      '---\nid: app-two\nname: App Two\nstatus: planning\npriority: medium\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n',
      'utf8',
    );
    await fs.symlink(shadowTarget, path.join(repoTwo, '.hangar'), 'dir');

    const importedTwo = await importProject(repoTwo, { configOptions: { env } });
    expect(importedTwo.id).toBe('app-two');
    expect(importedTwo.mode).toBe('shadow-symlink');
    expect(importedTwo.docsPath).toBe(await fs.realpath(shadowTarget));

    // Boundary check: repoTwo must resolve to app-two, NOT app-main
    const subDirTwo = path.join(repoTwo, 'packages', 'web');
    await fs.mkdir(subDirTwo, { recursive: true });
    const resolved = await resolveActiveProject({
      cwd: subDirTwo,
      configOptions: { env },
    });
    expect(resolved.project.id).toBe('app-two');

    await expect(
      resolveActiveProject({
        cwd: rootDir,
        configOptions: { env },
      }),
    ).rejects.toThrow(NotFoundError);
  });
});
