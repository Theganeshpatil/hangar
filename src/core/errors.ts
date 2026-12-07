/** Base error class for Hangar core domain errors. */
export class HangarError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }
}

/** Raised when an atomic write's expected SHA-256 hash does not match disk state. */
export class ConflictError extends HangarError {
  readonly filePath: string;
  readonly expectedHash: string;
  readonly actualHash: string | null;

  constructor(
    filePath: string,
    expectedHash: string,
    actualHash: string | null,
    message?: string,
  ) {
    super(
      'CONFLICT',
      message ??
        `File conflict at ${filePath}: expected hash ${expectedHash}, found ${actualHash ?? 'missing'}`,
    );
    this.filePath = filePath;
    this.expectedHash = expectedHash;
    this.actualHash = actualHash;
  }
}

/** Raised when YAML frontmatter delimiters, syntax, or schema validation fail. */
export class FrontmatterError extends HangarError {
  readonly filePath?: string;

  constructor(message: string, filePath?: string, options?: { cause?: unknown }) {
    super(
      'INVALID_FRONTMATTER',
      filePath ? `${filePath}: ${message}` : message,
      options,
    );
    this.filePath = filePath;
  }
}

/** Raised when ~/.hangar/config.json is malformed or violates the v1 schema. */
export class ConfigError extends HangarError {
  readonly configPath?: string;

  constructor(message: string, configPath?: string, options?: { cause?: unknown }) {
    super(
      'INVALID_CONFIG',
      configPath ? `${configPath}: ${message}` : message,
      options,
    );
    this.configPath = configPath;
  }
}

/** Raised when storage initialization, symlink setup, or project import fails. */
export class StorageError extends HangarError {
  readonly targetPath?: string;

  constructor(message: string, targetPath?: string, options?: { cause?: unknown }) {
    super(
      'STORAGE_ERROR',
      message,
      options,
    );
    this.targetPath = targetPath;
  }
}

/** Raised when a requested project, task, or document cannot be found. */
export class NotFoundError extends HangarError {
  readonly resource?: string;

  constructor(message: string, resource?: string, options?: { cause?: unknown }) {
    super(
      'NOT_FOUND',
      message,
      options,
    );
    this.resource = resource;
  }
}

/** Raised when a path-traversal or symlink-escape attempt leaves an allowed root. */
export class PathTraversalError extends HangarError {
  readonly targetPath?: string;

  constructor(message: string, targetPath?: string, options?: { cause?: unknown }) {
    super('PATH_TRAVERSAL', message, options);
    this.targetPath = targetPath;
  }
}

/** Raised when attempting to mutate a read-only archived task without unarchiving. */
export class ArchivedReadOnlyError extends HangarError {
  readonly resource?: string;

  constructor(message: string, resource?: string, options?: { cause?: unknown }) {
    super('ARCHIVED_READONLY', message, options);
    this.resource = resource;
  }
}
