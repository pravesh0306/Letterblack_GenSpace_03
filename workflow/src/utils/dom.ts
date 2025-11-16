/**
 * dom.ts - DOM and browser utilities
 */

/**
 * Check if running in browser
 */
export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

/**
 * Check if running in development
 */
export function isDev(): boolean {
  if (!isBrowser()) return false;
  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
}

/**
 * Check if running in production
 */
export function isProd(): boolean {
  if (!isBrowser()) return false;
  return !isDev();
}

/**
 * Check if running in Electron
 */
export function isElectron(): boolean {
  if (!isBrowser()) return false;
  return !!(window as any).electron || !!(window as any).__ELECTRON_PRELOAD__;
}

/**
 * Get query parameter
 */
export function getQueryParam(name: string): string | null {
  if (!isBrowser()) return null;
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}

/**
 * Set query parameter
 */
export function setQueryParam(name: string, value: string): void {
  if (!isBrowser()) return;
  const params = new URLSearchParams(window.location.search);
  params.set(name, value);
  window.history.replaceState({}, '', `${window.location.pathname}?${params}`);
}

/**
 * Copy to clipboard
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!isBrowser()) return false;

  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    } else {
      // Fallback for older browsers
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      return true;
    }
  } catch {
    return false;
  }
}

/**
 * Download file from blob
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Load image from URL
 */
export async function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

/**
 * Preload image
 */
export async function preloadImage(url: string): Promise<void> {
  await loadImage(url);
}

/**
 * Get cursor position
 */
export function getCursorPosition(event: MouseEvent): { x: number; y: number } {
  return { x: event.clientX, y: event.clientY };
}

/**
 * Scroll to element
 */
export function scrollToElement(element: HTMLElement, behavior: 'smooth' | 'auto' = 'smooth'): void {
  element.scrollIntoView({ behavior });
}

/**
 * Check if element is in viewport
 */
export function isElementInViewport(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
    rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

/**
 * Request fullscreen
 */
export async function requestFullscreen(element: HTMLElement = document.documentElement): Promise<void> {
  if (element.requestFullscreen) {
    await element.requestFullscreen();
  } else if ((element as any).webkitRequestFullscreen) {
    await (element as any).webkitRequestFullscreen();
  } else if ((element as any).mozRequestFullScreen) {
    await (element as any).mozRequestFullScreen();
  }
}

/**
 * Exit fullscreen
 */
export async function exitFullscreen(): Promise<void> {
  if (document.fullscreenElement && document.exitFullscreen) {
    await document.exitFullscreen();
  } else if ((document as any).webkitFullscreenElement && (document as any).webkitExitFullscreen) {
    await (document as any).webkitExitFullscreen();
  } else if ((document as any).mozFullScreenElement && (document as any).mozCancelFullScreen) {
    await (document as any).mozCancelFullScreen();
  }
}

/**
 * Get device pixel ratio
 */
export function getDevicePixelRatio(): number {
  return isBrowser() ? window.devicePixelRatio : 1;
}

/**
 * Format localized number
 */
export function formatNumber(num: number, locale: string = 'en-US'): string {
  return num.toLocaleString(locale);
}

/**
 * Format localized currency
 */
export function formatCurrency(amount: number, currency: string = 'USD', locale: string = 'en-US'): string {
  return amount.toLocaleString(locale, { style: 'currency', currency });
}
