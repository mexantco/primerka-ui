import type { ModelPrices } from '@/lib/types';

/**
 * Сколько кредитов спишется за лук. Сервер считает цену по числу вещей и модели
 * (`settings_store.credits_for`), поэтому и здесь берём прайс выбранной модели,
 * а базовый лист оставляем запасным: он нужен, пока баланс ещё не прочитан.
 */
export function creditsForLook(
  prices: Record<string, number> | null | undefined,
  modelPrices: ModelPrices[] | null | undefined,
  modelKey: string | null | undefined,
  itemsCount: number,
): number {
  if (itemsCount <= 0) return 0;
  const sheetForModel = modelKey
    ? modelPrices?.find((m) => m.model_key === modelKey)?.prices
    : modelPrices?.find((m) => m.is_default)?.prices;
  const value = Number((sheetForModel ?? prices)?.[String(itemsCount)] ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Подпись под кнопкой: «спишется 5 кр.». Пустая строка — цены ещё нет. */
export function creditsHint(credits: number): string {
  return credits > 0 ? `спишется ${credits} кр.` : '';
}
