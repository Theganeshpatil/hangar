import { Document, isMap, parseDocument, stringify, type Node } from 'yaml';
import type { AdrStatus, TaskEditState, TaskStatus } from '../types/hub';

export type LineEnding = '\n' | '\r\n';

export interface SplitFrontmatterResult {
  rawFrontmatter: string;
  openEol: LineEnding;
  closeEol: LineEnding | '';
  body: string;
}

/**
 * Splits leading `---` YAML frontmatter from the Markdown body without mutating
 * prose, whitespace, or line endings.
 */
export function splitFrontmatter(raw: string): SplitFrontmatterResult | null {
  const openMatch = /^---(\r?\n)/.exec(raw);
  if (!openMatch) {
    return null;
  }

  const openEol = openMatch[1] as LineEnding;
  let pos = openMatch[0].length;

  while (pos <= raw.length) {
    const lfIdx = raw.indexOf('\n', pos);
    const hasLf = lfIdx !== -1;
    const rawLineEnd = hasLf ? lfIdx : raw.length;
    const hasCr = rawLineEnd > pos && raw[rawLineEnd - 1] === '\r';
    const contentEnd = hasCr ? rawLineEnd - 1 : rawLineEnd;
    const line = raw.slice(pos, contentEnd);

    if (/^---[ \t]*$/.test(line)) {
      const closeEol: LineEnding | '' = hasLf ? (hasCr ? '\r\n' : '\n') : '';
      const afterClose = hasLf ? lfIdx + 1 : raw.length;
      return {
        rawFrontmatter: raw.slice(openMatch[0].length, pos),
        openEol,
        closeEol,
        body: raw.slice(afterClose),
      };
    }

    if (!hasLf) {
      break;
    }
    pos = lfIdx + 1;
  }

  return null;
}

/**
 * AST-preserving frontmatter patcher: updates only targeted YAML keys while
 * preserving untouched comments, formatting, and unknown fields, and combines
 * with the edited Markdown body.
 */
export function patchContractDocument(
  raw: string,
  options: {
    patch?: Record<string, unknown>;
    body?: string;
  },
): string {
  const split = splitFrontmatter(raw);
  if (!split) {
    throw new Error('Missing or malformed YAML frontmatter delimiters.');
  }

  const doc: Document<Node> =
    split.rawFrontmatter.trim() === ''
      ? new Document({})
      : parseDocument(split.rawFrontmatter, {
          schema: 'core',
          strict: true,
        });

  if (doc.errors.length > 0) {
    throw new Error(
      `Invalid YAML frontmatter: ${doc.errors.map((e) => e.message).join('; ')}`,
    );
  }

  if (!isMap(doc.contents)) {
    throw new Error('YAML frontmatter must be a mapping/object.');
  }

  if (options.patch) {
    for (const [key, value] of Object.entries(options.patch)) {
      if (value === undefined) {
        doc.delete(key);
      } else {
        doc.set(key, value);
      }
    }
  }

  let yamlText = doc.toString({ lineWidth: 0, flowCollectionPadding: false });
  if (split.openEol === '\r\n') {
    yamlText = yamlText.replace(/\r?\n/g, '\r\n');
  }
  if (yamlText.length > 0 && !yamlText.endsWith(split.openEol)) {
    yamlText += split.openEol;
  }

  const closeEol = split.closeEol === '' ? split.openEol : split.closeEol;
  const nextBody = options.body !== undefined ? options.body : split.body;

  return `---${split.openEol}${yamlText}---${closeEol}${nextBody}`;
}

/** Formats local calendar date as `YYYY-MM-DD`. */
export function formatLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Converts a title or filename segment into a lowercase URL-safe slug. */
export function slugifyDocSegment(title: string, maxLength = 48): string {
  const normalized = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const clipped = normalized.slice(0, maxLength).replace(/-+$/g, '');
  return clipped.length > 0 ? clipped : 'doc';
}

/** Deterministically allocates the next `ADR-NNN` ID from existing decisions. */
export function allocateNextAdrId(
  decisions: ReadonlyArray<{ id: string }>,
): string {
  let maxId = 0;
  for (const item of decisions) {
    const match = /^ADR-(\d+)$/i.exec(item.id.trim());
    if (match?.[1]) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxId) {
        maxId = n;
      }
    }
  }
  return `ADR-${String(maxId + 1).padStart(3, '0')}`;
}

/** Builds a valid ADR Markdown document with YAML frontmatter and starter sections. */
export function buildNewAdrDocument(input: {
  id: string;
  title: string;
  status: AdrStatus;
  date?: string;
}): string {
  const date = input.date ?? formatLocalIsoDate();
  const yamlBlock = stringify(
    {
      id: input.id,
      title: input.title.trim(),
      status: input.status,
      date,
    },
    { lineWidth: 0, flowCollectionPadding: false },
  );

  return `---\n${yamlBlock}---\n\n## Context\n\n\n## Decision\n\n\n## Consequences\n\n`;
}

/** Mirrors `src/core/tasks.ts` `getTaskEditState()` for UI edit ownership checks. */
export function getTaskEditState(task: {
  status: TaskStatus;
  archived?: boolean;
}): TaskEditState {
  if (task.archived === true || task.status === 'done') {
    return 'archived_readonly';
  }
  if (task.status === 'in_progress') {
    return 'soft_locked';
  }
  return 'editable';
}
