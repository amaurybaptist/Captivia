import type { CSSProperties } from 'react';

/** Cadrage d'affichage local uniquement. La photo d'origine n'est jamais réencodée ni remplacée. */
export type PhotoCover = { fit: 'cover' | 'contain'; x: number; y: number; zoom: number };

export const DEFAULT_COVER: PhotoCover = { fit: 'cover', x: 50, y: 50, zoom: 1 };
export const FULL_PHOTO: PhotoCover = { ...DEFAULT_COVER, fit: 'contain' };
const PREFIX = 'captivia:photo-cover:';
export const COVER_EVENT = 'captivia:photo-cover-change';

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function coverKey(animalId: string): string {
  return PREFIX + encodeURIComponent(animalId);
}

/** Empreinte d'une référence d'image, afin de ne pas réutiliser le cadrage d'une ancienne photo. */
export function coverSource(src: string): string {
  let hash = 2166136261;
  for (let i = 0; i < src.length; i++) hash = Math.imul(hash ^ src.charCodeAt(i), 16777619);
  return src.length + ':' + (hash >>> 0).toString(36);
}

export function readPhotoCover(raw: string | null, source: string): PhotoCover {
  if (!raw) return DEFAULT_COVER;
  try {
    const saved = JSON.parse(raw);
    if (saved.source !== source || !['cover', 'contain'].includes(saved.fit) ||
        ![saved.x, saved.y, saved.zoom].every((v) => typeof v === 'number' && Number.isFinite(v))) return DEFAULT_COVER;
    return {
      fit: saved.fit, x: clamp(saved.x, 0, 100), y: clamp(saved.y, 0, 100),
      zoom: clamp(saved.zoom, 1, 2),
    };
  } catch {
    return DEFAULT_COVER;
  }
}

export function getPhotoCoverRaw(key: string | undefined): string | null {
  try { return key ? localStorage.getItem(key) : null; } catch { return null; }
}

export function savePhotoCover(key: string, source: string, cover: PhotoCover): boolean {
  try {
    localStorage.setItem(key, JSON.stringify({ ...cover, source }));
    window.dispatchEvent(new Event(COVER_EVENT));
    return true;
  } catch {
    return false;
  }
}

export function subscribePhotoCover(notify: () => void): () => void {
  window.addEventListener(COVER_EVENT, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(COVER_EVENT, notify);
    window.removeEventListener('storage', notify);
  };
}

/** Espace parcourable, après couverture du cadre et zoom, exprimé en pixels rendus. */
export function photoTravel(width: number, height: number, imageWidth: number, imageHeight: number, zoom: number) {
  if (width <= 0 || height <= 0 || imageWidth <= 0 || imageHeight <= 0) return { x: 0, y: 0 };
  const scale = Math.max(width / imageWidth, height / imageHeight) * zoom;
  return { x: Math.max(0, imageWidth * scale - width), y: Math.max(0, imageHeight * scale - height) };
}

export function photoCoverStyle(cover: PhotoCover): CSSProperties {
  const position = `${cover.x}% ${cover.y}%`;
  return cover.fit === 'contain' ? { objectFit: 'contain', objectPosition: 'center' } : {
    objectFit: 'cover', objectPosition: position, transform: `scale(${cover.zoom})`, transformOrigin: position,
  };
}
