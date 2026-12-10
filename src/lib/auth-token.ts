/** Токен текущей сессии в памяти: заголовки запросов собираются синхронно. */
let token: string | null = null;

/**
 * Что делать, когда сервер перестал принимать токен. Обработчик ставит корневой
 * экран: только он знает, как погасить сессию и вернуться на вход.
 */
let onRejected: (() => void) | null = null;

export function setAuthToken(next: string | null): void {
  token = next;
}

export function getAuthToken(): string | null {
  return token;
}

export function setSessionRejectedHandler(handler: (() => void) | null): void {
  onRejected = handler;
}

/**
 * Токен отправляли, а сервер ответил 401 — сессия мертва, хотя в хранилище она
 * выглядит живой. Без этой реакции приложение остаётся «вошедшим», а каждая
 * операция падает с требованием авторизации.
 */
export function notifySessionRejected(): void {
  onRejected?.();
}
