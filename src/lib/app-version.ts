import Constants from 'expo-constants';

/** Версия текущей сборки — та, что ушла в стор. */
export function currentAppVersion(): string {
  return Constants.expoConfig?.version ?? '1.0.0';
}

function parseVersion(value: string): number[] {
  return value
    .trim()
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
}

/**
 * true, если `current` старше `min`.
 * Сравниваем по сегментам: 1.2 < 1.2.0, 1.10 > 1.9 (числа, не строки).
 */
export function isVersionOlder(current: string, min: string): boolean {
  if (!min.trim()) return false;
  const a = parseVersion(current);
  const b = parseVersion(min);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x < y) return true;
    if (x > y) return false;
  }
  return false;
}