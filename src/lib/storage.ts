import AsyncStorage from '@react-native-async-storage/async-storage';

export const LS_PERSON_HASH = 'primerka_person_hash';
export const LS_ORIGINAL_HASH = 'primerka_original_person_hash';
export const LS_ORIGINAL_BY_PERSON = 'primerka_original_by_person_v1';
export const LS_PRODUCTS = 'primerka_products_v2';
export const LS_LOOKS = 'primerka_looks_v1';
export const LS_SESSION = 'primerka_session_v1';

/**
 * Привязка локальных данных к аккаунту: телефон используется как часть ключа.
 * Без неё товары, фото и кэш луков одного пользователя видны другому на том же
 * устройстве. Ставится при загрузке сессии и при входе, снимается при выходе.
 */
let scope: string | null = null;

export function setStorageScope(phone: string | null): void {
  scope = phone;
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
  const own = await AsyncStorage.getItem(scoped(legacyKey));
  if (own !== null) return own;
  const legacy = await AsyncStorage.getItem(legacyKey);
  if (legacy === null) return null;
  // Перенос одноразовый: забрали значение — общий ключ убираем. Иначе его же
  // унаследует каждый следующий аккаунт на этом устройстве.
  await AsyncStorage.setItem(scoped(legacyKey), legacy);
  await AsyncStorage.removeItem(legacyKey);
  return legacy;
}

export async function writeUserValue(legacyKey: string, value: string): Promise<void> {
  // Без активного аккаунта не пишем: иначе отложенная запись после выхода
  // ляжет в общий ключ, и его унаследует следующий пользователь.
  if (!scope) return;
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
    let raw = await AsyncStorage.getItem(looksKey(phash));
    if (!raw) {
      // Кэш, сохранённый до привязки к аккаунту: переносим на текущего пользователя.
      raw = await AsyncStorage.getItem(`${LS_LOOKS}:${phash}`);
      if (raw) {
        await AsyncStorage.setItem(looksKey(phash), raw);
        await AsyncStorage.removeItem(`${LS_LOOKS}:${phash}`);
      }
    }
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
