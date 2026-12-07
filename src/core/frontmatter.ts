import fs from 'node:fs/promises';
import { StringDecoder } from 'node:string_decoder';
import { Document, isMap, parseDocument, stringify, type Node } from 'yaml';
import type { ZodError, ZodType } from 'zod';
import { atomicWriteFile, sha256 } from './atomic.js';
import { ConflictError, FrontmatterError } from './errors.js';
import {
  AdrFrontmatterSchema,
  ProjectFrontmatterSchema,
  TaskFrontmatterSchema,
  type AdrFrontmatter,
  type ProjectFrontmatter,
  type TaskFrontmatter,
} from './schemas.js';

export type LineEnding = '\n' | '\r\n';

export interface SplitFrontmatterResult {
  rawFrontmatter: string;
  openEol: LineEnding;
  closeEol: LineEnding | '';
  body: string;
}

export interface ParsedFrontmatter<T = Record<string, unknown>> {
  data: T;
  body: string;
  rawFrontmatter: string;
  openEol: LineEnding;
  closeEol: LineEnding | '';
}

export interface MarkdownDocument<T = Record<string, unknown>> {
  data: T;
  body: string;
  raw: string;
  contentHash: string;
  filePath: string;
}

export interface UpdateFrontmatterOptions<T = Record<string, unknown>> {
  expectedHash?: string;
  schema?: ZodType<T>;
}

function formatZodIssues(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const loc = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      return `${loc}${issue.message}`;
    })
    .join('; ');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Splits a Markdown document's leading `---` YAML frontmatter block from its body
 * verbatim without modifying prose, whitespace, or line endings.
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
 * Parses YAML frontmatter from a raw Markdown string using YAML 1.2 core schema
 * (preserving YYYY-MM-DD dates as plain strings) and optionally validates with Zod.
 */
export function parseFrontmatter<T = Record<string, unknown>>(
  raw: string,
  schema?: ZodType<T>,
  filePath?: string,
): ParsedFrontmatter<T> {
  const split = splitFrontmatter(raw);
  if (!split) {
    throw new FrontmatterError(
      'Missing or malformed YAML frontmatter delimiters',
      filePath,
    );
  }

  const doc = parseDocument(split.rawFrontmatter, {
    schema: 'core',
    strict: true,
  });
  if (doc.errors.length > 0) {
    const summary = doc.errors.map((e) => e.message).join('; ');
    throw new FrontmatterError(
      `Invalid YAML frontmatter: ${summary}`,
      filePath,
      { cause: doc.errors[0] },
    );
  }

  const jsValue: unknown =
    split.rawFrontmatter.trim() === '' ? {} : doc.toJS();
  if (!isPlainObject(jsValue)) {
    throw new FrontmatterError(
      'YAML frontmatter must be a mapping/object',
      filePath,
    );
  }

  let data: T;
  if (schema) {
    const validated = schema.safeParse(jsValue);
    if (!validated.success) {
      throw new FrontmatterError(
        `Frontmatter validation failed: ${formatZodIssues(validated.error)}`,
        filePath,
        { cause: validated.error },
      );
    }
    data = validated.data;
  } else {
    data = jsValue as T;
  }

  return {
    data,
    body: split.body,
    rawFrontmatter: split.rawFrontmatter,
    openEol: split.openEol,
    closeEol: split.closeEol,
  };
}

/** Serializes a frontmatter object and verbatim Markdown body into a document string. */
export function serializeFrontmatter(
  data: Record<string, unknown>,
  body: string,
  options?: { eol?: LineEnding },
): string {
  const eol: LineEnding = options?.eol ?? '\n';
  let yamlBlock = stringify(data, {
    lineWidth: 0,
    flowCollectionPadding: false,
  });
  if (eol === '\r\n') {
    yamlBlock = yamlBlock.replace(/\r?\n/g, '\r\n');
  }
  if (yamlBlock.length > 0 && !yamlBlock.endsWith(eol)) {
    yamlBlock += eol;
  }
  return `---${eol}${yamlBlock}---${eol}${body}`;
}

/** Reads a Markdown file, computes its SHA-256 `contentHash`, and parses frontmatter. */
export async function readMarkdownDocument<T = Record<string, unknown>>(
  filePath: string,
  schema?: ZodType<T>,
): Promise<MarkdownDocument<T>> {
  const bytes = await fs.readFile(filePath);
  const contentHash = sha256(bytes);
  const raw = bytes.toString('utf8');
  const parsed = parseFrontmatter(raw, schema, filePath);

  return {
    data: parsed.data,
    body: parsed.body,
    raw,
    contentHash,
    filePath,
  };
}

/** Reads and validates a `project.md` document. */
export function readProjectDoc(
  filePath: string,
): Promise<MarkdownDocument<ProjectFrontmatter>> {
  return readMarkdownDocument(filePath, ProjectFrontmatterSchema);
}

/** Reads and validates a task document (`tasks/T-NNN-*.md`). */
export function readTaskDoc(
  filePath: string,
): Promise<MarkdownDocument<TaskFrontmatter>> {
  return readMarkdownDocument(filePath, TaskFrontmatterSchema);
}

/** Reads and validates an ADR document (`decisions/ADR-NNN-*.md`). */
export function readAdrDoc(
  filePath: string,
): Promise<MarkdownDocument<AdrFrontmatter>> {
  return readMarkdownDocument(filePath, AdrFrontmatterSchema);
}

/**
 * Reads only leading chunks of a Markdown file until the closing `---` delimiter,
 * avoiding loading large Markdown bodies (used by `hangar list` and ID allocation).
 */
export async function readFrontmatterOnly<T = Record<string, unknown>>(
  filePath: string,
  schema?: ZodType<T>,
): Promise<{ data: T; rawFrontmatter: string; filePath: string }> {
  const handle = await fs.open(filePath, 'r');
  const chunkSize = 4096;
  const buffer = Buffer.allocUnsafe(chunkSize);
  const decoder = new StringDecoder('utf8');
  let prefix = '';

  try {
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, chunkSize, null);
      if (bytesRead === 0) {
        prefix += decoder.end();
        break;
      }

      prefix += decoder.write(buffer.subarray(0, bytesRead));
      const candidate = splitFrontmatter(prefix);
      if (candidate && candidate.closeEol !== '') {
        break;
      }
    }
  } finally {
    await handle.close();
  }

  const parsed = parseFrontmatter(prefix, schema, filePath);
  return {
    data: parsed.data,
    rawFrontmatter: parsed.rawFrontmatter,
    filePath,
  };
}

export interface ApplyFrontmatterPatchOptions<T = Record<string, unknown>> {
  schema?: ZodType<T>;
  filePath?: string;
  transformBody?: (body: string) => string;
}

/**
 * Pure AST-preserving frontmatter patcher: splits `raw`, applies `patch` keys,
 * validates against `options.schema`, optionally transforms the body, and returns
 * the updated document text without mutating untouched YAML formatting or comments.
 */
export function applyFrontmatterPatch<T = Record<string, unknown>>(
  raw: string,
  patch: Record<string, unknown>,
  options?: ApplyFrontmatterPatchOptions<T>,
): { data: T; content: string } {
  const split = splitFrontmatter(raw);
  if (!split) {
    throw new FrontmatterError(
      'Missing or malformed YAML frontmatter delimiters',
      options?.filePath,
    );
  }

  const doc: Document<Node> =
    split.rawFrontmatter.trim() === ''
      ? new Document({})
      : parseDocument(split.rawFrontmatter, {
          schema: 'core',
          strict: true,
        });
  if (doc.errors.length > 0) {
    const summary = doc.errors.map((e) => e.message).join('; ');
    throw new FrontmatterError(
      `Invalid YAML frontmatter: ${summary}`,
      options?.filePath,
      { cause: doc.errors[0] },
    );
  }

  if (!isMap(doc.contents)) {
    throw new FrontmatterError(
      'YAML frontmatter must be a mapping/object',
      options?.filePath,
    );
  }

  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      doc.delete(key);
    } else {
      doc.set(key, value);
    }
  }

  const nextObj: unknown = doc.toJS() ?? {};
  if (!isPlainObject(nextObj)) {
    throw new FrontmatterError(
      'YAML frontmatter must be a mapping/object',
      options?.filePath,
    );
  }

  let validatedData: T;
  if (options?.schema) {
    const validated = options.schema.safeParse(nextObj);
    if (!validated.success) {
      throw new FrontmatterError(
        `Frontmatter validation failed: ${formatZodIssues(validated.error)}`,
        options?.filePath,
        { cause: validated.error },
      );
    }
    validatedData = validated.data;
  } else {
    validatedData = nextObj as T;
  }

  let yamlText = doc.toString({ lineWidth: 0, flowCollectionPadding: false });
  if (split.openEol === '\r\n') {
    yamlText = yamlText.replace(/\r?\n/g, '\r\n');
  }
  if (yamlText.length > 0 && !yamlText.endsWith(split.openEol)) {
    yamlText += split.openEol;
  }

  const closeEol = split.closeEol === '' ? split.openEol : split.closeEol;
  const nextBody = options?.transformBody
    ? options.transformBody(split.body)
    : split.body;

  return {
    data: validatedData,
    content: `---${split.openEol}${yamlText}---${closeEol}${nextBody}`,
  };
}

/**
 * Atomically updates targeted YAML frontmatter keys on disk while preserving
 * untouched frontmatter formatting/comments and the Markdown body byte-for-byte.
 * Throws `ConflictError` when `expectedHash` does not match current disk bytes.
 */
export async function updateFrontmatter<T = Record<string, unknown>>(
  filePath: string,
  patch: Record<string, unknown>,
  options?: UpdateFrontmatterOptions<T>,
): Promise<{ data: T; contentHash: string }> {
  const bytes = await fs.readFile(filePath);
  const currentHash = sha256(bytes);

  if (
    options?.expectedHash !== undefined &&
    currentHash !== options.expectedHash
  ) {
    throw new ConflictError(filePath, options.expectedHash, currentHash);
  }

  const { data, content } = applyFrontmatterPatch(bytes.toString('utf8'), patch, {
    schema: options?.schema,
    filePath,
  });

  const { contentHash } = await atomicWriteFile(filePath, content, {
    expectedHash: currentHash,
  });

  return { data, contentHash };
}
