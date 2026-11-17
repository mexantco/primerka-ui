import { resolveMediaUrl } from '@/lib/api';
import type { Product } from '@/lib/types';

/**
 * Кадр товара для показа и генерации.
 *
 * У товаров с маркетплейсов картинки живут ссылками на чужой CDN, поэтому
 * выбранный кадр копируется к нам. Свою копию берём только если она снята
 * с текущего кадра — иначе после смены кадра показали бы старую вещь.
 */
export function productSelectedImage(p?: Product | null): string | undefined {
  if (!p) return undefined;
  if (
    p.localImageUrl &&
    p.localImageSource &&
    p.selectedUrl &&
    p.localImageSource === p.selectedUrl
  ) {
    return p.localImageUrl;
  }
  return p.selectedUrl;
}

/** Копия кадра уже есть и соответствует текущему выбору. */
export function hasCachedSelection(p?: Product | null): boolean {
  return !!p?.localImageUrl && !!p.localImageSource && p.localImageSource === p.selectedUrl;
}

/** URI для <Image> в ленте и карточке: серверные пути раскрываем через resolveMediaUrl. */
export function productDisplayImage(p?: Product | null): string | null {
  const raw = productSelectedImage(p) || p?.images?.[0];
  if (!raw) return null;
  return resolveMediaUrl(raw) || raw;
}
