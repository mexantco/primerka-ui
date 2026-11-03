/** URL для API примерки: https как есть, локальный файл → data URI. */
export async function resolveGarmentImageUrl(url: string): Promise<string> {
  const trimmed = url.trim();
  if (!trimmed) return trimmed;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) return trimmed;
  const res = await fetch(trimmed);
  if (!res.ok) throw new Error(`не удалось прочитать фото (${res.status})`);
  const blob = await res.blob();
  return await blobToDataUrl(blob);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('не удалось прочитать фото'));
    reader.readAsDataURL(blob);
  });
}
