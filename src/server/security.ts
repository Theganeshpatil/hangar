import fs from 'node:fs/promises';
import path from 'node:path';
import { PathTraversalError } from '../core/errors.js';

export function isWithinRoot(candidate: string, realRoot: string): boolean {
  if (candidate === realRoot) {
    return true;
  }
  const prefix = realRoot.endsWith(path.sep) ? realRoot : `${realRoot}${path.sep}`;
  return candidate.startsWith(prefix);
}

/**
 * Validates and normalizes a relative POSIX path, rejecting empty values,
 * null bytes, backslashes, absolute paths, drive letters, and `.` / `..` segments.
 */
export function normalizeRelativePath(raw: string): string {
  if (!raw || raw.includes('\0') || raw.includes('\\') || raw.startsWith('/')) {
    throw new PathTraversalError(
      `Invalid relative path "${raw}".`,
      raw,
    );
  }
  if (/^[a-zA-Z]:/.test(raw)) {
    throw new PathTraversalError(
      `Drive-qualified path is not allowed: "${raw}".`,
      raw,
    );
  }

  const segments = raw.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new PathTraversalError(
        `Path traversal segment in "${raw}" is not allowed.`,
        raw,
      );
    }
  }

  return segments.join('/');
}

/**
 * Resolves `relativePath` inside `rootDir`, inspecting every existing path component
 * and symlink target with `realpath` so neither `../` nor symlinks pointing outside
 * `rootDir` can escape the sandbox.
 */
export async function resolveSafePath(
  rootDir: string,
  relativePath: string,
  options?: { allowMissing?: boolean },
): Promise<string> {
  const normalized = normalizeRelativePath(relativePath);
  const realRoot = await fs.realpath(rootDir);
  const segments = normalized.split('/');

  let current = realRoot;
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i]!;
    const nextPath = path.join(current, segment);

    if (!isWithinRoot(nextPath, realRoot)) {
      throw new PathTraversalError(
        `Path "${relativePath}" escapes root directory.`,
        relativePath,
      );
    }

    let stat: Awaited<ReturnType<typeof fs.lstat>>;
    try {
      stat = await fs.lstat(nextPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        const remaining = segments.slice(i);
        const candidate = path.resolve(current, ...remaining);
        if (!isWithinRoot(candidate, realRoot)) {
          throw new PathTraversalError(
            `Path "${relativePath}" escapes root directory.`,
            relativePath,
          );
        }
        // When allowMissing is false, return candidate so the caller can observe ENOENT -> 404
        // after all existing parent components have been verified inside realRoot.
        void options?.allowMissing;
        return candidate;
      }
      throw err;
    }

    if (stat.isSymbolicLink()) {
      let realTarget: string;
      try {
        realTarget = await fs.realpath(nextPath);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new PathTraversalError(
            `Broken symlink "${relativePath}" is not permitted.`,
            relativePath,
            { cause: err },
          );
        }
        throw err;
      }
      if (!isWithinRoot(realTarget, realRoot)) {
        throw new PathTraversalError(
          `Symlink "${relativePath}" points outside root directory.`,
          relativePath,
        );
      }
      current = realTarget;
    } else {
      current = nextPath;
    }
  }

  const finalReal = await fs.realpath(current);
  if (!isWithinRoot(finalReal, realRoot)) {
    throw new PathTraversalError(
      `Resolved path "${relativePath}" escapes root directory.`,
      relativePath,
    );
  }
  return finalReal;
}

/**
 * Resolves a single asset filename strictly inside `<docsPath>/assets/`.
 */
export async function resolveSafeAssetPath(
  docsPath: string,
  fileName: string,
  options?: { allowMissing?: boolean },
): Promise<string> {
  if (
    !fileName ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('\0') ||
    fileName === '.' ||
    fileName === '..'
  ) {
    throw new PathTraversalError(
      `Invalid asset filename "${fileName}".`,
      fileName,
    );
  }

  return resolveSafePath(docsPath, `assets/${fileName}`, options);
}

/**
 * Resolves `<repoPath>/README.md` if present and confined strictly inside `repoPath`.
 * Returns `null` when absent; throws `PathTraversalError` if a symlink points outside `repoPath`.
 */
export async function resolveSafeRepoReadme(
  repoPath: string,
): Promise<string | null> {
  let realRepo: string;
  try {
    realRepo = await fs.realpath(repoPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }

  const readmePath = path.join(realRepo, 'README.md');
  let stat: Awaited<ReturnType<typeof fs.lstat>>;
  try {
    stat = await fs.lstat(readmePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }

  if (stat.isSymbolicLink()) {
    let realTarget: string;
    try {
      realTarget = await fs.realpath(readmePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new PathTraversalError(
          'Broken README.md symlink is not permitted.',
          readmePath,
          { cause: err },
        );
      }
      throw err;
    }
    if (!isWithinRoot(realTarget, realRepo)) {
      throw new PathTraversalError(
        'README.md symlink points outside repository root.',
        readmePath,
      );
    }
    const targetStat = await fs.stat(realTarget);
    return targetStat.isFile() ? realTarget : null;
  }

  return stat.isFile() ? readmePath : null;
}

/**
 * Detects raw or percent-encoded path-traversal segments (`..`, `\`, `\0`) in an HTTP request URL
 * before WHATWG URL normalization collapses `/docs/../../secret` away.
 */
export function hasRawTraversalSegment(rawUrlOrPath: string): boolean {
  const pathPart = rawUrlOrPath.split('?')[0] ?? '';
  const candidates = [pathPart];
  try {
    const decoded = decodeURIComponent(pathPart);
    candidates.push(decoded);
  } catch {
    return true;
  }

  for (const candidate of candidates) {
    if (
      candidate.includes('\0') ||
      candidate.includes('\\') ||
      /(?:^|\/)\.\.(?:\/|$)/.test(candidate)
    ) {
      return true;
    }
  }

  return false;
}
