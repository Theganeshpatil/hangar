import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTask, completeTask, unarchiveTask } from '../../src/core/operations.js';
import { prependProgressEntry } from '../../src/core/progress.js';
import { initProject } from '../../src/core/storage.js';
import { HubIndex, type ProjectIndex } from '../../src/server/indexer.js';
import {
  buildProjectSearchDocs,
  executeSearch,
  type IndexedSearchDoc,
} from '../../src/server/search.js';

describe('HubIndex cross-repo search & performance', () => {
  let rootDir: string;
  let hangarHome: string;
  let repoAlpha: string;
  let repoBeta: string;

  beforeEach(async () => {
    rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hangar-search-test-'));
    hangarHome = path.join(rootDir, 'hangar-home');
    repoAlpha = path.join(rootDir, 'alpha');
    repoBeta = path.join(rootDir, 'beta');

    await fs.mkdir(hangarHome, { recursive: true });
    await fs.mkdir(repoAlpha, { recursive: true });
    await fs.mkdir(repoBeta, { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(rootDir, { recursive: true, force: true });
  });

  it('indexes and searches across active tasks, archive, ADRs, progress, general docs, and project.md', async () => {
    const alpha = await initProject(repoAlpha, {
      mode: 'in-repo',
      id: 'alpha',
      name: 'Alpha Engine',
      configOptions: { hangarHome },
    });
    const beta = await initProject(repoBeta, {
      mode: 'shadow-symlink',
      id: 'beta',
      name: 'Beta Portal',
      configOptions: { hangarHome },
    });

    // Alpha: 1 active task, 1 archived task, 1 ADR, 1 general doc, 1 progress entry
    await createTask(alpha.project.docsPath, {
      title: 'Implement OAuth PKCE flow',
      priority: 'high',
      tags: ['auth', 'security'],
      milestone: 'M2: Auth',
      body: '\n## Goal & Context\n\nSupport OAuth PKCE token exchange.\n',
    });

    const alphaDone = await createTask(alpha.project.docsPath, {
      title: 'Build webhook verifier',
      priority: 'medium',
      tags: ['webhooks'],
      milestone: 'M1: Core',
      body: '\n## Implementation Notes\n\nVerified HMAC webhook signature rotation.\n',
    });
    await completeTask(alpha.project.docsPath, alphaDone.id, {
      note: 'Shipped webhook HMAC verifier',
      commit: 'f00ba77',
      archive: true,
    });

    await fs.writeFile(
      path.join(alpha.project.docsPath, 'decisions', 'ADR-001-token-storage.md'),
      '---\nid: ADR-001\ntitle: Encrypted Token Storage\nstatus: accepted\ndate: 2026-12-08\n---\n\nStore refresh tokens encrypted at rest using KMS.\n',
    );
    await fs.writeFile(
      path.join(alpha.project.docsPath, 'runbook.md'),
      '# Operations Runbook\n\nRestart worker pool if webhook latency spikes.\n',
    );

    // Beta: 1 archived task + 1 progress log entry mentioning OAuth
    const betaTask = await createTask(beta.project.docsPath, {
      title: 'Legacy Session Cleanup',
      tags: ['auth'],
      body: '\n## Goal & Context\n\nPurge legacy session cookies after OAuth migration.\n',
    });
    await completeTask(beta.project.docsPath, betaTask.id, {
      note: 'Completed OAuth cookie migration',
      commit: 'deadbee',
      archive: true,
    });
    await prependProgressEntry(beta.project.docsPath, {
      summary: 'Audited KMS key rotation schedule',
      commit: 'cafe123',
    });

    const index = new HubIndex();
    index.setOrder(['alpha', 'beta']);
    await index.indexProject(alpha.project);
    await index.indexProject(beta.project);

    // 1. Multi-repo query matching active task, archived task, and progress across both repos
    const oauthRes = index.search({ query: 'oauth' });
    expect(oauthRes.total).toBe(3);
    expect(oauthRes.hits.map((h) => `${h.projectId}:${h.type}`)).toEqual([
      'alpha:task',
      'beta:progress',
      'beta:archived_task',
    ]);
    expect(oauthRes.hits[0]?.id).toBe('T-001');
    expect(oauthRes.hits[0]?.score).toBeGreaterThan(oauthRes.hits[2]!.score);

    // 2. Exact ID match ranks above body mentions
    const idRes = index.search({ query: 'T-002' });
    expect(idRes.hits[0]?.projectId).toBe('alpha');
    expect(idRes.hits[0]?.type).toBe('archived_task');
    expect(idRes.hits[0]?.commit).toBe('f00ba77');

    // 3. Commit SHA search finds archived task and progress entry
    const shaRes = index.search({ query: 'f00ba77' });
    expect(shaRes.hits.some((h) => h.type === 'archived_task' && h.id === 'T-002')).toBe(true);
    expect(shaRes.hits.some((h) => h.type === 'progress')).toBe(true);

    // 4. ADR + general doc + project.md search
    const kmsRes = index.search({ query: 'kms' });
    expect(kmsRes.hits.map((h) => h.type)).toContain('decision');
    expect(kmsRes.hits.map((h) => h.type)).toContain('progress');

    const runbookRes = index.search({ query: 'runbook latency' });
    expect(runbookRes.hits).toHaveLength(1);
    expect(runbookRes.hits[0]?.type).toBe('doc');
    expect(runbookRes.hits[0]?.title).toBe('Operations Runbook');
    expect(runbookRes.hits[0]?.relativePath).toBe('runbook.md');

    const projectRes = index.search({ query: 'Alpha Engine', types: ['project'] });
    expect(projectRes.hits).toHaveLength(1);
    expect(projectRes.hits[0]?.relativePath).toBe('project.md');

    // 5. Type & project filtering
    const archivedOnly = index.search({
      query: 'oauth',
      types: ['archived_task'],
      projectId: 'beta',
    });
    expect(archivedOnly.hits).toHaveLength(1);
    expect(archivedOnly.hits[0]?.projectId).toBe('beta');

    // 6. Live reindex on unarchive + doc deletion keeps search synchronized
    const unarchived = await unarchiveTask(alpha.project.docsPath, 'T-002', {
      status: 'in_progress',
    });
    await index.reindexFile(
      'alpha',
      path.join(alpha.project.docsPath, 'tasks', 'archive', alphaDone.fileName),
    );
    await index.reindexFile('alpha', unarchived.filePath);

    const afterUnarchive = index.search({
      query: 'webhook',
      types: ['task', 'archived_task'],
    });
    expect(afterUnarchive.hits).toHaveLength(1);
    expect(afterUnarchive.hits[0]?.type).toBe('task');
    expect(afterUnarchive.hits[0]?.archived).toBe(false);

    await fs.unlink(path.join(alpha.project.docsPath, 'runbook.md'));
    await index.reindexFile(
      'alpha',
      path.join(alpha.project.docsPath, 'runbook.md'),
    );
    expect(index.search({ query: 'runbook' }).total).toBe(0);
  });

  it('executes cross-repo portfolio search over 500+ items in <50ms', () => {
    const docsByProject = new Map<string, IndexedSearchDoc[]>();
    const projectOrder: string[] = [];

    for (let r = 1; r <= 5; r += 1) {
      const projectId = `repo-${r}`;
      projectOrder.push(projectId);

      const tasks = Array.from({ length: 40 }, (_, i) => ({
        id: `T-${String(i + 1).padStart(3, '0')}`,
        fileName: `T-${String(i + 1).padStart(3, '0')}-task.md`,
        relativePath: `tasks/T-${String(i + 1).padStart(3, '0')}-task.md`,
        archived: false,
        editState: 'editable' as const,
        contentHash: `h-${r}-${i}`,
        data: {
          id: `T-${String(i + 1).padStart(3, '0')}`,
          title:
            i === 17 && r === 3
              ? 'Optimize Distributed Search Tokenizer'
              : `Implement active module ${i + 1}`,
          status: 'not_started' as const,
          priority: 'medium' as const,
          milestone: `M${(i % 4) + 1}`,
          tags: i % 5 === 0 ? ['search', 'perf'] : ['core'],
          created: '2026-12-08',
          updated: '2026-12-08',
        },
        body: `\n## Goal\n\nDetailed specification for repo ${r} active item ${i + 1} with indexing pipeline notes.\n`,
      }));

      const archivedTasks = Array.from({ length: 45 }, (_, i) => ({
        id: `T-${String(i + 41).padStart(3, '0')}`,
        fileName: `T-${String(i + 41).padStart(3, '0')}-done.md`,
        relativePath: `tasks/archive/T-${String(i + 41).padStart(3, '0')}-done.md`,
        archived: true,
        editState: 'archived_readonly' as const,
        contentHash: `ha-${r}-${i}`,
        data: {
          id: `T-${String(i + 41).padStart(3, '0')}`,
          title: `Completed archive record ${i + 41}`,
          status: 'done' as const,
          priority: 'low' as const,
          milestone: 'M1',
          tags: ['archive'],
          created: '2026-12-01',
          updated: '2026-12-08',
          completed: '2026-12-08',
          commit: `a1b2c${String(i).padStart(2, '0')}`,
        },
        body: `\n## Implementation Notes\n\nCompleted historical record ${i + 41} for ${projectId}.\n`,
      }));

      const decisions = Array.from({ length: 10 }, (_, i) => ({
        id: `ADR-${String(i + 1).padStart(3, '0')}`,
        fileName: `ADR-${String(i + 1).padStart(3, '0')}-decision.md`,
        relativePath: `decisions/ADR-${String(i + 1).padStart(3, '0')}-decision.md`,
        contentHash: `d-${r}-${i}`,
        data: {
          id: `ADR-${String(i + 1).padStart(3, '0')}`,
          title: `Architecture Decision ${i + 1}`,
          status: 'accepted' as const,
          date: '2026-12-08',
        },
        body: `\nDecision rationale for ${projectId} component ${i + 1}.\n`,
      }));

      const progressEntries = Array.from({ length: 20 }, (_, i) => ({
        date: '2026-12-08',
        taskId: `T-${String(i + 41).padStart(3, '0')}`,
        summary: `Closed archived milestone item ${i + 41}`,
        commit: `c0ff${String(i).padStart(3, '0')}`,
        rawLine: `- **2026-12-08** — (\`T-${String(i + 41).padStart(3, '0')}\`) Closed archived milestone item ${i + 41}`,
      }));

      const projectIndex: ProjectIndex = {
        entry: {
          id: projectId,
          name: `Repo ${r}`,
          repoPath: `/tmp/${projectId}`,
          docsPath: `/tmp/${projectId}/docs`,
          mode: 'in-repo',
          addedAt: '2026-12-08T00:00:00Z',
        },
        canonicalDocsPath: `/tmp/${projectId}/docs`,
        projectDoc: {
          data: {
            id: projectId,
            name: `Repo ${r}`,
            status: 'active',
            priority: 'medium',
            created: '2026-12-08',
            updated: '2026-12-08',
          },
          body: `\nOverview for ${projectId}.\n`,
          contentHash: `p-${r}`,
        },
        tasks,
        archivedTasks,
        decisions,
        progress: { contentHash: `pr-${r}`, entries: progressEntries },
        generalDocs: [],
        readme: {
          exists: false,
          sizeBytes: 0,
          updatedAt: null,
          contentHash: null,
        },
        git: null,
        metrics: {
          totalTasks: 85,
          activeCount: 40,
          openCount: 40,
          notStartedCount: 40,
          inProgressCount: 0,
          blockedCount: 0,
          doneActiveCount: 0,
          archivedCount: 45,
          completedCount: 45,
          completionPercent: 53,
        },
        parseErrors: [],
        indexedAt: '2026-12-08T00:00:00Z',
      };

      docsByProject.set(
        projectId,
        buildProjectSearchDocs(projectIndex, new Map()),
      );
    }

    const totalDocs = [...docsByProject.values()].reduce(
      (sum, list) => sum + list.length,
      0,
    );
    expect(totalDocs).toBeGreaterThan(500);

    const res = executeSearch(docsByProject, projectOrder, {
      query: 'search tokenizer',
      limit: 25,
    });
    expect(res.elapsedMs).toBeLessThan(50);
    expect(res.hits[0]?.projectId).toBe('repo-3');
    expect(res.hits[0]?.id).toBe('T-018');

    const broadRes = executeSearch(docsByProject, projectOrder, {
      query: 'archive record',
      limit: 40,
    });
    expect(broadRes.elapsedMs).toBeLessThan(50);
    expect(broadRes.total).toBe(225);
  });
});
