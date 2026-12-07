import fs from 'node:fs/promises';
import path from 'node:path';

export interface GeneralDocEntry {
  /** POSIX-normalized path relative to `docsPath` (e.g. `architecture.md` or `guides/setup.md`). */
  relativePath: string;
  /** Canonical absolute filesystem path. */
  absolutePath: string;
  /** File basename (e.g. `architecture.md`). */
  name: string;
}

const EXCLUDED_ROOT_FILES = new Set(['project.md', 'progress.md']);
const EXCLUDED_ROOT_DIRS = new Set(['tasks', 'decisions']);

/**
 * Recursively discovers all non-task Markdown files under `docsPath` for the Hub's Docs tab,
 * excluding root `project.md`, `progress.md`, `tasks/`, `decisions/`, dotfiles/dotdirs, and symlinks.
 */
export async function listGeneralDocs(
  docsPath: string,
): Promise<GeneralDocEntry[]> {
  const results: GeneralDocEntry[] = [];

  async function walk(currentDir: string, relDir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT' && relDir === '') {
        return;
      }
      throw err;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) {
        continue;
      }

      if (entry.isDirectory()) {
        if (relDir === '' && EXCLUDED_ROOT_DIRS.has(entry.name)) {
          continue;
        }
        const nextRel = relDir ? `${relDir}/${entry.name}` : entry.name;
        await walk(path.join(currentDir, entry.name), nextRel);
        continue;
      }

      if (!entry.isFile() || !entry.name.endsWith('.md')) {
        continue;
      }

      if (relDir === '' && EXCLUDED_ROOT_FILES.has(entry.name)) {
        continue;
      }

      const relativePath = relDir ? `${relDir}/${entry.name}` : entry.name;
      results.push({
        relativePath,
        absolutePath: path.join(currentDir, entry.name),
        name: entry.name,
      });
    }
  }

  await walk(docsPath, '');

  results.sort((a, b) =>
    a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0,
  );
  return results;
}
