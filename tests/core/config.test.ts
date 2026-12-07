import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ConfigError,
  addProject,
  createDefaultConfig,
  expandHomePath,
  getProject,
  listProjects,
  readConfig,
  removeProject,
  resolveConfigPath,
  resolveHangarHome,
  resolveShadowRoot,
  updateConfigDefaults,
  upsertProject,
  writeConfig,
  type ProjectEntry,
} from '../../src/core/index.js';

describe('config registry & HANGAR_HOME isolation', () => {
  let tmpDir: string;
  let realHomeConfigStatBefore: string | null = null;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-config-test-'));
    const realConfigPath = path.join(os.homedir(), '.hangar', 'config.json');
    try {
      realHomeConfigStatBefore = await fs.readFile(realConfigPath, 'utf8');
    } catch {
      realHomeConfigStatBefore = null;
    }
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
    const realConfigPath = path.join(os.homedir(), '.hangar', 'config.json');
    let realHomeConfigAfter: string | null = null;
    try {
      realHomeConfigAfter = await fs.readFile(realConfigPath, 'utf8');
    } catch {
      realHomeConfigAfter = null;
    }
    expect(realHomeConfigAfter).toBe(realHomeConfigStatBefore);
  });

  it('resolves HANGAR_HOME from explicit option or env without touching ~/.hangar', () => {
    expect(resolveHangarHome({ env: {} })).toBe(
      path.join(os.homedir(), '.hangar'),
    );
    expect(resolveHangarHome({ env: { HANGAR_HOME: tmpDir } })).toBe(tmpDir);
    expect(
      resolveHangarHome({
        hangarHome: path.join(tmpDir, 'override'),
        env: { HANGAR_HOME: tmpDir },
      }),
    ).toBe(path.join(tmpDir, 'override'));
    expect(resolveConfigPath({ env: { HANGAR_HOME: tmpDir } })).toBe(
      path.join(tmpDir, 'config.json'),
    );
  });

  it('expands ~ paths cleanly', () => {
    expect(expandHomePath('~', '/custom/home')).toBe('/custom/home');
    expect(expandHomePath('~/.hangar/shadow', '/custom/home')).toBe(
      path.join('/custom/home', '.hangar', 'shadow'),
    );
    expect(expandHomePath('/abs/path', '/custom/home')).toBe('/abs/path');

    const cfg = createDefaultConfig();
    expect(resolveShadowRoot(cfg, '/custom/home')).toBe(
      path.join('/custom/home', '.hangar', 'shadow'),
    );
  });

  it('returns default v1 config when config.json is missing without creating it', async () => {
    const opts = { env: { HANGAR_HOME: tmpDir } };
    const cfg = await readConfig(opts);

    expect(cfg).toEqual({
      version: 1,
      defaults: {
        port: 4747,
        shadowRoot: path.join(tmpDir, 'shadow'),
        archiveOnDone: true,
      },
      projects: [],
    });

    await expect(fs.stat(path.join(tmpDir, 'config.json'))).rejects.toThrow();
  });

  it('performs full project CRUD and defaults updates inside HANGAR_HOME', async () => {
    const opts = { env: { HANGAR_HOME: tmpDir } };

    const sampleA: ProjectEntry = {
      id: 'alpha-app',
      name: 'Alpha App',
      repoPath: '/tmp/alpha-app',
      docsPath: '/tmp/alpha-app/docs',
      mode: 'in-repo',
      addedAt: '2026-12-08T01:00:00Z',
    };
    const sampleB: ProjectEntry = {
      id: 'beta-team',
      name: 'Beta Team',
      repoPath: '/tmp/beta-team',
      docsPath: path.join(tmpDir, 'shadow', 'beta-team'),
      mode: 'shadow-symlink',
      addedAt: '2026-12-08T01:05:00Z',
    };

    await addProject(sampleA, opts);
    await addProject(sampleB, opts);

    expect(await listProjects(opts)).toHaveLength(2);
    expect(await getProject('beta-team', opts)).toEqual(sampleB);
    expect(await getProject('missing', opts)).toBeUndefined();

    // Duplicate ID must be rejected
    await expect(addProject(sampleA, opts)).rejects.toThrow(ConfigError);

    // Upsert updates existing project
    const updatedA: ProjectEntry = { ...sampleA, name: 'Alpha Renamed' };
    await upsertProject(updatedA, opts);
    expect((await getProject('alpha-app', opts))?.name).toBe('Alpha Renamed');

    // Update defaults
    const afterDefaults = await updateConfigDefaults(
      { port: 4848, archiveOnDone: false },
      opts,
    );
    expect(afterDefaults.defaults.port).toBe(4848);
    expect(afterDefaults.defaults.archiveOnDone).toBe(false);

    // Remove project
    expect(await removeProject('alpha-app', opts)).toBe(true);
    expect(await removeProject('alpha-app', opts)).toBe(false);
    expect(await listProjects(opts)).toEqual([sampleB]);

    // Verify no temp files left behind
    const files = await fs.readdir(tmpDir);
    expect(files).toEqual(['config.json']);
  });

  it('throws ConfigError on invalid JSON or schema violations', async () => {
    const opts = { env: { HANGAR_HOME: tmpDir } };
    const cfgPath = resolveConfigPath(opts);

    await fs.writeFile(cfgPath, '{not valid json', 'utf8');
    await expect(readConfig(opts)).rejects.toThrow(ConfigError);

    await fs.writeFile(
      cfgPath,
      JSON.stringify({ version: 2, defaults: {}, projects: [] }),
      'utf8',
    );
    await expect(readConfig(opts)).rejects.toThrow(ConfigError);

    // Duplicate project IDs on writeConfig
    const dup: ProjectEntry = {
      id: 'dup-id',
      name: 'Dup',
      repoPath: '/tmp/dup',
      docsPath: '/tmp/dup/docs',
      mode: 'shadow',
      addedAt: '2026-12-08T01:00:00Z',
    };
    await expect(
      writeConfig(
        {
          version: 1,
          defaults: { port: 4747, shadowRoot: path.join(tmpDir, 'shadow'), archiveOnDone: true },
          projects: [dup, { ...dup, name: 'Dup 2' }],
        },
        opts,
      ),
    ).rejects.toThrow(ConfigError);
  });
});
