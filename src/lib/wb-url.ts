/** Извлечь ссылку на товар из текста «Поделиться» или deep link (WB и Lamoda). */

const WB_URL_RE =
  /https?:\/\/(?:www\.)?wildberries\.ru\/catalog\/\d+(?:\/detail\.aspx)?[^\s"'<>]*/gi;

const WB_PATH_RE = /\/catalog\/(\d+)/i;

export function extractWildberriesProductUrl(input: string | null | undefined): string | null {
  if (!input?.trim()) return null;
  const text = input.trim();
  const m = text.match(WB_URL_RE);
  if (m?.[0]) return normalizeWbUrl(m[0]);
  if (/wildberries\.ru/i.test(text) || /\bwb\.ru\b/i.test(text)) {
    const loose = text.match(/https?:\/\/[^\s]+/i);
    if (loose?.[0] && /wildberries|wb\.ru/i.test(loose[0])) {
      return normalizeWbUrl(loose[0]);
    }
  }
  return null;
}

export function normalizeWbUrl(url: string): string {
  const trimmed = url.replace(/[)\]},.]+$/, '');
  const id = trimmed.match(WB_PATH_RE)?.[1];
  if (id) {
    return `https://www.wildberries.ru/catalog/${id}/detail.aspx`;
  }
  return trimmed.split('?')[0];
}

export function isWildberriesProductUrl(url: string): boolean {
  return !!extractWildberriesProductUrl(url);
}

const CARD_URL_RE = /https?:\/\/[^\s"'<>]+/gi;

/** Первая ссылка из текста, подходящая под шаблон карточки. */
function extractByPattern(input: string | null | undefined, pattern: RegExp): string | null {
  if (!input?.trim()) return null;
  for (const raw of input.trim().match(CARD_URL_RE) ?? []) {
    const url = raw.split('?')[0].split('#')[0].replace(/[)\},.]+$/, '');
    if (pattern.test(url.replace(/^https?:\/\//i, ''))) return url;
  }
  return null;
}

/** Хост Lamoda и путь карточки `/p/<артикул>`; подборка `/c/...` не годится. */
const LAMODA_CARD_RE = /(?:^|\.)lamoda\.[a-z]{2,}\/p\/[a-z0-9]+(?:\/|$)/i;

export function extractLamodaProductUrl(input: string | null | undefined): string | null {
  return extractByPattern(input, LAMODA_CARD_RE);
}

export function isLamodaProductUrl(url: string | null | undefined): boolean {
  return !!extractLamodaProductUrl(url);
}

/**
 * Ozon: карточка `/product/<слаг>-<id>/` или короткая ссылка `/t/<код>`
 * (короткая раскрывается редиректом уже внутри WebView).
 */
const OZON_CARD_RE = /(?:^|\.)ozon\.[a-z]{2,}\/(?:product\/[^/?#]+|t\/[a-z0-9]+)/i;

export function extractOzonProductUrl(input: string | null | undefined): string | null {
  return extractByPattern(input, OZON_CARD_RE);
}

export function isOzonProductUrl(url: string | null | undefined): boolean {
  return !!extractOzonProductUrl(url);
}

/** Маркетплейс, карточку которого умеет снимать скрытый WebView. */
export type WebviewMarketplace = 'lamoda' | 'ozon';

/** Как назвать маркетплейс в интерфейсе и в тексте ошибки. */
export const MARKETPLACE_LABEL: Record<WebviewMarketplace, string> = {
  lamoda: 'Lamoda',
  ozon: 'Ozon',
};

/** Ссылки, которые разбирает не сервер, а WebView: у обоих JS-челлендж. */
export function webviewMarketplaceFor(url: string | null | undefined): WebviewMarketplace | null {
  const product = extractProductUrl(url) ?? (url ?? '').trim();
  if (isLamodaProductUrl(product)) return 'lamoda';
  if (isOzonProductUrl(product)) return 'ozon';
  return null;
}

/** Ссылка на карточку любого поддерживаемого маркетплейса. */
export function extractProductUrl(input: string | null | undefined): string | null {
  return (
    extractWildberriesProductUrl(input) ??
    extractLamodaProductUrl(input) ??
    extractOzonProductUrl(input)
  );
}
