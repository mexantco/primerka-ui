import AsyncStorage from '@react-native-async-storage/async-storage';

import { dbg } from '@/lib/debug-log';

export const LS_PERSON_HASH = 'primerka_person_hash';
export const LS_ORIGINAL_HASH = 'primerka_original_person_hash';
export const LS_ORIGINAL_BY_PERSON = 'primerka_original_by_person_v1';
export const LS_PRODUCTS = 'primerka_products_v2';
export const LS_LOOKS = 'primerka_looks_v1';
export const LS_SESSION = 'primerka_session_v1';
/** Код приглашения из магазина или буфера: живёт до регистрации, поэтому без скоупа. */
export const LS_PENDING_REFERRAL = 'primerka_pending_referral_v1';
/**
 * Выбор моделей примерки — настройка устройства, без скоупа: переживает
 * выход и сброс локальных данных аккаунта.
 */
export const LS_TRYON_PRIMARY = 'primerka_tryon_primary_v1';
export const LS_TRYON_ALT = 'primerka_tryon_alt_v1';
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Привязка локальных данных к аккаунту: телефон используется как часть ключа.
 * Без неё товары, фото и кэш луков одного пользователя видны другому на том же
 * устройстве. Ставится при загрузке сессии и при входе, снимается при выходе.
 */
let scope: string | null = null;

/** Код приглашения до регистрации: аккаунта ещё нет, поэтому ключ без скоупа. */
export async function readPendingReferral(): Promise<string | null> {
  try {
    const value = await AsyncStorage.getItem(LS_PENDING_REFERRAL);
    const code = (value || '').toUpperCase();
    return code && [...code].every((ch) => CODE_ALPHABET.includes(ch)) ? code : null;
  } catch {
    return null;
  }
}

export async function writePendingReferral(code: string | null): Promise<void> {
  try {
    if (code) await AsyncStorage.setItem(LS_PENDING_REFERRAL, code.toUpperCase());
    else await AsyncStorage.removeItem(LS_PENDING_REFERRAL);
  } catch {
    /* не критично: код можно ввести руками */
  }
}

/** Настройки устройства (модели примерки): без скоупа, переживают выход. */
export async function readDeviceSetting(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function writeDeviceSetting(key: string, value: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key, value);
  } catch {
    /* не критично: выбор переопределится при следующем открытии настроек */
  }
}

export function setStorageScope(phone: string | null): void {
  scope = phone;
  dbg('scope:set', { scope: phone });
}

function scoped(base: string): string {
  return scope ? `${base}:${scope}` : base;
}

/**
 * Читает значение пользователя. Если своего ключа ещё нет, забирает значение
 * из прежнего общего ключа — иначе после обновления потерялись бы товары и фото,
 * сохранённые до привязки к аккаунту.
 */
export async function readUserValue(legacyKey: string): Promise<string | null> {
  const ownKey = scoped(legacyKey);
  const own = await AsyncStorage.getItem(ownKey);
  dbg('read', { key: ownKey, found: own !== null, len: own?.length ?? 0, scope });
  return own;
}

export async function writeUserValue(legacyKey: string, value: string): Promise<void> {
  // Без активного аккаунта не пишем: иначе отложенная запись после выхода
  // ляжет в общий ключ, и его унаследует следующий пользователь.
  if (!scope) {
    dbg('write:skipped-no-scope', { key: legacyKey, len: value.length });
    return;
  }
  dbg('write', { key: scoped(legacyKey), len: value.length });
  await AsyncStorage.setItem(scoped(legacyKey), value);
}

export async function removeUserValue(legacyKey: string): Promise<void> {
  await AsyncStorage.removeItem(scoped(legacyKey));
}

/** Метаданные лука на устройстве: нужны, чтобы галерея открывалась без API. */
export type PersistedLookRow = {
  combo_key: string;
  product_ids?: string[];
  remote_url?: string;
  local_uri?: string | null;
  prompt_preview?: string;
  cost_rub?: number;
  model?: string;
};

function looksKey(phash: string): string {
  return scoped(`${LS_LOOKS}:${phash}`);
}

export async function loadPersistedLooks(
  phash: string,
): Promise<Record<string, PersistedLookRow>> {
  try {
    const raw = await AsyncStorage.getItem(looksKey(phash));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PersistedLookRow>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function savePersistedLooks(
  phash: string,
  rows: Record<string, PersistedLookRow>,
): Promise<void> {
  try {
    await AsyncStorage.setItem(looksKey(phash), JSON.stringify(rows));
  } catch (error) {
    console.warn('primerka: persist looks failed', error);
  }
}

export async function clearPersistedLooks(phash: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(looksKey(phash));
  } catch {
    /* пусто */
  }
}

export type PersistedProducts = {
  products: unknown[];
  lookSelected: string[];
  activeUid: string | null;
  detailOpen: boolean;
};

export async function loadOriginalMap(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(scoped(LS_ORIGINAL_BY_PERSON));
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function saveOriginalMap(map: Record<string, string>): Promise<void> {
  await AsyncStorage.setItem(scoped(LS_ORIGINAL_BY_PERSON), JSON.stringify(map));
}

/** Статика на :8765 пишет в localStorage; Expo web — в AsyncStorage. Подтягиваем при пустом хранилище. */
export function readLegacyBrowserSession(): {
  productsRaw: string | null;
  personHash: string | null;
  originalHash: string | null;
} | null {
  if (typeof globalThis.localStorage === 'undefined') return null;
  const ls = globalThis.localStorage;
  return {
    productsRaw: ls.getItem(LS_PRODUCTS),
    personHash: ls.getItem(LS_PERSON_HASH),
    originalHash: ls.getItem(LS_ORIGINAL_HASH),
  };
}

const LEGACY_KEYS = new Set<string>([
  LS_PRODUCTS,
  LS_PERSON_HASH,
  LS_ORIGINAL_HASH,
  LS_ORIGINAL_BY_PERSON,
]);

/** Ключ лука без привязки к аккаунту: primerka_looks_v1:<hash32>. */
const LEGACY_LOOK = /^primerka_looks_v1:[0-9a-f]{6,40}$/i;

/**
 * Удаляет локальные данные текущего аккаунта и остатки общих ключей.
 * Серверные данные (луки) не затрагиваются — они придут с API.
 */
export async function resetAccountLocalData(): Promise<{ removed: string[] }> {
  const all = await AsyncStorage.getAllKeys();
  const suffix = scope ? `:${scope}` : null;
  const doomed = all.filter((k) => {
    if (!k.startsWith('primerka') || k === LS_SESSION) return false;
    if (suffix && k.endsWith(suffix)) return true;
    return LEGACY_KEYS.has(k) || LEGACY_LOOK.test(k);
  });
  if (doomed.length) await AsyncStorage.multiRemove(doomed);
  dbg('storage:reset-account', { removed: doomed, scope });
  return { removed: doomed };
}
