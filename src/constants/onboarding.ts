/**
 * Обучение при первом открытии экрана примерки.
 *
 * Показываем не всё сразу: «Оригинал» и «Качество камеры» появляются в дереве
 * только после первого фото, поэтому их шаги ждут своего момента и
 * доказываются отдельным прогоном. Флаги показа живут на устройстве, а не на
 * аккаунте: обучение интерфейсу не относится к пользователю и не должно
 * повторяться при смене учётной записи.
 */

export type OnboardingStepId = 'product' | 'photo' | 'showcase' | 'profile' | 'compare' | 'enhance';

export type OnboardingStep = {
  id: OnboardingStepId;
  title: string;
  body: string;
};

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    id: 'product',
    title: 'Товар',
    body: 'Добавьте вещь — ссылкой на карточку маркетплейса или вручную. Несколько вещей соберутся в один образ.',
  },
  {
    id: 'photo',
    title: 'Фото для примерки',
    body: 'Кадр в полный рост, облегающая одежда, ровный свет — так образ садится точнее.',
  },
  {
    id: 'showcase',
    title: 'Выставка',
    body: 'Готовые образы можно выставить в общую галерею и посмотреть луки других пользователей.',
  },
  {
    id: 'profile',
    title: 'Профиль',
    body: 'Баланс, настройки и поддержка — всё здесь.',
  },
  {
    id: 'compare',
    title: 'Сравнение',
    body: 'Зажмите кнопку — под образом покажется исходное фото, в том же масштабе и на том же месте.',
  },
  {
    id: 'enhance',
    title: 'Качество камеры',
    body: 'Доведём кадр до качества хорошей камеры: резкость и детали. Восстанавливается целиком, это дольше примерки.',
  },
];

/** Первый прогон — на пустом экране. */
export const ONBOARDING_INTRO: readonly OnboardingStepId[] = ['product', 'photo', 'showcase', 'profile'];

/** Второй прогон — когда появились кнопки, которых на пустом экране нет. */
export const ONBOARDING_AFTER_PHOTO: readonly OnboardingStepId[] = ['compare', 'enhance'];

export const ONBOARDING_STORAGE_KEY = 'primerka_onboarding_v1';
export type OnboardingPhase = 'intro' | 'after' | 'repeat';

export const ONBOARDING_ALL: readonly OnboardingStepId[] = ONBOARDING_STEPS.map((s) => s.id);

/** Шаги прогона в порядке показа. */
export function phaseSteps(phase: OnboardingPhase): readonly OnboardingStepId[] {
  if (phase === 'intro') return ONBOARDING_INTRO;
  if (phase === 'after') return ONBOARDING_AFTER_PHOTO;
  return ONBOARDING_ALL;
}

/**
 * Какой прогон показывать; null — показывать нечего.
 *
 * Первый прогон только на пустом экране, второй — когда появились кнопки,
 * которых на пустом не было, повтор (из профиля) — всё, что ещё не показано.
 */
export function pickPhase(args: {
  loaded: boolean;
  canStart: boolean;
  empty: boolean;
  repeatWanted: boolean;
  seen: ReadonlySet<OnboardingStepId>;
  available: Record<OnboardingStepId, boolean>;
}): OnboardingPhase | null {
  const { loaded, canStart, empty, repeatWanted, seen, available } = args;
  if (!loaded || !canStart) return null;
  const has = (ids: readonly OnboardingStepId[]) => ids.some((id) => !seen.has(id) && available[id]);
  if (repeatWanted) return has(ONBOARDING_ALL) ? 'repeat' : null;
  if (empty) return has(ONBOARDING_INTRO) ? 'intro' : null;
  return has(ONBOARDING_AFTER_PHOTO) ? 'after' : null;
}

/**
 * Что осталось показать в прогоне. Только доступное: шаг, кнопки которого нет
 * в дереве (например «Качество камеры» на луке), не застревает в туре и не
 * помечается показанным.
 */
export function pendingSteps(
  phase: OnboardingPhase | null,
  seen: ReadonlySet<OnboardingStepId>,
  available: Record<OnboardingStepId, boolean>,
): readonly OnboardingStepId[] {
  if (!phase) return [];
  return phaseSteps(phase).filter((id) => !seen.has(id) && available[id]);
}
