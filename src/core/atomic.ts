import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ConflictError } from './errors.js';

export interface AtomicWriteOptions {
  /** Expected SHA-256 hex digest of the existing file; throws ConflictError on mismatch. */
  expectedHash?: string;
  /** Optional POSIX file mode passed when creating the temp file. */
  mode?: number;
}

export interface AtomicWriteResult {
  contentHash: string;
}

/** Computes the lowercase hex SHA-256 digest of a Buffer or UTF-8 string. */
export function sha256(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/** Computes the SHA-256 digest of a file's raw bytes, or `null` if it does not exist. */
export async function computeFileHash(filePath: string): Promise<string | null> {
  try {
    const bytes = await fs.readFile(filePath);
    return sha256(bytes);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

/**
 * Writes `content` to `filePath` via a same-directory temp file and atomic `rename()`.
 * Verifies `options.expectedHash` against current disk bytes immediately before writing.
 */
export async function atomicWriteFile(
  filePath: string,
  content: Buffer | string,
  options?: AtomicWriteOptions,
): Promise<AtomicWriteResult> {
  if (options?.expectedHash !== undefined) {
    const actualHash = await computeFileHash(filePath);
    if (actualHash !== options.expectedHash) {
      throw new ConflictError(filePath, options.expectedHash, actualHash);
    }
  }

  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const suffix = crypto.randomBytes(6).toString('hex');
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.tmp.${process.pid}.${suffix}`,
  );
  const buffer = Buffer.isBuffer(content)
    ? content
    : Buffer.from(content, 'utf8');

  try {
    await fs.writeFile(
      tmpPath,
      buffer,
      options?.mode !== undefined ? { mode: options.mode } : undefined,
    );
    await fs.rename(tmpPath, filePath);
  } catch (err) {
    await fs.unlink(tmpPath).catch(() => {});
    throw err;
  }

  return { contentHash: sha256(buffer) };
}

/** Atomically writes a UTF-8 Markdown file with optional optimistic concurrency check. */
export async function writeMarkdownFile(
  filePath: string,
  content: string,
  options?: { expectedHash?: string },
): Promise<AtomicWriteResult> {
  return atomicWriteFile(filePath, content, options);
}
