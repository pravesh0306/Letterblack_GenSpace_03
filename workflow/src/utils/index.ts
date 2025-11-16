/**
 * Utils Module - Comprehensive utility library
 * 
 * Organized into:
 * - async.ts: Promise/async utilities
 * - string.ts: String and ID generation
 * - object.ts: Object manipulation
 * - dom.ts: DOM and browser utilities
 * - types.ts: Type guards and validation
 */

export * from './async';
export * from './string';
export * from './object';
export * from './dom';
export * from './types';

// Re-export commonly used functions for convenience
export {
  debounce,
  throttle,
  waitFor,
  retryAsync,
  pollAsync,
  withTimeout,
  pLimit,
} from './async';

export {
  generateId,
  generateNodeId,
  generateTrackId,
  generateClipId,
  generateAssetId,
  slug,
  capitalize,
  truncate,
  formatBytes,
  formatDuration,
  parseDuration,
} from './string';

export {
  deepClone,
  deepEqual,
  deepMerge,
  omit,
  pick,
  flatten,
  getNestedValue,
  setNestedValue,
  safeJsonParse,
  safeJsonStringify,
} from './object';

export {
  isBrowser,
  isDev,
  isProd,
  isElectron,
  getQueryParam,
  setQueryParam,
  copyToClipboard,
  downloadBlob,
  loadImage,
  preloadImage,
} from './dom';

export {
  isNil,
  isEmpty,
  isPlainObject,
  isArray,
  isString,
  isNumber,
  isBoolean,
  isFunction,
  isPromise,
  isError,
} from './types';
