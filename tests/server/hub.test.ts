import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initProject } from '../../src/core/storage.js';
import { startHubServer, type RunningHubServer } from '../../src/server/hub.js';

interface ParsedSseEvent {
  id?: string;
  event: string;
  data: Record<string, unknown>;
}

class SseTestClient {
  private readonly controller = new AbortController();
  private readonly events: ParsedSseEvent[] = [];
  private readonly waiters: Array<{
    predicate: (ev: ParsedSseEvent) => boolean;
    resolve: (ev: ParsedSseEvent) => void;
    reject: (err: Error) => void;
  }> = [];
  private readerDone: Promise<void> | null = null;

  async connect(url: string): Promise<void> {
    const response = await fetch(url, {
      headers: { Accept: 'text/event-stream' },
      signal: this.controller.signal,
    });
    if (!response.ok || !response.body) {
      throw new Error(`SSE connect failed with HTTP ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    this.readerDone = (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          let sepIdx = buffer.indexOf('\n\n');
          while (sepIdx !== -1) {
            const rawFrame = buffer.slice(0, sepIdx);
            buffer = buffer.slice(sepIdx + 2);
            this.parseFrame(rawFrame);
            sepIdx = buffer.indexOf('\n\n');
          }
        }
      } catch {
        // Expected on close/abort.
      }
    })();
  }

  private parseFrame(frame: string): void {
    const lines = frame.split(/\r?\n/);
    let event = 'message';
    let id: string | undefined;
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith(':')) {
        continue;
      }
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('id:')) {
        id = line.slice(3).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) {
      return;
    }

    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
    } catch {
      data = { raw: dataLines.join('\n') };
    }

    const parsed: ParsedSseEvent = { id, event, data };
    this.events.push(parsed);

    for (let i = this.waiters.length - 1; i >= 0; i -= 1) {
      const waiter = this.waiters[i]!;
      if (waiter.predicate(parsed)) {
        this.waiters.splice(i, 1);
        waiter.resolve(parsed);
      }
    }
  }

  waitFor(
    predicate: (ev: ParsedSseEvent) => boolean,
    timeoutMs = 5000,
  ): Promise<ParsedSseEvent> {
    const existing = this.events.find(predicate);
    if (existing) {
      return Promise.resolve(existing);
    }

    return new Promise<ParsedSseEvent>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(entry);
        if (idx !== -1) {
          this.waiters.splice(idx, 1);
        }
        reject(
          new Error(
            `Timed out waiting for SSE event after ${timeoutMs}ms. Received: ${JSON.stringify(this.events)}`,
          ),
        );
      }, timeoutMs);

      const entry = {
        predicate,
        resolve: (ev: ParsedSseEvent) => {
          clearTimeout(timer);
          resolve(ev);
        },
        reject: (err: Error) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      this.waiters.push(entry);
    });
  }

  async close(): Promise<void> {
    this.controller.abort();
    await this.readerDone?.catch(() => {});
  }
}

function rawHttpGet(
  port: number,
  rawPath: string,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: rawPath,
        method: 'GET',
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('Central Hub HTTP server, watcher & Git indexer', () => {
  let rootDir: string;
  let hangarHome: string;
  let repoAlpha: string;
  let repoBeta: string;
  let running: RunningHubServer | null = null;
  let sse: SseTestClient | null = null;

  beforeEach(async () => {
    rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-hub-test-'));
    hangarHome = path.join(rootDir, 'hangar-home');
    repoAlpha = path.join(rootDir, 'alpha');
    repoBeta = path.join(rootDir, 'beta');

    await fs.mkdir(hangarHome, { recursive: true });
    await fs.mkdir(repoAlpha, { recursive: true });
    await fs.mkdir(repoBeta, { recursive: true });

    execFileSync('git', ['init', '-b', 'main'], { cwd: repoAlpha, stdio: 'ignore' });
    await fs.writeFile(path.join(repoAlpha, 'README.md'), '# Alpha Repo\n\nHello.\n');

    await initProject(repoAlpha, {
      mode: 'in-repo',
      id: 'alpha',
      name: 'Alpha Project',
      configOptions: { hangarHome },
    });

    await initProject(repoBeta, {
      mode: 'shadow-symlink',
      id: 'beta',
      name: 'Beta Shadow',
      configOptions: { hangarHome },
    });

    // Seed a general doc and an ADR in alpha
    await fs.mkdir(path.join(repoAlpha, 'docs', 'guides'), { recursive: true });
    await fs.writeFile(
      path.join(repoAlpha, 'docs', 'guides', 'setup.md'),
      '# Setup Guide\n\nInitial steps.\n',
    );
    await fs.writeFile(
      path.join(repoAlpha, 'docs', 'decisions', 'ADR-001-local-first.md'),
      '---\nid: ADR-001\ntitle: Local First\nstatus: accepted\ndate: 2026-12-08\n---\n\nDecision text.\n',
    );
  });

  afterEach(async () => {
    await sse?.close();
    sse = null;
    await running?.close();
    running = null;
    await fs.rm(rootDir, { recursive: true, force: true });
  });

  it('binds strictly to 127.0.0.1 and exposes project listing, details, and Git status', async () => {
    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
    });

    const addr = running.server.address() as AddressInfo;
    expect(addr.address).toBe('127.0.0.1');
    expect(running.host).toBe('127.0.0.1');

    const healthRes = await fetch(`${running.url}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({
      ok: true,
      status: 'ok',
      projects: 2,
    });

    const listRes = await fetch(`${running.url}/api/projects`);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      projects: Array<{
        id: string;
        git: { isGitRepo: boolean; branch: string | null };
        readme: { exists: boolean };
        metrics: { totalTasks: number; completionPercent: number };
      }>;
    };
    expect(listBody.projects.map((p) => p.id)).toEqual(['alpha', 'beta']);

    const alphaSummary = listBody.projects.find((p) => p.id === 'alpha')!;
    expect(alphaSummary.git.isGitRepo).toBe(true);
    expect(alphaSummary.git.branch).toBe('main');
    expect(alphaSummary.readme.exists).toBe(true);
    expect(alphaSummary.metrics.totalTasks).toBe(0);

    const betaSummary = listBody.projects.find((p) => p.id === 'beta')!;
    expect(betaSummary.git.isGitRepo).toBe(false);

    const detailRes = await fetch(`${running.url}/api/projects/alpha`);
    expect(detailRes.status).toBe(200);
    const detailBody = (await detailRes.json()) as {
      project: {
        decisions: Array<{ id: string }>;
        generalDocs: Array<{ relativePath: string }>;
      };
    };
    expect(detailBody.project.decisions.map((d) => d.id)).toEqual(['ADR-001']);
    expect(detailBody.project.generalDocs.map((d) => d.relativePath)).toEqual([
      'guides/setup.md',
    ]);

    const readmeRes = await fetch(`${running.url}/api/projects/alpha/readme`);
    expect(readmeRes.status).toBe(200);
    const readmeBody = (await readmeRes.json()) as {
      content: string;
      readOnly: boolean;
    };
    expect(readmeBody.readOnly).toBe(true);
    expect(readmeBody.content).toContain('# Alpha Repo');

    const gitRefreshRes = await fetch(
      `${running.url}/api/projects/alpha/git/refresh`,
      { method: 'POST' },
    );
    expect(gitRefreshRes.status).toBe(200);
    const gitRefreshBody = (await gitRefreshRes.json()) as {
      projectId: string;
      git: { isGitRepo: boolean };
    };
    expect(gitRefreshBody.projectId).toBe('alpha');
    expect(gitRefreshBody.git.isGitRepo).toBe(true);
  });

  it('supports task CRUD, expectedHash 409 Conflict, archive/unarchive, and ARCHIVED_READONLY', async () => {
    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
    });

    // 1. Create task
    const createRes = await fetch(`${running.url}/api/projects/alpha/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Build Hub Server',
        priority: 'high',
        milestone: 'M2: Hub & Web UI',
        tags: ['server', 'sse'],
        body: '\n## Goal & Context\n\nSee ![diagram](../assets/hub.png).\n',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      task: {
        id: string;
        contentHash: string;
        editState: string;
        data: { status: string };
      };
    };
    expect(created.task.id).toBe('T-001');
    expect(created.task.editState).toBe('editable');
    expect(created.task.data.status).toBe('not_started');

    // 2. Omitting expectedHash returns 400
    const missingHashRes = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'in_progress' }),
      },
    );
    expect(missingHashRes.status).toBe(400);

    // 3. Stale expectedHash returns 409 Conflict
    const staleRes = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: '0'.repeat(64),
          status: 'in_progress',
        }),
      },
    );
    expect(staleRes.status).toBe(409);
    const staleBody = (await staleRes.json()) as {
      code: string;
      expectedHash: string;
      actualHash: string;
    };
    expect(staleBody.code).toBe('CONFLICT');
    expect(staleBody.actualHash).toBe(created.task.contentHash);

    // 4. Valid PATCH transitions to in_progress -> editState becomes soft_locked
    const patchRes = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: created.task.contentHash,
          status: 'in_progress',
        }),
      },
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as {
      task: { contentHash: string; editState: string; data: { status: string } };
    };
    expect(patched.task.data.status).toBe('in_progress');
    expect(patched.task.editState).toBe('soft_locked');

    // 5. GET /tasks/T-001 preserves body verbatim
    const getTaskRes = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001`,
    );
    expect(getTaskRes.status).toBe(200);
    const fetchedTask = (await getTaskRes.json()) as {
      task: { body: string; contentHash: string };
    };
    expect(fetchedTask.task.body).toContain('![diagram](../assets/hub.png)');

    // 6. Archive task with stale hash -> 409
    const staleArchiveRes = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001/archive`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: created.task.contentHash,
          note: 'Done',
        }),
      },
    );
    expect(staleArchiveRes.status).toBe(409);

    // 7. Archive task with current hash -> moves to archive & rewrites asset link
    const archiveRes = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001/archive`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: fetchedTask.task.contentHash,
          note: 'Shipped Hub',
          commit: 'abc1234',
        }),
      },
    );
    expect(archiveRes.status).toBe(200);
    const archived = (await archiveRes.json()) as {
      relativePath: string;
      archived: boolean;
      contentHash: string;
      progressLine: string;
    };
    expect(archived.archived).toBe(true);
    expect(archived.relativePath).toBe('tasks/archive/T-001-build-hub-server.md');
    expect(archived.progressLine).toContain('Shipped Hub');

    const archivedGet = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001`,
    );
    const archivedTask = (await archivedGet.json()) as {
      task: { archived: boolean; editState: string; body: string };
    };
    expect(archivedTask.task.archived).toBe(true);
    expect(archivedTask.task.editState).toBe('archived_readonly');
    expect(archivedTask.task.body).toContain('![diagram](../../assets/hub.png)');

    // 8. Direct PATCH or PUT on archived task fails with 409 ARCHIVED_READONLY
    const editArchivedRes = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: archived.contentHash,
          status: 'blocked',
        }),
      },
    );
    expect(editArchivedRes.status).toBe(409);
    expect(((await editArchivedRes.json()) as { code: string }).code).toBe(
      'ARCHIVED_READONLY',
    );

    const putArchivedRes = await fetch(
      `${running.url}/api/projects/alpha/docs/${archived.relativePath}`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: archived.contentHash,
          content: '---\nid: T-001\n---\n',
        }),
      },
    );
    expect(putArchivedRes.status).toBe(409);
    expect(((await putArchivedRes.json()) as { code: string }).code).toBe(
      'ARCHIVED_READONLY',
    );

    // 9. Unarchive restores active task & asset link
    const unarchiveRes = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001/unarchive`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: archived.contentHash,
          status: 'not_started',
        }),
      },
    );
    expect(unarchiveRes.status).toBe(200);

    const restoredGet = await fetch(
      `${running.url}/api/projects/alpha/tasks/T-001`,
    );
    const restoredTask = (await restoredGet.json()) as {
      task: { archived: boolean; body: string; data: { status: string; completed?: string } };
    };
    expect(restoredTask.task.archived).toBe(false);
    expect(restoredTask.task.data.status).toBe('not_started');
    expect(restoredTask.task.data.completed).toBeUndefined();
    expect(restoredTask.task.body).toContain('![diagram](../assets/hub.png)');
  });

  it('handles general docs listing/read/write, contract frontmatter validation, and 409 Conflict', async () => {
    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
    });

    const docsListRes = await fetch(`${running.url}/api/projects/alpha/docs`);
    expect(docsListRes.status).toBe(200);
    const docsList = (await docsListRes.json()) as {
      docs: Array<{ relativePath: string }>;
    };
    expect(docsList.docs.map((d) => d.relativePath)).toEqual(['guides/setup.md']);

    // Read general doc
    const readDocRes = await fetch(
      `${running.url}/api/projects/alpha/docs/guides/setup.md`,
    );
    expect(readDocRes.status).toBe(200);
    const readDoc = (await readDocRes.json()) as {
      content: string;
      contentHash: string;
    };
    expect(readDoc.content).toContain('# Setup Guide');

    // Update with valid hash
    const updateDocRes = await fetch(
      `${running.url}/api/projects/alpha/docs/guides/setup.md`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: readDoc.contentHash,
          content: '# Setup Guide\n\nUpdated steps.\n',
        }),
      },
    );
    expect(updateDocRes.status).toBe(200);

    // Update with old hash -> 409 Conflict
    const conflictDocRes = await fetch(
      `${running.url}/api/projects/alpha/docs/guides/setup.md`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: readDoc.contentHash,
          content: '# Setup Guide\n\nClobber attempt.\n',
        }),
      },
    );
    expect(conflictDocRes.status).toBe(409);

    // Create brand-new general doc with expectedHash: null
    const createDocRes = await fetch(
      `${running.url}/api/projects/alpha/docs/architecture.md`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: null,
          content: '# Architecture\n',
        }),
      },
    );
    expect(createDocRes.status).toBe(201);

    // Duplicate create with expectedHash: null -> 409 Conflict
    const dupCreateRes = await fetch(
      `${running.url}/api/projects/alpha/docs/architecture.md`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: null,
          content: '# Overwrite\n',
        }),
      },
    );
    expect(dupCreateRes.status).toBe(409);

    // Contract frontmatter validation on project.md rejects invalid status
    const projectMdRes = await fetch(
      `${running.url}/api/projects/alpha/docs/project.md`,
    );
    const projectMd = (await projectMdRes.json()) as { contentHash: string };
    const badProjectPut = await fetch(
      `${running.url}/api/projects/alpha/docs/project.md`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: projectMd.contentHash,
          content: '---\nid: alpha\nname: Alpha\nstatus: invalid_status\n---\n',
        }),
      },
    );
    expect(badProjectPut.status).toBe(400);
  });

  it('uploads and serves assets safely with context relative paths, nosniff, and SVG sandbox CSP', async () => {
    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
    });

    // Upload PNG for an active task
    const pngForm = new FormData();
    pngForm.append(
      'file',
      new File([new Uint8Array([137, 80, 78, 71])], 'Diagram Shot.png', {
        type: 'image/png',
      }),
    );
    pngForm.append('docPath', 'tasks/T-001-build.md');

    const pngUploadRes = await fetch(`${running.url}/api/projects/alpha/assets`, {
      method: 'POST',
      body: pngForm,
    });
    expect(pngUploadRes.status).toBe(201);
    const pngData = (await pngUploadRes.json()) as {
      fileName: string;
      url: string;
      markdownPath: string;
      mimeType: string;
    };
    expect(pngData.fileName).toMatch(/^diagram-shot-[a-f0-9]{6}\.png$/);
    expect(pngData.markdownPath).toBe(`../assets/${pngData.fileName}`);
    expect(pngData.mimeType).toBe('image/png');

    const pngGetRes = await fetch(`${running.url}${pngData.url}`);
    expect(pngGetRes.status).toBe(200);
    expect(pngGetRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(pngGetRes.headers.get('content-type')).toBe('image/png');
    expect(pngGetRes.headers.get('content-security-policy')).toBeNull();

    // Upload SVG for project.md -> assets/... and sandboxed CSP on GET
    const svgForm = new FormData();
    svgForm.append(
      'file',
      new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'icon.svg', {
        type: 'image/svg+xml',
      }),
    );
    svgForm.append('docPath', 'project.md');

    const svgUploadRes = await fetch(`${running.url}/api/projects/alpha/assets`, {
      method: 'POST',
      body: svgForm,
    });
    expect(svgUploadRes.status).toBe(201);
    const svgData = (await svgUploadRes.json()) as {
      fileName: string;
      url: string;
      markdownPath: string;
    };
    expect(svgData.markdownPath).toBe(`assets/${svgData.fileName}`);

    const svgGetRes = await fetch(`${running.url}${svgData.url}`);
    expect(svgGetRes.status).toBe(200);
    expect(svgGetRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(svgGetRes.headers.get('content-security-policy')).toBe(
      "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    );

    // Accept extensionless clipboard blob when MIME type is image/png
    const blobForm = new FormData();
    blobForm.append(
      'file',
      new File([new Uint8Array([137, 80, 78, 71])], 'clipboard-blob', {
        type: 'image/png',
      }),
    );
    blobForm.append('docPath', 'decisions/ADR-001-use-filesystem.md');

    const blobUploadRes = await fetch(
      `${running.url}/api/projects/alpha/assets`,
      {
        method: 'POST',
        body: blobForm,
      },
    );
    expect(blobUploadRes.status).toBe(201);
    const blobData = (await blobUploadRes.json()) as {
      fileName: string;
      markdownPath: string;
      mimeType: string;
    };
    expect(blobData.fileName).toMatch(/^clipboard-blob-[a-f0-9]{6}\.png$/);
    expect(blobData.markdownPath).toBe(`../assets/${blobData.fileName}`);
    expect(blobData.mimeType).toBe('image/png');

    // Reject disallowed file extension (.html)
    const badForm = new FormData();
    badForm.append(
      'file',
      new File(['<script>alert(1)</script>'], 'xss.html', { type: 'text/html' }),
    );
    const badUploadRes = await fetch(`${running.url}/api/projects/alpha/assets`, {
      method: 'POST',
      body: badForm,
    });
    expect(badUploadRes.status).toBe(400);
  });

  it('blocks path-traversal attempts (../, %2e%2e, and external symlinks) with HTTP 403', async () => {
    const secretFile = path.join(rootDir, 'outside-secret.md');
    await fs.writeFile(secretFile, 'TOP SECRET\n');
    await fs.symlink(
      secretFile,
      path.join(repoAlpha, 'docs', 'symlink-escape.md'),
    );
    await fs.symlink(
      secretFile,
      path.join(repoAlpha, 'docs', 'assets', 'symlink-escape.png'),
    );

    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
    });

    const raw1 = await rawHttpGet(
      running.port,
      '/api/projects/alpha/docs/../../outside-secret.md',
    );
    expect(raw1.status).toBe(403);

    const raw2 = await rawHttpGet(
      running.port,
      '/api/projects/alpha/docs/%2e%2e/README.md',
    );
    expect(raw2.status).toBe(403);

    const raw3 = await rawHttpGet(
      running.port,
      '/api/projects/alpha/assets/..%2fproject.md',
    );
    expect(raw3.status).toBe(403);

    const symlinkDocRes = await fetch(
      `${running.url}/api/projects/alpha/docs/symlink-escape.md`,
    );
    expect(symlinkDocRes.status).toBe(403);

    const symlinkAssetRes = await fetch(
      `${running.url}/api/projects/alpha/assets/symlink-escape.png`,
    );
    expect(symlinkAssetRes.status).toBe(403);
  });

  it('streams live SSE updates on disk changes (in-repo & shadow-symlink) and config.json imports', async () => {
    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
    });

    sse = new SseTestClient();
    await sse.connect(`${running.url}/api/events`);

    const connected = await sse.waitFor((ev) => ev.event === 'connected');
    expect(connected.data.projects).toEqual(['alpha', 'beta']);

    // 1. Modify .md directly in canonical shadow docsPath (beta)
    const canonicalBetaDocs = path.join(
      await fs.realpath(hangarHome),
      'shadow',
      'beta',
    );
    const betaTaskPath = path.join(
      canonicalBetaDocs,
      'tasks',
      'T-001-shadow-task.md',
    );
    await fs.writeFile(
      betaTaskPath,
      '---\nid: T-001\ntitle: Shadow Task\nstatus: in_progress\npriority: high\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\nShadow body.\n',
    );

    const betaUpdated = await sse.waitFor(
      (ev) =>
        ev.event === 'project:updated' &&
        ev.data.projectId === 'beta' &&
        ev.data.relativePath === 'tasks/T-001-shadow-task.md',
    );
    expect(betaUpdated.data.kind).toBe('task');

    // Verify beta metrics updated in-memory
    const betaDetailRes = await fetch(`${running.url}/api/projects/beta`);
    const betaDetail = (await betaDetailRes.json()) as {
      project: { metrics: { inProgressCount: number; totalTasks: number } };
    };
    expect(betaDetail.project.metrics.totalTasks).toBe(1);
    expect(betaDetail.project.metrics.inProgressCount).toBe(1);

    // 2. Modify a .md file on disk in alpha (in-repo mode) -> triggers project:updated SSE
    await fs.writeFile(
      path.join(repoAlpha, 'docs', 'guides', 'setup.md'),
      '# Setup Guide\n\nEdited externally.\n',
    );
    const alphaUpdated = await sse.waitFor(
      (ev) =>
        ev.event === 'project:updated' &&
        ev.data.projectId === 'alpha' &&
        ev.data.relativePath === 'guides/setup.md',
    );
    expect(alphaUpdated.data.kind).toBe('general_doc');

    // 3. Import a third project via POST /api/projects/import -> triggers projects:changed SSE
    const repoGamma = path.join(rootDir, 'gamma');
    await fs.mkdir(path.join(repoGamma, 'docs', 'tasks'), { recursive: true });
    await fs.writeFile(
      path.join(repoGamma, 'docs', 'project.md'),
      '---\nid: gamma\nname: Gamma\nstatus: active\npriority: low\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n',
    );

    const importRes = await fetch(`${running.url}/api/projects/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: repoGamma }),
    });
    expect(importRes.status).toBe(201);

    const projectsChanged = await sse.waitFor(
      (ev) =>
        ev.event === 'projects:changed' &&
        Array.isArray(ev.data.projectIds) &&
        ev.data.projectIds.includes('gamma'),
    );
    expect(projectsChanged.data.projectIds).toEqual(['alpha', 'beta', 'gamma']);

    // 4. External config.json update (initProject without HTTP call) triggers projects:changed SSE
    const repoDelta = path.join(rootDir, 'delta');
    await fs.mkdir(repoDelta, { recursive: true });
    await initProject(repoDelta, {
      mode: 'in-repo',
      id: 'delta',
      name: 'Delta',
      configOptions: { hangarHome },
    });

    const deltaChanged = await sse.waitFor(
      (ev) =>
        ev.event === 'projects:changed' &&
        Array.isArray(ev.data.projectIds) &&
        ev.data.projectIds.includes('delta'),
    );
    expect(deltaChanged.data.projectIds).toEqual([
      'alpha',
      'beta',
      'gamma',
      'delta',
    ]);
  });

  it('initializes new projects via POST /api/projects/init and broadcasts projects:changed', async () => {
    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
    });

    sse = new SseTestClient();
    await sse.connect(`${running.url}/api/events`);
    await sse.waitFor((ev) => ev.event === 'connected');

    const repoEpsilon = path.join(rootDir, 'epsilon');
    await fs.mkdir(repoEpsilon, { recursive: true });
    execFileSync('git', ['init', '-b', 'main'], {
      cwd: repoEpsilon,
      stdio: 'ignore',
    });

    const initRes = await fetch(`${running.url}/api/projects/init`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        path: repoEpsilon,
        mode: 'shadow-symlink',
        name: 'Epsilon App',
      }),
    });
    expect(initRes.status).toBe(201);
    const initPayload = (await initRes.json()) as {
      project: { id: string; name: string; mode: string };
      created: { symlinkCreated: boolean; gitExcludeUpdated: boolean };
    };
    expect(initPayload.project.id).toBe('epsilon');
    expect(initPayload.project.name).toBe('Epsilon App');
    expect(initPayload.project.mode).toBe('shadow-symlink');
    expect(initPayload.created.symlinkCreated).toBe(true);
    expect(initPayload.created.gitExcludeUpdated).toBe(true);

    const changedEv = await sse.waitFor(
      (ev) =>
        ev.event === 'projects:changed' &&
        Array.isArray(ev.data.projectIds) &&
        ev.data.projectIds.includes('epsilon'),
    );
    expect(changedEv.data.projectIds).toContain('epsilon');
  });

  it('serves static SPA assets, client-route fallback, JSON 404 for unknown /api/*, and blocks traversal', async () => {
    const uiDistDir = path.join(rootDir, 'ui-dist');
    await fs.mkdir(path.join(uiDistDir, 'assets'), { recursive: true });
    await fs.writeFile(
      path.join(uiDistDir, 'index.html'),
      '<!doctype html><html><body><div id="root">SPA</div></body></html>',
    );
    await fs.writeFile(
      path.join(uiDistDir, 'assets', 'app-123.js'),
      'console.log("hangar");',
    );

    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
      uiDistDir,
    });

    const rootRes = await fetch(`${running.url}/`);
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers.get('content-type')).toContain('text/html');
    expect(await rootRes.text()).toContain('<div id="root">SPA</div>');

    const assetRes = await fetch(`${running.url}/assets/app-123.js`);
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers.get('content-type')).toContain(
      'application/javascript',
    );
    expect(assetRes.headers.get('cache-control')).toContain('immutable');
    expect(await assetRes.text()).toContain('console.log("hangar")');

    const spaRouteRes = await fetch(`${running.url}/projects/alpha?tab=board`);
    expect(spaRouteRes.status).toBe(200);
    expect(spaRouteRes.headers.get('content-type')).toContain('text/html');
    expect(await spaRouteRes.text()).toContain('<div id="root">SPA</div>');

    const missingApiRes = await fetch(`${running.url}/api/does-not-exist`);
    expect(missingApiRes.status).toBe(404);
    expect(missingApiRes.headers.get('content-type')).toContain(
      'application/json',
    );
    const missingApiJson = (await missingApiRes.json()) as { code: string };
    expect(missingApiJson.code).toBe('NOT_FOUND');

    const port = (running.server.address() as AddressInfo).port;
    const traversalRes = await rawHttpGet(port, '/assets/../../package.json');
    expect(traversalRes.status).toBe(403);
  });

  it('supports GET /api/search across repos and POST /api/projects/:id/progress with SSE updates', async () => {
    running = await startHubServer({
      port: 0,
      configOptions: { hangarHome },
      debounceMs: 30,
      gitPollIntervalMs: 0,
    });

    sse = new SseTestClient();
    await sse.connect(`${running.url}/api/events`);
    await sse.waitFor((ev) => ev.event === 'connected');

    // Seed an active task in alpha and an archived task in beta
    const alphaTaskRes = await fetch(`${running.url}/api/projects/alpha/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Cross Repo Telemetry',
        tags: ['telemetry', 'search'],
        body: '\n## Goal\n\nCollect zero-token hub metrics.\n',
      }),
    });
    expect(alphaTaskRes.status).toBe(201);

    const betaTaskRes = await fetch(`${running.url}/api/projects/beta/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Shadow Telemetry Archive',
        tags: ['telemetry'],
      }),
    });
    const betaCreated = (await betaTaskRes.json()) as {
      task: { id: string; contentHash: string };
    };
    const betaArchRes = await fetch(
      `${running.url}/api/projects/beta/tasks/${betaCreated.task.id}/archive`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedHash: betaCreated.task.contentHash,
          note: 'Archived telemetry worker',
          commit: '99aabb1',
          archive: true,
        }),
      },
    );
    expect(betaArchRes.status).toBe(200);

    // Search across both repos
    const searchRes = await fetch(`${running.url}/api/search?q=telemetry`);
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      total: number;
      elapsedMs: number;
      hits: Array<{ projectId: string; type: string; id: string | null }>;
    };
    expect(searchBody.elapsedMs).toBeLessThan(50);
    expect(searchBody.hits.some((h) => h.projectId === 'alpha' && h.type === 'task')).toBe(true);
    expect(
      searchBody.hits.some(
        (h) => h.projectId === 'beta' && h.type === 'archived_task',
      ),
    ).toBe(true);
    expect(searchBody.hits.some((h) => h.projectId === 'beta' && h.type === 'progress')).toBe(true);

    // Invalid search type returns 400
    const badTypeRes = await fetch(`${running.url}/api/search?q=telemetry&type=bogus`);
    expect(badTypeRes.status).toBe(400);

    // Append progress entry via POST /api/projects/:id/progress
    const progRes = await fetch(`${running.url}/api/projects/alpha/progress`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        summary: 'Verified cross-repo search latency',
        taskId: 't-001',
        commit: 'deadc0de',
      }),
    });
    expect(progRes.status).toBe(201);
    const progPayload = (await progRes.json()) as {
      line: string;
      entry: { taskId: string | null; summary: string; commit: string | null };
      progress: { entries: Array<{ summary: string }> };
    };
    expect(progPayload.entry.taskId).toBe('T-001');
    expect(progPayload.entry.commit).toBe('deadc0de');
    expect(progPayload.progress.entries[0]?.summary).toBe(
      'Verified cross-repo search latency',
    );

    const sseProgEv = await sse.waitFor(
      (ev) =>
        ev.event === 'project:updated' &&
        ev.data.projectId === 'alpha' &&
        ev.data.kind === 'progress',
    );
    expect(sseProgEv.data.relativePath).toBe('progress.md');

    // Empty summary returns 400
    const emptyProgRes = await fetch(`${running.url}/api/projects/alpha/progress`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ summary: '   ' }),
    });
    expect(emptyProgRes.status).toBe(400);
  });
});
