const raw = process.env.EXPO_PUBLIC_API_URL?.trim();

/** Базовый URL API (без завершающего слэша). Только http(s) — защита от javascript: и пр. */
export function getApiBase(): string {
  const fallback = 'https://primerka.justamoment.ru';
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
