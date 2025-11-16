/**
 * types.ts - Type guards and type utilities
 */

/**
 * Check if value is null or undefined
 */
export function isNil(value: any): value is null | undefined {
  return value === null || value === undefined;
}

/**
 * Check if value is empty (null, undefined, empty string, empty array, empty object)
 */
export function isEmpty(value: any): boolean {
  if (isNil(value)) return true;
  if (typeof value === 'string') return value.length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}

/**
 * Check if value is a plain object
 */
export function isPlainObject(value: any): value is Record<string, any> {
  return typeof value === 'object' && value !== null && value.constructor === Object;
}

/**
 * Check if value is an array
 */
export function isArray(value: any): value is any[] {
  return Array.isArray(value);
}

/**
 * Check if value is a string
 */
export function isString(value: any): value is string {
  return typeof value === 'string';
}

/**
 * Check if value is a number
 */
export function isNumber(value: any): value is number {
  return typeof value === 'number' && !isNaN(value);
}

/**
 * Check if value is a boolean
 */
export function isBoolean(value: any): value is boolean {
  return typeof value === 'boolean';
}

/**
 * Check if value is a function
 */
export function isFunction(value: any): value is (...args: any[]) => any {
  return typeof value === 'function';
}

/**
 * Check if value is a Promise
 */
export function isPromise(value: any): value is Promise<any> {
  return value instanceof Promise || (isPlainObject(value) && isFunction(value.then) && isFunction(value.catch));
}

/**
 * Check if value is a Date
 */
export function isDate(value: any): value is Date {
  return value instanceof Date;
}

/**
 * Check if value is a RegExp
 */
export function isRegExp(value: any): value is RegExp {
  return value instanceof RegExp;
}

/**
 * Check if value is a Map
 */
export function isMap(value: any): value is Map<any, any> {
  return value instanceof Map;
}

/**
 * Check if value is a Set
 */
export function isSet(value: any): value is Set<any> {
  return value instanceof Set;
}

/**
 * Check if value is an Error
 */
export function isError(value: any): value is Error {
  return value instanceof Error;
}

/**
 * Check if value is a positive number
 */
export function isPositive(value: any): value is number {
  return isNumber(value) && value > 0;
}

/**
 * Check if value is a negative number
 */
export function isNegative(value: any): value is number {
  return isNumber(value) && value < 0;
}

/**
 * Check if value is an integer
 */
export function isInteger(value: any): value is number {
  return isNumber(value) && Number.isInteger(value);
}

/**
 * Check if value is an even number
 */
export function isEven(value: any): value is number {
  return isInteger(value) && value % 2 === 0;
}

/**
 * Check if value is an odd number
 */
export function isOdd(value: any): value is number {
  return isInteger(value) && value % 2 !== 0;
}

/**
 * Type guard utility
 */
export function assertType<T>(value: any, predicate: (v: any) => v is T, message?: string): T {
  if (!predicate(value)) {
    throw new TypeError(message || `Value does not match expected type: ${value}`);
  }
  return value;
}
