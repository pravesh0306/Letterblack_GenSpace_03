// src/core/eventBus.ts
// Production-grade event bus with typing, memory management, and error handling

// ─── Type Definitions ───
export type SyncCallback<T = any> = (data: T) => void;
export type AsyncCallback<T = any> = (data: T) => Promise<void>;
export type EventCallback<T = any> = SyncCallback<T> | AsyncCallback<T>;

export interface ListenerEntry<T = any> {
  callback: EventCallback<T>;
  priority: number;
  domain?: string;
  once?: boolean;
}

export interface ErrorEvent {
  type: 'validation' | 'userAction' | 'system' | 'recoverable' | 'critical' | 'accessibility';
  message: string;
  context?: any;
  timestamp?: number;
}

// ─── Typed Event Map ───
export interface EventTypeMap {
  // UI Events
  'userMessageToAgent': string;
  'agentLog': string;
  'uiActionTriggered': [string, any];
  'recentActionsUpdated': string[];
  'usageMetricCollected': { metricName: string; value: any };
  'openExportModal': void;
  'toggleSystemLogsModal': { isOpen: boolean };
  
  // Node/Project Events
  'agentResponse': any;
  'agentStateChanged': any;
  'providerSwitched': string;
  'providerError': { providerId: string; error: Error };
  'nodeAdded': { type: string };
  'nodeChanged': any;
  'confirmDeleteNodeWithAssets': { nodeId: string; message: string };
  'workspaceSettingsChanged': any;
  'workspaceSettingChange': string;
  'assetCreated': { nodeId: string; assetId?: string };
  
  // Timeline Events
  'collaborationSync': any;
  'userPresenceChanged': any;
  'timelineChanged': any;
  'timelineUpdated': string;
  'timelineUpdate': string;
  'assetAdded': any;
  'projectSaved': any;
  'addClip': { clipData: any; assetId?: string; type?: string; start?: number; duration?: number };
  
  // Export/Project Events
  'exportStarted': { projectId?: string };
  'exportFinished': { projectId?: string; success: boolean };
  'projectExport': string;
  
  // System Events
  'error': ErrorEvent;
  'appStateChange': any;
  'beforeUnload': void;
  
  // Render Events
  'renderRequested': { nodeId: string; priority?: 'high' | 'normal' | 'low' };
  'renderComplete': { nodeId: string; success: boolean };
  'renderProgress': { progress: number; current: number; total: number };
  // AI generation events
  'generationStarted': { model: string; prompt?: string; nodeId?: string };
  'generationFinished': any; // Payload is typically a GalleryAsset but avoid direct import to prevent circular deps
}

// ─── Event Listener Configuration ───
export interface EventListenerOptions {
  priority?: number; // Higher priority fires first (default: 0)
  domain?: string; // Optional domain for scoping (ai, ui, renderer, network)
}

/**
 * Production-Grade Event Bus
 * 
 * Features:
 * - Full TypeScript typing for all events
 * - Priority-based listener execution
 * - Memory leak prevention (unsubscribe returns)
 * - Async listener support
 * - Once-only listeners
 * - Error isolation (one listener error doesn't break others)
 * - Domain scoping for better organization
 * - Event replay buffer (optional)
 * - Batch event emission
 */
export class EventBus {
  private listeners: Map<string, ListenerEntry[]> = new Map();
  private replayBuffer: Map<string, any> = new Map();
  private isEmitting = false;
  private emitQueue: Array<() => void> = [];
  private enableReplayBuffer = false;

  /**
   * Subscribe to an event with optional priority and domain
   */
  on<K extends keyof EventTypeMap>(
    eventName: K,
    callback: EventCallback<EventTypeMap[K]>,
    options: EventListenerOptions = {}
  ): () => void {
    const { priority = 0, domain } = options;

    if (!this.listeners.has(eventName as string)) {
      this.listeners.set(eventName as string, []);
    }

    const entry: ListenerEntry = {
      callback: callback as EventCallback,
      priority,
      domain,
    };

    const listeners = this.listeners.get(eventName as string)!;
    listeners.push(entry);

    // Sort by priority (higher first)
    listeners.sort((a, b) => b.priority - a.priority);

    // Return unsubscribe function
    return () => this.off(eventName, callback);
  }

  /**
   * Subscribe to event once, then automatically unsubscribe
   */
  once<K extends keyof EventTypeMap>(
    eventName: K,
    callback: EventCallback<EventTypeMap[K]>,
    options: EventListenerOptions = {}
  ): () => void {
    const wrappedCallback: EventCallback<EventTypeMap[K]> = (data) => {
      const result = callback(data);
      if (result instanceof Promise) {
        return result.finally(() => this.off(eventName, wrappedCallback));
      } else {
        this.off(eventName, wrappedCallback);
      }
      return result;
    };

    return this.on(eventName, wrappedCallback, options);
  }

  /**
   * Unsubscribe from an event
   */
  off<K extends keyof EventTypeMap>(
    eventName: K,
    callback: EventCallback<EventTypeMap[K]>
  ): void {
    const listeners = this.listeners.get(eventName as string);
    if (!listeners) return;

    const index = listeners.findIndex((entry) => entry.callback === callback);
    if (index !== -1) {
      listeners.splice(index, 1);
    }

    // Clean up empty arrays
    if (listeners.length === 0) {
      this.listeners.delete(eventName as string);
    }
  }

  /**
   * Emit event synchronously (default)
   */
  emit<K extends keyof EventTypeMap>(eventName: K, data: EventTypeMap[K]): void {
    // Queue events during emission to prevent infinite loops
    if (this.isEmitting) {
      this.emitQueue.push(() => this.emit(eventName, data));
      return;
    }

    this.isEmitting = true;

    try {
      // Store in replay buffer if enabled
      if (this.enableReplayBuffer) {
        this.replayBuffer.set(eventName as string, data);
      }

      const listeners = this.listeners.get(eventName as string);
      if (!listeners || listeners.length === 0) {
        return;
      }

      // Execute listeners in priority order
      for (const entry of listeners) {
        try {
          entry.callback(data);
        } catch (error) {
          console.error(`[EventBus] Error in listener for "${eventName}":`, error);
          // Emit error event but don't break execution
          this.emitError({
            type: 'system',
            message: `Event listener error for ${eventName}`,
            context: { eventName, error },
            timestamp: Date.now(),
          });
        }
      }
    } finally {
      this.isEmitting = false;

      // Process queued events
      if (this.emitQueue.length > 0) {
        const queue = this.emitQueue.splice(0);
        queue.forEach((fn) => fn());
      }
    }
  }

  /**
   * Emit event asynchronously, waiting for all listeners
   */
  async emitAsync<K extends keyof EventTypeMap>(eventName: K, data: EventTypeMap[K]): Promise<void> {
    const listeners = this.listeners.get(eventName as string);
    if (!listeners || listeners.length === 0) {
      return;
    }

    // Execute all listeners in parallel, but catch errors
    const promises = listeners.map(async (entry) => {
      try {
        const result = entry.callback(data);
        if (result instanceof Promise) {
          await result;
        }
      } catch (error) {
        console.error(`[EventBus] Async error in listener for "${eventName}":`, error);
        this.emitError({
          type: 'system',
          message: `Async event listener error for ${eventName}`,
          context: { eventName, error },
          timestamp: Date.now(),
        });
      }
    });

    await Promise.all(promises);
  }

  /**
   * Emit batch of events
   */
  emitBatch<K extends keyof EventTypeMap>(
    events: Array<{ event: K; data: EventTypeMap[K] }>
  ): void {
    events.forEach(({ event, data }) => {
      this.emit(event, data);
    });
  }

  /**
   * Clear all listeners for an event (or all if no event specified)
   */
  clear(eventName?: string): void {
    if (eventName) {
      this.listeners.delete(eventName);
    } else {
      this.listeners.clear();
    }
  }

  /**
   * Get listener count for an event
   */
  listenerCount(eventName: string): number {
    return this.listeners.get(eventName)?.length ?? 0;
  }

  /**
   * Get all registered event names
   */
  eventNames(): string[] {
    return Array.from(this.listeners.keys());
  }

  /**
   * Enable/disable event replay buffer for late subscribers
   */
  setReplayBuffer(enabled: boolean): void {
    this.enableReplayBuffer = enabled;
    if (!enabled) {
      this.replayBuffer.clear();
    }
  }

  /**
   * Get replayed event if available
   */
  getReplayedEvent<K extends keyof EventTypeMap>(eventName: K): EventTypeMap[K] | undefined {
    return this.replayBuffer.get(eventName as string);
  }

  /**
   * Emit error through event system
   */
  private emitError(error: ErrorEvent): void {
    const listeners = this.listeners.get('error');
    if (listeners && listeners.length > 0) {
      listeners.forEach((entry) => {
        try {
          entry.callback(error);
        } catch (e) {
          console.error('[EventBus] Error in error handler:', e);
        }
      });
    }
  }

  /**
   * Get statistics about event bus
   */
  getStats(): { totalListeners: number; eventCount: number; events: string[] } {
    return {
      totalListeners: Array.from(this.listeners.values()).reduce((sum, arr) => sum + arr.length, 0),
      eventCount: this.listeners.size,
      events: this.eventNames(),
    };
  }
}

export const eventBus = new EventBus();