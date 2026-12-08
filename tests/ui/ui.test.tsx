// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../ui/src/App';
import {
  ToastProvider,
  useToast,
} from '../../ui/src/components/ToastStack';
import type { ProjectIndex, ProjectSummary } from '../../ui/src/types/hub';

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(async (_id: string, code: string) => ({
      svg: `<svg data-testid="mermaid-svg" xmlns="http://www.w3.org/2000/svg"><g><title>${code}</title></g></svg>`,
    })),
  },
}));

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
    try {
      localStorage.clear();
    } catch {
      // ignore in restricted environments
    }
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

    if (typeof Range !== 'undefined') {
      Range.prototype.getClientRects = () =>
        ({
          length: 0,
          item: () => null,
          [Symbol.iterator]: function* () {},
        }) as unknown as DOMRectList;
      Range.prototype.getBoundingClientRect = () =>
        new DOMRect(0, 0, 100, 20);
    }
    if (typeof Element !== 'undefined') {
      Element.prototype.getClientRects = () =>
        ({
          length: 0,
          item: () => null,
          [Symbol.iterator]: function* () {},
        }) as unknown as DOMRectList;
    }
    if (typeof document !== 'undefined' && !document.elementFromPoint) {
      document.elementFromPoint = () => null;
    }
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {
      // ignore in restricted environments
    }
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
    fireEvent.click(await screen.findByRole('tab', { name: /^Table\b/i }));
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
    const quickCreateForm = screen.getByRole('form', {
      name: 'Quick create task',
    });
    fireEvent.click(within(quickCreateForm).getByRole('button', { name: /^New Task$/i }));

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

    fireEvent.click(screen.getByRole('tab', { name: /^Board\b/i }));
    expect(await screen.findByText('SSE Live Task')).toBeInTheDocument();
  });

  it('supports task split editor, clipboard image paste, soft-lock unlock, and 409 Conflict reload', async () => {
    const t001Raw =
      '---\n' +
      '# Preserved comment\n' +
      'id: T-001\n' +
      'title: First Backlog Task\n' +
      'status: not_started\n' +
      'priority: high\n' +
      'milestone: "M1: Core"\n' +
      'tags: [core, cli]\n' +
      'created: 2026-12-08\n' +
      'updated: 2026-12-08\n' +
      '---\n' +
      '\n## Goal & Context\n\nFirst task details.\n';

    const t002Raw =
      '---\n' +
      'id: T-002\n' +
      'title: Agent Working Task\n' +
      'status: in_progress\n' +
      'priority: medium\n' +
      'milestone: "M2: Hub & Web UI"\n' +
      'tags: [ui]\n' +
      'created: 2026-12-08\n' +
      'updated: 2026-12-08\n' +
      '---\n' +
      '\n## Goal & Context\n\nSoft-locked body.\n';

    let projectState = makeSampleProjectIndex();
    const docStore = new Map<string, { content: string; contentHash: string }>([
      [
        'tasks/T-001-first-task.md',
        { content: t001Raw, contentHash: 'hash-t001' },
      ],
      [
        'tasks/T-002-active-agent-task.md',
        { content: t002Raw, contentHash: 'hash-t002' },
      ],
    ]);

    let failNextSaveWith409 = true;
    const savedPuts: Array<{ url: string; content: string; expectedHash: string | null }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (
        url === '/api/projects/hangar/assets' &&
        init?.method === 'POST'
      ) {
        const form = init.body as FormData;
        expect(form.get('docPath')).toBe('tasks/T-001-first-task.md');
        const uploaded = form.get('file') as File;
        expect(uploaded.name).toMatch(/^\d{8}-\d{6}-pasted\.png$/);
        return jsonResponse(
          {
            fileName: '20261208-pasted-abc123.png',
            url: '/api/projects/hangar/assets/20261208-pasted-abc123.png',
            markdownPath: '../assets/20261208-pasted-abc123.png',
            relativePath: 'assets/20261208-pasted-abc123.png',
            sizeBytes: 4,
            mimeType: 'image/png',
            contentHash: 'asset-hash-1',
          },
          201,
        );
      }
      if (url.startsWith('/api/projects/hangar/docs/')) {
        const relPath = decodeURIComponent(
          url.replace('/api/projects/hangar/docs/', ''),
        );
        if (!init?.method || init.method === 'GET') {
          const entry = docStore.get(relPath);
          return entry
            ? jsonResponse({ relativePath: relPath, ...entry })
            : jsonResponse({ error: 'Not found' }, 404);
        }
        if (init.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as {
            content: string;
            expectedHash: string | null;
          };
          savedPuts.push({ url, ...body });
          if (relPath === 'tasks/T-002-active-agent-task.md' && failNextSaveWith409) {
            failNextSaveWith409 = false;
            const diskLatest =
              '---\n' +
              'id: T-002\n' +
              'title: Agent Working Task\n' +
              'status: in_progress\n' +
              'priority: medium\n' +
              'milestone: "M2: Hub & Web UI"\n' +
              'tags: [ui]\n' +
              'created: 2026-12-08\n' +
              'updated: 2026-12-08\n' +
              '---\n' +
              '\n## Goal & Context\n\nAgent updated disk content.\n';
            docStore.set(relPath, {
              content: diskLatest,
              contentHash: 'hash-t002-disk-v2',
            });
            return jsonResponse(
              {
                error: 'File changed on disk',
                code: 'CONFLICT',
                expectedHash: body.expectedHash,
                actualHash: 'hash-t002-disk-v2',
              },
              409,
            );
          }
          const newHash = `saved-${Date.now()}`;
          docStore.set(relPath, { content: body.content, contentHash: newHash });
          return jsonResponse({
            relativePath: relPath,
            contentHash: newHash,
            created: false,
          });
        }
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));

    // Open T-001 (editable) -> opens directly in slide-over Notion block editor, Expand widens to modal
    fireEvent.click(await screen.findByText('First Backlog Task'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Expand to full-width editor' }),
    );
    const editor = await screen.findByRole('textbox', {
      name: 'Markdown editor for T-001',
    });
    await waitFor(() => {
      expect(editor.textContent).toContain('First task details.');
    });

    // Paste a PNG image into the task block editor -> uploads to assets/, renders <img> with rewritten URL, and saves ../assets/...
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'image.png', {
      type: 'image/png',
    });
    fireEvent.paste(editor, {
      clipboardData: {
        getData: () => '',
        items: [
          {
            kind: 'file',
            type: 'image/png',
            getAsFile: () => pngFile,
          },
        ],
        files: [pngFile],
      },
    });

    await waitFor(() => {
      const pastedImg = within(editor).getByRole('img');
      expect(pastedImg).toHaveAttribute(
        'src',
        '/api/projects/hangar/assets/20261208-pasted-abc123.png',
      );
    });

    // Save T-001 -> preserves YAML frontmatter comment + pasted image link
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => {
      expect(savedPuts.length).toBe(1);
    });
    expect(savedPuts[0]!.content).toContain('# Preserved comment');
    expect(savedPuts[0]!.content).toContain(
      '../assets/20261208-pasted-abc123.png',
    );
    expect(savedPuts[0]!.expectedHash).toBe('hash-t001');

    // Close T-001 drawer and open soft-locked T-002
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    fireEvent.click(screen.getByText('Agent Working Task'));

    expect(
      await screen.findByText(
        /In progress — send mid-task changes in chat, or unlock to edit/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Markdown editor for T-002'),
    ).not.toBeInTheDocument();

    // Unlock T-002, expand, and switch to Raw Markdown -> test 409 Conflict & reload
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Unlock$/i }));
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Expand to full-width editor',
      }),
    );
    await screen.findByRole('textbox', { name: 'Markdown editor for T-002' });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Raw Markdown$/i }));
    const t002Editor = await screen.findByLabelText(
      'Markdown editor for T-002',
    );
    fireEvent.change(t002Editor, {
      target: { value: '\n## Goal & Context\n\nMy unsaved draft.\n' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Save$/i }));

    // 409 Conflict shows reload prompt without wiping user's draft
    expect(
      await screen.findByText(/Conflict saving T-002/i),
    ).toBeInTheDocument();
    expect((t002Editor as HTMLTextAreaElement).value).toContain(
      'My unsaved draft.',
    );

    // Click Reload Latest from Disk -> fetches diskLatest
    fireEvent.click(
      screen.getByRole('button', { name: /Reload Latest from Disk/i }),
    );
    await waitFor(() => {
      expect((t002Editor as HTMLTextAreaElement).value).toContain(
        'Agent updated disk content.',
      );
    });
  });

  it('edits project.md, ADRs, and Docs with frontmatter preservation, +New Doc/ADR, Mermaid, and 1-Click Agent Handoff', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const projectRaw =
      '---\n' +
      'id: hangar\n' +
      'name: Hangar\n' +
      'status: active\n' +
      'priority: high\n' +
      'stack: [typescript, react]\n' +
      'created: 2026-12-08\n' +
      'updated: 2026-12-08\n' +
      '---\n' +
      '\n## Overview\n\nHangar project overview.\n';

    const adrRaw =
      '---\n' +
      'id: ADR-001\n' +
      'title: Filesystem as Database\n' +
      'status: accepted\n' +
      'date: 2026-12-08\n' +
      '---\n' +
      '\n## Context\n\nKeep state in Markdown.\n';

    let projectState = makeSampleProjectIndex({
      decisions: [
        {
          id: 'ADR-001',
          fileName: 'ADR-001-filesystem-as-db.md',
          relativePath: 'decisions/ADR-001-filesystem-as-db.md',
          contentHash: 'adr-001-hash',
          data: {
            id: 'ADR-001',
            title: 'Filesystem as Database',
            status: 'accepted',
            date: '2026-12-08',
          },
          body: '\n## Context\n\nKeep state in Markdown.\n',
        },
      ],
    });

    const docStore = new Map<string, { content: string; contentHash: string }>([
      ['project.md', { content: projectRaw, contentHash: 'proj-hash' }],
      [
        'decisions/ADR-001-filesystem-as-db.md',
        { content: adrRaw, contentHash: 'adr-001-hash' },
      ],
      [
        'architecture.md',
        {
          content:
            '# Architecture\n\n[Bad Link](javascript:alert(1))\n\n```mermaid\nflowchart LR\n  A --> B\n```\n',
          contentHash: 'doc-arch',
        },
      ],
    ]);

    const puts: Array<{ path: string; expectedHash: string | null; content: string }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url.startsWith('/api/projects/hangar/docs/')) {
        const relPath = decodeURIComponent(
          url.replace('/api/projects/hangar/docs/', ''),
        );
        if (!init?.method || init.method === 'GET') {
          const entry = docStore.get(relPath);
          return entry
            ? jsonResponse({ relativePath: relPath, ...entry })
            : jsonResponse({ error: 'Not found' }, 404);
        }
        if (init.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as {
            content: string;
            expectedHash: string | null;
          };
          puts.push({ path: relPath, ...body });
          const nextHash = `hash-${puts.length}`;
          docStore.set(relPath, { content: body.content, contentHash: nextHash });

          if (relPath === 'guides/runbook.md') {
            projectState = {
              ...projectState,
              generalDocs: [
                ...projectState.generalDocs,
                {
                  relativePath: relPath,
                  name: 'runbook.md',
                  contentHash: nextHash,
                  sizeBytes: body.content.length,
                  updatedAt: '2026-12-08T04:00:00Z',
                },
              ],
            };
          } else if (relPath.startsWith('decisions/ADR-002')) {
            projectState = {
              ...projectState,
              decisions: [
                ...projectState.decisions,
                {
                  id: 'ADR-002',
                  fileName: 'ADR-002-split-editor.md',
                  relativePath: relPath,
                  contentHash: nextHash,
                  data: {
                    id: 'ADR-002',
                    title: 'Split Editor',
                    status: 'proposed',
                    date: '2026-12-08',
                  },
                  body: body.content,
                },
              ],
            };
          }
          return jsonResponse(
            {
              relativePath: relPath,
              contentHash: nextHash,
              created: body.expectedHash === null,
            },
            body.expectedHash === null ? 201 : 200,
          );
        }
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));

    // 1-Click Agent Handoff on task card copies exact in-repo prompt
    const handoffBtn = await screen.findByRole('button', {
      name: 'Copy agent handoff prompt for T-001',
    });
    fireEvent.click(handoffBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        'Read docs/tasks/T-001-first-task.md. If the spec is sparse or has open design choices, confirm them with me first and update the spec before coding; then implement, verify acceptance criteria, fill Implementation Notes, and run hangar done T-001.',
      );
    });

    // Overview tab: Edit project.md preserving frontmatter
    fireEvent.click(screen.getByRole('tab', { name: /^Overview$/i }));
    fireEvent.click(
      await screen.findByRole('button', { name: /Edit project\.md/i }),
    );
    await screen.findByRole('textbox', {
      name: 'Markdown editor for project.md',
    });
    fireEvent.click(screen.getByRole('button', { name: /^Raw Markdown$/i }));
    const projectEditor = await screen.findByLabelText(
      'Markdown editor for project.md',
    );
    fireEvent.change(projectEditor, {
      target: { value: '\n## Overview\n\nUpdated project overview.\n' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => {
      expect(puts.some((p) => p.path === 'project.md')).toBe(true);
    });
    const projPut = puts.find((p) => p.path === 'project.md')!;
    expect(projPut.expectedHash).toBe('proj-hash');
    expect(projPut.content).toContain('id: hangar');
    expect(projPut.content).toContain('Updated project overview.');

    // Reset mode back to Block before checking Docs tab Mermaid & URL sanitization
    fireEvent.click(screen.getByRole('button', { name: /^Block$/i }));

    // Docs tab: verifies Mermaid + URL sanitization on architecture.md
    fireEvent.click(screen.getByRole('tab', { name: /Docs/i }));
    expect(await screen.findByTestId('mermaid-svg')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bad Link' })).not.toBeInTheDocument();

    // Edit ADR-001 inside Docs tab (opens directly in Block editor)
    fireEvent.click(
      screen.getByRole('button', { name: /ADR-001/i }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText('Edit ADR title')).toHaveValue(
        'Filesystem as Database',
      );
    });
    await screen.findByRole('textbox', {
      name: 'Markdown editor for decisions/ADR-001-filesystem-as-db.md',
    });
    fireEvent.click(screen.getByRole('button', { name: /^Raw Markdown$/i }));
    const adrEditor = await screen.findByLabelText(
      'Markdown editor for decisions/ADR-001-filesystem-as-db.md',
    );
    fireEvent.change(adrEditor, {
      target: { value: '\n## Context\n\nUpdated ADR context.\n' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => {
      expect(
        puts.some((p) => p.path === 'decisions/ADR-001-filesystem-as-db.md'),
      ).toBe(true);
    });
    const adrPut = puts.find(
      (p) => p.path === 'decisions/ADR-001-filesystem-as-db.md',
    )!;
    expect(adrPut.content).toContain('id: ADR-001');
    expect(adrPut.content).toContain('Updated ADR context.');

    // + New Doc flow sends expectedHash: null
    fireEvent.click(screen.getByRole('button', { name: /New Doc/i }));
    fireEvent.change(screen.getByLabelText(/Relative Path/i), {
      target: { value: 'guides/runbook' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Create Document$/i }));
    await waitFor(() => {
      expect(puts.some((p) => p.path === 'guides/runbook.md')).toBe(true);
    });
    const newDocPut = puts.find((p) => p.path === 'guides/runbook.md')!;
    expect(newDocPut.expectedHash).toBeNull();

    // + New ADR flow allocates ADR-002 with expectedHash: null
    fireEvent.click(screen.getByRole('button', { name: /New ADR/i }));
    fireEvent.change(screen.getByLabelText(/Decision Title/i), {
      target: { value: 'Split Editor' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Create ADR-002$/i }));
    await waitFor(() => {
      expect(
        puts.some((p) => p.path === 'decisions/ADR-002-split-editor.md'),
      ).toBe(true);
    });
    const newAdrPut = puts.find(
      (p) => p.path === 'decisions/ADR-002-split-editor.md',
    )!;
    expect(newAdrPut.expectedHash).toBeNull();
    expect(newAdrPut.content).toContain('id: ADR-002');
  });

  it('supports Cmd+K global search deep-linking, Archive viewer with Un-archive modal, and Progress Log timeline', async () => {
    const summary = makeSampleSummary({
      metrics: {
        ...makeSampleSummary().metrics,
        archivedCount: 2,
      },
    });

    const archivedT004 = {
      id: 'T-004',
      fileName: 'T-004-hub-server.md',
      relativePath: 'tasks/archive/T-004-hub-server.md',
      archived: true,
      editState: 'archived_readonly' as const,
      contentHash: 'hash-t004',
      data: {
        id: 'T-004',
        title: 'Hub Server & Watcher',
        status: 'done' as const,
        priority: 'high' as const,
        milestone: 'M2: Hub & Web UI',
        tags: ['server', 'sse'],
        created: '2026-12-07',
        updated: '2026-12-08',
        completed: '2026-12-08',
        commit: 'abc9991',
      },
      body: '\n## Implementation Notes\n\nShipped Hono server and SSE.\n\n![Hub Diagram](../../assets/hub-arch.png)\n',
    };

    const archivedT005 = {
      id: 'T-005',
      fileName: 'T-005-fleet-ui.md',
      relativePath: 'tasks/archive/T-005-fleet-ui.md',
      archived: true,
      editState: 'archived_readonly' as const,
      contentHash: 'hash-t005',
      data: {
        id: 'T-005',
        title: 'Fleet Dashboard UI',
        status: 'done' as const,
        priority: 'medium' as const,
        milestone: 'M2: Hub & Web UI',
        tags: ['ui'],
        created: '2026-12-07',
        updated: '2026-12-08',
        completed: '2026-12-08',
        commit: 'def7772',
      },
      body: '\n## Implementation Notes\n\nBuilt Kanban & Table views.\n',
    };

    const adr001 = {
      id: 'ADR-001',
      fileName: 'ADR-001-filesystem-as-db.md',
      relativePath: 'decisions/ADR-001-filesystem-as-db.md',
      contentHash: 'hash-adr1',
      data: {
        id: 'ADR-001',
        title: 'Filesystem as Database',
        status: 'accepted' as const,
        date: '2026-12-08',
      },
      body: '\n## Context\n\nMarkdown + YAML.\n',
    };

    let progressRaw =
      '# Progress Log\n\n- **2026-12-08** — (`T-004`) Shipped Hono Hub server (`abc9991`)\n- **2026-12-07** — Initialized repository layout\n';

    let projectState = makeSampleProjectIndex({
      archivedTasks: [archivedT005, archivedT004],
      decisions: [adr001],
      progress: {
        contentHash: 'prog-hash-1',
        entries: [
          {
            date: '2026-12-08',
            taskId: 'T-004',
            summary: 'Shipped Hono Hub server',
            commit: 'abc9991',
            rawLine:
              '- **2026-12-08** — (`T-004`) Shipped Hono Hub server (`abc9991`)',
          },
          {
            date: '2026-12-07',
            taskId: null,
            summary: 'Initialized repository layout',
            commit: null,
            rawLine: '- **2026-12-07** — Initialized repository layout',
          },
        ],
      },
    });

    const unarchiveCalls: Array<{ taskId: string; status?: string }> = [];
    const progressCalls: Array<{ summary: string; taskId?: string; commit?: string }> = [];
    const searchUrls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [summary] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url.startsWith('/api/search')) {
        searchUrls.push(url);
        const parsedUrl = new URL(url, 'http://127.0.0.1');
        const typeParam = parsedUrl.searchParams.get('type') ?? '';
        const allHits = [
          {
            type: 'task',
            projectId: 'hangar',
            projectName: 'Hangar',
            id: 'T-001',
            title: 'First Backlog Task',
            relativePath: 'tasks/T-001-first-task.md',
            snippet: 'First task details.',
            score: 100,
            status: 'not_started',
            date: '2026-12-08',
          },
          {
            type: 'archived_task',
            projectId: 'hangar',
            projectName: 'Hangar',
            id: 'T-004',
            title: 'Hub Server & Watcher',
            relativePath: 'tasks/archive/T-004-hub-server.md',
            snippet: 'Shipped Hono server and SSE.',
            score: 88,
            archived: true,
            status: 'done',
            date: '2026-12-08',
            commit: 'abc9991',
          },
          {
            type: 'decision',
            projectId: 'hangar',
            projectName: 'Hangar',
            id: 'ADR-001',
            title: 'Filesystem as Database',
            relativePath: 'decisions/ADR-001-filesystem-as-db.md',
            snippet: 'Markdown + YAML.',
            score: 70,
            date: '2026-12-08',
          },
        ];
        const hits = typeParam
          ? allHits.filter((h) => typeParam.split(',').includes(h.type))
          : allHits;
        return jsonResponse({
          query: parsedUrl.searchParams.get('q') ?? '',
          total: hits.length,
          elapsedMs: 1.4,
          hits,
        });
      }
      if (
        url === '/api/projects/hangar/tasks/T-005/unarchive' &&
        init?.method === 'POST'
      ) {
        const body = JSON.parse(String(init.body)) as {
          expectedHash: string;
          status?: 'not_started' | 'in_progress' | 'blocked';
        };
        unarchiveCalls.push({ taskId: 'T-005', status: body.status });
        const restoredStatus = body.status ?? 'not_started';
        const restoredTask = {
          ...archivedT005,
          relativePath: 'tasks/T-005-fleet-ui.md',
          archived: false,
          editState:
            restoredStatus === 'in_progress'
              ? ('soft_locked' as const)
              : ('editable' as const),
          contentHash: 'hash-t005-restored',
          data: {
            id: 'T-005',
            title: 'Fleet Dashboard UI',
            status: restoredStatus,
            priority: 'medium' as const,
            milestone: 'M2: Hub & Web UI',
            tags: ['ui'],
            created: '2026-12-07',
            updated: '2026-12-08',
          },
        };
        projectState = {
          ...projectState,
          tasks: [...projectState.tasks, restoredTask],
          archivedTasks: projectState.archivedTasks.filter((t) => t.id !== 'T-005'),
        };
        return jsonResponse({ task: restoredTask });
      }
      if (
        url === '/api/projects/hangar/progress' &&
        init?.method === 'POST'
      ) {
        const body = JSON.parse(String(init.body)) as {
          summary: string;
          taskId?: string;
          commit?: string;
        };
        progressCalls.push(body);
        const newEntry = {
          date: '2026-12-08',
          taskId: body.taskId ? body.taskId.toUpperCase() : null,
          summary: body.summary,
          commit: body.commit ?? null,
          rawLine: `- **2026-12-08** — ${body.summary}`,
        };
        progressRaw = `# Progress Log\n\n${newEntry.rawLine}\n${progressRaw.replace('# Progress Log\n\n', '')}`;
        projectState = {
          ...projectState,
          progress: {
            contentHash: 'prog-hash-2',
            entries: [newEntry, ...projectState.progress.entries],
          },
        };
        return jsonResponse(
          {
            line: newEntry.rawLine,
            entry: newEntry,
            progress: projectState.progress,
          },
          201,
        );
      }
      if (url === '/api/projects/hangar/docs/progress.md') {
        return jsonResponse({
          relativePath: 'progress.md',
          content: progressRaw,
          contentHash: projectState.progress.contentHash ?? 'prog-hash-1',
        });
      }
      if (url === '/api/projects/hangar/docs/decisions/ADR-001-filesystem-as-db.md') {
        return jsonResponse({
          relativePath: adr001.relativePath,
          content: `---\nid: ADR-001\ntitle: Filesystem as Database\nstatus: accepted\ndate: 2026-12-08\n---\n${adr001.body}`,
          contentHash: adr001.contentHash,
        });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    expect(await screen.findByText('Hangar')).toBeInTheDocument();

    // 1. Open Global Search Palette with Cmd+K
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const searchInput = await screen.findByRole('combobox', {
      name: /Search across all projects/i,
    });
    fireEvent.change(searchInput, { target: { value: 'hub' } });

    const listbox = await screen.findByRole('listbox', {
      name: /Search results/i,
    });
    await waitFor(() => {
      expect(within(listbox).getAllByRole('option').length).toBe(3);
    });

    // Navigate with ArrowDown to T-004 (archived_task) and press Enter to deep-link into Archive tab
    fireEvent.keyDown(searchInput, { key: 'ArrowDown' });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(
        screen.getByRole('tab', { name: /Archive/i }),
      ).toHaveAttribute('aria-selected', 'true');
    });

    // Verify archived spec viewer + rewritten ../../assets/ image URL + commit SHA
    expect(
      await screen.findByRole('heading', { name: 'Hub Server & Watcher' }),
    ).toBeInTheDocument();
    const img = screen.getByAltText('Hub Diagram') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/api/projects/hangar/assets/hub-arch.png');
    expect(screen.getAllByText('abc9991').length).toBeGreaterThanOrEqual(1);

    // 2. Select T-005 and Un-archive via confirmation modal choosing in_progress
    fireEvent.click(screen.getByRole('button', { name: /T-005/i }));
    expect(
      await screen.findByRole('heading', { name: 'Fleet Dashboard UI' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Un-archive$/i }));
    const inProgressRadio = await screen.findByRole('radio', {
      name: /In Progress/i,
    });
    fireEvent.click(inProgressRadio);
    fireEvent.click(
      screen.getByRole('button', { name: /Restore to Active Tasks/i }),
    );

    await waitFor(() => {
      expect(unarchiveCalls).toEqual([{ taskId: 'T-005', status: 'in_progress' }]);
    });
    const openTaskBtn = await screen.findByRole('button', {
      name: 'Open Task',
    });
    expect(openTaskBtn.closest('[role="status"]')).toHaveTextContent(
      'Restored T-005 to active tasks (In Progress).',
    );

    // 3. Switch to Progress Log tab, verify timeline, Quick Log form, Raw toggle, and T-004 jump
    fireEvent.click(screen.getByRole('tab', { name: /Progress Log/i }));
    expect(await screen.findByText('Shipped Hono Hub server')).toBeInTheDocument();
    expect(screen.getByText('Initialized repository layout')).toBeInTheDocument();

    // Quick Log form submission
    fireEvent.change(screen.getByLabelText(/Quick Log Entry/i), {
      target: { value: 'Verified search and archive UI' },
    });
    fireEvent.change(screen.getByLabelText(/Task ID/i), {
      target: { value: 'T-001' },
    });
    fireEvent.change(screen.getByLabelText(/^Commit \(optional\)$/i), {
      target: { value: '77aa88b' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Log Entry/i }));

    await waitFor(() => {
      expect(progressCalls).toEqual([
        {
          summary: 'Verified search and archive UI',
          taskId: 'T-001',
          commit: '77aa88b',
        },
      ]);
    });
    expect(
      await screen.findByText('Verified search and archive UI'),
    ).toBeInTheDocument();

    // Raw progress.md toggle
    fireEvent.click(screen.getByRole('button', { name: /Raw progress\.md/i }));
    expect(
      await screen.findByText(/Read-only raw/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByText(/# Progress Log/i),
      ).toBeInTheDocument();
    });

    // Switch back to Timeline and click T-004 badge to jump to Archive tab
    fireEvent.click(screen.getByRole('button', { name: /^Timeline$/i }));
    fireEvent.click(screen.getByRole('button', { name: 'T-004' }));
    await waitFor(() => {
      expect(
        screen.getByRole('tab', { name: /Archive/i }),
      ).toHaveAttribute('aria-selected', 'true');
    });

    // 4. Filter search by Decisions chip and open ADR-001 in Docs tab
    fireEvent.click(
      screen.getByRole('button', { name: /Search across all projects/i }),
    );
    const paletteInput = await screen.findByRole('combobox', {
      name: /Search across all projects/i,
    });
    const chipGroup = screen.getByRole('group', {
      name: /Filter results by type/i,
    });
    fireEvent.click(within(chipGroup).getByRole('button', { name: 'Decisions' }));
    fireEvent.change(paletteInput, { target: { value: 'database' } });

    await waitFor(() => {
      expect(
        searchUrls.some((u) => u.includes('type=decision')),
      ).toBe(true);
      const filteredListbox = screen.getByRole('listbox', {
        name: /Search results/i,
      });
      expect(within(filteredListbox).getAllByRole('option')).toHaveLength(1);
    });
    fireEvent.keyDown(paletteInput, { key: 'Enter' });
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Docs/i })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
    expect(await screen.findByLabelText('Edit ADR title')).toHaveValue(
      'Filesystem as Database',
    );
  });

  it('renders 404 fallback on unknown routes and returns to Fleet Dashboard', async () => {
    window.history.replaceState(null, '', '/nonexistent-route-999');
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    expect(
      await screen.findByRole('heading', { name: /Page not found/i }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Back to Fleet Dashboard/i }),
    );
    expect(
      await screen.findByRole('heading', { name: /Fleet Dashboard/i }),
    ).toBeInTheDocument();
  });

  it('routes relative Markdown links in Overview to Docs, defaults Archive selection to top sorted task, tracks aria-sort, configures Mermaid htmlLabels: false, and keeps Raw YAML clean', async () => {
    const mermaidMod = (await import('mermaid')).default;
    const projectRaw =
      '---\nid: hangar\nname: Hangar\nstatus: active\npriority: high\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\n[System Architecture](architecture.md)\n';
    const t001Raw =
      '---\nid: T-001\ntitle: First Backlog Task\nstatus: not_started\npriority: high\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\n<!-- hidden comment -->\n\nBody text.\n';

    const archivedT004 = {
      id: 'T-004',
      fileName: 'T-004-older.md',
      relativePath: 'tasks/archive/T-004-older.md',
      archived: true,
      editState: 'archived_readonly' as const,
      contentHash: 'hash-t004',
      data: {
        id: 'T-004',
        title: 'Older Same Day Task',
        status: 'done' as const,
        priority: 'medium' as const,
        created: '2026-12-08',
        updated: '2026-12-08',
        completed: '2026-12-08',
      },
      body: '\nOlder archive.\n',
    };
    const archivedT005 = {
      id: 'T-005',
      fileName: 'T-005-newer.md',
      relativePath: 'tasks/archive/T-005-newer.md',
      archived: true,
      editState: 'archived_readonly' as const,
      contentHash: 'hash-t005',
      data: {
        id: 'T-005',
        title: 'Newer Top Task',
        status: 'done' as const,
        priority: 'high' as const,
        created: '2026-12-08',
        updated: '2026-12-08',
        completed: '2026-12-08',
      },
      body: '\nTop archive.\n',
    };

    const projectState = makeSampleProjectIndex({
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
        body: '\n[System Architecture](architecture.md)\n',
        contentHash: 'proj-hash',
      },
      archivedTasks: [archivedT004, archivedT005],
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url === '/api/projects/hangar/docs/project.md') {
        return jsonResponse({
          relativePath: 'project.md',
          content: projectRaw,
          contentHash: 'proj-hash',
        });
      }
      if (url === '/api/projects/hangar/docs/tasks/T-001-first-task.md') {
        return jsonResponse({
          relativePath: 'tasks/T-001-first-task.md',
          content: t001Raw,
          contentHash: 'hash-t001',
        });
      }
      if (url === '/api/projects/hangar/docs/architecture.md') {
        return jsonResponse({
          relativePath: 'architecture.md',
          content: '# Architecture\n\n```mermaid\nflowchart LR\n  A --> B\n```\n',
          contentHash: 'doc-arch',
        });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));

    // Table aria-sort attribute updates on click
    fireEvent.click(await screen.findByRole('tab', { name: /^Table\b/i }));
    const idHeader = screen.getByRole('columnheader', { name: /^ID$/i });
    const statusHeader = screen.getByRole('columnheader', { name: /^Status$/i });
    expect(idHeader).toHaveAttribute('aria-sort', 'ascending');
    expect(statusHeader).not.toHaveAttribute('aria-sort');

    fireEvent.click(within(idHeader).getByRole('button', { name: /^ID$/i }));
    expect(idHeader).toHaveAttribute('aria-sort', 'descending');

    // Overview relative Markdown link routes to Docs tab and Mermaid uses htmlLabels: false
    fireEvent.click(screen.getByRole('tab', { name: /^Overview$/i }));
    fireEvent.click(await screen.findByRole('link', { name: 'System Architecture' }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Docs/i })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
    expect(await screen.findByTestId('mermaid-svg')).toBeInTheDocument();
    expect(mermaidMod.initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        htmlLabels: false,
        flowchart: expect.objectContaining({ htmlLabels: false }),
      }),
    );

    // Archive defaults to top sorted task (T-005 over T-004)
    fireEvent.click(screen.getByRole('tab', { name: /Archive/i }));
    expect(
      await screen.findByRole('heading', { name: 'Newer Top Task' }),
    ).toBeInTheDocument();

    // TaskDetailDrawer: Raw YAML from Block mode opens without dirtying form and keeps HTML comments hidden in Block mode
    fireEvent.click(screen.getByRole('tab', { name: /^Board\b/i }));
    fireEvent.click(await screen.findByText('First Backlog Task'));
    const dialog = screen.getByRole('dialog');
    await within(dialog).findByRole('textbox', {
      name: 'Markdown editor for T-001',
    });
    expect(
      within(dialog).queryByText('hidden comment'),
    ).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Raw YAML/i }));
    expect(
      await within(dialog).findByLabelText('Markdown editor for T-001'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText('Unsaved changes')).not.toBeInTheDocument();
  });

  it('renders structural skeleton loaders during pending Fleet, Workspace, and Docs fetches', async () => {
    let resolveFleet!: (value: Response) => void;
    let resolveProject!: (value: Response) => void;
    let resolveDoc!: (value: Response) => void;

    const projectState = makeSampleProjectIndex();

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/projects') {
        return new Promise<Response>((res) => {
          resolveFleet = res;
        });
      }
      if (url === '/api/projects/hangar') {
        return new Promise<Response>((res) => {
          resolveProject = res;
        });
      }
      if (url === '/api/projects/hangar/docs/architecture.md') {
        return new Promise<Response>((res) => {
          resolveDoc = res;
        });
      }
      return Promise.resolve(jsonResponse({ error: 'Not found' }, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<App />);

    // Fleet Dashboard shows KPI & Card skeletons (and Table skeleton on toggle), never plain loading text
    expect(
      container.querySelector('[data-skeleton="fleet-kpi"]'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-skeleton="fleet-cards"]'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Loading registered projects…', {
        selector: ':not(.sr-only)',
      }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(
      container.querySelector('[data-skeleton="fleet-table"]'),
    ).toBeInTheDocument();

    resolveFleet(jsonResponse({ projects: [makeSampleSummary()] }));
    expect(await screen.findByText('Hangar')).toBeInTheDocument();
    expect(
      container.querySelector('[data-skeleton="fleet-kpi"]'),
    ).not.toBeInTheDocument();
    expect(
      container.querySelector('[data-skeleton="fleet-table"]'),
    ).not.toBeInTheDocument();

    // Open project triggers ProjectWorkspaceSkeleton with 4 Kanban column skeletons
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => {
      expect(
        container.querySelector('[data-skeleton="workspace"]'),
      ).toBeInTheDocument();
    });
    expect(
      container.querySelectorAll('[data-skeleton="kanban-column"]'),
    ).toHaveLength(4);

    resolveProject(jsonResponse({ project: projectState }));
    expect(await screen.findByText('First Backlog Task')).toBeInTheDocument();
    expect(
      container.querySelector('[data-skeleton="workspace"]'),
    ).not.toBeInTheDocument();

    // Switching to Docs triggers DocumentViewerSkeleton while doc fetch is pending
    fireEvent.click(screen.getByRole('tab', { name: /Docs/i }));
    await waitFor(() => {
      expect(
        container.querySelector('[data-skeleton="doc-viewer"]'),
      ).toBeInTheDocument();
    });

    resolveDoc(
      jsonResponse({
        relativePath: 'architecture.md',
        content: '# Architecture\n\nSkeleton cleared.',
        contentHash: 'doc-arch',
      }),
    );
    expect(await screen.findByText('Skeleton cleared.')).toBeInTheDocument();
    expect(
      container.querySelector('[data-skeleton="doc-viewer"]'),
    ).not.toBeInTheDocument();
  });

  it('emits dismissible action toasts on Git refresh, task create/move/archive, doc save, and handoff copy', async () => {
    let projectState = makeSampleProjectIndex();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url === '/api/projects/hangar/git/refresh' && init?.method === 'POST') {
        return jsonResponse({
          projectId: 'hangar',
          git: {
            isGitRepo: true,
            branch: 'main',
            dirty: false,
            changedCount: 0,
            stagedCount: 0,
            unstagedCount: 0,
            untrackedCount: 0,
            lastCommitTimestamp: Math.floor(Date.now() / 1000) - 30,
            lastCommitSubject: 'feat: polish ui',
            updatedAt: '2026-12-08T05:00:00Z',
          },
        });
      }
      if (url === '/api/projects/hangar/tasks' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as {
          title: string;
          priority: 'high' | 'medium' | 'low';
        };
        const created = {
          id: 'T-004',
          fileName: 'T-004-toast-task.md',
          relativePath: 'tasks/T-004-toast-task.md',
          archived: false,
          editState: 'editable' as const,
          contentHash: 'hash-t004',
          data: {
            id: 'T-004',
            title: body.title,
            status: 'not_started' as const,
            priority: body.priority,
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
      if (url === '/api/projects/hangar/tasks/T-001' && init?.method === 'PATCH') {
        projectState = {
          ...projectState,
          tasks: projectState.tasks.map((t) =>
            t.id === 'T-001'
              ? {
                  ...t,
                  contentHash: 'hash-t001-v2',
                  data: { ...t.data, status: 'done' },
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
      if (url === '/api/projects/hangar/docs/architecture.md') {
        if (init?.method === 'PUT') {
          return jsonResponse({
            relativePath: 'architecture.md',
            contentHash: 'doc-arch-v2',
          });
        }
        return jsonResponse({
          relativePath: 'architecture.md',
          content: '# Architecture\n\nOriginal doc.',
          contentHash: 'doc-arch',
        });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(<App />);
    const notifications = screen.getByRole('region', {
      name: 'Notifications',
    });

    // 1. Git refresh on Fleet Dashboard
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Refresh Git status for Hangar',
      }),
    );
    expect(
      await within(notifications).findByText('Refreshed Git for Hangar'),
    ).toBeInTheDocument();
    expect(
      within(notifications).getByText('main · clean'),
    ).toBeInTheDocument();

    // Dismiss manually
    fireEvent.click(
      within(notifications).getByRole('button', {
        name: 'Dismiss notification',
      }),
    );
    expect(
      within(notifications).queryByText('Refreshed Git for Hangar'),
    ).not.toBeInTheDocument();

    // 2. Open Board -> create task, move status, copy handoff, archive task
    fireEvent.click(screen.getByRole('button', { name: 'Open Board' }));
    await screen.findByText('First Backlog Task');

    fireEvent.click(screen.getByRole('button', { name: 'New Task' }));
    fireEvent.change(screen.getByLabelText(/Title \*/i), {
      target: { value: 'Verify toast stack' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Create Task$/i }));
    expect(
      await within(notifications).findByText('Created T-004'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Change status for T-001'), {
      target: { value: 'done' },
    });
    expect(
      await within(notifications).findByText('Moved T-001 to Done'),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Copy agent handoff prompt for T-001',
      }),
    );
    expect(
      await within(notifications).findByText('Copied handoff for T-001'),
    ).toBeInTheDocument();

    const t003Card = screen.getByText('Ready To Archive').closest('article')!;
    fireEvent.click(within(t003Card).getByRole('button', { name: /^Archive$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Archive Task$/i }));
    expect(
      await within(notifications).findByText('Archived T-003'),
    ).toBeInTheDocument();

    // 3. Docs tab -> edit and save document
    fireEvent.click(screen.getByRole('tab', { name: /Docs/i }));
    await screen.findByText('Original doc.');
    fireEvent.click(screen.getByRole('button', { name: /^Raw Markdown$/i }));
    fireEvent.change(
      screen.getByLabelText('Markdown editor for architecture.md'),
      { target: { value: '# Architecture\n\nUpdated via toast test.' } },
    );
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(
      await within(notifications).findByText('Saved architecture.md'),
    ).toBeInTheDocument();
  });

  it('auto-dismisses success toasts, pauses on hover/focus, keeps errors persistent, and caps stack at 4', () => {
    vi.useFakeTimers();
    try {
      function TriggerButtons() {
        const toast = useToast();
        return (
          <div>
            <button
              type="button"
              onClick={() => toast.success('Success Toast')}
            >
              Trigger Success
            </button>
            <button type="button" onClick={() => toast.error('Error Toast')}>
              Trigger Error
            </button>
            <button
              type="button"
              onClick={() => {
                for (let i = 1; i <= 5; i += 1) {
                  toast.info(`Info ${i}`);
                }
              }}
            >
              Trigger Burst
            </button>
          </div>
        );
      }

      render(
        <ToastProvider>
          <TriggerButtons />
        </ToastProvider>,
      );

      const notifications = screen.getByRole('region', {
        name: 'Notifications',
      });

      // Success toast auto-dismisses after 4000ms
      fireEvent.click(screen.getByRole('button', { name: 'Trigger Success' }));
      expect(
        within(notifications).getByText('Success Toast'),
      ).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(3999);
      });
      expect(
        within(notifications).getByText('Success Toast'),
      ).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(2);
      });
      expect(
        within(notifications).queryByText('Success Toast'),
      ).not.toBeInTheDocument();

      // Hover pauses countdown and mouseLeave resumes remaining time
      fireEvent.click(screen.getByRole('button', { name: 'Trigger Success' }));
      const hoveredToast = within(notifications)
        .getByText('Success Toast')
        .closest('[data-toast-id]')!;
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      fireEvent.mouseEnter(hoveredToast);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(
        within(notifications).getByText('Success Toast'),
      ).toBeInTheDocument();
      fireEvent.mouseLeave(hoveredToast);
      act(() => {
        vi.advanceTimersByTime(1999);
      });
      expect(
        within(notifications).getByText('Success Toast'),
      ).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(2);
      });
      expect(
        within(notifications).queryByText('Success Toast'),
      ).not.toBeInTheDocument();

      // Focus pauses countdown and blur resumes
      fireEvent.click(screen.getByRole('button', { name: 'Trigger Success' }));
      const dismissBtn = within(notifications).getByRole('button', {
        name: 'Dismiss notification',
      });
      fireEvent.focus(dismissBtn);
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(
        within(notifications).getByText('Success Toast'),
      ).toBeInTheDocument();
      fireEvent.blur(dismissBtn);
      act(() => {
        vi.advanceTimersByTime(4001);
      });
      expect(
        within(notifications).queryByText('Success Toast'),
      ).not.toBeInTheDocument();

      // Error toast stays persistent past 10s
      fireEvent.click(screen.getByRole('button', { name: 'Trigger Error' }));
      act(() => {
        vi.advanceTimersByTime(10000);
      });
      expect(
        within(notifications).getByText('Error Toast'),
      ).toBeInTheDocument();
      fireEvent.click(
        within(notifications).getByRole('button', {
          name: 'Dismiss notification',
        }),
      );
      expect(
        within(notifications).queryByText('Error Toast'),
      ).not.toBeInTheDocument();

      // Burst of 5 caps visible stack at 4 (oldest evicted)
      fireEvent.click(screen.getByRole('button', { name: 'Trigger Burst' }));
      expect(within(notifications).queryByText('Info 1')).not.toBeInTheDocument();
      expect(within(notifications).getByText('Info 2')).toBeInTheDocument();
      expect(within(notifications).getByText('Info 5')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('defines standardized design tokens, reduced-motion safeguards, and safe-area toast spacing in app.css', () => {
    const css = readFileSync(
      resolve(process.cwd(), 'ui/src/styles/app.css'),
      'utf8',
    );
    expect(css).toContain('--radius-sm:');
    expect(css).toContain('--radius-md:');
    expect(css).toContain('--radius-lg:');
    expect(css).toContain('--shadow-md:');
    expect(css).toContain('--focus-ring-color:');
    expect(css).toContain('--skeleton-tone:');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('safe-area-inset-bottom');
  });

  it('guards dirty TaskDetailDrawer close on Esc, Close button, and backdrop click without shifting controls', async () => {
    const t001Raw =
      '---\n' +
      'id: T-001\n' +
      'title: First Backlog Task\n' +
      'status: not_started\n' +
      'priority: high\n' +
      'milestone: "M2: Hub & Web UI"\n' +
      'tags: [ui]\n' +
      'created: 2026-12-08\n' +
      'updated: 2026-12-08\n' +
      '---\n' +
      '\n## Goal & Context\n\nFirst task details.\n';

    let projectState = makeSampleProjectIndex();
    const docStore = new Map<string, { content: string; contentHash: string }>([
      [
        'tasks/T-001-first-task.md',
        { content: t001Raw, contentHash: 'hash-t001' },
      ],
    ]);
    const savedPuts: Array<{ relPath: string; content: string }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url.startsWith('/api/projects/hangar/docs/')) {
        const relPath = decodeURIComponent(
          url.replace('/api/projects/hangar/docs/', ''),
        );
        if (!init?.method || init.method === 'GET') {
          const entry = docStore.get(relPath);
          return entry
            ? jsonResponse({ relativePath: relPath, ...entry })
            : jsonResponse({ error: 'Not found' }, 404);
        }
        if (init.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { content: string };
          savedPuts.push({ relPath, content: body.content });
          const nextHash = `hash-t001-v${savedPuts.length + 1}`;
          docStore.set(relPath, { content: body.content, contentHash: nextHash });
          const titleMatch = /^title:\s*(.+)$/m.exec(body.content);
          if (titleMatch?.[1]) {
            const nextTitle = titleMatch[1].trim();
            projectState = {
              ...projectState,
              tasks: projectState.tasks.map((t) =>
                t.id === 'T-001'
                  ? {
                      ...t,
                      contentHash: nextHash,
                      data: { ...t.data, title: nextTitle },
                    }
                  : t,
              ),
            };
          }
          return jsonResponse({
            relativePath: relPath,
            contentHash: nextHash,
            created: false,
          });
        }
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));
    fireEvent.click(await screen.findByText('First Backlog Task'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Expand to full-width editor' }),
    );

    const editor = await screen.findByRole('textbox', {
      name: 'Markdown editor for T-001',
    });
    await waitFor(() => {
      expect(editor.textContent).toContain('First task details.');
    });

    const dialog = screen.getByRole('dialog') as HTMLDialogElement;
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      top: 100,
      right: 600,
      bottom: 600,
      width: 500,
      height: 500,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);

    // Edit title input so task becomes dirty
    const titleInput = within(dialog).getByLabelText('Edit task title');
    fireEvent.change(titleInput, { target: { value: 'Edited Task Title' } });
    expect(dialog).toHaveAttribute('closedby', 'none');

    // 1. Intercept cancel (Esc) while dirty -> stays open and shows inline confirmation
    const cancelEv = new Event('cancel', { cancelable: true });
    act(() => {
      dialog.dispatchEvent(cancelEv);
    });
    expect(cancelEv.defaultPrevented).toBe(true);
    expect(dialog).toHaveAttribute('open', '');

    const confirmRegion = dialog.querySelector('[data-confirm-discard="open"]')!;
    expect(confirmRegion).toBeInTheDocument();
    const keepBtn = within(dialog).getByRole('button', {
      name: 'Keep Editing',
    });
    const discardBtn = within(dialog).getByRole('button', {
      name: 'Discard Changes',
    });
    const noticeId = keepBtn.getAttribute('aria-describedby');
    expect(noticeId).toBeTruthy();
    expect(discardBtn).toHaveAttribute('aria-describedby', noticeId);
    expect(document.getElementById(noticeId!)?.textContent).toMatch(
      /Unsaved changes will be lost/i,
    );

    // Keep Editing hides confirmation and preserves edited draft
    fireEvent.click(keepBtn);
    expect(
      dialog.querySelector('[data-confirm-discard="closed"]'),
    ).toBeInTheDocument();
    expect((titleInput as HTMLInputElement).value).toBe('Edited Task Title');

    // 2. Escape keydown while dirty also prompts confirmation
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(
      dialog.querySelector('[data-confirm-discard="open"]'),
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Keep Editing' }),
    );

    // 3. Clicking Close dialog button while dirty prompts confirmation
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Close dialog' }),
    );
    expect(
      dialog.querySelector('[data-confirm-discard="open"]'),
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Keep Editing' }),
    );

    // 4. Backdrop outside pointerdown/pointerup prompts confirmation (inside click does not)
    fireEvent.pointerDown(dialog, { clientX: 250, clientY: 250 });
    fireEvent.pointerUp(dialog, { clientX: 250, clientY: 250 });
    expect(
      dialog.querySelector('[data-confirm-discard="closed"]'),
    ).toBeInTheDocument();

    fireEvent.pointerDown(dialog, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(dialog, { clientX: 10, clientY: 10 });
    expect(
      dialog.querySelector('[data-confirm-discard="open"]'),
    ).toBeInTheDocument();

    // 5. Cmd+S inside structured title input saves changes and clears dirty guard
    fireEvent.keyDown(titleInput, { key: 's', metaKey: true });
    await waitFor(() => {
      expect(savedPuts).toHaveLength(1);
    });
    expect(savedPuts[0]!.content).toContain('title: Edited Task Title');

    // Clean dialog closes immediately without confirmation
    await waitFor(() => {
      expect(dialog).toHaveAttribute('closedby', 'any');
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Close dialog' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Re-open, expand, dirty again, and confirm Discard Changes closes dialog
    fireEvent.click(await screen.findByText('Edited Task Title'));
    const reopenedDialog = screen.getByRole('dialog');
    fireEvent.click(
      await within(reopenedDialog).findByRole('button', {
        name: 'Expand to full-width editor',
      }),
    );
    const reopenedTitle = within(reopenedDialog).getByLabelText(
      'Edit task title',
    );
    fireEvent.change(reopenedTitle, { target: { value: 'Temp Unsaved' } });
    fireEvent.click(
      within(reopenedDialog).getByRole('button', { name: 'Close dialog' }),
    );
    fireEvent.click(
      within(reopenedDialog).getByRole('button', { name: 'Discard Changes' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('guards dirty exits and supports Cmd/Ctrl+S in ProjectOverviewTab and DocsTab', async () => {
    const projectRaw =
      '---\n' +
      'id: hangar\n' +
      'name: Hangar\n' +
      'status: active\n' +
      'priority: high\n' +
      'stack: [typescript, react]\n' +
      'created: 2026-12-08\n' +
      'updated: 2026-12-08\n' +
      '---\n' +
      '\n## Overview\n\nHangar project overview.\n';

    const adrRaw =
      '---\n' +
      'id: ADR-001\n' +
      'title: Filesystem as Database\n' +
      'status: accepted\n' +
      'date: 2026-12-08\n' +
      '---\n' +
      '\n## Context\n\nKeep state in Markdown.\n';

    const projectState = makeSampleProjectIndex({
      decisions: [
        {
          id: 'ADR-001',
          fileName: 'ADR-001-filesystem-as-db.md',
          relativePath: 'decisions/ADR-001-filesystem-as-db.md',
          contentHash: 'adr-001-hash',
          data: {
            id: 'ADR-001',
            title: 'Filesystem as Database',
            status: 'accepted',
            date: '2026-12-08',
          },
          body: '\n## Context\n\nKeep state in Markdown.\n',
        },
      ],
    });

    const docStore = new Map<string, { content: string; contentHash: string }>([
      ['project.md', { content: projectRaw, contentHash: 'proj-hash' }],
      [
        'decisions/ADR-001-filesystem-as-db.md',
        { content: adrRaw, contentHash: 'adr-001-hash' },
      ],
      [
        'architecture.md',
        { content: '# Architecture\n\nSystem architecture.\n', contentHash: 'doc-arch' },
      ],
    ]);
    const savedPuts: Array<{ relPath: string; content: string }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url.startsWith('/api/projects/hangar/docs/')) {
        const relPath = decodeURIComponent(
          url.replace('/api/projects/hangar/docs/', ''),
        );
        if (!init?.method || init.method === 'GET') {
          const entry = docStore.get(relPath);
          return entry
            ? jsonResponse({ relativePath: relPath, ...entry })
            : jsonResponse({ error: 'Not found' }, 404);
        }
        if (init.method === 'PUT') {
          const body = JSON.parse(String(init.body)) as { content: string };
          savedPuts.push({ relPath, content: body.content });
          const nextHash = `hash-${savedPuts.length}`;
          docStore.set(relPath, { content: body.content, contentHash: nextHash });
          return jsonResponse({
            relativePath: relPath,
            contentHash: nextHash,
            created: false,
          });
        }
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));

    // Switch to Overview tab and edit project.md
    fireEvent.click(await screen.findByRole('tab', { name: /^Overview/i }));
    fireEvent.click(screen.getByRole('button', { name: /Edit project\.md/i }));

    const nameInput = await screen.findByLabelText('Edit project name');
    fireEvent.change(nameInput, { target: { value: 'Hangar Renamed' } });

    // Close Editor while dirty -> prompts Keep Editing / Discard Changes
    fireEvent.click(screen.getByRole('button', { name: /Close Editor/i }));
    expect(
      document.querySelector('[data-confirm-discard="open"]'),
    ).toBeInTheDocument();

    const overviewKeep = screen.getByRole('button', { name: 'Keep Editing' });
    expect(overviewKeep.getAttribute('aria-describedby')).toBeTruthy();
    fireEvent.click(overviewKeep);
    expect(screen.getByLabelText('Edit project name')).toBeInTheDocument();

    // Ctrl+S inside Name input saves project.md
    fireEvent.keyDown(nameInput, { key: 's', ctrlKey: true });
    await waitFor(() => {
      expect(savedPuts).toHaveLength(1);
    });
    expect(savedPuts[0]!.relPath).toBe('project.md');
    expect(savedPuts[0]!.content).toContain('name: Hangar Renamed');

    // Edit again and Discard Changes closes editor
    fireEvent.change(nameInput, { target: { value: 'Unsaved Name' } });
    fireEvent.click(screen.getByRole('button', { name: /Close Editor/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard Changes' }));
    expect(screen.queryByLabelText('Edit project name')).not.toBeInTheDocument();

    // Switch to Docs tab -> edit architecture.md and guard switching to ADR-001
    fireEvent.click(screen.getByRole('tab', { name: /^Docs/i }));
    await screen.findByText(/System architecture\./i);
    fireEvent.click(screen.getByRole('button', { name: /^Raw Markdown$/i }));
    const archEditor = await screen.findByLabelText(
      'Markdown editor for architecture.md',
    );
    await waitFor(() => {
      expect((archEditor as HTMLTextAreaElement).value).toContain(
        'System architecture.',
      );
    });
    fireEvent.change(archEditor, {
      target: { value: '# Architecture\n\nUnsaved edits.\n' },
    });

    // Click ADR-001 in sidebar while dirty -> prompts Keep/Discard
    fireEvent.click(screen.getByText(/Filesystem as Database/i));
    expect(
      document.querySelector('[data-confirm-discard="open"]'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep Editing' }));
    expect(
      screen.getByLabelText('Markdown editor for architecture.md'),
    ).toBeInTheDocument();

    // Click ADR-001 again -> Discard Changes switches to ADR-001
    fireEvent.click(screen.getByText(/Filesystem as Database/i));
    fireEvent.click(screen.getByRole('button', { name: 'Discard Changes' }));

    const adrTitleInput = await screen.findByLabelText('Edit ADR title');
    await waitFor(() => {
      expect((adrTitleInput as HTMLInputElement).value).toBe(
        'Filesystem as Database',
      );
    });

    // Cmd+S inside structured ADR title input saves ADR
    fireEvent.change(adrTitleInput, {
      target: { value: 'Filesystem as Source of Truth' },
    });
    fireEvent.keyDown(adrTitleInput, { key: 's', metaKey: true });
    await waitFor(() => {
      expect(savedPuts).toHaveLength(2);
    });
    expect(savedPuts[1]!.relPath).toBe('decisions/ADR-001-filesystem-as-db.md');
    expect(savedPuts[1]!.content).toContain(
      'title: Filesystem as Source of Truth',
    );
  });

  it('supports workspace shortcuts (c, 1-6, ?), suppresses them inside inputs/dialogs, and renders KeyboardShortcutsModal', async () => {
    const projectState = makeSampleProjectIndex();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));
    await screen.findByText('First Backlog Task');
    await act(async () => {});

    // 1-6 switch workspace tabs
    fireEvent.keyDown(window, { key: '2' });
    expect(screen.getByRole('tab', { name: /^Table/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.keyDown(window, { key: '3' });
    expect(screen.getByRole('tab', { name: /^Overview/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.keyDown(window, { key: '4' });
    expect(screen.getByRole('tab', { name: /^Docs/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.keyDown(window, { key: '5' });
    expect(screen.getByRole('tab', { name: /^Archive/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.keyDown(window, { key: '6' });
    expect(
      screen.getByRole('tab', { name: /^Progress Log/i }),
    ).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByRole('tab', { name: /^Board/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Shortcuts do NOT fire when typing inside an input/textarea
    fireEvent.keyDown(window, { key: '2' });
    const tableFilter = await screen.findByLabelText('Filter tasks');
    tableFilter.focus();
    fireEvent.keyDown(tableFilter, { key: '1' });
    fireEvent.keyDown(tableFilter, { key: 'c' });
    fireEvent.keyDown(tableFilter, { key: '?', shiftKey: true });
    expect(screen.getByRole('tab', { name: /^Table/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    tableFilter.blur();

    // 'c' opens NewTaskModal and suppresses other shortcuts while modal is open
    fireEvent.keyDown(window, { key: 'c' });
    const newTaskDialog = screen.getByRole('dialog') as HTMLDialogElement;
    expect(
      within(newTaskDialog).getByText('Create New Task'),
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '1' });
    fireEvent.keyDown(window, { key: '?', shiftKey: true });
    expect(screen.getByRole('tab', { name: /^Table/i })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      within(screen.getByRole('dialog')).getByText('Create New Task'),
    ).toBeInTheDocument();

    fireEvent.click(
      within(newTaskDialog).getByRole('button', { name: 'Close dialog' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // '?' opens KeyboardShortcutsModal listing all active shortcuts
    fireEvent.keyDown(window, { key: '?', shiftKey: true });
    const helpDialog = screen.getByRole('dialog') as HTMLDialogElement;
    expect(
      within(helpDialog).getByRole('heading', { name: 'Keyboard Shortcuts' }),
    ).toBeInTheDocument();
    expect(within(helpDialog).getByText('⌘K')).toBeInTheDocument();
    expect(within(helpDialog).getByText('⌘S')).toBeInTheDocument();
    expect(
      within(helpDialog).getByText('Create new task'),
    ).toBeInTheDocument();
    expect(
      within(helpDialog).getByText('Switch to Progress Log tab'),
    ).toBeInTheDocument();

    // Pressing Esc/cancel on clean KeyboardShortcutsModal is not prevented and closes cleanly
    const cancelEv = new Event('cancel', { cancelable: true });
    act(() => {
      helpDialog.dispatchEvent(cancelEv);
    });
    expect(cancelEv.defaultPrevented).toBe(false);
    // Simulate browser closing dialog after uncanceled Esc, then re-open via AppHeader '?' button
    fireEvent.click(
      within(helpDialog).getByRole('button', { name: 'Close dialog' }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Keyboard shortcuts' }),
    );
    expect(
      within(screen.getByRole('dialog')).getByRole('heading', {
        name: 'Keyboard Shortcuts',
      }),
    ).toBeInTheDocument();
  });

  it('shares Board and Table filters, resets on project switch, and keeps status filter Table-only', async () => {
    const projectOne = makeSampleProjectIndex({
      tasks: [
        ...makeSampleProjectIndex().tasks,
        {
          id: 'T-004',
          fileName: 'T-004-unassigned-task.md',
          relativePath: 'tasks/T-004-unassigned-task.md',
          archived: false,
          editState: 'editable',
          contentHash: 'hash-t004',
          data: {
            id: 'T-004',
            title: 'Unassigned Cleanup',
            status: 'blocked',
            priority: 'high',
            tags: ['cleanup'],
            created: '2026-12-08',
            updated: '2026-12-08',
          },
          body: '',
        },
      ],
    });

    const projectTwo = makeSampleProjectIndex({
      entry: {
        id: 'api-service',
        name: 'API Service',
        repoPath: '/Users/dev/api-service',
        docsPath: '/Users/dev/api-service/docs',
        mode: 'in-repo',
        addedAt: '2026-12-08T01:00:00Z',
      },
      projectDoc: {
        data: {
          id: 'api-service',
          name: 'API Service',
          status: 'active',
          priority: 'medium',
          created: '2026-12-08',
          updated: '2026-12-08',
        },
        body: '',
        contentHash: 'api-proj',
      },
      tasks: [
        {
          id: 'T-010',
          fileName: 'T-010-api-task.md',
          relativePath: 'tasks/T-010-api-task.md',
          archived: false,
          editState: 'editable',
          contentHash: 'hash-t010',
          data: {
            id: 'T-010',
            title: 'API Gateway Route',
            status: 'not_started',
            priority: 'low',
            created: '2026-12-08',
            updated: '2026-12-08',
          },
          body: '',
        },
      ],
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({
          projects: [
            makeSampleSummary(),
            makeSampleSummary({ id: 'api-service', name: 'API Service' }),
          ],
        });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectOne });
      }
      if (url === '/api/projects/api-service') {
        return jsonResponse({ project: projectTwo });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    const openBoardButtons = await screen.findAllByRole('button', {
      name: 'Open Board',
    });
    fireEvent.click(openBoardButtons[0]!);

    expect(await screen.findByText('First Backlog Task')).toBeInTheDocument();
    expect(screen.getByText('Unassigned Cleanup')).toBeInTheDocument();

    // Filter on Board by Unassigned milestone
    fireEvent.change(screen.getByLabelText('Filter by milestone'), {
      target: { value: '__unassigned__' },
    });
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();
    expect(screen.getByText('Unassigned Cleanup')).toBeInTheDocument();
    expect(screen.queryByText('First Backlog Task')).not.toBeInTheDocument();

    // Switch to Table: shared milestone filter is preserved
    fireEvent.click(screen.getByRole('tab', { name: /^Table\b/i }));
    expect(screen.getByLabelText('Filter by milestone')).toHaveValue(
      '__unassigned__',
    );
    expect(screen.getByText('Unassigned Cleanup')).toBeInTheDocument();
    expect(screen.queryByText('First Backlog Task')).not.toBeInTheDocument();

    // Clear, then filter by priority + tag + search across Board <-> Table
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('First Backlog Task')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter by priority'), {
      target: { value: 'high' },
    });
    fireEvent.change(screen.getByLabelText('Filter by tag'), {
      target: { value: 'core' },
    });
    fireEvent.change(screen.getByLabelText('Filter tasks'), {
      target: { value: 'Backlog' },
    });
    fireEvent.change(screen.getByLabelText('Filter by status'), {
      target: { value: 'done' },
    });
    expect(screen.getByText('No tasks match the current filters.')).toBeInTheDocument();

    // Switch back to Board: Table's status=done filter does NOT apply to Board,
    // while priority=high + tag=core + search=Backlog remain active
    fireEvent.click(screen.getByRole('tab', { name: /^Board\b/i }));
    expect(screen.getByText('First Backlog Task')).toBeInTheDocument();
    expect(screen.queryByText('Agent Working Task')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Not Started column' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Blocked column' })).toBeInTheDocument();
    expect(screen.getByText('Showing 1 of 4')).toBeInTheDocument();

    // Navigating to another project resets shared filters
    fireEvent.click(
      screen.getByRole('button', { name: 'Back to Fleet Dashboard' }),
    );
    const fleetOpenButtons = await screen.findAllByRole('button', {
      name: 'Open Board',
    });
    fireEvent.click(fleetOpenButtons[1]!);
    expect(await screen.findByText('API Gateway Route')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter tasks')).toHaveValue('');
    expect(screen.getByLabelText('Filter by priority')).toHaveValue('all');
  });

  it('supports collapsible Milestone swimlanes, filtered empty-lane hiding, and cross-lane drag-and-drop PATCH', async () => {
    let projectState = makeSampleProjectIndex({
      tasks: [
        ...makeSampleProjectIndex().tasks,
        {
          id: 'T-004',
          fileName: 'T-004-unassigned-task.md',
          relativePath: 'tasks/T-004-unassigned-task.md',
          archived: false,
          editState: 'editable',
          contentHash: 'hash-t004',
          data: {
            id: 'T-004',
            title: 'Unassigned Task',
            status: 'not_started',
            priority: 'low',
            created: '2026-12-08',
            updated: '2026-12-08',
          },
          body: '',
        },
      ],
    });

    const patchBodies: Array<{
      taskId: string;
      expectedHash: string;
      status?: string;
      milestone?: string | null;
    }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      const patchMatch = /^\/api\/projects\/hangar\/tasks\/(T-\d+)$/.exec(url);
      if (patchMatch?.[1] && init?.method === 'PATCH') {
        const taskId = patchMatch[1];
        const body = JSON.parse(String(init.body)) as {
          expectedHash: string;
          status?: 'not_started' | 'in_progress' | 'blocked' | 'done';
          milestone?: string | null;
        };
        patchBodies.push({ taskId, ...body });
        projectState = {
          ...projectState,
          tasks: projectState.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  contentHash: `${t.contentHash}-v2`,
                  data: {
                    ...t.data,
                    ...(body.status ? { status: body.status } : {}),
                    ...(body.milestone !== undefined
                      ? { milestone: body.milestone ?? undefined }
                      : {}),
                  },
                }
              : t,
          ),
        };
        return jsonResponse({
          task: projectState.tasks.find((t) => t.id === taskId),
        });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Board' }));
    expect(await screen.findByText('First Backlog Task')).toBeInTheDocument();

    // Switch Group by to Milestone
    const groupToggle = screen.getByRole('group', { name: 'Group board by' });
    fireEvent.click(within(groupToggle).getByRole('button', { name: 'Milestone' }));

    const findLane = (label: string) =>
      Array.from(
        document.querySelectorAll<HTMLDetailsElement>('details[data-milestone-lane]'),
      ).find((el) => el.getAttribute('data-milestone-lane') === label);

    const m1Lane = findLane('M1: Core')!;
    const m2Lane = findLane('M2: Hub & Web UI')!;
    const unassignedLane = findLane('Unassigned')!;

    expect(m1Lane).toBeInTheDocument();
    expect(m2Lane).toBeInTheDocument();
    expect(unassignedLane).toBeInTheDocument();
    expect(m1Lane).toHaveAttribute('open');
    expect(within(m1Lane).getByText('0/1 done')).toBeInTheDocument();
    expect(within(m2Lane).getByText('1/2 done')).toBeInTheDocument();
    expect(within(unassignedLane).getByText('0/1 done')).toBeInTheDocument();

    // Single lane toggle and Collapse all / Expand all
    fireEvent.click(m1Lane.querySelector('summary')!);
    expect(m1Lane).not.toHaveAttribute('open');
    const toggleAllBtn = screen.getByRole('button', { name: 'Expand all' });
    expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleAllBtn);
    expect(m1Lane).toHaveAttribute('open');
    expect(screen.getByRole('button', { name: 'Collapse all' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(m1Lane).not.toHaveAttribute('open');
    expect(m2Lane).not.toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(m1Lane).toHaveAttribute('open');

    // Filtering hides 0-match swimlanes
    fireEvent.change(screen.getByLabelText('Filter by priority'), {
      target: { value: 'high' },
    });
    expect(findLane('M1: Core')).toBeInTheDocument();
    expect(findLane('M2: Hub & Web UI')).toBeUndefined();
    expect(findLane('Unassigned')).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    const makeDataTransfer = () => ({
      data: {} as Record<string, string>,
      setData(key: string, val: string) {
        this.data[key] = val;
      },
      getData(key: string) {
        return this.data[key] ?? '';
      },
      effectAllowed: 'move',
      dropEffect: 'move',
    });

    // Soft-locked T-002 cannot be dragged into another lane
    const t002Card = screen.getByText('Agent Working Task').closest('article')!;
    expect(t002Card).toHaveAttribute('data-locked', 'true');
    expect(t002Card).toHaveAttribute('draggable', 'false');

    // Drag T-001 from M1: Core to M2: Hub & Web UI — Done column -> updates status + milestone in one PATCH
    const dt1 = makeDataTransfer();
    const t001Card = screen.getByText('First Backlog Task').closest('article')!;
    fireEvent.dragStart(t001Card, { dataTransfer: dt1 });
    const m2DoneCol = screen.getByRole('region', {
      name: 'M2: Hub & Web UI — Done column',
    });
    fireEvent.dragOver(m2DoneCol, { dataTransfer: dt1 });
    fireEvent.drop(m2DoneCol, { dataTransfer: dt1 });

    await waitFor(() => {
      expect(patchBodies.length).toBe(1);
    });
    expect(patchBodies[0]).toEqual({
      taskId: 'T-001',
      expectedHash: 'hash-t001',
      status: 'done',
      milestone: 'M2: Hub & Web UI',
    });

    // Drag T-003 from M2: Hub & Web UI (done) to Unassigned — Not Started column -> clears milestone (null)
    const dt2 = makeDataTransfer();
    const t003Card = screen.getByText('Ready To Archive').closest('article')!;
    fireEvent.dragStart(t003Card, { dataTransfer: dt2 });
    const unassignedNotStartedCol = screen.getByRole('region', {
      name: 'Unassigned — Not Started column',
    });
    fireEvent.dragOver(unassignedNotStartedCol, { dataTransfer: dt2 });
    fireEvent.drop(unassignedNotStartedCol, { dataTransfer: dt2 });

    await waitFor(() => {
      expect(patchBodies.length).toBe(2);
    });
    expect(patchBodies[1]).toEqual({
      taskId: 'T-003',
      expectedHash: 'hash-t003',
      status: 'not_started',
      milestone: null,
    });
  });

  it('persists Fleet layout, Board grouping, and MarkdownEditor view mode via localStorage and degrades safely when storage throws', async () => {
    const projectState = makeSampleProjectIndex();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url === '/api/projects/hangar/docs/tasks/T-001-first-task.md') {
        return jsonResponse({
          relativePath: 'tasks/T-001-first-task.md',
          content:
            '---\nid: T-001\ntitle: First Backlog Task\nstatus: not_started\npriority: high\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\nBody\n',
          contentHash: 'hash-t001',
        });
      }
      if (url === '/api/projects/hangar/docs/tasks/T-002-active-agent-task.md') {
        return jsonResponse({
          relativePath: 'tasks/T-002-active-agent-task.md',
          content:
            '---\nid: T-002\ntitle: Agent Working Task\nstatus: in_progress\npriority: medium\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\nLocked body\n',
          contentHash: 'hash-t002',
        });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. FleetDashboard layout persistence
    const fleetView = render(<App />);
    const tableBtn = await screen.findByRole('button', { name: 'Table' });
    fireEvent.click(tableBtn);
    expect(tableBtn).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('hangar.ui.fleetLayout')).toBe('table');
    expect(
      screen.getByRole('region', { name: 'Registered projects table' }),
    ).toBeInTheDocument();

    fleetView.unmount();

    const fleetReloaded = render(<App />);
    expect(
      await screen.findByRole('region', { name: 'Registered projects table' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Table' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fleetReloaded.unmount();

    // 2. Board grouping & MarkdownEditor view mode persistence
    window.history.replaceState(null, '', '/projects/hangar');
    const boardView = render(<App />);
    expect(await screen.findByText('First Backlog Task')).toBeInTheDocument();

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Group board by' })).getByRole(
        'button',
        { name: 'Milestone' },
      ),
    );
    expect(localStorage.getItem('hangar.ui.boardGroupBy')).toBe('milestone');

    // Open editable T-001 and select Raw Markdown mode
    fireEvent.click(screen.getByText('First Backlog Task'));
    const dialog = screen.getByRole('dialog');
    await within(dialog).findByRole('textbox', {
      name: 'Markdown editor for T-001',
    });
    expect(
      within(dialog).getByRole('button', { name: /^Block$/i }),
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(
      within(dialog).getByRole('button', { name: /^Raw Markdown$/i }),
    );
    expect(localStorage.getItem('hangar.ui.editorViewMode')).toBe('raw');
    expect(
      within(dialog).queryByTestId('block-editor-content'),
    ).not.toBeInTheDocument();

    boardView.unmount();

    // Remount on project board: Milestone grouping & Raw Markdown mode are restored
    render(<App />);
    expect(await screen.findByText('First Backlog Task')).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Group board by' })).getByRole(
        'button',
        { name: 'Milestone' },
      ),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      document.querySelector('details[data-milestone-lane="M1: Core"]'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText('First Backlog Task'));
    const reopenedDialog = screen.getByRole('dialog');
    await within(reopenedDialog).findByLabelText('Markdown editor for T-001');
    expect(
      within(reopenedDialog).getByRole('button', { name: /^Raw Markdown$/i }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      within(reopenedDialog).queryByTestId('block-editor-content'),
    ).not.toBeInTheDocument();

    // Read-only soft-locked task stays in preview despite stored 'raw' preference
    fireEvent.click(
      within(reopenedDialog).getByRole('button', { name: 'Close dialog' }),
    );
    fireEvent.click(screen.getByText('Agent Working Task'));
    expect(
      await screen.findByLabelText('Markdown preview'),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Markdown editor for T-002'),
    ).not.toBeInTheDocument();

    cleanup();

    // 3. Restricted localStorage (SecurityError) degrades gracefully
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    window.history.replaceState(null, '', '/');
    render(<App />);
    const cardsBtn = await screen.findByRole('button', { name: 'Cards' });
    expect(cardsBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Table' }));
    expect(
      screen.getByRole('region', { name: 'Registered projects table' }),
    ).toBeInTheDocument();
  });

  it('supports interactive preview checklists in slide-over inspector with clean auto-save, dirty draft mode, 409 conflict reload, and read-only disabling', async () => {
    const t001Raw =
      '---\n' +
      '# Keep YAML comment\n' +
      'id: T-001\n' +
      'title: First Backlog Task\n' +
      'status: not_started\n' +
      'priority: high\n' +
      'milestone: "M1: Core"\n' +
      'tags: [core]\n' +
      'created: 2026-12-08\n' +
      'updated: 2026-12-08\n' +
      '---\n' +
      '\n## Acceptance Criteria\n\n' +
      '```md\n- [ ] Fenced checkbox untouched\n```\n\n' +
      '- [ ] First criterion\n' +
      '- [ ] Second criterion\n';

    const t002Raw =
      '---\nid: T-002\ntitle: Agent Working Task\nstatus: in_progress\npriority: medium\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\n- [ ] Locked criterion\n';
    const t003Raw =
      '---\nid: T-003\ntitle: Ready To Archive\nstatus: done\npriority: low\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\n- [x] Done criterion\n';

    let t001Title = 'First Backlog Task';
    let t001Body =
      '\n## Acceptance Criteria\n\n```md\n- [ ] Fenced checkbox untouched\n```\n\n- [ ] First criterion\n- [ ] Second criterion\n';
    let t001Hash = 'hash-t001';
    let conflictNextPut = false;

    const docStore = new Map<string, { content: string; contentHash: string }>([
      ['tasks/T-001-first-task.md', { content: t001Raw, contentHash: t001Hash }],
      ['tasks/T-002-active-agent-task.md', { content: t002Raw, contentHash: 'hash-t002' }],
      ['tasks/T-003-completed-task.md', { content: t003Raw, contentHash: 'hash-t003' }],
    ]);
    const savedPuts: Array<{ relPath: string; content: string; expectedHash?: string }> = [];

    const buildProject = () =>
      makeSampleProjectIndex({
        tasks: [
          {
            ...makeSampleProjectIndex().tasks[0]!,
            contentHash: t001Hash,
            data: {
              ...makeSampleProjectIndex().tasks[0]!.data,
              title: t001Title,
            },
            body: t001Body,
          },
          {
            ...makeSampleProjectIndex().tasks[1]!,
            body: '\n- [ ] Locked criterion\n',
          },
          {
            ...makeSampleProjectIndex().tasks[2]!,
            body: '\n- [x] Done criterion\n',
          },
        ],
        archivedTasks: [
          {
            id: 'T-004',
            fileName: 'T-004-archived.md',
            relativePath: 'tasks/archive/T-004-archived.md',
            archived: true,
            editState: 'archived_readonly',
            contentHash: 'hash-t004',
            data: {
              id: 'T-004',
              title: 'Archived Task',
              status: 'done',
              priority: 'medium',
              created: '2026-12-01',
              updated: '2026-12-02',
              completed: '2026-12-02',
            },
            body: '\n- [x] Archived criterion\n',
          },
        ],
      });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: buildProject() });
      }
      if (url.startsWith('/api/projects/hangar/docs/')) {
        const relPath = decodeURIComponent(
          url.replace('/api/projects/hangar/docs/', ''),
        );
        if (!init?.method || init.method === 'GET') {
          const entry = docStore.get(relPath);
          return entry
            ? jsonResponse({ relativePath: relPath, ...entry })
            : jsonResponse({ error: 'Not found' }, 404);
        }
        if (init.method === 'PUT') {
          if (conflictNextPut) {
            conflictNextPut = false;
            return jsonResponse({ error: 'Conflict' }, 409);
          }
          const body = JSON.parse(String(init.body)) as {
            content: string;
            expectedHash?: string;
          };
          savedPuts.push({
            relPath,
            content: body.content,
            expectedHash: body.expectedHash,
          });
          t001Hash = `hash-t001-v${savedPuts.length + 1}`;
          const titleMatch = /^title:\s*(.+)$/m.exec(body.content);
          if (titleMatch?.[1]) {
            t001Title = titleMatch[1].trim();
          }
          t001Body = body.content.split('---\n').slice(2).join('---\n');
          docStore.set(relPath, { content: body.content, contentHash: t001Hash });
          return jsonResponse({
            relativePath: relPath,
            contentHash: t001Hash,
            created: false,
          });
        }
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    window.history.replaceState(null, '', '/projects/hangar');
    render(<App />);

    // 1. Unlocked task opens in slide-over drawer with live Block editor (metadata inputs hidden until Expand)
    fireEvent.click(await screen.findByText('First Backlog Task'));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('data-variant', 'drawer');
    expect(
      within(dialog).queryByLabelText('Edit task title'),
    ).not.toBeInTheDocument();
    expect(
      await within(dialog).findByRole('textbox', {
        name: 'Markdown editor for T-001',
      }),
    ).toBeInTheDocument();

    const firstBox = (await within(dialog).findByRole('checkbox', {
      name: 'First criterion',
    })) as HTMLInputElement;
    await waitFor(() => {
      expect(firstBox).toBeEnabled();
    });

    // Clean toggle auto-saves via PUT with expectedHash without altering frontmatter or code fence
    fireEvent.click(firstBox);
    await waitFor(() => {
      expect(savedPuts).toHaveLength(1);
    });
    expect(savedPuts[0]!.expectedHash).toBe('hash-t001');
    expect(savedPuts[0]!.content).toContain('# Keep YAML comment');
    expect(savedPuts[0]!.content).toContain('```md\n- [ ] Fenced checkbox untouched\n```');
    expect(savedPuts[0]!.content).toContain('- [x] First criterion');
    expect(savedPuts[0]!.content).toContain('- [ ] Second criterion');

    // 2. Expand to modal editor, make draft dirty, collapse back to drawer, and toggle second checkbox as draft-only
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Expand to full-width editor',
      }),
    );
    expect(dialog).toHaveAttribute('data-variant', 'modal');
    expect(dialog).toHaveAttribute('data-size', 'editor');
    const titleInput = within(dialog).getByLabelText('Edit task title');
    fireEvent.change(titleInput, { target: { value: 'Updated Backlog Title' } });

    fireEvent.click(
      within(dialog).getByRole('button', {
        name: 'Collapse to slide-over inspector',
      }),
    );
    expect(dialog).toHaveAttribute('data-variant', 'drawer');
    expect(
      within(dialog).queryByLabelText('Edit task title'),
    ).not.toBeInTheDocument();

    const secondBox = within(dialog).getByRole('checkbox', {
      name: 'Second criterion',
    }) as HTMLInputElement;
    fireEvent.click(secondBox);
    expect(secondBox.checked).toBe(true);
    expect(savedPuts).toHaveLength(1);

    // Explicit Save persists both edited title and draft checkbox toggle
    fireEvent.click(within(dialog).getByRole('button', { name: /^Save$/i }));
    await waitFor(() => {
      expect(savedPuts).toHaveLength(2);
    });
    expect(savedPuts[1]!.content).toContain('title: Updated Backlog Title');
    expect(savedPuts[1]!.content).toContain('- [x] Second criterion');

    await waitFor(() => {
      expect(
        within(dialog).getByRole('checkbox', { name: 'First criterion' }),
      ).toBeEnabled();
    });

    // 3. 409 Conflict during clean checkbox auto-save surfaces reload banner
    conflictNextPut = true;
    fireEvent.click(
      within(dialog).getByRole('checkbox', { name: 'First criterion' }),
    );
    expect(
      await within(dialog).findByText(/Conflict saving T-001/i),
    ).toBeInTheDocument();

    // Reload Latest from Disk clears conflict and restores disk state
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Reload Latest from Disk/i }),
    );
    await waitFor(() => {
      expect(
        within(dialog).queryByText(/Conflict saving T-001/i),
      ).not.toBeInTheDocument();
    });
    expect(
      (
        within(dialog).getByRole('checkbox', {
          name: 'First criterion',
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);

    // 4. Soft-locked (in_progress), done, and archived tasks keep preview checkboxes disabled
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
    fireEvent.click(screen.getByText('Agent Working Task'));
    const lockedBox = await screen.findByRole('checkbox', {
      name: 'Locked criterion',
    });
    expect(lockedBox).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    fireEvent.click(screen.getByText('Ready To Archive'));
    const doneBox = await screen.findByRole('checkbox', {
      name: 'Done criterion',
    });
    expect(doneBox).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    fireEvent.click(screen.getByRole('tab', { name: /Archive/i }));
    const archivedBox = await screen.findByRole('checkbox', {
      name: 'Archived criterion',
    });
    expect(archivedBox).toBeDisabled();
  });

  it('navigates clickable depends_on pills on TaskCard and in TaskDetailDrawer across active and archived tasks with dirty guard', async () => {
    const t001Raw =
      '---\nid: T-001\ntitle: First Backlog Task\nstatus: not_started\npriority: high\ndepends_on: [T-002, T-004]\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\nTask 1 body.\n';
    const t002Raw =
      '---\nid: T-002\ntitle: Agent Working Task\nstatus: in_progress\npriority: medium\ncreated: 2026-12-08\nupdated: 2026-12-08\n---\n\nTask 2 body.\n';

    const projectState = makeSampleProjectIndex({
      tasks: [
        {
          ...makeSampleProjectIndex().tasks[0]!,
          data: {
            ...makeSampleProjectIndex().tasks[0]!.data,
            depends_on: ['T-002', 'T-004'],
          },
        },
        makeSampleProjectIndex().tasks[1]!,
      ],
      archivedTasks: [
        {
          id: 'T-004',
          fileName: 'T-004-archived-dep.md',
          relativePath: 'tasks/archive/T-004-archived-dep.md',
          archived: true,
          editState: 'archived_readonly',
          contentHash: 'hash-t004',
          data: {
            id: 'T-004',
            title: 'Archived Dependency Task',
            status: 'done',
            priority: 'medium',
            created: '2026-12-01',
            updated: '2026-12-02',
            completed: '2026-12-02',
          },
          body: '\n## Goal\n\nArchived dependency details.\n',
        },
      ],
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/projects') {
        return jsonResponse({ projects: [makeSampleSummary()] });
      }
      if (url === '/api/projects/hangar') {
        return jsonResponse({ project: projectState });
      }
      if (url === '/api/projects/hangar/docs/tasks%2FT-001-first-task.md') {
        return jsonResponse({
          relativePath: 'tasks/T-001-first-task.md',
          content: t001Raw,
          contentHash: 'hash-t001',
        });
      }
      if (url === '/api/projects/hangar/docs/tasks%2FT-002-active-agent-task.md') {
        return jsonResponse({
          relativePath: 'tasks/T-002-active-agent-task.md',
          content: t002Raw,
          contentHash: 'hash-t002',
        });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    window.history.replaceState(null, '', '/projects/hangar');
    render(<App />);

    // 1. Click T-002 dependency pill on T-001 TaskCard -> opens T-002 directly
    const t001Card = (await screen.findByText('First Backlog Task')).closest(
      'article',
    )!;
    fireEvent.click(
      within(t001Card).getByRole('button', { name: 'Open dependency T-002' }),
    );
    const activeDialog = await screen.findByRole('dialog');
    expect(
      within(activeDialog).getByRole('heading', {
        name: /T-002 · Agent Working Task/,
      }),
    ).toBeInTheDocument();

    // 2. Open T-001, dirty it, and click dependency pill inside TaskDetailDrawer -> prompts Discard/Keep guard
    fireEvent.click(
      within(activeDialog).getByRole('button', { name: 'Close dialog' }),
    );
    fireEvent.click(screen.getByText('First Backlog Task'));
    const t001Dialog = screen.getByRole('dialog');
    fireEvent.click(
      await within(t001Dialog).findByRole('button', {
        name: 'Expand to full-width editor',
      }),
    );
    fireEvent.change(within(t001Dialog).getByLabelText('Edit task title'), {
      target: { value: 'Dirty Title' },
    });

    fireEvent.click(
      within(t001Dialog).getByRole('button', { name: 'Open dependency T-002' }),
    );
    expect(
      within(t001Dialog).getByText(
        /Unsaved changes will be lost if you switch to T-002\./i,
      ),
    ).toBeInTheDocument();

    // Keep Editing preserves T-001 draft
    fireEvent.click(
      within(t001Dialog).getByRole('button', { name: 'Keep Editing' }),
    );
    expect(
      (
        within(t001Dialog).getByLabelText(
          'Edit task title',
        ) as HTMLInputElement
      ).value,
    ).toBe('Dirty Title');

    // Discard Changes switches directly to T-002 in the inspector
    fireEvent.click(
      within(t001Dialog).getByRole('button', { name: 'Open dependency T-002' }),
    );
    fireEvent.click(
      within(t001Dialog).getByRole('button', { name: 'Discard Changes' }),
    );
    expect(
      await within(screen.getByRole('dialog')).findByRole('heading', {
        name: /T-002 · Agent Working Task/,
      }),
    ).toBeInTheDocument();

    // 3. Re-open clean T-001 and click archived dependency pill T-004 -> closes drawer and jumps to Archive tab
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    fireEvent.click(screen.getByText('First Backlog Task'));
    const cleanDialog = screen.getByRole('dialog');
    fireEvent.click(
      within(cleanDialog).getByRole('button', {
        name: 'Open archived dependency T-004',
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Archived Dependency Task' }),
    ).toBeInTheDocument();
  });

  it('auto-saves clean checklist toggles when task starts with an empty (- [ ] ) placeholder item', async () => {
    let t001Raw = [
      '---',
      'id: T-001',
      'title: First Backlog Task',
      'status: not_started',
      'priority: high',
      'milestone: "M1: Core"',
      'tags: [core, cli]',
      'created: 2026-12-08',
      'updated: 2026-12-08',
      '---',
      '',
      '## Acceptance Criteria',
      '',
      '- [ ] ',
      '- [ ] Second criterion',
      '',
    ].join('\n');

    let currentHash = 'hash-t001-v1';
    const savedPuts: Array<{ content: string; expectedHash?: string }> = [];

    const buildProject = () =>
      makeSampleProjectIndex({
        tasks: [
          {
            ...makeSampleProjectIndex().tasks[0]!,
            contentHash: currentHash,
            body: splitBody(t001Raw),
          },
          makeSampleProjectIndex().tasks[1]!,
          makeSampleProjectIndex().tasks[2]!,
        ],
      });

    function splitBody(raw: string): string {
      return raw.split('---\n').slice(2).join('---\n');
    }

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        if (url === '/api/projects') {
          return jsonResponse({ projects: [makeSampleSummary()] });
        }
        if (url === '/api/projects/hangar') {
          return jsonResponse({ project: buildProject() });
        }
        if (url === '/api/projects/hangar/docs/tasks/T-001-first-task.md') {
          if (method === 'GET') {
            return jsonResponse({
              relativePath: 'tasks/T-001-first-task.md',
              content: t001Raw,
              contentHash: currentHash,
            });
          }
          if (method === 'PUT') {
            const payload = JSON.parse(String(init?.body ?? '{}')) as {
              content: string;
              expectedHash?: string;
            };
            savedPuts.push({
              content: payload.content,
              expectedHash: payload.expectedHash,
            });
            t001Raw = payload.content;
            currentHash = `hash-t001-v${savedPuts.length + 1}`;
            return jsonResponse({
              relativePath: 'tasks/T-001-first-task.md',
              contentHash: currentHash,
              created: false,
            });
          }
        }
        return jsonResponse({ error: 'Not found' }, 404);
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    window.history.replaceState(null, '', '/projects/hangar');
    render(<App />);

    fireEvent.click(await screen.findByText('First Backlog Task'));
    const dialog = screen.getByRole('dialog');

    const emptyBox = (await within(dialog).findByRole('checkbox', {
      name: 'Checklist item',
    })) as HTMLInputElement;
    const namedBox = within(dialog).getByRole('checkbox', {
      name: 'Second criterion',
    }) as HTMLInputElement;

    await waitFor(() => {
      expect(emptyBox).toBeEnabled();
      expect(namedBox).toBeEnabled();
    });

    fireEvent.click(emptyBox);
    await waitFor(() => {
      expect(savedPuts).toHaveLength(1);
    });
    expect(savedPuts[0]!.content).toContain('- [x] \n- [ ] Second criterion');

    await waitFor(() => {
      expect(
        within(dialog).getByRole('checkbox', { name: 'Second criterion' }),
      ).toBeEnabled();
    });

    fireEvent.click(
      within(dialog).getByRole('checkbox', { name: 'Second criterion' }),
    );
    await waitFor(() => {
      expect(savedPuts).toHaveLength(2);
    });
    expect(savedPuts[1]!.content).toContain('- [x] \n- [x] Second criterion');
  });
});
