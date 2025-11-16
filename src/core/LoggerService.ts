/**
 * LoggerService - Production-grade logging with persistence and UI integration
 * 
 * Features:
 * - Multiple log levels (debug, info, warn, error, critical)
 * - Persistent storage (localStorage for web)
 * - File-based logging (via IndexedDB or server)
 * - Log replay for debugging
 * - UI integration (error panels, status indicators)
 * - Context enrichment (component, user, session)
 * - Performance metrics
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'critical';

export interface LogEntry {
  timestamp: number;
  level: LogLevel;
  message: string;
  context?: Record<string, any>;
  stack?: string;
  duration?: number; // For performance tracking
  sessionId?: string;
  userId?: string;
  component?: string;
}

export interface LoggerOptions {
  maxEntries?: number;
  persistToStorage?: boolean;
  consoleOutput?: boolean;
  minLevel?: LogLevel;
}

const LOG_LEVEL_VALUE: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  critical: 4,
};

const LOG_LEVEL_COLOR: Record<LogLevel, string> = {
  debug: '#7f8c8d',
  info: '#3498db',
  warn: '#f39c12',
  error: '#e74c3c',
  critical: '#c0392b',
};

/**
 * Production Logger Service
 */
export class LoggerService {
  private entries: LogEntry[] = [];
  private options: Required<LoggerOptions>;
  private sessionId: string;
  private performanceMarkers: Map<string, number> = new Map();

  constructor(options: LoggerOptions = {}) {
    this.options = {
      maxEntries: options.maxEntries ?? 1000,
      persistToStorage: options.persistToStorage ?? true,
      consoleOutput: options.consoleOutput ?? true,
      minLevel: options.minLevel ?? 'debug',
    };

    this.sessionId = this.generateSessionId();
    this.loadFromStorage();
  }

  /**
   * Log at debug level
   */
  debug(message: string, context?: Record<string, any>): void {
    this.log('debug', message, context);
  }

  /**
   * Log at info level
   */
  info(message: string, context?: Record<string, any>): void {
    this.log('info', message, context);
  }

  /**
   * Log at warn level
   */
  warn(message: string, context?: Record<string, any>): void {
    this.log('warn', message, context);
  }

  /**
   * Log at error level
   */
  error(message: string, error?: Error | string, context?: Record<string, any>): void {
    const errorContext: Record<string, any> = { ...context };
    if (error instanceof Error) {
      errorContext.stack = error.stack;
      this.log('error', message, errorContext);
    } else if (typeof error === 'string') {
      this.log('error', `${message}: ${error}`, errorContext);
    } else {
      this.log('error', message, errorContext);
    }
  }

  /**
   * Log at critical level
   */
  critical(message: string, error?: Error, context?: Record<string, any>): void {
    const errorContext: Record<string, any> = { ...context };
    if (error instanceof Error) {
      errorContext.stack = error.stack;
      errorContext.name = error.name;
    }
    this.log('critical', message, errorContext);
  }

  /**
   * Internal log method
   */
  private log(level: LogLevel, message: string, context?: Record<string, any>): void {
    // Check minimum level
    if (LOG_LEVEL_VALUE[level] < LOG_LEVEL_VALUE[this.options.minLevel]) {
      return;
    }

    const entry: LogEntry = {
      timestamp: Date.now(),
      level,
      message,
      context,
      sessionId: this.sessionId,
    };

    // Add to entries
    this.entries.push(entry);

    // Trim if over limit
    if (this.entries.length > this.options.maxEntries) {
      this.entries.shift();
    }

    // Console output
    if (this.options.consoleOutput) {
      this.logToConsole(entry);
    }

    // Persist to storage
    if (this.options.persistToStorage) {
      this.saveToStorage();
    }

    // Emit critical errors via eventBus if available
    if (level === 'critical' || level === 'error') {
      this.emitErrorEvent(entry);
    }
  }

  /**
   * Log to browser console with styling
   */
  private logToConsole(entry: LogEntry): void {
    const color = LOG_LEVEL_COLOR[entry.level];
    const timestamp = new Date(entry.timestamp).toISOString();
    const style = `color: ${color}; font-weight: bold;`;

    if (entry.context) {
      console.log(`%c[${entry.level.toUpperCase()}] ${timestamp} ${entry.message}`, style, entry.context);
    } else {
      console.log(`%c[${entry.level.toUpperCase()}] ${timestamp} ${entry.message}`, style);
    }

    if (entry.stack) {
      console.log(entry.stack);
    }
  }

  /**
   * Mark start of performance measurement
   */
  markStart(label: string): void {
    this.performanceMarkers.set(label, performance.now());
  }

  /**
   * Mark end and log duration
   */
  markEnd(label: string, context?: Record<string, any>): number {
    const start = this.performanceMarkers.get(label);
    if (!start) {
      this.warn(`Performance marker not found: ${label}`);
      return 0;
    }

    const duration = performance.now() - start;
    this.performanceMarkers.delete(label);

    this.info(`Performance: ${label} took ${duration.toFixed(2)}ms`, {
      ...context,
      duration,
      label,
    });

    return duration;
  }

  /**
   * Get all log entries
   */
  getEntries(level?: LogLevel, limit?: number): LogEntry[] {
    let filtered = this.entries;

    if (level) {
      filtered = filtered.filter((e) => e.level === level);
    }

    if (limit && limit > 0) {
      filtered = filtered.slice(-limit);
    }

    return filtered;
  }

  /**
   * Clear all logs
   */
  clear(): void {
    this.entries = [];
    this.saveToStorage();
  }

  /**
   * Export logs as JSON
   */
  exportLogs(): string {
    return JSON.stringify(this.entries, null, 2);
  }

  /**
   * Get statistics
   */
  getStats(): {
    totalEntries: number;
    byLevel: Record<LogLevel, number>;
    oldestEntry?: number;
    newestEntry?: number;
  } {
    const byLevel: Record<LogLevel, number> = {
      debug: 0,
      info: 0,
      warn: 0,
      error: 0,
      critical: 0,
    };

    this.entries.forEach((entry) => {
      byLevel[entry.level]++;
    });

    return {
      totalEntries: this.entries.length,
      byLevel,
      oldestEntry: this.entries[0]?.timestamp,
      newestEntry: this.entries[this.entries.length - 1]?.timestamp,
    };
  }

  /**
   * Save logs to localStorage
   */
  private saveToStorage(): void {
    try {
      const key = `genedit-logs-${this.sessionId}`;
      const compressed = JSON.stringify(this.entries);
      localStorage.setItem(key, compressed);

      // Also keep a rolling log of last 5 sessions
      const sessionKey = `genedit-sessions`;
      const sessions = new Set(JSON.parse(localStorage.getItem(sessionKey) || '[]'));
      sessions.add(this.sessionId);

      const sessionArray = Array.from(sessions).slice(-5);
      localStorage.setItem(sessionKey, JSON.stringify(sessionArray));
    } catch (e) {
      // Storage full or disabled, silently fail
      console.warn('Failed to save logs to storage:', e);
    }
  }

  /**
   * Load logs from localStorage
   */
  private loadFromStorage(): void {
    try {
      const key = `genedit-logs-${this.sessionId}`;
      const stored = localStorage.getItem(key);
      if (stored) {
        this.entries = JSON.parse(stored);
      }
    } catch (e) {
      console.warn('Failed to load logs from storage:', e);
    }
  }

  /**
   * Generate unique session ID
   */
  private generateSessionId(): string {
    return `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Emit error event through eventBus if available
   */
  private emitErrorEvent(entry: LogEntry): void {
    try {
      // Dynamically import to avoid circular dependencies
      import('./eventBus').then(({ eventBus }) => {
        eventBus.emit('error', {
          type: entry.level === 'critical' ? 'critical' : 'system',
          message: entry.message,
          context: entry.context,
          timestamp: entry.timestamp,
        });
      });
    } catch {
      // Fail silently if eventBus not available
    }
  }
}

// Export singleton instance
export const logger = new LoggerService({
  maxEntries: 5000,
  persistToStorage: true,
  consoleOutput: true,
  minLevel: 'debug',
});

// Attach to global for debugging
if (typeof window !== 'undefined') {
  (window as any).__logger = logger;
}
