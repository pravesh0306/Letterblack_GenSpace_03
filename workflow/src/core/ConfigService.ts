/**
 * ConfigService - Centralized configuration management
 * 
 * Manages:
 * - API keys and secrets
 * - Feature flags
 * - Environment settings
 * - Provider configurations
 * - Performance settings
 * - UI themes and preferences
 */

export type Environment = 'development' | 'staging' | 'production';

export interface GeminiConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

export interface OpenAIConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

export interface LocalLLMConfig {
  enabled: boolean;
  endpoint: string;
  model: string;
  timeout: number;
}

export interface CollaborationConfig {
  enabled: boolean;
  backendUrl: string;
  wsEndpoint: string;
  presenceUpdateInterval: number;
}

export interface FirebaseConfig {
  enabled: boolean;
  apiKey: string;
  projectId: string;
  storageBucket: string;
  authDomain: string;
}

export interface PerformanceConfig {
  maxConcurrentRenders: number;
  enableGPU: boolean;
  enableWorkers: boolean;
  cacheSize: number; // MB
  logPerformanceMetrics: boolean;
}

export interface ApplicationConfig {
  environment: Environment;
  isDevelopment: boolean;
  isProduction: boolean;
  logLevel: 'debug' | 'info' | 'warn' | 'error' | 'critical';
  featureFlags: Record<string, boolean>;
  
  // Provider configs
  providers: {
    gemini: GeminiConfig;
    openai: OpenAIConfig;
    localLLM: LocalLLMConfig;
    defaultProvider: 'mock' | 'gemini' | 'openai' | 'local';
  };
  
  // Service configs
  collaboration: CollaborationConfig;
  firebase: FirebaseConfig;
  performance: PerformanceConfig;
  
  // UI settings
  theme: 'light' | 'dark' | 'auto';
  locale: string;
  autoSaveInterval: number; // milliseconds
}

/**
 * Production Config Service
 */
export class ConfigService {
  private config: ApplicationConfig;
  private secrets: Map<string, string> = new Map();
  private listeners: Map<string, Set<(value: any) => void>> = new Map();

  constructor(overrides?: Partial<ApplicationConfig>) {
    this.config = this.loadConfig(overrides);
    this.loadSecretsFromEnvironment();
    this.validateConfig();
  }

  /**
   * Load configuration from defaults, env, and overrides
   */
  private loadConfig(overrides?: Partial<ApplicationConfig>): ApplicationConfig {
    const env = this.detectEnvironment();
    const baseConfig = this.getBaseConfig(env);

    return {
      ...baseConfig,
      ...overrides,
    };
  }

  /**
   * Get default config for environment
   */
  private getBaseConfig(env: Environment): ApplicationConfig {
    const isDevelopment = env === 'development';
    const isProduction = env === 'production';

    return {
      environment: env,
      isDevelopment,
      isProduction,
      logLevel: isDevelopment ? 'debug' : 'warn',
      featureFlags: {
        enableCollaboration: !isDevelopment,
        enableAutoSave: true,
        enablePerformanceMonitoring: isDevelopment,
        enableDevTools: isDevelopment,
        enableAIFeatures: true,
        enableWorkflows: true,
      },

      providers: {
        gemini: {
          enabled: false,
          apiKey: this.getSecret('GEMINI_API_KEY', ''),
          model: 'gemini-1.5-pro',
          temperature: 0.7,
          maxTokens: 2048,
        },
        openai: {
          enabled: false,
          apiKey: this.getSecret('OPENAI_API_KEY', ''),
          model: 'gpt-4',
          temperature: 0.7,
          maxTokens: 2048,
        },
        localLLM: {
          enabled: isDevelopment,
          endpoint: 'http://localhost:8000',
          model: 'llama2',
          timeout: 30000,
        },
        defaultProvider: isDevelopment ? 'mock' : 'gemini',
      },

      collaboration: {
        enabled: !isDevelopment,
        backendUrl: isProduction
          ? 'https://api.genedit.app'
          : 'http://localhost:3001',
        wsEndpoint: isProduction
          ? 'wss://api.genedit.app/ws'
          : 'ws://localhost:3001/ws',
        presenceUpdateInterval: 5000,
      },

      firebase: {
        enabled: isProduction,
        apiKey: this.getSecret('FIREBASE_API_KEY', ''),
        projectId: this.getSecret('FIREBASE_PROJECT_ID', ''),
        storageBucket: this.getSecret('FIREBASE_STORAGE_BUCKET', ''),
        authDomain: this.getSecret('FIREBASE_AUTH_DOMAIN', ''),
      },

      performance: {
        maxConcurrentRenders: navigator.hardwareConcurrency || 4,
        enableGPU: true,
        enableWorkers: true,
        cacheSize: 512,
        logPerformanceMetrics: isDevelopment,
      },

      theme: 'dark',
      locale: navigator.language || 'en-US',
      autoSaveInterval: 30000, // 30 seconds
    };
  }

  /**
   * Detect current environment
   */
  private detectEnvironment(): Environment {
    const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

    if (hostname.includes('localhost') || hostname.includes('127.0.0.1')) {
      return 'development';
    }
    if (hostname.includes('staging')) {
      return 'staging';
    }
    return 'production';
  }

  /**
   * Load secrets from environment variables
   */
  private loadSecretsFromEnvironment(): void {
    // Note: In a real app, secrets should come from a secure vault, not env vars
    const secretKeys = [
      'GEMINI_API_KEY',
      'OPENAI_API_KEY',
      'FIREBASE_API_KEY',
      'FIREBASE_PROJECT_ID',
      'FIREBASE_STORAGE_BUCKET',
      'FIREBASE_AUTH_DOMAIN',
    ];

    secretKeys.forEach((key) => {
      const value = this.getEnvVar(key);
      if (value) {
        this.secrets.set(key, value);
      }
    });
  }

  /**
   * Get environment variable (safe getter)
   */
  private getEnvVar(key: string): string {
    return (import.meta.env as any)[key] || '';
  }

  /**
   * Get secret value
   */
  private getSecret(key: string, fallback: string = ''): string {
    return this.secrets.get(key) || fallback;
  }

  /**
   * Validate configuration
   */
  private validateConfig(): void {
    // Validate critical settings
    if (this.config.providers.defaultProvider === 'gemini' && !this.config.providers.gemini.apiKey) {
      console.warn('Gemini provider enabled but no API key configured');
    }

    if (this.config.providers.defaultProvider === 'openai' && !this.config.providers.openai.apiKey) {
      console.warn('OpenAI provider enabled but no API key configured');
    }

    if (this.config.collaboration.enabled && !this.config.collaboration.backendUrl) {
      console.warn('Collaboration enabled but no backend URL configured');
    }
  }

  /**
   * Get configuration value
   */
  get<K extends keyof ApplicationConfig>(key: K): ApplicationConfig[K] {
    return this.config[key];
  }

  /**
   * Get nested config value
   */
  getProvider<K extends keyof ApplicationConfig['providers']>(provider: K): ApplicationConfig['providers'][K] {
    return this.config.providers[provider];
  }

  /**
   * Update configuration value
   */
  set<K extends keyof ApplicationConfig>(key: K, value: ApplicationConfig[K]): void {
    const oldValue = this.config[key];
    this.config[key] = value;

    // Notify listeners
    this.notifyListeners(key as string, value);

    console.log(`Config updated: ${key}`, { oldValue, newValue: value });
  }

  /**
   * Update provider configuration
   */
  setProvider<K extends keyof ApplicationConfig['providers']>(
    provider: K,
    config: Partial<ApplicationConfig['providers'][K]>
  ): void {
    (this.config.providers[provider] as any) = {
      ...(this.config.providers[provider] as any),
      ...config,
    };

    this.notifyListeners(`providers.${provider}`, this.config.providers[provider]);
  }

  /**
   * Set feature flag
   */
  setFeatureFlag(flag: string, enabled: boolean): void {
    this.config.featureFlags[flag] = enabled;
    this.notifyListeners('featureFlags', this.config.featureFlags);
  }

  /**
   * Check if feature is enabled
   */
  isFeatureEnabled(flag: string): boolean {
    return this.config.featureFlags[flag] ?? false;
  }

  /**
   * Watch for config changes
   */
  watch<K extends keyof ApplicationConfig>(
    key: K,
    callback: (value: ApplicationConfig[K]) => void
  ): () => void {
    if (!this.listeners.has(key as string)) {
      this.listeners.set(key as string, new Set());
    }

    const listeners = this.listeners.get(key as string)!;
    listeners.add(callback as (value: any) => void);

    // Return unsubscribe function
    return () => {
      listeners.delete(callback as (value: any) => void);
    };
  }

  /**
   * Notify listeners of config changes
   */
  private notifyListeners(key: string, value: any): void {
    const listeners = this.listeners.get(key);
    if (listeners) {
      listeners.forEach((callback) => callback(value));
    }
  }

  /**
   * Get full configuration object
   */
  getAll(): ApplicationConfig {
    return { ...this.config };
  }

  /**
   * Export config as JSON
   */
  export(): string {
    return JSON.stringify(this.config, null, 2);
  }

  /**
   * Check if running in development
   */
  isDev(): boolean {
    return this.config.isDevelopment;
  }

  /**
   * Check if running in production
   */
  isProd(): boolean {
    return this.config.isProduction;
  }
}

// Create singleton instance
export const config = new ConfigService();

// Attach to global for debugging
if (typeof window !== 'undefined') {
  (window as any).__config = config;
}
