import { useCallback, useEffect, useRef, useState } from 'react';
import { hubApi } from './api/client';
import { AppHeader } from './components/AppHeader';
import { GlobalSearchPalette } from './components/GlobalSearchPalette';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { ToastProvider, useToast } from './components/ToastStack';
import { useHubEvents } from './hooks/useHubEvents';
import {
  hasOpenModalDialog,
  isShortcutTargetEditable,
} from './utils/keyboard';
import type {
  ProjectIndex,
  ProjectSummary,
  SearchHit,
  WorkspaceFocusTarget,
  WorkspaceTab,
} from './types/hub';
import { FleetDashboard } from './views/FleetDashboard';
import { ProjectWorkspace } from './views/ProjectWorkspace';

interface RouteState {
  projectId: string | null;
  tab: WorkspaceTab;
  notFound: boolean;
}

const VALID_TABS = new Set<WorkspaceTab>([
  'board',
  'table',
  'overview',
  'docs',
  'archive',
  'progress',
]);

function parseLocation(): RouteState {
  if (typeof window === 'undefined') {
    return { projectId: null, tab: 'board', notFound: false };
  }
  const pathname = window.location.pathname || '/';
  if (pathname === '/' || pathname === '') {
    return { projectId: null, tab: 'board', notFound: false };
  }
  const match = /^\/projects\/([^/]+)\/?$/.exec(pathname);
  if (!match?.[1]) {
    return { projectId: null, tab: 'board', notFound: true };
  }
  const projectId = decodeURIComponent(match[1]);
  const rawTab = new URLSearchParams(window.location.search).get('tab');
  const tab: WorkspaceTab =
    rawTab && VALID_TABS.has(rawTab as WorkspaceTab)
      ? (rawTab as WorkspaceTab)
      : 'board';
  return { projectId, tab, notFound: false };
}

function buildUrl(projectId: string | null, tab: WorkspaceTab): string {
  if (!projectId) {
    return '/';
  }
  const encodedId = encodeURIComponent(projectId);
  return tab === 'board'
    ? `/projects/${encodedId}`
    : `/projects/${encodedId}?tab=${tab}`;
}

function AppContent() {
  const toast = useToast();
  const [route, setRoute] = useState<RouteState>(() => parseLocation());
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [fleetLoading, setFleetLoading] = useState(true);
  const [fleetError, setFleetError] = useState<string | null>(null);

  const [activeProject, setActiveProject] = useState<ProjectIndex | null>(null);
  const [projectLoading, setProjectLoading] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [docsRefreshKey, setDocsRefreshKey] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutsOpenRef = useRef(shortcutsOpen);
  shortcutsOpenRef.current = shortcutsOpen;
  const [focusTarget, setFocusTarget] = useState<WorkspaceFocusTarget | null>(
    null,
  );
  const focusTokenRef = useRef(0);

  const routeRef = useRef(route);
  routeRef.current = route;

  const refreshTimerRef = useRef<number | null>(null);

  const loadFleet = useCallback(async () => {
    try {
      const list = await hubApi.listProjects();
      setProjects(list);
      setFleetError(null);
    } catch (err) {
      setFleetError(
        err instanceof Error ? err.message : 'Failed to load projects.',
      );
    } finally {
      setFleetLoading(false);
    }
  }, []);

  const loadActiveProject = useCallback(async (projectId: string) => {
    setProjectLoading(true);
    try {
      const detail = await hubApi.getProject(projectId);
      if (routeRef.current.projectId === projectId) {
        setActiveProject(detail);
        setProjectError(null);
      }
    } catch (err) {
      if (routeRef.current.projectId === projectId) {
        setProjectError(
          err instanceof Error ? err.message : 'Failed to load project.',
        );
      }
    } finally {
      if (routeRef.current.projectId === projectId) {
        setProjectLoading(false);
      }
    }
  }, []);

  const scheduleRefresh = useCallback(
    (projectId?: string) => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        void loadFleet();
        const currentId = routeRef.current.projectId;
        if (currentId && (!projectId || projectId === currentId)) {
          void loadActiveProject(currentId);
        }
      }, 60);
    },
    [loadFleet, loadActiveProject],
  );

  useEffect(() => {
    void loadFleet();
  }, [loadFleet]);

  useEffect(() => {
    if (!route.projectId) {
      setActiveProject(null);
      setProjectError(null);
      return;
    }
    void loadActiveProject(route.projectId);
  }, [route.projectId, loadActiveProject]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseLocation());
    };
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShortcutsOpen(false);
        setSearchOpen((prev) => !prev);
        return;
      }

      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.key !== '?'
      ) {
        return;
      }

      if (isShortcutTargetEditable(e)) {
        return;
      }

      if (shortcutsOpenRef.current) {
        e.preventDefault();
        setShortcutsOpen(false);
        return;
      }

      if (hasOpenModalDialog()) {
        return;
      }

      e.preventDefault();
      setShortcutsOpen(true);
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onGlobalKeyDown);
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const sseState = useHubEvents({
    onConnected: () => {
      scheduleRefresh();
    },
    onProjectsChanged: () => {
      scheduleRefresh();
    },
    onProjectUpdated: (payload) => {
      if (
        payload.kind === 'general_doc' ||
        payload.kind === 'decision' ||
        payload.kind === 'project'
      ) {
        setDocsRefreshKey((k) => k + 1);
      }
      scheduleRefresh(payload.projectId);
    },
    onGitUpdated: ({ projectId, git }) => {
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, git } : p)),
      );
      setActiveProject((prev) =>
        prev && prev.entry.id === projectId ? { ...prev, git } : prev,
      );
    },
  });

  const navigate = (projectId: string | null, tab: WorkspaceTab = 'board') => {
    const nextUrl = buildUrl(projectId, tab);
    if (
      window.location.pathname + window.location.search !==
      nextUrl
    ) {
      window.history.pushState(null, '', nextUrl);
    }
    setRoute({ projectId, tab, notFound: false });
  };

  const handleSelectSearchHit = (hit: SearchHit) => {
    setSearchOpen(false);
    focusTokenRef.current += 1;
    const token = focusTokenRef.current;

    if (hit.type === 'task') {
      const nextTab =
        routeRef.current.projectId === hit.projectId &&
        routeRef.current.tab === 'table'
          ? 'table'
          : 'board';
      setFocusTarget(
        hit.id
          ? { projectId: hit.projectId, kind: 'task', taskId: hit.id, token }
          : null,
      );
      navigate(hit.projectId, nextTab);
      return;
    }

    if (hit.type === 'archived_task') {
      setFocusTarget(
        hit.id
          ? {
              projectId: hit.projectId,
              kind: 'archived_task',
              taskId: hit.id,
              token,
            }
          : null,
      );
      navigate(hit.projectId, 'archive');
      return;
    }

    if (hit.type === 'decision' || hit.type === 'doc') {
      setFocusTarget({
        projectId: hit.projectId,
        kind: 'doc',
        docPath: hit.relativePath,
        token,
      });
      navigate(hit.projectId, 'docs');
      return;
    }

    if (hit.type === 'progress') {
      setFocusTarget({
        projectId: hit.projectId,
        kind: 'progress',
        progressIndex: hit.progressIndex,
        token,
      });
      navigate(hit.projectId, 'progress');
      return;
    }

    setFocusTarget(null);
    navigate(hit.projectId, 'overview');
  };

  const handleRefreshGit = async (projectId: string) => {
    const projectName =
      (activeProject?.entry.id === projectId
        ? activeProject.projectDoc?.data.name ?? activeProject.entry.name
        : undefined) ??
      projects.find((p) => p.id === projectId)?.name ??
      projectId;

    try {
      const git = await hubApi.refreshGit(projectId);
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, git } : p)),
      );
      setActiveProject((prev) =>
        prev && prev.entry.id === projectId ? { ...prev, git } : prev,
      );
      const detail = git.isGitRepo
        ? `${git.branch ?? 'HEAD'} · ${git.dirty ? `${git.changedCount} changed` : 'clean'}`
        : 'No Git repository';
      toast.success(`Refreshed Git for ${projectName}`, detail);
    } catch (err) {
      toast.error(
        `Git refresh failed for ${projectName}`,
        err instanceof Error ? err.message : 'Unable to refresh Git status.',
      );
    }
  };

  const activeHeaderName = route.projectId
    ? (activeProject?.projectDoc?.data.name ??
      activeProject?.entry.name ??
      projects.find((p) => p.id === route.projectId)?.name ??
      route.projectId)
    : undefined;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AppHeader
        projectName={activeHeaderName}
        sseState={sseState}
        onNavigateHome={() => navigate(null)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      {route.notFound ? (
        <main className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6">
          <div className="mx-auto max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
            <p className="font-mono text-xs font-semibold text-[var(--text-muted)]">
              404
            </p>
            <h1 className="mt-1 text-lg font-bold text-[var(--text-primary)]">
              Page not found
            </h1>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
              No Hangar view exists at{' '}
              <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono">
                {typeof window !== 'undefined' ? window.location.pathname : ''}
              </code>
              .
            </p>
            <button
              type="button"
              onClick={() => navigate(null)}
              className="mt-4 inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              Back to Fleet Dashboard
            </button>
          </div>
        </main>
      ) : route.projectId === null ? (
        <FleetDashboard
          projects={projects}
          loading={fleetLoading}
          error={fleetError}
          onOpenProject={(id) => navigate(id, 'board')}
          onRefreshGit={handleRefreshGit}
          onProjectRegistered={(project) => {
            setProjects((prev) => {
              const filtered = prev.filter((p) => p.id !== project.id);
              return [...filtered, project];
            });
            toast.success(`Registered ${project.name}`, `Mode: ${project.mode}`);
            void loadFleet();
          }}
        />
      ) : (
        <ProjectWorkspace
          project={activeProject}
          loading={projectLoading}
          error={projectError}
          activeTab={route.tab}
          docsRefreshKey={docsRefreshKey}
          focusTarget={focusTarget}
          onChangeTab={(tab) => navigate(route.projectId, tab)}
          onBackToFleet={() => navigate(null)}
          onReloadProject={() => loadActiveProject(route.projectId!)}
          onRefreshGit={() => handleRefreshGit(route.projectId!)}
          onUpdateProjectLocal={(updater) =>
            setActiveProject((prev) => (prev ? updater(prev) : prev))
          }
        />
      )}

      <GlobalSearchPalette
        open={searchOpen}
        currentProjectId={route.projectId}
        currentProjectName={activeHeaderName}
        onClose={() => setSearchOpen(false)}
        onSelectHit={handleSelectSearchHit}
      />

      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}

export default App;
