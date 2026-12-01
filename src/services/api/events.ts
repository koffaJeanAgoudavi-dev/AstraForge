import { BackendEvent } from './types';
import { apiClient } from './client';
import { ProjectsApi } from './projects';

export interface EventSubscriptionOptions {
  projectId: string;
  onEvent: (event: BackendEvent) => void;
  onError?: (err: any) => void;
  onComplete?: () => void;
}

/**
 * EventsService: Realtime build events subscriber
 *
 * Uses WebSocket streaming with deduplication and automatic HTTP polling fallback
 * (/events?after_id=) so no event is missed or processed twice.
 */
export class EventsService {
  static subscribe({
    projectId,
    onEvent,
    onError,
    onComplete,
  }: EventSubscriptionOptions): () => void {
    let isCancelled = false;
    let isCompleted = false;
    let isPolling = false;
    let socket: WebSocket | null = null;
    let pollingTimer: ReturnType<typeof setTimeout> | null = null;
    let lastEventId = 0;
    const seenIds = new Set<number>();

    const handleIncomingEvent = (ev: BackendEvent) => {
      if (isCancelled || isCompleted) return;
      if (ev.id) {
        const numericId = Number(ev.id);
        if (seenIds.has(numericId)) return;
        seenIds.add(numericId);
        lastEventId = Math.max(lastEventId, numericId);
      }

      onEvent(ev);

      const isTerminal =
        ev.status === 'failed' ||
        ev.status === 'cancelled' ||
        (ev.status === 'completed' &&
          (ev.stage === 'ready' || ev.stage === 'reviewer'));

      if (isTerminal) {
        isCompleted = true;
        onComplete?.();
      }
    };

    const baseUrl = apiClient.getBaseUrl();
    let wsUrl = '';

    if (baseUrl.startsWith('http://')) {
      wsUrl = baseUrl.replace('http://', 'ws://');
    } else if (baseUrl.startsWith('https://')) {
      wsUrl = baseUrl.replace('https://', 'wss://');
    } else {
      const loc = window.location;
      const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${proto}//${loc.host}${baseUrl}`;
    }

    const wsFullUrl = `${wsUrl}/projects/${encodeURIComponent(projectId)}/events`;

    const startPolling = () => {
      if (isCancelled || isCompleted || isPolling) return;
      isPolling = true;

      const poll = async () => {
        if (isCancelled || isCompleted) return;
        try {
          const res = await ProjectsApi.getEvents(projectId, lastEventId);
          for (const ev of res.events) {
            handleIncomingEvent(ev);
            if (isCompleted) return;
          }
        } catch (e) {
          onError?.(e);
        }
        if (!isCancelled && !isCompleted) {
          pollingTimer = setTimeout(poll, 1000);
        }
      };

      poll();
    };

    try {
      socket = new WebSocket(wsFullUrl);

      socket.onmessage = (event) => {
        if (isCancelled || isCompleted) return;
        try {
          const data = JSON.parse(event.data) as BackendEvent;
          handleIncomingEvent(data);
        } catch {
          // ignore malformed frame
        }
      };

      socket.onerror = () => {
        if (!isCancelled && !isCompleted) {
          startPolling();
        }
      };

      socket.onclose = (event) => {
        if (!isCancelled && !isCompleted && event.code !== 1000) {
          startPolling();
        }
      };
    } catch {
      startPolling();
    }

    return () => {
      isCancelled = true;
      if (socket) {
        try {
          socket.close(1000);
        } catch {
          // ignore
        }
      }
      if (pollingTimer) {
        clearTimeout(pollingTimer);
      }
    };
  }
}
