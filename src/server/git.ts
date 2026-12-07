import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface GitStatus {
  isGitRepo: boolean;
  branch: string | null;
  dirty: boolean;
  changedCount: number;
  stagedCount: number;
  unstagedCount: number;
  untrackedCount: number;
  lastCommitTimestamp: number | null;
  lastCommitSubject: string | null;
  updatedAt: string;
}

export interface GitStatusReaderOptions {
  maxConcurrency?: number;
  timeoutMs?: number;
}

class AsyncSemaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly maxConcurrency: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrency) {
      await new Promise<void>((resolve) => {
        this.queue.push(resolve);
      });
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) {
        next();
      }
    }
  }
}

export function parseGitPorcelain(output: string): {
  dirty: boolean;
  changedCount: number;
  stagedCount: number;
  unstagedCount: number;
  untrackedCount: number;
} {
  const lines = output
    .split(/\r?\n/)
    .filter((line) => line.length >= 2);

  let stagedCount = 0;
  let unstagedCount = 0;
  let untrackedCount = 0;

  for (const line of lines) {
    const x = line[0] ?? ' ';
    const y = line[1] ?? ' ';
    if (x === '?' && y === '?') {
      untrackedCount += 1;
      continue;
    }
    if (x !== ' ') {
      stagedCount += 1;
    }
    if (y !== ' ') {
      unstagedCount += 1;
    }
  }

  const changedCount = lines.length;
  return {
    dirty: changedCount > 0,
    changedCount,
    stagedCount,
    unstagedCount,
    untrackedCount,
  };
}

export function parseGitLastCommit(output: string): {
  lastCommitTimestamp: number | null;
  lastCommitSubject: string | null;
} {
  const trimmed = output.trim();
  if (!trimmed) {
    return { lastCommitTimestamp: null, lastCommitSubject: null };
  }
  const sepIndex = trimmed.indexOf('|');
  if (sepIndex === -1) {
    return { lastCommitTimestamp: null, lastCommitSubject: null };
  }
  const rawTs = trimmed.slice(0, sepIndex).trim();
  const subject = trimmed.slice(sepIndex + 1).trim();
  const parsedTs = Number.parseInt(rawTs, 10);

  return {
    lastCommitTimestamp: Number.isFinite(parsedTs) ? parsedTs : null,
    lastCommitSubject: subject.length > 0 ? subject : null,
  };
}

/**
 * Read-only Git metadata reader using `git rev-parse`, `git status --porcelain`,
 * and `git log -1` with bounded concurrency and non-repo fallback.
 */
export class GitStatusReader {
  private readonly semaphore: AsyncSemaphore;
  private readonly timeoutMs: number;

  constructor(options?: GitStatusReaderOptions) {
    const maxConcurrency = Math.max(1, options?.maxConcurrency ?? 4);
    this.semaphore = new AsyncSemaphore(maxConcurrency);
    this.timeoutMs = options?.timeoutMs ?? 5000;
  }

  private async execGit(repoPath: string, args: string[]): Promise<string> {
    const { stdout } = await execFileAsync('git', args, {
      cwd: repoPath,
      encoding: 'utf8',
      timeout: this.timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_OPTIONAL_LOCKS: '0',
      },
    });
    return stdout;
  }

  async readStatus(repoPath: string): Promise<GitStatus> {
    return this.semaphore.run(async () => {
      const updatedAt = new Date().toISOString();

      let insideWorkTree = false;
      try {
        const res = await this.execGit(repoPath, [
          'rev-parse',
          '--is-inside-work-tree',
        ]);
        insideWorkTree = res.trim() === 'true';
      } catch {
        insideWorkTree = false;
      }

      if (!insideWorkTree) {
        return {
          isGitRepo: false,
          branch: null,
          dirty: false,
          changedCount: 0,
          stagedCount: 0,
          unstagedCount: 0,
          untrackedCount: 0,
          lastCommitTimestamp: null,
          lastCommitSubject: null,
          updatedAt,
        };
      }

      let branch: string | null = null;
      try {
        const branchRaw = await this.execGit(repoPath, [
          'rev-parse',
          '--abbrev-ref',
          'HEAD',
        ]);
        branch = branchRaw.trim() || null;
      } catch {
        try {
          const symbolicRaw = await this.execGit(repoPath, [
            'symbolic-ref',
            '--short',
            'HEAD',
          ]);
          branch = symbolicRaw.trim() || null;
        } catch {
          branch = null;
        }
      }

      let porcelainRaw = '';
      try {
        porcelainRaw = await this.execGit(repoPath, ['status', '--porcelain']);
      } catch {
        porcelainRaw = '';
      }
      const counts = parseGitPorcelain(porcelainRaw);

      let lastCommitTimestamp: number | null = null;
      let lastCommitSubject: string | null = null;
      try {
        const logRaw = await this.execGit(repoPath, [
          'log',
          '-1',
          '--format=%ct|%s',
        ]);
        const parsedLog = parseGitLastCommit(logRaw);
        lastCommitTimestamp = parsedLog.lastCommitTimestamp;
        lastCommitSubject = parsedLog.lastCommitSubject;
      } catch {
        // Unborn repo with zero commits: still a valid Git repo, null commit info.
      }

      return {
        isGitRepo: true,
        branch,
        ...counts,
        lastCommitTimestamp,
        lastCommitSubject,
        updatedAt,
      };
    });
  }
}
