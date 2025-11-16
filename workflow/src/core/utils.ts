// src/core/utils.ts

export function debounce<F extends (...args: any[]) => any>(func: F, waitFor: number) {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  const debounced = (...args: Parameters<F>) => {
    if (timeout !== null) {
      clearTimeout(timeout);
      timeout = null;
    }
    timeout = setTimeout(() => func(...args), waitFor);
  };

  return debounced as (...args: Parameters<F>) => void;
}

export function parseDurationToSeconds(duration: string, fps: number = 30): number {
  const parts = duration.split(':').map(Number);
  let totalSeconds = 0;

  if (parts.length === 4) { // HH:MM:SS:FF
    const [hours, minutes, seconds, frames] = parts;
    totalSeconds = hours * 3600 + minutes * 60 + seconds + (frames / fps);
  } else if (parts.length === 3) { // MM:SS:FF or HH:MM:SS (assuming no frames if only 3 parts)
    // This case is ambiguous, let's assume MM:SS:FF for now, or if it's HH:MM:SS, frames would be 0
    // For simplicity, let's assume it's always HH:MM:SS or HH:MM:SS:FF
    // If only 3 parts, assume HH:MM:SS
    const [hours, minutes, seconds] = parts;
    totalSeconds = hours * 3600 + minutes * 60 + seconds;
  } else if (parts.length === 2) { // MM:SS
    const [minutes, seconds] = parts;
    totalSeconds = minutes * 60 + seconds;
  } else if (parts.length === 1) { // SS
    totalSeconds = parts[0];
  }

  return totalSeconds;
}
