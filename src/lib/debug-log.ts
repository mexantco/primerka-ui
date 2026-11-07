/**
 * Диагностика привязки данных к аккаунту.
 *
 * Пишет в консоль с префиксом [PRIMERKA], поэтому строки видно в терминале
 * `expo start` и в `adb logcat`. Секретов не печатает: только ключи, длины
 * значений и счётчики.
 */
export function dbg(event: string, data?: Record<string, unknown>): void {
  if (data) console.log(`[PRIMERKA] ${event}`, data);
  else console.log(`[PRIMERKA] ${event}`);
}