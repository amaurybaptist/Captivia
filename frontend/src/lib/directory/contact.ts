/** Le contact est un lien sortant explicite, jamais une requête automatique ni un suivi. */
export function safeWebsite(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function safePhone(value: string | undefined): string | null {
  if (!value || !/^\+?[\d ()./-]{6,32}$/.test(value)) return null;
  const normalized = value.replace(/^00/, '+');
  const digits = (normalized.startsWith('+') ? normalized.replace(/\(0\)/, '') : normalized).replace(/[^\d+]/g, '');
  return /^\+?\d{6,16}$/.test(digits) ? `tel:${digits}` : null;
}

export function safeEmail(value: string | undefined): string | null {
  return value && /^[a-zA-Z0-9._+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value) ? `mailto:${encodeURIComponent(value).replace('%40', '@')}` : null;
}

export const mapSearchLink = (query: string, word: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${word} ${query}`.trim())}`;
