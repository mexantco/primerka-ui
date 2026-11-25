/** Достаёт только человекочитаемый текст ошибки из любого ответа/исключения. */

const MESSAGE_KEYS = [
  'message',
  'msg',
  'error_message',
  'errorMessage',
  'errormessage',
  'error_msg',
  'reason',
  'description',
  'detail',
  'title',
  'error',
  'errors',
  'exception',
  'content',
  'text',
  'info',
  'cause',
] as const;

const SKIP_KEYS = new Set([
  'kind',
  'type',
  'code',
  'status',
  'status_code',
  'statusCode',
  'loc',
  'input',
  'param',
  'url',
  'id',
  'request_id',
  'requestId',
  'usage',
  'data',
  'model',
  'headers',
  'stack',
  'name',
  'ctx',
  'metadata',
  'param_name',
  'prompt',
  'image',
  'images',
  'input_references',
  'b64_json',
  'body',
]);

const MAX_LEN = 280;

function looksLikeJson(text: string): boolean {
  const t = text.trim();
  return t.startsWith('{') || t.startsWith('[');
}

function looksLikeHtml(text: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(text) || /<!doctype/i.test(text);
}

function isTechnicalBlob(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (looksLikeJson(t) || looksLikeHtml(t)) return true;
  if (/^HTTP\s+\d+/i.test(t) && looksLikeJson(t.replace(/^HTTP\s+\d+\s*:?\s*/i, ''))) return true;
  if (t.includes('\\n') && t.includes('Traceback')) return true;
  if (/^[A-Za-z]+Error:/.test(t) && t.length > 80 && t.includes('{')) return true;
  return false;
}

function clip(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= MAX_LEN) return t;
  return `${t.slice(0, MAX_LEN - 1).trim()}…`;
}

function stripHtml(html: string): string | null {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
  const raw = (h1 || title || html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
  return raw && !looksLikeJson(raw) ? clip(raw) : null;
}

function tryParseJson(text: string): unknown | null {
  const start = text.search(/[\[{]/);
  if (start < 0) return null;
  const blob = text.slice(start).trim();
  try {
    return JSON.parse(blob);
  } catch {
    const lastCurly = blob.lastIndexOf('}');
    const lastSquare = blob.lastIndexOf(']');
    const end = Math.max(lastCurly, lastSquare);
    if (end > 0) {
      try {
        return JSON.parse(blob.slice(0, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function pythonishMessage(text: string): string | null {
  const m =
    text.match(/['"]message['"]\s*:\s*['"]([^'"]+)['"]/) ||
    text.match(/\bmessage\s*=\s*['"]([^'"]+)['"]/);
  return m?.[1]?.trim() || null;
}

function normalizeAbort(text: string): string | null {
  const t = text.toLowerCase();
  if (
    t === 'abort' ||
    t === 'aborted' ||
    t.includes('the operation was aborted') ||
    t.includes('the user aborted') ||
    t.includes('aborted due to timeout') ||
    t.includes('signal is aborted')
  ) {
    return 'Запрос прерван';
  }
  if (t === 'failed to fetch' || t === 'network request failed' || t.includes('network request failed')) {
    return 'Нет связи с сервером';
  }
  return null;
}

/**
 * Технические коды ошибок бэкенда → фразы для человека.
 * Коды вида phone_mismatch в тосте читаться не должны.
 */
const ERROR_CODE_RU: Record<string, string> = {
  phone_mismatch:
    'Номер в мессенджере не совпадает с введённым. Подтвердите тот же номер, который указали здесь.',
  not_found: 'Запрос на вход не найден. Введите номер снова.',
  expired: 'Время на подтверждение истекло. Введите номер снова.',
  failed: 'Не удалось подтвердить номер в мессенджере.',
  pending: 'Ожидаем подтверждения в мессенджере…',
  awaiting_contact: 'Откройте бота и подтвердите номер.',
  rate_limited: 'Слишком часто. Попробуйте чуть позже.',
  unauthorized: 'Сессия истекла. Войдите снова.',
  forbidden: 'Недостаточно прав для этого действия.',
  invalid_phone: 'Проверьте номер телефона.',
  invalid_code: 'Неверный код приглашения.',
  out_of_credits: 'Не хватает кредитов на новую генерацию — пополните баланс.',
};

/** snake_case / SCREAMING код без русских букв — скорее всего код, а не фраза. */
function looksLikeErrorCode(text: string): boolean {
  return /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/i.test(text) && !/[а-яё]/i.test(text);
}

function humanizeErrorText(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const mapped = ERROR_CODE_RU[t.toLowerCase()];
  if (mapped) return mapped;
  if (looksLikeErrorCode(t)) {
    return 'Что-то пошло не так. Попробуйте ещё раз.';
  }
  return null;
}

function fromString(raw: string, depth: number): string | null {
  const text = raw.trim();
  if (!text) return null;

  const abort = normalizeAbort(text);
  if (abort) return abort;

  const human = humanizeErrorText(text);
  if (human) return human;

  const withoutHttp = text.replace(/^HTTP\s+\d+\s*:?\s*/i, '').trim();
  const withoutLabels = withoutHttp
    .replace(/^RouterAI error:\s*/i, '')
    .replace(/^Сетевая ошибка:\s*/i, '')
    .replace(/^[A-Za-z]*Error:\s*/, '')
    .trim();

  const human2 = humanizeErrorText(withoutLabels);
  if (human2) return human2;

  if (looksLikeHtml(withoutLabels) || looksLikeHtml(text)) {
    const html = stripHtml(text);
    if (html) return html;
  }

  const parsed = tryParseJson(withoutLabels) ?? tryParseJson(text);
  if (parsed != null) {
    const nested = extractApiMessage(parsed, depth + 1);
    if (nested) return nested;
  }

  const py = pythonishMessage(withoutLabels);
  if (py) return clip(py);

  if (isTechnicalBlob(withoutLabels) || isTechnicalBlob(text)) return null;
  return clip(withoutLabels || text);
}

function fromObject(rec: Record<string, unknown>, depth: number): string | null {
  for (const key of MESSAGE_KEYS) {
    if (key in rec) {
      const found = extractApiMessage(rec[key], depth + 1);
      if (found) return found;
    }
  }

  for (const [key, val] of Object.entries(rec)) {
    if (SKIP_KEYS.has(key)) continue;
    if (MESSAGE_KEYS.includes(key as (typeof MESSAGE_KEYS)[number])) continue;
    const found = extractApiMessage(val, depth + 1);
    if (found) return found;
  }
  return null;
}

export function extractApiMessage(value: unknown, depth = 0): string | null {
  if (value == null || depth > 10) return null;

  if (typeof value === 'string') return fromString(value, depth);
  if (typeof value === 'number' || typeof value === 'boolean') return null;

  if (value instanceof Error) {
    if (value.name === 'AbortError') return 'Запрос прерван';
    if (value.name === 'TimeoutError') return 'Сервер не ответил вовремя';
    const fromMsg = extractApiMessage(value.message, depth + 1);
    if (fromMsg) return fromMsg;
    if ('cause' in value) return extractApiMessage(value.cause, depth + 1);
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = extractApiMessage(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  if (typeof value === 'object') return fromObject(value as Record<string, unknown>, depth);

  return null;
}

export function toastErrorText(value: unknown): string {
  return extractApiMessage(value) || 'Неизвестная ошибка';
}

export function isTransientTryonError(value: unknown): boolean {
  const text = toastErrorText(value).toLowerCase();
  return /timeout|timed out|timing out|gateway|504|503|прерван|не ответил|upstream/.test(text);
}

/** Провайдер принял запрос, но картинку не отдал (фильтр контента / пустой data). */
export function isProviderNoImageError(value: unknown): boolean {
  const text = toastErrorText(value).toLowerCase();
  // Формулировки приходят от разных провайдеров и на разных языках: Google и
  // RouterAI пишут «moderation», Seedream/Flux — «image_safety» и «blocked».
  // Раньше список знал только про moderation, и на image_safety кнопка повтора
  // через другую модель не появлялась, хотя случай ровно тот же.
  return (
    text.includes('изображение не вернул') ||
    text.includes('фильтр контента') ||
    text.includes('исходящие токены = 0') ||
    text.includes('заблокировал') ||
    text.includes('блокир') ||
    text.includes('content filter') ||
    text.includes('moderation') ||
    text.includes('safety') ||
    text.includes('blocked') ||
    text.includes('prohibited') ||
    text.includes('content policy') ||
    text.includes('violat') ||
    text.includes('refus')
  );
}
