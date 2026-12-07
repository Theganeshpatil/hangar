import fs from 'node:fs/promises';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import type { ProjectEntry } from '../core/schemas.js';

export interface HubWatcherOptions {
  configPath: string;
  debounceMs?: number;
  onFileChange: (projectId: string, filePath: string) => void | Promise<void>;
  onConfigChange: () => void | Promise<void>;
  onError?: (err: unknown) => void;
}

interface WatchedProject {
  projectId: string;
  canonicalDocsPath: string;
  watcher: FSWatcher;
  ready: Promise<void>;
}

function waitForReady(watcher: FSWatcher): Promise<void> {
  if (watcher.readyEmitted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const onReady = () => {
      watcher.off('error', onReady);
      resolve();
    };
    watcher.once('ready', onReady);
    watcher.once('error', onReady);
  });
}

/**
 * Watches each project's canonical `docsPath` (never `.hangar` symlinks) plus
 * `config.json`'s parent directory for live project additions/removals.
 */
export class HubWatcher {
  private readonly configPath: string;
  private readonly configDir: string;
  private readonly configFileName: string;
  private readonly debounceMs: number;
  private readonly onFileChange: HubWatcherOptions['onFileChange'];
  private readonly onConfigChange: HubWatcherOptions['onConfigChange'];
  private readonly onError?: (err: unknown) => void;

  private readonly projectWatchers = new Map<string, WatchedProject>();
  private readonly fileTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private configWatcher: FSWatcher | null = null;
  private configWatcherReady: Promise<void> | null = null;
  private configTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(options: HubWatcherOptions) {
    this.configPath = path.resolve(options.configPath);
    this.configDir = path.dirname(this.configPath);
    this.configFileName = path.basename(this.configPath);
    this.debounceMs = options.debounceMs ?? 75;
    this.onFileChange = options.onFileChange;
    this.onConfigChange = options.onConfigChange;
    this.onError = options.onError;
  }

  async startConfigWatcher(): Promise<void> {
    if (this.closed || this.configWatcher) {
      return;
    }

    await fs.mkdir(this.configDir, { recursive: true });
    const watcher = chokidar.watch(this.configDir, {
      ignoreInitial: true,
      followSymlinks: false,
      depth: 0,
      ignorePermissionErrors: true,
    });

    const handleConfigFsEvent = (changedPath: string) => {
      if (this.closed) {
        return;
      }
      if (path.basename(changedPath) !== this.configFileName) {
        return;
      }
      if (this.configTimer) {
        clearTimeout(this.configTimer);
      }
      this.configTimer = setTimeout(() => {
        this.configTimer = null;
        if (this.closed) {
          return;
        }
        Promise.resolve(this.onConfigChange()).catch((err) => {
          this.onError?.(err);
        });
      }, this.debounceMs);
    };

    watcher.on('add', handleConfigFsEvent);
    watcher.on('change', handleConfigFsEvent);
    watcher.on('unlink', handleConfigFsEvent);
    watcher.on('error', (err) => this.onError?.(err));

    this.configWatcher = watcher;
    this.configWatcherReady = waitForReady(watcher);
    await this.configWatcherReady;
  }

  async syncProjects(entries: readonly ProjectEntry[]): Promise<void> {
    if (this.closed) {
      return;
    }

    const desired = new Map<string, string>();
    for (const entry of entries) {
      let canonicalDocsPath = path.resolve(entry.docsPath);
      try {
        canonicalDocsPath = await fs.realpath(entry.docsPath);
      } catch {
        // Project directory might not exist yet; keep resolved path.
      }
      desired.set(entry.id, canonicalDocsPath);
    }

    // Remove watchers for deleted or relocated projects.
    for (const [projectId, existing] of [...this.projectWatchers.entries()]) {
      const nextDocsPath = desired.get(projectId);
      if (!nextDocsPath || nextDocsPath !== existing.canonicalDocsPath) {
        this.projectWatchers.delete(projectId);
        this.clearTimersForProject(projectId);
        await existing.watcher.close().catch(() => {});
      }
    }

    // Add watchers for new or relocated projects.
    for (const [projectId, canonicalDocsPath] of desired.entries()) {
      if (this.projectWatchers.has(projectId)) {
        continue;
      }

      try {
        const stat = await fs.stat(canonicalDocsPath);
        if (!stat.isDirectory()) {
          continue;
        }
      } catch {
        continue;
      }

      const watcher = chokidar.watch(canonicalDocsPath, {
        ignoreInitial: true,
        followSymlinks: false,
        ignorePermissionErrors: true,
        ignored: (candidatePath, stats) => {
          const rel = path.relative(canonicalDocsPath, candidatePath);
          if (!rel || rel === '.') {
            return false;
          }
          if (rel.startsWith('..') || path.isAbsolute(rel)) {
            return true;
          }
          const segments = rel.split(path.sep);
          if (
            segments.some((seg) => seg.startsWith('.') || seg.includes('.tmp.'))
          ) {
            return true;
          }
          if (segments[0] === 'assets') {
            return true;
          }
          if (stats?.isFile() && !candidatePath.endsWith('.md')) {
            return true;
          }
          return false;
        },
      });

      const handleEvent = (eventName: string, filePath: string) => {
        if (this.closed) {
          return;
        }
        if (
          eventName !== 'add' &&
          eventName !== 'change' &&
          eventName !== 'unlink'
        ) {
          return;
        }
        if (!filePath.endsWith('.md')) {
          return;
        }
        const rel = path.relative(canonicalDocsPath, filePath);
        if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
          return;
        }
        const segments = rel.split(path.sep);
        if (
          segments.some((seg) => seg.startsWith('.') || seg.includes('.tmp.'))
        ) {
          return;
        }
        this.scheduleFileChange(projectId, filePath);
      };

      watcher.on('all', handleEvent);
      watcher.on('error', (err) => this.onError?.(err));

      const ready = waitForReady(watcher);
      this.projectWatchers.set(projectId, {
        projectId,
        canonicalDocsPath,
        watcher,
        ready,
      });
    }

    await this.waitUntilReady();
  }

  private scheduleFileChange(projectId: string, filePath: string): void {
    const key = `${projectId}::${filePath}`;
    const existingTimer = this.fileTimers.get(key);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(() => {
      this.fileTimers.delete(key);
      if (this.closed) {
        return;
      }
      Promise.resolve(this.onFileChange(projectId, filePath)).catch((err) => {
        this.onError?.(err);
      });
    }, this.debounceMs);

    this.fileTimers.set(key, timer);
  }

  private clearTimersForProject(projectId: string): void {
    const prefix = `${projectId}::`;
    for (const [key, timer] of [...this.fileTimers.entries()]) {
      if (key.startsWith(prefix)) {
        clearTimeout(timer);
        this.fileTimers.delete(key);
      }
    }
  }

  async waitUntilReady(): Promise<void> {
    const waits: Array<Promise<void>> = [];
    if (this.configWatcherReady) {
      waits.push(this.configWatcherReady);
    }
    for (const entry of this.projectWatchers.values()) {
      waits.push(entry.ready);
    }
    await Promise.all(waits);
  }

  async close(): Promise<void> {
    this.closed = true;

    if (this.configTimer) {
      clearTimeout(this.configTimer);
      this.configTimer = null;
    }
    for (const timer of this.fileTimers.values()) {
      clearTimeout(timer);
    }
    this.fileTimers.clear();

    const closers: Array<Promise<void>> = [];
    if (this.configWatcher) {
      closers.push(this.configWatcher.close().catch(() => {}));
      this.configWatcher = null;
    }
    for (const entry of this.projectWatchers.values()) {
      closers.push(entry.watcher.close().catch(() => {}));
    }
    this.projectWatchers.clear();
    await Promise.all(closers);
  }
}
