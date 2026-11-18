import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { fetchHealth } from '@/lib/api';
import { currentAppVersion, isVersionOlder } from '@/lib/app-version';
import { dbg } from '@/lib/debug-log';

type State = {
  /** Сборка старше актуальной версии в сторах — показываем экран обновления. */
  outdated: boolean;
  minVersion: string | null;
  currentVersion: string;
};

/**
 * Сверяет версию сборки с той, что оператор выставил в админке
 * (`/api/health` → `min_app_version`).
 *
 * Блокируем только по положительному знанию: сеть недоступна или health не
 * ответил — приложение работает как обычно, иначе офлайн превращался бы в
 * вечный экран «обновитесь».
 */
export function useMinAppVersion(): State {
  const [state, setState] = useState<State>(() => ({
    outdated: false,
    minVersion: null,
    currentVersion: currentAppVersion(),
  }));
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;

    const check = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const health = await fetchHealth();
        if (!alive) return;
        const min = (health.min_app_version || '').trim();
        const current = currentAppVersion();
        const outdated = !!min && isVersionOlder(current, min);
        dbg('app:version', { current, min: min || null, outdated });
        setState({ outdated, minVersion: min || null, currentVersion: current });
      } catch (e) {
        dbg('app:version-failed', { error: String(e) });
      } finally {
        busy.current = false;
      }
    };

    void check();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  return state;
}