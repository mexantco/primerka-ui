const raw = process.env.EXPO_PUBLIC_API_URL?.trim();

/** Базовый URL API (без завершающего слэша). Только http(s) — защита от javascript: и пр. */
export function getApiBase(): string {
  // Прод. Другие адреса не используем: раньше здесь стоял домен, у которого
  // нет DNS, и сборка без EXPO_PUBLIC_API_URL молча уходила в никуда.
  const fallback = 'https://z52561.adman.cloud';
  if (!raw) return fallback;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return fallback;
    return u.origin;
  } catch {
    return fallback;
  }
}

export const MAX_LOOK = 3;
export const TRYON_FETCH_MS = 330_000;
