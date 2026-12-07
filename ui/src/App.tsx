import { useCallback, useEffect, useRef, useState } from 'react';
import { hubApi } from './api/client';
import { AppHeader } from './components/AppHeader';
import { useHubEvents } from './hooks/useHubEvents';
import type { ProjectIndex, ProjectSummary, WorkspaceTab } from './types/hub';
import { FleetDashboard } from './views/FleetDashboard';
import { ProjectWorkspace } from './views/ProjectWorkspace';

interface RouteState {
  projectId: string | null;
  tab: WorkspaceTab;
}

const VALID_TABS = new Set<WorkspaceTab>(['board', 'table', 'overview', 'docs']);

function parseLocation(): RouteState {
  if (typeof window === 'undefined') {
    return { projectId: null, tab: 'board' };
  }
  const match = /^\/projects\/([^/]+)\/?$/.exec(window.location.pathname);
  const projectId = match?.[1] ? decodeURIComponent(match[1]) : null;
  const rawTab = new URLSearchParams(window.location.search).get('tab');
  const tab: WorkspaceTab =
    rawTab && VALID_TABS.has(rawTab as WorkspaceTab)
      ? (rawTab as WorkspaceTab)
      : 'board';
  return { projectId, tab };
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

export function App() {
  const [route, setRoute] = useState<RouteState>(() => parseLocation());
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [fleetLoading, setFleetLoading] = useState(true);
  const [fleetError, setFleetError] = useState<string | null>(null);

  const [activeProject, setActiveProject] = useState<ProjectIndex | null>(null);
  const [projectLoading, setProjectLoading] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [docsRefreshKey, setDocsRefreshKey] = useState(0);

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
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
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
      if (payload.kind === 'general_doc') {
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
    setRoute({ projectId, tab });
  };

  const handleRefreshGit = async (projectId: string) => {
    const git = await hubApi.refreshGit(projectId);
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, git } : p)),
    );
    setActiveProject((prev) =>
      prev && prev.entry.id === projectId ? { ...prev, git } : prev,
    );
  };

  const activeHeaderName = route.projectId
    ? (activeProject?.projectDoc?.data.name ??
      activeProject?.entry.name ??
      projects.find((p) => p.id === route.projectId)?.name ??
      route.projectId)
    : undefined;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <AppHeader
        projectName={activeHeaderName}
        sseState={sseState}
        onNavigateHome={() => navigate(null)}
      />

      {route.projectId === null ? (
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
          onChangeTab={(tab) => navigate(route.projectId, tab)}
          onBackToFleet={() => navigate(null)}
          onReloadProject={() => loadActiveProject(route.projectId!)}
          onRefreshGit={() => handleRefreshGit(route.projectId!)}
          onUpdateProjectLocal={(updater) =>
            setActiveProject((prev) => (prev ? updater(prev) : prev))
          }
        />
      )}
    </div>
  );
}

export default App;
