import { resolveMediaUrl } from '@/lib/api';
import { getApiBase } from '@/lib/config';

function absoluteApiPath(path: string): string {
  const resolved = resolveMediaUrl(path);
  if (resolved) return resolved;
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBase()}${p}`;
}

function isOurProductImagePath(url: string): boolean {
  return /(?:^|\/)api\/product-image\//i.test(url);
}

/** URL для API примерки: CDN и наш /api/product-image — как есть; локальный файл → data URI. */
export async function resolveGarmentImageUrl(url: string): Promise<string> {
  const trimmed = url.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('data:')) {
    if (!/^data:image\//i.test(trimmed)) {
      throw new Error('выбранный кадр не является изображением');
    }
    return trimmed;
  }
  // Кэш на сервере: не тянем через относительный fetch (на телефоне это часто HTML Metro).
  if (isOurProductImagePath(trimmed)) {
    return absoluteApiPath(trimmed);
  }
  const target =
    trimmed.startsWith('file:') || trimmed.startsWith('content:')
      ? trimmed
      : absoluteApiPath(trimmed);
  const res = await fetch(target);
  if (!res.ok) throw new Error(`не удалось прочитать фото (${res.status})`);
  const blob = await res.blob();
  const type = (blob.type || '').toLowerCase();
  if (type && !type.startsWith('image/')) {
    throw new Error('кадр товара не загрузился как изображение — выберите другое фото');
  }
  const dataUrl = await blobToDataUrl(blob);
  if (!/^data:image\//i.test(dataUrl)) {
    throw new Error('кадр товара не загрузился как изображение — выберите другое фото');
  }
  return dataUrl;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('не удалось прочитать фото'));
    reader.readAsDataURL(blob);
  });
}