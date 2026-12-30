import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  ONBOARDING_ALL,
  ONBOARDING_STEPS,
  ONBOARDING_STORAGE_KEY,
  pendingSteps,
  pickPhase,
  type OnboardingPhase,
  type OnboardingStep,
  type OnboardingStepId,
} from '@/constants/onboarding';
import { readDeviceSetting, writeDeviceSetting } from '@/lib/storage';

/**
 * Прогон обучения.
 *
 * Шаги не складываются в очередь и прогон не «запускается» отдельным флагом:
 * и то и другое выводится из состояния экрана. Текущий шаг — первый
 * непоказанный шаг прогона, у которого цель реально в дереве и измерена.
 * Поэтому исчезнувшая кнопка (например «Качество камеры» на луке) не застревает
 * в туре, шаг, который показать было негде, не помечается показанным, а прогон
 * заканчивается сам, когда показывать больше нечего.
 */
type Args = {
  /** Цель шага измерена и её кнопка сейчас на экране. */
  available: Record<OnboardingStepId, boolean>;
  /** На экране ещё ничего нет: ни фото, ни товаров, ни луков. */
  empty: boolean;
  /** Можно показывать: сцена разложена, ничего модального не открыто. */
  canStart: boolean;
};

export type Onboarding = {
  step: OnboardingStep | null;
  /** Сколько шагов осталось в текущем прогоне, включая текущий. */
  remaining: number;
  next: () => void;
  skip: () => void;
  /** Показать заново — из профиля. */
  repeat: () => void;
};

export function useOnboarding({ available, empty, canStart }: Args): Onboarding {
  const [seen, setSeen] = useState<ReadonlySet<OnboardingStepId>>(() => new Set());
  const [loaded, setLoaded] = useState(false);
  // Флаг «показать заново»: пока в прогоне есть что показывать, он считается
  // повтором всего списка. Погасить его не нужно — когда всё показано, он
  // становится безобидным.
  const [repeatWanted, setRepeatWanted] = useState(false);

  useEffect(() => {
    let alive = true;
    readDeviceSetting(ONBOARDING_STORAGE_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        try {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setSeen(new Set(parsed.filter((id): id is OnboardingStepId => ONBOARDING_ALL.includes(id as OnboardingStepId))));
          }
        } catch {
          // Мусор в настройке — считаем, что обучение не показывали.
        }
      })
      .catch(() => {
        // Хранилище недоступно — покажем в этот раз, запишем следующий.
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    void writeDeviceSetting(ONBOARDING_STORAGE_KEY, JSON.stringify([...seen]));
  }, [loaded, seen]);

  const phase = useMemo<OnboardingPhase | null>(
    () => pickPhase({ loaded, canStart, empty, repeatWanted, seen, available }),
    [available, canStart, empty, loaded, repeatWanted, seen],
  );

  const pending = useMemo<readonly OnboardingStepId[]>(
    () => pendingSteps(phase, seen, available),
    [available, phase, seen],
  );

  const step = useMemo(() => {
    const id = pending[0];
    return id ? (ONBOARDING_STEPS.find((s) => s.id === id) ?? null) : null;
  }, [pending]);

  const next = useCallback(() => {
    if (!step) return;
    const id = step.id;
    setSeen((prev) => {
      if (prev.has(id)) return prev;
      const out = new Set(prev);
      out.add(id);
      return out;
    });
  }, [step]);

  // «Пропустить» закрывает прогон целиком: остальные его шаги тоже считаем
  // показанными, иначе они всплывут позже не ко времени.
  const skip = useCallback(() => {
    setSeen((prev) => {
      const out = new Set(prev);
      for (const id of pending) out.add(id);
      return out;
    });
  }, [pending]);

  const repeat = useCallback(() => {
    setSeen(new Set());
    setRepeatWanted(true);
  }, []);

  return { step, remaining: pending.length, next, skip, repeat };
}