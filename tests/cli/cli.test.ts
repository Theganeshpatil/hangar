import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listTasks,
  readTaskDoc,
} from '../../src/core/index.js';
import { createProgram } from '../../src/cli/program.js';

async function runCli(
  args: string[],
  ctx: { cwd: string; env: NodeJS.ProcessEnv },
): Promise<{ stdout: string; stderr: string }> {
  let stdout = '';
  let stderr = '';
  const program = createProgram({
    cwd: () => ctx.cwd,
    env: ctx.env,
    stdout: (chunk) => {
      stdout += chunk;
    },
    stderr: (chunk) => {
      stderr += chunk;
    },
    exitOverride: true,
  });

  await program.parseAsync(['node', 'hangar', ...args]);
  return { stdout, stderr };
}

describe('hangar CLI end-to-end integration', () => {
  let rootDir: string;
  let hangarHome: string;
  let repoDir: string;

  beforeEach(async () => {
    rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-cli-test-'));
    hangarHome = path.join(rootDir, 'hangar-home');
    repoDir = path.join(rootDir, 'demo-repo');
    await fs.mkdir(hangarHome, { recursive: true });
    await fs.mkdir(repoDir, { recursive: true });
    execFileSync('git', ['init'], { cwd: repoDir, stdio: 'ignore' });
    repoDir = await fs.realpath(repoDir);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(rootDir, { recursive: true, force: true });
  });

  it('executes full lifecycle: init, new, list (frontmatter-only), show, status, done, log', async () => {
    const env = { ...process.env, HANGAR_HOME: hangarHome };

    // 1. hangar init --mode shadow-symlink
    const initRes = await runCli(
      ['init', '--mode', 'shadow-symlink'],
      { cwd: repoDir, env },
    );
    expect(initRes.stdout).toContain('Initialized "demo-repo" (shadow-symlink)');
    expect(
      execFileSync('git', ['status', '--porcelain'], {
        cwd: repoDir,
        encoding: 'utf8',
      }).trim(),
    ).toBe('');

    // 2. hangar new
    const new1 = await runCli(
      [
        'new',
        'Build core parser',
        '--priority',
        'high',
        '--milestone',
        'M1: Core',
        '--tags',
        'core,parser',
      ],
      { cwd: repoDir, env },
    );
    expect(new1.stdout).toContain('Created T-001:');

    const new2 = await runCli(
      [
        'new',
        'Wire CLI commands',
        '--priority',
        'medium',
        '--milestone',
        'M1: Core',
        '--depends-on',
        'T-001',
      ],
      { cwd: repoDir, env },
    );
    expect(new2.stdout).toContain('Created T-002:');

    // Add an asset link + large body to T-001 to verify asset rewrite and frontmatter-only list
    const docsPath = path.join(await fs.realpath(hangarHome), 'shadow', 'demo-repo');
    const task1Path = path.join(docsPath, 'tasks', 'T-001-build-core-parser.md');
    const existingTask1 = await fs.readFile(task1Path, 'utf8');
    await fs.writeFile(
      task1Path,
      `${existingTask1}\nSee ![shot](../assets/shot.png).\n\n${'A'.repeat(32 * 1024)}\n`,
      'utf8',
    );

    // 3. Verify hangar list reads frontmatter only without fs.readFile on task files
    const readFileSpy = vi.spyOn(fs, 'readFile');
    const listTable = await runCli(['list'], { cwd: repoDir, env });
    expect(listTable.stdout).toContain('T-001');
    expect(listTable.stdout).toContain('T-002');
    expect(listTable.stdout).toContain('Build core parser');

    const taskReadCalls = readFileSpy.mock.calls.filter(([fileArg]) =>
      String(fileArg).includes(`${path.sep}tasks${path.sep}`),
    );
    expect(taskReadCalls).toHaveLength(0);
    readFileSpy.mockRestore();

    // JSON & filter output
    const listFiltered = await runCli(
      ['list', '--status', 'not_started', '--milestone', 'm1', '--json'],
      { cwd: repoDir, env },
    );
    const parsedList = JSON.parse(listFiltered.stdout) as Array<{ id: string }>;
    expect(parsedList.map((t) => t.id)).toEqual(['T-001', 'T-002']);

    // 4. hangar show & hangar status
    const shown = await runCli(['show', 'T-001'], { cwd: repoDir, env });
    expect(shown.stdout).toContain('id: T-001');
    expect(shown.stdout).toContain('![shot](../assets/shot.png)');

    const statusOut = await runCli(['status', 'T-001', 'in_progress'], {
      cwd: repoDir,
      env,
    });
    expect(statusOut.stdout.trim()).toBe('T-001 -> in_progress');

    // 5. hangar done (archives, rewrites asset link, prepends progress.md)
    const doneOut = await runCli(
      ['done', 'T-001', '--note', 'Shipped parser', '--commit', 'abc1234'],
      { cwd: repoDir, env },
    );
    expect(doneOut.stdout).toContain('Archived T-001 ->');

    await expect(fs.stat(task1Path)).rejects.toThrow();
    const archivedTask1Path = path.join(
      docsPath,
      'tasks',
      'archive',
      'T-001-build-core-parser.md',
    );
    const archivedDoc = await readTaskDoc(archivedTask1Path);
    expect(archivedDoc.data.status).toBe('done');
    expect(archivedDoc.data.completed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(archivedDoc.data.commit).toBe('abc1234');
    expect(archivedDoc.body).toContain('![shot](../../assets/shot.png)');

    // 6. hangar done --no-archive keeps T-002 in tasks/
    const doneNoArchive = await runCli(
      ['done', 'T-002', '--no-archive', '--note', 'Completed in place'],
      { cwd: repoDir, env },
    );
    expect(doneNoArchive.stdout).toContain('Completed T-002 ->');
    const activeRemaining = await listTasks(docsPath);
    expect(activeRemaining.map((t) => `${t.id}:${t.status}`)).toEqual([
      'T-002:done',
    ]);

    // 7. hangar log prepends newest entry right under # Progress Log
    await runCli(['log', 'Milestone M1 wrapped up'], { cwd: repoDir, env });
    const progressMd = await fs.readFile(
      path.join(docsPath, 'progress.md'),
      'utf8',
    );
    const lines = progressMd.trim().split('\n');
    expect(lines[0]).toBe('# Progress Log');
    expect(lines[2]).toContain('Milestone M1 wrapped up');
    expect(lines[3]).toContain('(`T-002`) Completed in place');
    expect(lines[4]).toContain('(`T-001`) Shipped parser (`abc1234`)');
  });

  it('supports hangar import in a standalone docs/ repository and built CLI entrypoint', async () => {
    const env = { ...process.env, HANGAR_HOME: hangarHome };
    await fs.mkdir(path.join(repoDir, 'docs', 'tasks'), { recursive: true });
    await fs.writeFile(
      path.join(repoDir, 'docs', 'project.md'),
      '---\nid: imported-app\nname: Imported App\nstatus: active\npriority: medium\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n',
      'utf8',
    );

    const imported = await runCli(['import', '.'], { cwd: repoDir, env });
    expect(imported.stdout).toContain('Imported "imported-app" (in-repo)');

    // Verify compiled dist/cli/index.js executable works end-to-end
    const binPath = path.resolve(process.cwd(), 'dist', 'cli', 'index.js');
    const helpOut = execFileSync(process.execPath, [binPath, '--help'], {
      env,
      encoding: 'utf8',
    });
    expect(helpOut).toContain('Usage: hangar');
    expect(helpOut).toContain('done');

    const listOut = execFileSync(
      process.execPath,
      [binPath, 'list', '--json'],
      {
        cwd: repoDir,
        env,
        encoding: 'utf8',
      },
    );
    expect(JSON.parse(listOut)).toEqual([]);
  });

  it('wires hangar ui --port option and defaults to config port without auto-opening browser', async () => {
    const env = { ...process.env, HANGAR_HOME: hangarHome };
    const calls: Array<{ port: number }> = [];

    const runUi = async (args: string[]) => {
      let stdout = '';
      const program = createProgram({
        cwd: () => repoDir,
        env,
        stdout: (chunk) => {
          stdout += chunk;
        },
        stderr: () => {},
        exitOverride: true,
        startUi: async ({ port }) => {
          calls.push({ port });
          return {
            url: `http://127.0.0.1:${port}`,
            projectCount: 0,
            close: async () => {},
          };
        },
      });
      await program.parseAsync(['node', 'hangar', ...args]);
      return stdout;
    };

    const defaultOut = await runUi(['ui']);
    expect(defaultOut.trim()).toBe(
      'Hangar Hub listening on http://127.0.0.1:4747 (0 project(s))',
    );

    const customOut = await runUi(['ui', '--port', '4899']);
    expect(customOut.trim()).toBe(
      'Hangar Hub listening on http://127.0.0.1:4899 (0 project(s))',
    );
    expect(calls).toEqual([{ port: 4747 }, { port: 4899 }]);

    await expect(runUi(['ui', '--port', '99999'])).rejects.toThrow(
      /Invalid port/,
    );
  });
});
