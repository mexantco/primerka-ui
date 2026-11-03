/** Извлечь ссылку на товар WB из текста «Поделиться» или deep link. */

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
