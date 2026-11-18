import { toastErrorText } from '@/lib/api-message';

/**
 * Строка ошибки для диалогов и состояний — только человекочитаемый текст.
 * Раньше писали «Error: phone_mismatch · …» — технический код в UI не нужен.
 */
export function describeError(error: unknown): string {
  return toastErrorText(error);
}
