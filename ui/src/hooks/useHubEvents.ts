import { useEffect, useRef, useState } from 'react';
import type { GitStatus } from '../types/hub';

export type SseConnectionState = 'connecting' | 'live' | 'reconnecting';

export interface HubEventCallbacks {
  onConnected?: () => void;
  onProjectsChanged?: (payload: { projectIds: string[] }) => void;
  onProjectUpdated?: (payload: {
    projectId: string;
    kind: string;
    relativePath: string;
    removed: boolean;
  }) => void;
  onGitUpdated?: (payload: { projectId: string; git: GitStatus }) => void;
}

export function useHubEvents(callbacks: HubEventCallbacks): SseConnectionState {
  const [status, setStatus] = useState<SseConnectionState>('connecting');
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    if (typeof EventSource === 'undefined') {
      return;
    }

    const source = new EventSource('/api/events');

    const handleConnected = () => {
      setStatus('live');
      callbacksRef.current.onConnected?.();
    };

    const handleProjectsChanged = (event: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(event.data) as { projectIds: string[] };
        callbacksRef.current.onProjectsChanged?.(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const handleProjectUpdated = (event: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(event.data) as {
          projectId: string;
          kind: string;
          relativePath: string;
          removed: boolean;
        };
        callbacksRef.current.onProjectUpdated?.(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const handleGitUpdated = (event: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(event.data) as {
          projectId: string;
          git: GitStatus;
        };
        callbacksRef.current.onGitUpdated?.(parsed);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const handleError = () => {
      setStatus('reconnecting');
    };

    source.addEventListener('connected', handleConnected);
    source.addEventListener('projects:changed', handleProjectsChanged);
    source.addEventListener('project:updated', handleProjectUpdated);
    source.addEventListener('git:updated', handleGitUpdated);
    source.addEventListener('heartbeat', () => setStatus('live'));
    source.onerror = handleError;

    return () => {
      source.close();
    };
  }, []);

  return status;
}
