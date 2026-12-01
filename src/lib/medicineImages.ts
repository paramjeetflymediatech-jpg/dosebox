import type { SyntheticEvent } from 'react';

export const DEFAULT_MEDICINE_IMAGE = '/default-medicine.jpg';

const INVALID_IMAGE_VALUES = new Set([
  '',
  'null',
  'undefined',
  '[]',
  '/images/capsule-placeholder.png',
]);

function isUsableImageUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || INVALID_IMAGE_VALUES.has(trimmed.toLowerCase())) return false;
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
}

/**
 * Parses `medicine.images` (JSON array string, array, object array, or single URL)
 * and always returns at least `[DEFAULT_MEDICINE_IMAGE]` when no valid image exists.
 */
export function getMedicineImages(rawImages: unknown): string[] {
  const candidates: string[] = [];

  const pushEntry = (entry: unknown) => {
    if (typeof entry === 'string') {
      if (isUsableImageUrl(entry)) candidates.push(entry.trim());
    } else if (entry && typeof entry === 'object') {
      const url = (entry as any).url || (entry as any).src;
      if (isUsableImageUrl(url)) candidates.push(String(url).trim());
    }
  };

  if (Array.isArray(rawImages)) {
    rawImages.forEach(pushEntry);
  } else if (typeof rawImages === 'string') {
    const trimmed = rawImages.trim();
    if (trimmed && !INVALID_IMAGE_VALUES.has(trimmed.toLowerCase())) {
      if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            parsed.forEach(pushEntry);
          } else {
            pushEntry(parsed);
          }
        } catch {
          pushEntry(trimmed);
        }
      } else if (trimmed.includes(',') && !trimmed.startsWith('data:image/')) {
        trimmed.split(',').forEach(pushEntry);
      } else {
        pushEntry(trimmed);
      }
    }
  } else if (rawImages && typeof rawImages === 'object') {
    pushEntry(rawImages);
  }

  return candidates.length > 0 ? candidates : [DEFAULT_MEDICINE_IMAGE];
}

/**
 * Returns the primary medicine thumbnail URL, falling back to `DEFAULT_MEDICINE_IMAGE`.
 */
export function getPrimaryMedicineImage(rawImages: unknown): string {
  return getMedicineImages(rawImages)[0] || DEFAULT_MEDICINE_IMAGE;
}

/**
 * Safe `<img onError>` fallback handler that prevents infinite loops and swaps to `DEFAULT_MEDICINE_IMAGE`.
 */
export function handleMedicineImageError(e: SyntheticEvent<HTMLImageElement>): void {
  const img = e.currentTarget;
  img.onerror = null;
  if (!img.src.endsWith(DEFAULT_MEDICINE_IMAGE)) {
    img.src = DEFAULT_MEDICINE_IMAGE;
  }
}
