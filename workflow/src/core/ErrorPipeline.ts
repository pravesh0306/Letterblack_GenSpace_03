/**
 * ErrorPipeline - Centralized error handling and recovery
 * 
 * Handles:
 * - Error categorization
 * - Recovery strategies
 * - User notifications
 * - Error logging
 * - Fallback mechanisms
 */

import { eventBus, ErrorEvent } from './eventBus';
import { logger } from './LoggerService';

export type ErrorCategory = 'network' | 'validation' | 'provider' | 'rendering' | 'state' | 'unknown';
export type ErrorSeverity = 'recoverable' | 'warning' | 'critical';

export interface ErrorContext {
  category: ErrorCategory;
  severity: ErrorSeverity;
  source?: string;
  timestamp: number;
  userMessage?: string;
  recoveryAction?: () => Promise<void>;
  retryable?: boolean;
}

export interface ErrorHandlerConfig {
  maxRetries: number;
  retryDelay: number; // ms
  backoffMultiplier: number;
}

/**
 * Error recovery strategy
 */
interface RecoveryStrategy {
  name: string;
  canHandle: (error: Error, context: Partial<ErrorContext>) => boolean;
  recover: (error: Error, context: Partial<ErrorContext>) => Promise<void>;
}

/**
 * Production Error Pipeline
 */
export class ErrorPipeline {
  private recoveryStrategies: RecoveryStrategy[] = [];
  private retryAttempts: Map<string, number> = new Map();
  private config: ErrorHandlerConfig;

  constructor(config?: Partial<ErrorHandlerConfig>) {
    this.config = {
      maxRetries: 3,
      retryDelay: 1000,
      backoffMultiplier: 2,
      ...config,
    };

    this.registerDefaultStrategies();
    this.setupEventListeners();
  }

  /**
   * Register built-in recovery strategies
   */
  private registerDefaultStrategies(): void {
    // Network error recovery
    this.registerStrategy({
      name: 'Network Recovery',
      canHandle: (error) =>
        error.message.includes('fetch') ||
        error.message.includes('network') ||
        error.message.includes('timeout'),
      recover: async (error) => {
        logger.warn('Network error detected, attempting recovery', { message: error.message });
        // Emit network error for UI to handle
        eventBus.emit('error', {
          type: 'recoverable',
          message: 'Network connection lost. Retrying...',
          context: { category: 'network' },
          timestamp: Date.now(),
        });
      },
    });

    // Provider error recovery
    this.registerStrategy({
      name: 'Provider Recovery',
      canHandle: (error) =>
        error.message.includes('provider') ||
        error.message.includes('API') ||
        error.message.includes('rate limit'),
      recover: async (error) => {
        logger.warn('Provider error detected, falling back to mock', { message: error.message });
        // Emit provider error for fallback handling
        eventBus.emit('error', {
          type: 'recoverable',
          message: 'AI provider unavailable. Using fallback...',
          context: { category: 'provider' },
          timestamp: Date.now(),
        });
      },
    });

    // Validation error recovery
    this.registerStrategy({
      name: 'Validation Recovery',
      canHandle: (error) =>
        error.message.includes('validation') ||
        error.message.includes('invalid') ||
        error.message.includes('schema'),
      recover: async (error) => {
        logger.warn('Validation error, applying fixes', { message: error.message });
        // Emit validation error for UI to show hints
        eventBus.emit('error', {
          type: 'validation',
          message: 'Please check your input and try again.',
          context: { error: error.message },
          timestamp: Date.now(),
        });
      },
    });

    // Rendering error recovery
    this.registerStrategy({
      name: 'Rendering Recovery',
      canHandle: (error) =>
        error.message.includes('render') ||
        error.message.includes('canvas') ||
        error.message.includes('GPU'),
      recover: async (error) => {
        logger.warn('Rendering error, falling back to CPU', { message: error.message });
        eventBus.emit('error', {
          type: 'recoverable',
          message: 'Rendering error. Attempting CPU fallback...',
          context: { category: 'rendering' },
          timestamp: Date.now(),
        });
      },
    });

    // State error recovery
    this.registerStrategy({
      name: 'State Recovery',
      canHandle: (error) =>
        error.message.includes('state') ||
        error.message.includes('mutation') ||
        error.message.includes('immutable'),
      recover: async (error) => {
        logger.error('Critical state error, attempting restore', error, {});
        eventBus.emit('error', {
          type: 'critical',
          message: 'System state corrupted. Attempting recovery...',
          context: { category: 'state' },
          timestamp: Date.now(),
        });
        // In real app: restore from backup/localStorage
      },
    });
  }

  /**
   * Register custom recovery strategy
   */
  registerStrategy(strategy: RecoveryStrategy): void {
    this.recoveryStrategies.push(strategy);
    logger.info(`Registered error recovery strategy: ${strategy.name}`);
  }

  /**
   * Handle error with recovery
   */
  async handle(error: Error, context: Partial<ErrorContext> = {}): Promise<void> {
    const errorId = `${Date.now()}-${Math.random()}`;
    const fullContext: ErrorContext = {
      category: context.category || 'unknown',
      severity: context.severity || 'warning',
      timestamp: Date.now(),
      source: context.source || 'unknown',
      ...context,
    };

    // Log error
    logger.error(`Error: ${error.message}`, error, fullContext);

    // Find matching recovery strategy
    const strategy = this.recoveryStrategies.find((s) => s.canHandle(error, context));

    if (strategy) {
      try {
        logger.info(`Using recovery strategy: ${strategy.name}`);
        await strategy.recover(error, fullContext);
      } catch (recoveryError) {
        logger.error('Recovery strategy failed', recoveryError as Error, { strategy: strategy.name });
      }
    } else {
      // No strategy found, emit generic error
      this.emitGenericError(error, fullContext);
    }

    // Clear retry count on successful recovery attempt
    this.retryAttempts.delete(errorId);
  }

  /**
   * Retry with exponential backoff
   */
  async retryAsync<T>(
    fn: () => Promise<T>,
    context: Partial<ErrorContext> = {}
  ): Promise<T> {
    const operationId = `${Date.now()}-${Math.random()}`;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;

        if (attempt < this.config.maxRetries) {
          const delay = this.config.retryDelay * Math.pow(this.config.backoffMultiplier, attempt);
          logger.warn(`Retry attempt ${attempt + 1}/${this.config.maxRetries} in ${delay}ms`, {
            error: lastError.message,
          });

          await this.sleep(delay);
        }
      }
    }

    // All retries failed
    if (lastError) {
      await this.handle(lastError, {
        ...context,
        retryable: false,
      });
      throw lastError;
    }

    throw new Error('Unknown error in retry logic');
  }

  /**
   * Create error with context
   */
  createError(message: string, context?: Partial<ErrorContext>): Error {
    const error = new Error(message);
    (error as any).__context = context;
    return error;
  }

  /**
   * Emit generic error event
   */
  private emitGenericError(error: Error, context: ErrorContext): void {
    eventBus.emit('error', {
      type: context.severity === 'critical' ? 'critical' : 'system',
      message: error.message || 'An unexpected error occurred',
      context: { ...context, error },
      timestamp: context.timestamp,
    });
  }

  /**
   * Setup global error listeners
   */
  private setupEventListeners(): void {
    // Listen for uncaught errors
    if (typeof window !== 'undefined') {
      window.addEventListener('error', (event) => {
        this.handle(event.error, {
          category: 'unknown',
          severity: 'critical',
          source: 'global-error-handler',
        });
      });

      window.addEventListener('unhandledrejection', (event) => {
        this.handle(event.reason instanceof Error ? event.reason : new Error(String(event.reason)), {
          category: 'unknown',
          severity: 'critical',
          source: 'unhandled-promise-rejection',
        });
      });
    }
  }

  /**
   * Sleep utility
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Get retry count
   */
  getRetryCount(operationId: string): number {
    return this.retryAttempts.get(operationId) || 0;
  }

  /**
   * Reset error state
   */
  reset(): void {
    this.retryAttempts.clear();
  }
}

// Export singleton
export const errorPipeline = new ErrorPipeline({
  maxRetries: 3,
  retryDelay: 1000,
  backoffMultiplier: 2,
});

// Attach to global for debugging
if (typeof window !== 'undefined') {
  (window as any).__errorPipeline = errorPipeline;
}
