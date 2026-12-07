import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ZodError } from 'zod';
import { atomicWriteFile } from './atomic.js';
import { ConfigError } from './errors.js';
import {
  HangarConfigSchema,
  ProjectEntrySchema,
  type ConfigDefaults,
  type HangarConfig,
  type ProjectEntry,
} from './schemas.js';

export interface ConfigOptions {
  /** Explicit Hangar home directory override (takes precedence over HANGAR_HOME). */
  hangarHome?: string;
  /** Environment map used to resolve HANGAR_HOME (defaults to `process.env`). */
  env?: NodeJS.ProcessEnv;
}

function formatZodError(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const loc = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      return `${loc}${issue.message}`;
    })
    .join('; ');
}

/** Expands a leading `~` or `~/...` against `homeDir`. */
export function expandHomePath(
  inputPath: string,
  homeDir = os.homedir(),
): string {
  if (inputPath === '~') {
    return homeDir;
  }
  if (inputPath.startsWith('~/') || inputPath.startsWith('~\\')) {
    return path.join(homeDir, inputPath.slice(2));
  }
  return inputPath;
}

/** Resolves the Hangar home directory (`HANGAR_HOME` env var or `~/.hangar`). */
export function resolveHangarHome(options?: ConfigOptions): string {
  const explicit = options?.hangarHome?.trim();
  if (explicit) {
    return path.resolve(expandHomePath(explicit));
  }
  const envHome = (options?.env ?? process.env).HANGAR_HOME?.trim();
  if (envHome) {
    return path.resolve(expandHomePath(envHome));
  }
  return path.join(os.homedir(), '.hangar');
}

/** Resolves the full path to `config.json` inside the active Hangar home. */
export function resolveConfigPath(options?: ConfigOptions): string {
  return path.join(resolveHangarHome(options), 'config.json');
}

/** Builds a default v1 config, scoping `shadowRoot` inside custom `HANGAR_HOME`s. */
export function createDefaultConfig(options?: ConfigOptions): HangarConfig {
  const defaultHome = path.join(os.homedir(), '.hangar');
  const resolvedHome = resolveHangarHome(options);
  const shadowRoot =
    resolvedHome !== defaultHome
      ? path.join(resolvedHome, 'shadow')
      : '~/.hangar/shadow';

  return {
    version: 1,
    defaults: {
      port: 4747,
      shadowRoot,
      archiveOnDone: true,
    },
    projects: [],
  };
}

/** Resolves `config.defaults.shadowRoot` to a canonical absolute path. */
export function resolveShadowRoot(
  config: HangarConfig,
  homeDir = os.homedir(),
): string {
  return path.resolve(expandHomePath(config.defaults.shadowRoot, homeDir));
}

/** Reads and validates `config.json`, returning defaults when the file does not exist. */
export async function readConfig(options?: ConfigOptions): Promise<HangarConfig> {
  const configPath = resolveConfigPath(options);
  let raw: string;
  try {
    raw = await fs.readFile(configPath, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return createDefaultConfig(options);
    }
    throw new ConfigError(
      `Failed to read config: ${(err as Error).message}`,
      configPath,
      { cause: err },
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch (err) {
    throw new ConfigError(
      `Invalid JSON in config: ${(err as Error).message}`,
      configPath,
      { cause: err },
    );
  }

  const result = HangarConfigSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new ConfigError(
      `Invalid config schema: ${formatZodError(result.error)}`,
      configPath,
      { cause: result.error },
    );
  }

  return result.data;
}

/** Validates and atomically writes `config.json`. */
export async function writeConfig(
  config: HangarConfig,
  options?: ConfigOptions,
): Promise<HangarConfig> {
  const configPath = resolveConfigPath(options);
  const result = HangarConfigSchema.safeParse(config);
  if (!result.success) {
    throw new ConfigError(
      `Invalid config schema: ${formatZodError(result.error)}`,
      configPath,
      { cause: result.error },
    );
  }

  await atomicWriteFile(
    configPath,
    `${JSON.stringify(result.data, null, 2)}\n`,
  );
  return result.data;
}

/** Lists all registered projects from `config.json`. */
export async function listProjects(
  options?: ConfigOptions,
): Promise<ProjectEntry[]> {
  const config = await readConfig(options);
  return config.projects;
}

/** Finds a registered project by `id`, or `undefined` if absent. */
export async function getProject(
  projectId: string,
  options?: ConfigOptions,
): Promise<ProjectEntry | undefined> {
  const config = await readConfig(options);
  return config.projects.find((project) => project.id === projectId);
}

/** Adds a new project to `config.json`, throwing `ConfigError` if the ID already exists. */
export async function addProject(
  project: ProjectEntry,
  options?: ConfigOptions,
): Promise<HangarConfig> {
  const configPath = resolveConfigPath(options);
  const entry = ProjectEntrySchema.safeParse(project);
  if (!entry.success) {
    throw new ConfigError(
      `Invalid project entry: ${formatZodError(entry.error)}`,
      configPath,
      { cause: entry.error },
    );
  }

  const config = await readConfig(options);
  if (config.projects.some((existing) => existing.id === entry.data.id)) {
    throw new ConfigError(
      `Project "${entry.data.id}" is already registered`,
      configPath,
    );
  }

  return writeConfig(
    {
      ...config,
      projects: [...config.projects, entry.data],
    },
    options,
  );
}

/** Inserts or updates a project entry matched by `id`. */
export async function upsertProject(
  project: ProjectEntry,
  options?: ConfigOptions,
): Promise<HangarConfig> {
  const configPath = resolveConfigPath(options);
  const entry = ProjectEntrySchema.safeParse(project);
  if (!entry.success) {
    throw new ConfigError(
      `Invalid project entry: ${formatZodError(entry.error)}`,
      configPath,
      { cause: entry.error },
    );
  }

  const config = await readConfig(options);
  const index = config.projects.findIndex(
    (existing) => existing.id === entry.data.id,
  );
  const projects =
    index >= 0
      ? config.projects.map((existing, i) =>
          i === index ? entry.data : existing,
        )
      : [...config.projects, entry.data];

  return writeConfig({ ...config, projects }, options);
}

/** Removes a project by `id`. Returns `true` if a project was removed. */
export async function removeProject(
  projectId: string,
  options?: ConfigOptions,
): Promise<boolean> {
  const config = await readConfig(options);
  const nextProjects = config.projects.filter(
    (project) => project.id !== projectId,
  );
  if (nextProjects.length === config.projects.length) {
    return false;
  }

  await writeConfig({ ...config, projects: nextProjects }, options);
  return true;
}

/** Updates one or more fields under `config.defaults` atomically. */
export async function updateConfigDefaults(
  patch: Partial<ConfigDefaults>,
  options?: ConfigOptions,
): Promise<HangarConfig> {
  const config = await readConfig(options);
  return writeConfig(
    {
      ...config,
      defaults: {
        ...config.defaults,
        ...patch,
      },
    },
    options,
  );
}
