/** Извлечь ссылку на товар из текста «Поделиться» или deep link. */

/**
 * Карточки, которые умеет разбирать сервер: `/p/<артикул>/` у Lamoda и
 * `catalog/<id>` у Wildberries. Подборки, поиск и Ozon (его парсер не
 * подключён) сюда не входят — их отсекаем до запроса.
 */

const WB_URL_RE =
  /https?:\/\/(?:www\.)?wildberries\.ru\/catalog\/\d+(?:\/detail\.aspx)?[^\s"'<>]*/gi;

const WB_PATH_RE = /\/catalog\/(\d+)/i;

const LAMODA_URL_RE = /https?:\/\/[^\s"'<>]+/gi;

/** Хост Lamoda и путь карточки `/p/<артикул>/`: подборка `/c/...` не подходит. */
const LAMODA_CARD_RE = /(?:^|\.)lamoda\.[a-z]{2,}\/p\/[a-z0-9]+(?:\/|$)/i;

function tidy(url: string): string {
  return url.split('?')[0].split('#')[0].replace(/[)\]},.]+$/, '');
}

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

export function extractLamodaProductUrl(input: string | null | undefined): string | null {
  if (!input?.trim()) return null;
  for (const raw of input.trim().match(LAMODA_URL_RE) ?? []) {
    const url = tidy(raw);
    // Хост и путь сверяем строкой: new URL в react-native урезан.
    if (LAMODA_CARD_RE.test(url.replace(/^https?:\/\//i, ''))) return url;
  }
  return null;
}

/** Ссылка на карточку товара любого поддерживаемого маркетплейса. */
export function extractProductUrl(input: string | null | undefined): string | null {
  return extractWildberriesProductUrl(input) ?? extractLamodaProductUrl(input);
}

export function normalizeWbUrl(url: string): string {
  const trimmed = tidy(url);
  const id = trimmed.match(WB_PATH_RE)?.[1];
  if (id) {
    return `https://www.wildberries.ru/catalog/${id}/detail.aspx`;
  }
  return trimmed;
}