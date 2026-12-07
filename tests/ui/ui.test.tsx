// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../ui/src/App';
import type { ProjectIndex, ProjectSummary } from '../../ui/src/types/hub';

class MockEventSource {
  static instances: MockEventSource[] = [];
  private listeners = new Map<string, Array<(ev: MessageEvent) => void>>();
  onerror: ((ev: Event) => void) | null = null;
  url: string;

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: (ev: MessageEvent) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(cb);
    this.listeners.set(type, list);
  }

  emit(type: string, data: unknown) {
    const ev = new MessageEvent(type, { data: JSON.stringify(data) });
    for (const cb of this.listeners.get(type) ?? []) {
      cb(ev);
    }
  }

  close() {}
}

function makeSampleSummary(overrides?: Partial<ProjectSummary>): ProjectSummary {
  return {
    id: 'hangar',
    name: 'Hangar',
    repoPath: '/Users/dev/hangar',
    docsPath: '/Users/dev/hangar/docs',
    mode: 'in-repo',
    addedAt: '2026-12-08T01:00:00Z',
    projectStatus: 'active',
    projectPriority: 'high',
    stack: ['typescript', 'react'],
    metrics: {
      totalTasks: 5,
      activeCount: 4,
      openCount: 3,
      notStartedCount: 1,
      inProgressCount: 1,
      blockedCount: 0,
      doneActiveCount: 2,
      archivedCount: 1,
      completedCount: 3,
      completionPercent: 60,
    },
    git: {
      isGitRepo: true,
      branch: 'main',
      dirty: true,
      changedCount: 2,
      stagedCount: 1,
      unstagedCount: 1,
      untrackedCount: 0,
      lastCommitTimestamp: Math.floor(Date.now() / 1000) - 120,
      lastCommitSubject: 'feat: hub indexer',
      updatedAt: '2026-12-08T03:00:00Z',
    },
    readme: {
      exists: true,
      sizeBytes: 512,
      updatedAt: '2026-12-08T03:00:00Z',
      contentHash: 'readme-hash',
    },
    parseErrorCount: 0,
    indexedAt: '2026-12-08T03:00:00Z',
    ...overrides,
  };
}

function makeSampleProjectIndex(
  overrides?: Partial<ProjectIndex>,
): ProjectIndex {
  const summary = makeSampleSummary();
  return {
    entry: {
      id: summary.id,
      name: summary.name,
      repoPath: summary.repoPath,
      docsPath: summary.docsPath,
      mode: summary.mode,
      addedAt: summary.addedAt,
    },
    canonicalDocsPath: summary.docsPath,
    projectDoc: {
      data: {
        id: 'hangar',
        name: 'Hangar',
        status: 'active',
        priority: 'high',
        stack: ['typescript', 'react'],
        created: '2026-12-08',
        updated: '2026-12-08',
      },
      body: '\n## Overview\n\nHangar project overview.\n',
      contentHash: 'proj-hash',
    },
    tasks: [
      {
        id: 'T-001',
        fileName: 'T-001-first-task.md',
        relativePath: 'tasks/T-001-first-task.md',
        archived: false,
        editState: 'editable',
        contentHash: 'hash-t001',
        data: {
          id: 'T-001',
          title: 'First Backlog Task',
          status: 'not_started',
          priority: 'high',
          milestone: 'M1: Core',
          tags: ['core', 'cli'],
          created: '2026-12-08',
          updated: '2026-12-08',
        },
        body: '\n## Goal & Context\n\nFirst task details.\n',
      },
      {
        id: 'T-002',
        fileName: 'T-002-active-agent-task.md',
        relativePath: 'tasks/T-002-active-agent-task.md',
        archived: false,
        editState: 'soft_locked',
        contentHash: 'hash-t002',
        data: {
          id: 'T-002',
          title: 'Agent Working Task',
          status: 'in_progress',
          priority: 'medium',
          milestone: 'M2: Hub & Web UI',
          tags: ['ui'],
          created: '2026-12-08',
          updated: '2026-12-08',
        },
        body: '\n## Goal & Context\n\nSoft-locked body.\n',
      },
      {
        id: 'T-003',
        fileName: 'T-003-completed-task.md',
        relativePath: 'tasks/T-003-completed-task.md',
        archived: false,
        editState: 'archived_readonly',
        contentHash: 'hash-t003',
        data: {
          id: 'T-003',
          title: 'Ready To Archive',
          status: 'done',
          priority: 'low',
          milestone: 'M2: Hub & Web UI',
          tags: ['ui'],
          created: '2026-12-08',
          updated: '2026-12-08',
        },
        body: '\n## Goal & Context\n\nDone task body.\n',
      },
    ],
    archivedTasks: [],
    decisions: [],
    progress: { contentHash: null, entries: [] },
    generalDocs: [
      {
        relativePath: 'architecture.md',
        name: 'architecture.md',
        contentHash: 'doc-arch',
        sizeBytes: 1200,
        updatedAt: '2026-12-08T03:00:00Z',
      },
      {
        relativePath: 'guides/setup.md',
        name: 'setup.md',
        contentHash: 'doc-setup',
        sizeBytes: 420,
        updatedAt: '2026-12-08T03:00:00Z',
      },
    ],
    readme: summary.readme,
    git: summary.git,
    metrics: summary.metrics,
    parseErrors: [],
    indexedAt: summary.indexedAt,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Hangar Web UI', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    MockEventSource.instances = [];
    vi.stubGlobal('EventSource', MockEventSource);

    // Shim native <dialog> methods missing in jsdom
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders Fleet Dashboard metrics, Git badges, and initializes a project via modal', async () => {
    let summaries = [
      makeSampleSummary(),
      makeSampleSummary({
        id: 'api-service',
        name: 'API Service',
        mode: 'shadow-symlink',
        metrics: {
          ...makeSampleSummary().metrics,
          totalTasks: 4,
          completedCount: 1,
          completionPercent: 25,
        },
        git: {
          isGitRepo: true,
          branch: 'feat/auth',
          dirty: false,
          changedCount: 0,
          stagedCount: 0,
          unstagedCount: 0,
          untrackedCount: 0,
          lastCommitTimestamp: Math.floor(Date.now() / 1000) - 3600,
          lastCommitSubject: 'chore: init',
          updatedAt: '2026-12-08T03:00:00Z',
        },
      }),
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: summaries });
      }
      if (url === '/api/projects/init' && init?.method === 'POST') {
        const created = makeSampleSummary({
          id: 'new-repo',
          name: 'New Repo',
          mode: 'shadow',
          metrics: { ...makeSampleSummary().metrics, completionPercent: 0 },
        });
        summaries = [...summaries, created];
        return jsonResponse({ project: created }, 201);
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(await screen.findByText('Hangar')).toBeInTheDocument();
    expect(screen.getByText('API Service')).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getAllByText('shadow-symlink').length).toBeGreaterThanOrEqual(
      2,
    );
    expect(screen.getByText('feat/auth')).toBeInTheDocument();
    expect(screen.getByText('dirty (2)')).toBeInTheDocument();
    expect(screen.getByText('clean')).toBeInTheDocument();

    // Open Import / Init modal and switch to Initialize New
    fireEvent.click(
      screen.getByRole('button', { name: /Import \/ Init Project/i }),
    );
    fireEvent.click(screen.getByRole('tab', { name: /Initialize New/i }));

    fireEvent.change(screen.getByLabelText(/Repository Folder Path/i), {
      target: { value: '/Users/dev/new-repo' },
    });
    fireEvent.click(screen.getByRole('radio', { name: /Private specs/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /^Initialize Project$/i }),
    );

    expect(await screen.findByText('New Repo')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/projects/init',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('enforces soft-lock on in_progress cards, supports Kanban drag-and-drop PATCH, and Quick Archive on done', async () => {
    let projectState = makeSampleProjectIndex();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url === '/api/projects/hangar/tasks/T-001' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as {
          expectedHash: string;
          status: 'done';
        };
        expect(body.expectedHash).toBe('hash-t001');
        projectState = {
          ...projectState,
          tasks: projectState.tasks.map((t) =>
            t.id === 'T-001'
              ? {
                  ...t,
                  contentHash: 'hash-t001-v2',
                  data: { ...t.data, status: body.status },
                }
              : t,
          ),
        };
        return jsonResponse({
          task: projectState.tasks.find((t) => t.id === 'T-001'),
        });
      }
      if (
        url === '/api/projects/hangar/tasks/T-003/archive' &&
        init?.method === 'POST'
      ) {
        projectState = {
          ...projectState,
          tasks: projectState.tasks.filter((t) => t.id !== 'T-003'),
        };
        return jsonResponse({
          taskId: 'T-003',
          archived: true,
          relativePath: 'tasks/archive/T-003-completed-task.md',
          progressLine: '- **2026-12-08** — (T-003) Ready To Archive',
        });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));

    const t001Card = (await screen.findByText('First Backlog Task')).closest(
      'article',
    )!;
    const t002Card = screen.getByText('Agent Working Task').closest('article')!;
    expect(t002Card).toHaveAttribute('data-locked', 'true');
    expect(t002Card).toHaveAttribute('draggable', 'false');

    // Drag unlocked T-001 to Done column
    const dataTransfer = {
      data: {} as Record<string, string>,
      setData(key: string, val: string) {
        this.data[key] = val;
      },
      getData(key: string) {
        return this.data[key] ?? '';
      },
      effectAllowed: 'move',
      dropEffect: 'move',
    };

    fireEvent.dragStart(t001Card, { dataTransfer });
    const doneColumn = screen.getByRole('region', { name: 'Done column' });
    fireEvent.dragOver(doneColumn, { dataTransfer });
    fireEvent.drop(doneColumn, { dataTransfer });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/projects/hangar/tasks/T-001',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });

    // Unlock T-002 makes it draggable
    fireEvent.click(within(t002Card).getByRole('button', { name: /Unlock/i }));
    expect(t002Card).toHaveAttribute('data-locked', 'false');
    expect(t002Card).toHaveAttribute('draggable', 'true');

    // Quick Archive T-003
    const t003Card = screen.getByText('Ready To Archive').closest('article')!;
    fireEvent.click(within(t003Card).getByRole('button', { name: /^Archive$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Archive Task$/i }));

    await waitFor(() => {
      expect(screen.queryByText('Ready To Archive')).not.toBeInTheDocument();
    });
  });

  it('supports Table filters, inline + New Task, Docs recursive tree, and live SSE updates', async () => {
    let projectState = makeSampleProjectIndex();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url === '/api/projects/hangar/tasks' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as {
          title: string;
          priority: 'high' | 'medium' | 'low';
          milestone?: string;
          tags?: string[];
        };
        const created = {
          id: 'T-004',
          fileName: 'T-004-inline-task.md',
          relativePath: 'tasks/T-004-inline-task.md',
          archived: false,
          editState: 'editable' as const,
          contentHash: 'hash-t004',
          data: {
            id: 'T-004',
            title: body.title,
            status: 'not_started' as const,
            priority: body.priority,
            milestone: body.milestone,
            tags: body.tags,
            created: '2026-12-08',
            updated: '2026-12-08',
          },
          body: '',
        };
        projectState = {
          ...projectState,
          tasks: [...projectState.tasks, created],
        };
        return jsonResponse({ task: created }, 201);
      }
      if (url === '/api/projects/hangar/docs/architecture.md') {
        return jsonResponse({
          relativePath: 'architecture.md',
          content: '# Architecture\n\nLocal-first architecture.',
          contentHash: 'doc-arch',
        });
      }
      if (url === '/api/projects/hangar/docs/guides/setup.md') {
        return jsonResponse({
          relativePath: 'guides/setup.md',
          content: '# Setup Guide\n\nRun npm install.',
          contentHash: 'doc-setup',
        });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));

    // Switch to Table view and filter by priority=high
    fireEvent.click(await screen.findByRole('tab', { name: /^Table$/i }));
    fireEvent.change(screen.getByLabelText('Filter by priority'), {
      target: { value: 'high' },
    });
    expect(screen.getByText('First Backlog Task')).toBeInTheDocument();
    expect(screen.queryByText('Agent Working Task')).not.toBeInTheDocument();

    // Clear filter and create task inline
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    fireEvent.change(screen.getByLabelText('Inline task title'), {
      target: { value: 'Inline Created Task' },
    });
    fireEvent.change(screen.getByLabelText('Inline task priority'), {
      target: { value: 'high' },
    });
    fireEvent.click(screen.getByRole('button', { name: /\+ New Task/i }));

    expect(await screen.findByText('Inline Created Task')).toBeInTheDocument();

    // Switch to Docs tab and click nested guides/setup.md
    fireEvent.click(screen.getByRole('tab', { name: /Docs/i }));
    expect(
      await screen.findByText('Local-first architecture.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'setup.md' }));
    expect(await screen.findByText('Run npm install.')).toBeInTheDocument();

    // Simulate external SSE project:updated adding T-005
    projectState = {
      ...projectState,
      tasks: [
        ...projectState.tasks,
        {
          id: 'T-005',
          fileName: 'T-005-sse-task.md',
          relativePath: 'tasks/T-005-sse-task.md',
          archived: false,
          editState: 'editable',
          contentHash: 'hash-t005',
          data: {
            id: 'T-005',
            title: 'SSE Live Task',
            status: 'not_started',
            priority: 'medium',
            created: '2026-12-08',
            updated: '2026-12-08',
          },
          body: '',
        },
      ],
    };

    const es = MockEventSource.instances[0]!;
    es.emit('project:updated', {
      projectId: 'hangar',
      kind: 'task',
      relativePath: 'tasks/T-005-sse-task.md',
      removed: false,
    });

    fireEvent.click(screen.getByRole('tab', { name: /^Board$/i }));
    expect(await screen.findByText('SSE Live Task')).toBeInTheDocument();
  });
});
