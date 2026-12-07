import fs from 'node:fs/promises';
import path from 'node:path';
import { atomicWriteFile } from './atomic.js';

export interface ProgressEntryInput {
  summary: string;
  date?: string;
  taskId?: string;
  commit?: string;
}

/** Formats a Date in local time as `YYYY-MM-DD`. */
export function formatLocalIsoDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Formats a `progress.md` bullet entry per `docs/file-contract.md`. */
export function formatProgressEntry(input: ProgressEntryInput): string {
  const date = input.date ?? formatLocalIsoDate();
  const taskPrefix = input.taskId ? `(\`${input.taskId}\`) ` : '';
  const commitSuffix = input.commit ? ` (\`${input.commit}\`)` : '';
  return `- **${date}** — ${taskPrefix}${input.summary.trim()}${commitSuffix}`;
}

/**
 * Prepends a dated entry directly beneath `# Progress Log` in `<docsPath>/progress.md`
 * (creating the file if missing) via an atomic temp-file + `rename()` write.
 */
export async function prependProgressEntry(
  docsPath: string,
  input: ProgressEntryInput,
): Promise<{ filePath: string; line: string }> {
  const filePath = path.join(docsPath, 'progress.md');
  const line = formatProgressEntry(input);

  let existing: string | null = null;
  try {
    existing = await fs.readFile(filePath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }

  if (existing === null) {
    const content = `# Progress Log\n\n${line}\n`;
    await atomicWriteFile(filePath, content);
    return { filePath, line };
  }

  const eol = existing.includes('\r\n') ? '\r\n' : '\n';
  const headingMatch = /^#\s+Progress Log[ \t]*(\r?\n|$)/m.exec(existing);

  let nextContent: string;
  if (headingMatch) {
    const afterHeadingIdx = headingMatch.index + headingMatch[0].length;
    const before = existing.slice(0, headingMatch.index);
    const headingLine = `# Progress Log`;
    const rest = existing.slice(afterHeadingIdx).replace(/^(?:\r?\n)+/, '');
    nextContent =
      rest.length > 0
        ? `${before}${headingLine}${eol}${eol}${line}${eol}${rest}`
        : `${before}${headingLine}${eol}${eol}${line}${eol}`;
  } else if (existing.trim().length === 0) {
    nextContent = `# Progress Log${eol}${eol}${line}${eol}`;
  } else {
    nextContent = `# Progress Log${eol}${eol}${line}${eol}${eol}${existing}`;
  }

  await atomicWriteFile(filePath, nextContent);
  return { filePath, line };
}
