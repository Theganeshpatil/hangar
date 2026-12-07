export type HubEventName =
  | 'connected'
  | 'projects:changed'
  | 'project:updated'
  | 'git:updated'
  | 'heartbeat';

export interface HubEventPayload {
  id: string;
  event: HubEventName;
  data: Record<string, unknown>;
  timestamp: string;
}

export type HubEventListener = (message: HubEventPayload) => void;

/**
 * In-process pub/sub event bus powering `/api/events` SSE connections,
 * with clean shutdown notification so open SSE streams never hang `server.close()`.
 */
export class EventBus {
  private readonly listeners = new Set<HubEventListener>();
  private readonly closeHooks = new Set<() => void>();
  private sequence = 0;

  subscribe(listener: HubEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onClose(hook: () => void): () => void {
    this.closeHooks.add(hook);
    return () => {
      this.closeHooks.delete(hook);
    };
  }

  broadcast(event: HubEventName, data: Record<string, unknown>): HubEventPayload {
    this.sequence += 1;
    const payload: HubEventPayload = {
      id: String(this.sequence),
      event,
      data,
      timestamp: new Date().toISOString(),
    };

    for (const listener of [...this.listeners]) {
      try {
        listener(payload);
      } catch {
        this.listeners.delete(listener);
      }
    }

    return payload;
  }

  close(): void {
    for (const hook of [...this.closeHooks]) {
      try {
        hook();
      } catch {
        // Ignore individual stream teardown errors.
      }
    }
    this.closeHooks.clear();
    this.listeners.clear();
  }
}
