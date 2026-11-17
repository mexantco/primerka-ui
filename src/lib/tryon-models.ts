import type { HealthResponse, TryonModelOption } from '@/lib/types';

/** Запасной каталог, когда health не отдал `models` (нет БД или старый бэкенд). */
export const FALLBACK_TRYON_MODELS: TryonModelOption[] = [
  { id: 'google/gemini-nano-banana-2.1', label: 'Nano Banana 2.1', isDefault: true },
  { id: 'x-ai/grok-imagine-image-2.0', label: 'Grok Imagine' },
  { id: 'qwen/qwen-image-3-pro', label: 'Qwen Image 3' },
  { id: 'bytedance-seed/seedream-5-0-pro', label: 'Seedream 5 Pro' },
  { id: 'bytedance-seed/seedream-5-5', label: 'Seedream 5.5' },
];

export const DEFAULT_TRYON_PRIMARY = FALLBACK_TRYON_MODELS[0].id;
/** Альтернатива по умолчанию — Seedream 5.5: запасной путь, когда основная не вернула кадр. */
export const DEFAULT_TRYON_ALT = 'bytedance-seed/seedream-5-5';

/** Каталог из health; пустой или битый — берём запасной. */
export function tryonModelCatalog(health: Pick<HealthResponse, 'models'>): TryonModelOption[] {
  const raw = health.models;
  if (!Array.isArray(raw) || raw.length === 0) return FALLBACK_TRYON_MODELS;
  const list = raw
    .filter((m) => m && typeof m.model_key === 'string' && m.model_key)
    .map((m) => ({
      id: m.model_key,
      label: (m.label || m.model_key.split('/').pop() || m.model_key).trim(),
      isDefault: !!m.is_default,
      isDefaultAlt: !!m.is_default_alt,
    }));
  return list.length ? dedupeById(list) : FALLBACK_TRYON_MODELS;
}

function dedupeById(list: TryonModelOption[]): TryonModelOption[] {
  const seen = new Set<string>();
  const out: TryonModelOption[] = [];
  for (const m of list) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

/** Человеческая подпись модели для кнопки «Попробовать через …». */
export function tryonModelLabel(id: string, catalog: TryonModelOption[]): string {
  const hit = catalog.find((m) => m.id === id);
  if (hit) return hit.label;
  const tail = id.split('/').pop();
  return tail || id;
}

/** Id основной модели из health (серверный DEFAULT), если каталог пуст. */
export function primaryFromHealth(health: HealthResponse, catalog: TryonModelOption[]): string {
  if (health.tryon_model) return health.tryon_model;
  const def = catalog.find((m) => m.isDefault);
  return def?.id ?? catalog[0]?.id ?? DEFAULT_TRYON_PRIMARY;
}

/** Id альтернативной: `tryon_alt_model` из health (админка), иначе флаг в каталоге, иначе запас. */
export function altFromHealth(health: HealthResponse, catalog: TryonModelOption[]): string {
  const key = health.tryon_alt_model;
  if (key && catalog.some((m) => m.id === key)) return key;
  const flagged = catalog.find((m) => m.isDefaultAlt);
  if (flagged) return flagged.id;
  return health.tryon_seedream_model || DEFAULT_TRYON_ALT;
}
