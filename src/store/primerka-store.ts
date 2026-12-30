import { create } from 'zustand';

import { dbg } from '@/lib/debug-log';

import {
  deleteLook,
  deletePerson,
  fetchHealth,
  fetchLookCache,
  fetchMe,
  fetchMediaToken,
  fetchPersons,
  fetchProducts,
  pushProducts,
  cacheProductImage,
  deleteProductOnServer,
  enhancePhoto,
  getBalance,
  importProductCard,
  lookIsCached,
  setActivePersonOnServer,
  setProductSelectedIndex,
  lookCacheImageUrl,
  resolveMediaUrl,
  personImageUrl,
  isOutOfCredits,
  resolveProduct,
  resolveProductId,
  runTryon,
  uploadPerson,
  uploadProductImage,
  type UploadPart,
} from '@/lib/api';
import { comboKey } from '@/lib/combo';
import { MAX_LOOK, TRYON_FETCH_MS, getApiBase } from '@/lib/config';
import type { ImportedCard } from '@/components/primerka/card-import-webview';
import { isProviderNoImageError, isTransientTryonError } from '@/lib/api-message';
import { describeError } from '@/lib/errors';
import { showToast } from '@/components/primerka/toast';
import { GARMENT_SLOT_LABELS, duplicateLookSlotsWarning, isLikelyNonWearable } from '@/lib/garment';
import { resolveGarmentImageUrl } from '@/lib/garment-image-url';
import { productSelectedImage } from '@/lib/product-image';
import {
  LS_ORIGINAL_HASH,
  LS_PERSON_HASH,
  LS_PRODUCTS,
  LS_TRYON_ALT,
  LS_TRYON_PRIMARY,
  readDeviceSetting,
  readUserValue,
  removeUserValue,
  writeDeviceSetting,
  writeUserValue,
  clearPersistedLooks,
  loadOriginalMap,
  loadPersistedLooks,
  readLegacyBrowserSession,
  saveOriginalMap,
  savePersistedLooks,
  type PersistedLookRow,
} from '@/lib/storage';
import {
  FALLBACK_TRYON_MODELS,
  altFromHealth,
  primaryFromHealth,
  tryonModelCatalog,
  tryonModelLabel,
} from '@/lib/tryon-models';
import {
  cacheLookImage,
  deleteCachedLook,
  deleteCachedPerson,
  getCachedLookUri,
  lookImageVersion,
} from '@/lib/look-media';
import type {
  EnhanceQuality,
  EnhanceResult,
  LookCacheRow,
  ModelPrices,
  Product,
  ProductCard,
  TryonModelOption,
} from '@/lib/types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

function newUid(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

let tryonGen = 0;

function lookHasImage(row?: LookCacheRow | null): boolean {
  return !!(row?.image_url || row?.image_base64);
}

/** Снимок карты луков для AsyncStorage: серверный адрес нужен, чтобы перекачать картинку. */
function toPersistedLooks(cache: Record<string, LookCacheRow>): Record<string, PersistedLookRow> {
  const out: Record<string, PersistedLookRow> = {};
  for (const [ck, row] of Object.entries(cache)) {
    const local = row.image_url?.startsWith('file:') ? row.image_url : null;
    out[ck] = {
      combo_key: ck,
      product_ids: row.product_ids,
      remote_url: row.remote_url,
      local_uri: local,
      prompt_preview: row.prompt_preview,
      cost_rub: row.cost_rub,
      model: row.model,
    };
  }
  return out;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Слева направо: новые → старые. Старые записи без addedAt уезжают вправо. */
function normalizeProducts(list: Product[]): Product[] {
  const now = Date.now();
  let legacy = 0;
  const mapped = list.map((p) =>
    p.addedAt != null && Number.isFinite(p.addedAt)
      ? p
      : { ...p, addedAt: now - 86_400_000 - legacy++ },
  );
  return mapped.sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0));
}

function filePart(uri: string | undefined, name: string): UploadPart | null {
  if (!uri || uri.startsWith('blob:') || uri.startsWith('data:')) return null;
  return { uri, name, type: 'image/jpeg' };
}

/**
 * Локальную картинку (file/content/blob от пикера) превращаем в сжатый data-URI:
 * временные URI пикера умирают после перезапуска, а data-URI живёт в AsyncStorage,
 * отдаётся в <Image> и уходит в генерацию без чтения файла.
 */
async function toDurableDataUri(uri: string): Promise<string> {
  if (!uri || uri.startsWith('data:') || /^https?:\/\//i.test(uri)) return uri;
  try {
    const out = await manipulateAsync(uri, [{ resize: { width: 1280 } }], {
      compress: 0.82,
      format: SaveFormat.JPEG,
      base64: true,
    });
    return out.base64 ? `data:image/jpeg;base64,${out.base64}` : out.uri;
  } catch (error) {
    console.warn('primerka: toDurableDataUri failed', error);
    return uri;
  }
}

function isLocalImageUri(uri: string | undefined): boolean {
  return !!uri && !uri.startsWith('data:') && !/^https?:\/\//i.test(uri);
}

/** Старые товары с временными URI пикера → data-URI, пока исходный файл ещё читается. */
async function migrateLocalProductImages(
  list: Product[],
): Promise<{ products: Product[]; changed: boolean }> {
  let changed = false;
  const products = await Promise.all(
    list.map(async (p) => {
      const images = p.images || [];
      if (!images.some(isLocalImageUri)) return p;
      const next = [...images];
      for (let i = 0; i < next.length; i += 1) {
        if (!isLocalImageUri(next[i])) continue;
        const converted = await toDurableDataUri(next[i]);
        if (converted !== next[i]) {
          next[i] = converted;
          changed = true;
        }
      }
      const selIdx = p.selectedUrl ? images.indexOf(p.selectedUrl) : -1;
      if (next.some(isLocalImageUri)) {
        // Файл пикера недоступен — URI остался временным, картинка не отобразится.
        console.warn('primerka: не восстановлено фото товара', p.card?.title, next.filter(isLocalImageUri)[0]);
      }
      return {
        ...p,
        images: next,
        selectedUrl: selIdx >= 0 ? next[selIdx] : next[0],
      };
    }),
  );
  return { products, changed };
}

export type StageFocus = '__original__' | string;

type PrimerkaState = {
  hydrated: boolean;
  products: Product[];
  lookSelected: string[];
  activeUid: string | null;
  detailOpen: boolean;
  addMode: boolean;
  personHash: string | null;
  originalHash: string | null;
  personOnServer: boolean;
  personPreviewUri: string | null;
  lookCache: Record<string, LookCacheRow>;
  stageFocus: StageFocus;
  pinPersonPreview: boolean;
  holdOriginalActive: boolean;
  expandedCacheKey: string | null;
  tryonGrokModel: string;
  tryonQwenModel: string;
  tryonSeedreamModel: string;
  /** Каталог моделей для настроек (health.models или запасной). */
  tryonModelCatalog: TryonModelOption[];
  /** Основная модель генерации — выбор пользователя, по умолчанию серверный DEFAULT. */
  tryonPrimaryModel: string;
  /** Альтернативная: подставляется кнопкой при неудаче. По умолчанию Seedream. */
  tryonAltModel: string;
  tryonFailComboKey: string | null;
  tryonFailKind: string | null;
  /** Модель, на которой идёт автоматический повтор после отказа провайдера. */
  tryonRetryModel: string | null;
  tryonMsg: string;
  tryonMsgKind: 'err' | 'warn' | 'ok' | '';
  stageImageUri: string | null;
  apiReachable: boolean;
  routeraiOk: boolean;
  tryonBusy: boolean;
  /** Остаток кредитов на сервере; null — ещё не запрашивали. */
  credits: number | null;
  /** Цена лука в кредитах по числу вещей (основная модель) — для подсказки перед генерацией. */
  prices: Record<string, number> | null;
  /** тот же прайс, но по моделям: выбранная модель может стоить дороже */
  modelPrices: ModelPrices[] | null;
  /** Цена восстановления кадра по тарифам: {"2k": 7, "4k": 11}. Пусто — цену
   * ещё не читали, тогда кнопки тарифов показываем без подписи о списании. */
  enhancePrices: Record<string, number> | null;
  /** Идёт восстановление кадра: тариф, который сейчас считается, или null. */
  enhanceBusy: EnhanceQuality | null;
  /** Кадры, которые уже восстановлены: hash → кадр до восстановления. По карте видно
   * и что кадр улучшен (кнопку на нём не показываем), и что показать по «Оригиналу». */
  enhancedFrom: Record<string, string>;
  /** Сколько вещей в луке разрешено. Приходит с балансом: это настройка админки,
   * поэтому до ответа сервера живёт значение по умолчанию, а не своё. */
  maxItems: number;
  /** 402 от генерации: экран сам поднимет шит пополнения. */
  needTopup: boolean;
};

type PrimerkaActions = {
  bootstrap: () => Promise<void>;
  persistProducts: () => Promise<void>;
  setAddMode: (v: boolean) => void;
  closeProductPanel: () => void;
  openProduct: (uid: string | null, opts?: { toggle?: boolean; expanded?: boolean }) => void;
  toggleLook: (uid: string, force?: boolean) => boolean;
  getProduct: (uid: string) => Product | undefined;
  activeForLook: () => Product[];
  currentProductIds: () => string[];
  syncStageFromSelection: () => void;
  showPersonOriginal: () => void;
  showResultRow: (
    row: LookCacheRow,
    ck: string,
    opts?: { selectProducts?: boolean; refreshImage?: boolean },
  ) => void;
  selectProductsForLook: (ck: string) => void;
  loadCacheForPerson: () => Promise<void>;
  activatePerson: (phash: string) => Promise<void>;
  /** Перечитать баланс и прайс: цены меняются в админке без обновления приложения. */
  refreshBalance: () => Promise<void>;
  enhancePerson: (quality: EnhanceQuality) => Promise<EnhanceResult | null>;
  applyCroppedUpload: (
    cropped: UploadPart,
    source: UploadPart | null,
    isNew: boolean,
    files?: { previewUri?: string; sourceUri?: string },
  ) => Promise<string | null>;
  deleteSavedPerson: (phash: string) => Promise<void>;
  removePersonFromMaps: (phash: string) => Promise<void>;
  resolveNewProduct: (url: string) => Promise<string | void>;
  /** Карточка разобрана на устройстве (Lamoda через WebView) — доводим её на сервере. */
  importNewProduct: (url: string, card: ImportedCard) => Promise<string | void>;
  /** Общий хвост обоих путей: положить карточку в список и синхронизировать. */
  placeCard: (url: string, card: ProductCard & { images?: string[] }) => Promise<string | void>;
  addManualProduct: (imageUri: string, linkUrl?: string, category?: string) => Promise<void>;
  /** Сменить категорию уже добавленного товара: от неё зависит метка в промпте. */
  setProductCategory: (uid: string, slot: string) => Promise<void>;
  syncProductsFromLooks: () => Promise<void>;
  selectProductImage: (uid: string, url: string) => void;
  /** Скопировать выбранный кадр товара к себе (маркетплейсный CDN не вечен). */
  cacheSelectedImage: (uid: string, source?: string) => Promise<void>;
  deleteProduct: (uid: string) => void;
  tryOnNow: (uid: string) => Promise<void>;
  runTryonRequest: (opts?: {
    model?: string;
    bypassCache?: boolean;
    promptExtra?: string;
    /** Уже перезапускались на альтернативной модели — второй раз не уходим. */
    retriedWithAlt?: boolean;
  }) => Promise<void>;
  /** Сохранить выбор основной и альтернативной модели (настройки устройства). */
  setTryonModels: (primary: string, alt: string) => Promise<void>;
  deleteCurrentLook: () => Promise<void>;
  setHoldOriginal: (active: boolean) => void;
  setExpandedCacheKey: (ck: string | null) => void;
  setStageFocus: (f: StageFocus) => void;
  slotWarning: () => string | null;
  /** Выход: снимаем пользовательские данные из памяти, чтобы их не увидел следующий аккаунт. */
  resetUserData: () => void;
};

/** Товар уходит на сервер сразу после изменения; офлайн — молча остаётся локально. */
async function syncProductToServer(product: Product): Promise<void> {
  if ((product.images || []).some(isLocalImageUri)) {
    // Ссылка вида content:// на другом устройстве не откроется — такой товар
    // сначала должен перезалить фото, иначе сервер сохранит мусор.
    dbg('product:sync-skipped-local-photo', { uid: product.uid });
    return;
  }
  try {
    await pushProducts([product]);
    dbg('product:synced', { uid: product.uid });
  } catch (e) {
    dbg('product:sync-failed', { uid: product.uid, error: String(e) });
  }
}

async function removeProductOnServer(uid: string): Promise<void> {
  try {
    await deleteProductOnServer(uid);
    dbg('product:deleted-on-server', { uid });
  } catch (e) {
    dbg('product:delete-failed', { uid, error: String(e) });
  }
}

export const usePrimerkaStore = create<PrimerkaState & PrimerkaActions>((set, get) => ({
  hydrated: false,
  products: [],
  lookSelected: [],
  activeUid: null,
  detailOpen: false,
  addMode: false,
  personHash: null,
  originalHash: null,
  personOnServer: false,
  personPreviewUri: null,
  lookCache: {},
  stageFocus: '__original__',
  pinPersonPreview: false,
  holdOriginalActive: false,
  expandedCacheKey: null,
  tryonGrokModel: 'x-ai/grok-imagine-image-2.0',
  tryonQwenModel: 'qwen/qwen-image-3-pro',
  tryonSeedreamModel: 'bytedance-seed/seedream-5-5',
  tryonModelCatalog: FALLBACK_TRYON_MODELS,
  tryonPrimaryModel: FALLBACK_TRYON_MODELS[0].id,
  tryonAltModel: 'bytedance-seed/seedream-5-5',
  tryonFailComboKey: null,
  tryonFailKind: null,
  tryonRetryModel: null,
  tryonMsg: '',
  tryonMsgKind: '',
  stageImageUri: null,
  apiReachable: true,
  routeraiOk: true,
  tryonBusy: false,
  credits: null,
  prices: null,
  modelPrices: null,
  enhancePrices: null,
  enhanceBusy: null,
  enhancedFrom: {},
  maxItems: MAX_LOOK,
  needTopup: false,

  getProduct: (uid) => get().products.find((p) => p.uid === uid),

  activeForLook: () =>
    get()
      .lookSelected.map((uid) => get().products.find((p) => p.uid === uid))
      .filter((p): p is Product => !!p && !!p.card && !!p.selectedUrl),

  currentProductIds: () => get().activeForLook().map((p) => p.card.id),

  persistProducts: async () => {
    const { products, lookSelected, activeUid, detailOpen } = get();
    try {
      await writeUserValue(
        LS_PRODUCTS,
        JSON.stringify({ products, lookSelected, activeUid, detailOpen }),
      );
    } catch (error) {
      // Квота хранилища: data-URI ручных товаров крупные — не роняем приложение.
      console.warn('primerka: persist products failed', error);
    }
  },

  bootstrap: async () => {
    // Дамп ключей: сразу видно, под каким префиксом лежат данные пользователей.
    try {
      const all = await AsyncStorage.getAllKeys();
      const mine = all.filter((k) => k.startsWith('primerka'));
      const sizes = await AsyncStorage.multiGet(mine);
      dbg('storage:dump', {
        keys: sizes.map(([k, v]) => `${k}=${v?.length ?? 0}`),
      });
      dbg('bootstrap:start', { hydrated: get().hydrated });
    } catch (e) {
      dbg('storage:dump-failed', { error: String(e) });
    }
    try {
      // Куда именно стучится приложение и чем закончился первый запрос: без этих
      // двух строк «висит на лоадере» невозможно отличить от «адрес недоступен».
      dbg('api:base', { base: getApiBase() });
      // Токен картинок нужен раньше первого кадра: без него /api/person/... даёт 403.
      const t0 = Date.now();
      await fetchMediaToken();
      dbg('api:media-token', { ms: Date.now() - t0 });
      // Цена и остаток: нужны, чтобы показать «спишется N кредитов» до нажатия.
      try {
        const balance = await getBalance();
        set({
          credits: balance.credits,
          prices: balance.price_sheet ?? null,
          modelPrices: balance.model_prices ?? null,
          enhancePrices: balance.enhance_prices ?? null,
          maxItems: balance.max_items ?? get().maxItems,
        });
      } catch {
        /* без баланса экран всё равно открываем */
      }
      const health = await fetchHealth();
      const routeraiOk = !!health.routerai;
      const catalog = tryonModelCatalog(health);
      const [savedPrimary, savedAlt] = await Promise.all([
        readDeviceSetting(LS_TRYON_PRIMARY),
        readDeviceSetting(LS_TRYON_ALT),
      ]);
      const primary =
        savedPrimary && catalog.some((m) => m.id === savedPrimary)
          ? savedPrimary
          : primaryFromHealth(health, catalog);
      const alt =
        savedAlt && catalog.some((m) => m.id === savedAlt) ? savedAlt : altFromHealth(health, catalog);
      set({
        apiReachable: true,
        tryonGrokModel: health.tryon_grok_model || get().tryonGrokModel,
        tryonQwenModel: health.tryon_qwen_model || get().tryonQwenModel,
        tryonSeedreamModel: health.tryon_seedream_model || get().tryonSeedreamModel,
        tryonModelCatalog: catalog,
        tryonPrimaryModel: primary,
        tryonAltModel: alt,
        routeraiOk,
      });
      if (!routeraiOk) {
        showToast(
          'Нет ключа RouterAI (routerai_key.txt или ROUTERAI_API_KEY) — примерка не работает.',
        );
      }
    } catch {
      set({ apiReachable: false, routeraiOk: false });
      showToast('Нет связи с сервером');
    }
    try {
      let raw = await readUserValue(LS_PRODUCTS);
      if (!raw && Platform.OS === 'web') {
        const legacy = readLegacyBrowserSession();
        if (legacy?.productsRaw) {
          raw = legacy.productsRaw;
          await writeUserValue(LS_PRODUCTS, raw);
        }
      }
      if (raw) {
        const data = JSON.parse(raw) as {
          products?: Product[];
          lookSelected?: string[];
          activeUid?: string | null;
          detailOpen?: boolean;
        };
        if (Array.isArray(data.products)) {
          const migrated = await migrateLocalProductImages(data.products);
          set({
            products: normalizeProducts(migrated.products),
            lookSelected: (data.lookSelected || []).filter((uid) =>
              data.products!.some((p) => p.uid === uid),
            ),
            activeUid: data.activeUid && data.products.some((p) => p.uid === data.activeUid)
              ? data.activeUid
              : null,
            detailOpen: !!data.detailOpen && !!data.activeUid,
          });
          dbg('products:restored', {
            count: get().products.length,
            uids: get().products.map((p) => p.uid).slice(0, 6),
          });
          if (migrated.changed) void get().persistProducts();
        }
      }
    } catch {
      /* ignore */
    }
    // Товары: сервер — источник истины. Если на сервере пусто, а локально есть
    // (первый запуск после переноса на сервер) — заливаем локальный список.
    try {
      const remote = await fetchProducts();
      const local = get().products;
      dbg('products:from-server', { count: remote.length, local: local.length });
      const remoteUids = new Set(remote.map((p) => p.uid));
      // Локальные товары, которых нет на сервере: добавлены офлайн или до переноса.
      const localOnly = local.filter((p) => !remoteUids.has(p.uid));
      if (remote.length) {
        set({ products: normalizeProducts([...remote, ...localOnly]) });
        void get().persistProducts();
        get().syncStageFromSelection();
        if (localOnly.length) {
          await pushProducts(localOnly);
          dbg('products:pushed-local-only', { count: localOnly.length });
        }
      } else if (local.length) {
        await pushProducts(local);
        dbg('products:pushed-local', { count: local.length });
      }
    } catch (e) {
      dbg('products:sync-failed', { error: String(e) });
    }
    try {
      let saved = await readUserValue(LS_PERSON_HASH);
      if (!saved && Platform.OS === 'web') {
        const legacy = readLegacyBrowserSession();
        if (legacy?.personHash) {
          saved = legacy.personHash;
          await writeUserValue(LS_PERSON_HASH, saved);
          if (legacy.originalHash) {
            await writeUserValue(LS_ORIGINAL_HASH, legacy.originalHash);
          }
        }
      }
      if (!saved) {
        try {
          const me = await fetchMe();
          if (me.active_person_hash) {
            saved = me.active_person_hash;
            await writeUserValue(LS_PERSON_HASH, saved);
            dbg('person:active-from-server', { saved });
          }
        } catch {
          /* профиль могли ещё не синхронизировать */
        }
      }
      // Список фото читаем всегда: по нему видно, какие кадры уже восстановлены —
      // на них приложение не предлагает восстановление второй раз.
      const persons = await fetchPersons().catch(() => []);
      dbg('persons:from-api', {
        count: persons.length,
        hashes: persons.map((p) => p.person_hash),
      });
      set({
        enhancedFrom: Object.fromEntries(
          persons
            .filter((p) => p.enhanced && p.enhanced_from)
            .map((p) => [p.person_hash, p.enhanced_from as string]),
        ),
      });
      // Фото могло исчезнуть с сервера (удалили с другого устройства, файл потерян),
      // а хеш в профиле остаться: приложение тогда показывало пустой блок результата
      // с живыми кнопками «Оригинал» и «Улучшить». Верим списку фото, а не хешу.
      const photosOnServer = new Set(
        persons.filter((p) => p.has_image).map((p) => p.person_hash),
      );
      if (saved && !photosOnServer.has(saved)) {
        dbg('person:gone-on-server', { saved });
        await removeUserValue(LS_PERSON_HASH);
        saved = null;
      }
      if (!saved && persons.length) {
        const best = persons
          .filter((p) => p.has_image)
          .sort((a, b) => (b.cached_combos || 0) - (a.cached_combos || 0))[0];
        if (best) {
          saved = best.person_hash;
          await writeUserValue(LS_PERSON_HASH, saved);
        }
      }
      if (saved) {
        const map = await loadOriginalMap();
        const original = map[saved] || saved;
        set({
          personHash: saved,
          originalHash: original,
          personOnServer: true,
        });
        await writeUserValue(LS_ORIGINAL_HASH, original);
        try {
          await get().loadCacheForPerson();
        } catch {
          /* API может быть недоступен — UI всё равно открываем */
        }
      }
      get().syncStageFromSelection();
      if (!get().products.length) {
        void get().syncProductsFromLooks();
      }
      // Офлайн: фото персоны с API не откроется — сразу показываем первый локальный лук.
      if (!get().apiReachable && get().stageFocus === '__original__' && !get().personPreviewUri) {
        const looks = Object.entries(get().lookCache).filter(([, row]) => lookHasImage(row));
        if (looks.length) {
          looks.sort(([a], [b]) => a.localeCompare(b));
          const [ck, row] = looks[0];
          get().showResultRow(row, ck, { selectProducts: true });
        }
      }
    } finally {
      set({ hydrated: true });
    }
  },

  syncProductsFromLooks: async () => {
    const ids = new Set<string>();
    const collect = (ck: string, row?: { product_ids?: string[] }) => {
      const fromRow = row?.product_ids?.length ? row.product_ids : ck.split('+');
      for (const id of fromRow) {
        if (id) ids.add(String(id));
      }
    };
    for (const [ck, row] of Object.entries(get().lookCache)) collect(ck, row);
    try {
      const persons = await fetchPersons();
      for (const person of persons) {
        const entries = await fetchLookCache(person.person_hash);
        for (const entry of entries) collect(entry.combo_key, entry);
      }
    } catch {
      /* сеть */
    }
    const known = new Set(get().products.map((p) => p.card.id));
    const added: Product[] = [];
    let addedAt = Date.now();
    for (const id of ids) {
      if (known.has(id)) continue;
      try {
        const card = (await resolveProductId(id)) as Product['card'] & { images?: string[] };
        const images = card.images || [];
        added.push({
          uid: newUid(),
          card,
          images,
          selectedUrl: images[0],
          pickInfo: 'Восстановлено из кеша луков.',
          addedAt: addedAt++,
        });
        known.add(id);
      } catch {
        /* артикул недоступен */
      }
    }
    if (!added.length) {
      const focus = get().stageFocus;
      if (focus && focus !== '__original__') get().selectProductsForLook(focus);
      return;
    }
    set({ products: normalizeProducts([...get().products, ...added]) });
    await get().persistProducts();
    void pushProducts(added).catch(() => {
      dbg('products:sync-failed', { count: added.length });
    });
    const focus = get().stageFocus;
    if (focus && focus !== '__original__') get().selectProductsForLook(focus);
    else get().syncStageFromSelection();
  },

  loadCacheForPerson: async () => {
    const ph = get().personHash;
    if (!ph) return;

    let entries: LookCacheRow[] | null = null;
    try {
      entries = await fetchLookCache(ph);
    } catch {
      entries = null;
    }

    // API недоступен (взломанный прод, нет сети) — показываем то, что уже лежит на устройстве.
    if (!entries) {
      const saved = await loadPersistedLooks(ph);
      const restored: Record<string, LookCacheRow> = {};
      for (const [ck, row] of Object.entries(saved)) {
        const local = await getCachedLookUri(ph, ck);
        // Картинки на устройстве нет — лука тоже нет. Иначе строка возвращалась
        // бы с удалённым файлом (или с мёртвым remote_url) и давала в галерее
        // пустую клетку, хотя показать там нечего.
        if (!local) continue;
        restored[ck] = {
          combo_key: ck,
          product_ids: row.product_ids,
          remote_url: row.remote_url,
          image_url: local,
          cached: true,
          prompt_preview: row.prompt_preview,
          cost_rub: row.cost_rub,
          model: row.model,
        };
      }
      set({ lookCache: restored });
      return;
    }

    const cache: Record<string, LookCacheRow> = {};
    for (const e of entries) {
      if (!e.combo_key) continue;
      // Адрес берём у сервера: в нём версия, иначе телефон перепроверяет картинку каждый раз.
      const remote = resolveMediaUrl(e.image_url) ?? lookCacheImageUrl(ph, e.combo_key);
      // Локальную копию ищем строго той же версии: после перегенерации сервер
      // отдаёт новый «?v=», и старая картинка на устройстве уже не подходит.
      const local = await getCachedLookUri(ph, e.combo_key, lookImageVersion(remote));
      cache[e.combo_key] = {
        ...e,
        remote_url: remote,
        image_url: local ?? remote,
        cached: true,
      };
    }
    set({ lookCache: cache });
    void savePersistedLooks(ph, toPersistedLooks(cache));

    // Докачиваем недостающие картинки, чтобы следующий запуск открывался без API.
    void (async () => {
      let downloaded = false;
      for (const ck of Object.keys(cache)) {
        const row = get().lookCache[ck];
        if (!row || row.image_url?.startsWith('file:')) continue;
        const remote = row.remote_url ?? lookCacheImageUrl(ph, ck);
        const local = await cacheLookImage(ph, ck, remote);
        if (!local) continue;
        const next = { ...get().lookCache };
        if (!next[ck]) continue;
        next[ck] = { ...next[ck], image_url: local };
        set({ lookCache: next });
        downloaded = true;
      }
      if (downloaded) void savePersistedLooks(ph, toPersistedLooks(get().lookCache));
    })();
  },

  showPersonOriginal: () => {
    const { personHash, personPreviewUri } = get();
    if (personPreviewUri) {
      set({ stageImageUri: personPreviewUri, stageFocus: '__original__' });
      return;
    }
    if (personHash) {
      set({
        stageImageUri: personImageUrl(personHash, Date.now()),
        stageFocus: '__original__',
      });
      return;
    }
    // Ни фото, ни превью: показывать нечего, значит сцену надо погасить, а не
    // оставлять в ней то, что было до смены аккаунта.
    if (get().stageImageUri) dbg('stage:cleared-no-person');
    set({ stageImageUri: null, stageFocus: '__original__' });
  },

  showResultRow: (row, ck, opts) => {
    const uri = resolveMediaUrl(
      row.image_url || (row.image_base64 ? `data:image/jpeg;base64,${row.image_base64}` : null),
    );
    if (!uri) return;
    if (opts?.selectProducts) get().selectProductsForLook(ck);
    const sameFocus = get().stageFocus === ck;
    const stageImageUri =
      sameFocus && !opts?.refreshImage
        ? get().stageImageUri
        : uri.includes('?')
          ? `${uri}&t=${Date.now()}`
          : `${uri}?t=${Date.now()}`;
    set({
      stageImageUri,
      stageFocus: ck,
      tryonFailComboKey: null,
      tryonFailKind: null,
      pinPersonPreview: false,
      holdOriginalActive: false,
      tryonMsg: '',
      tryonMsgKind: '',
    });
  },

  selectProductsForLook: (ck) => {
    const row = get().lookCache[ck];
    const ids = (row?.product_ids?.length ? row.product_ids : ck.split('+'))
      .map((id) => String(id))
      .filter(Boolean);
    const uids: string[] = [];
    for (const id of ids) {
      const p = get().products.find((x) => String(x.card.id) === id);
      if (p && uids.length < get().maxItems && !uids.includes(p.uid)) uids.push(p.uid);
    }
    if (!uids.length) return;
    // Товары лука встают в начало списка своим порядком: иначе их всё равно
    // пришлось бы искать скроллом, а впереди висят чужие позиции. Комбинация
    // от порядка списка не зависит — её задаёт lookSelected.
    const inLook = uids
      .map((uid) => get().products.find((p) => p.uid === uid))
      .filter((p): p is Product => !!p);
    const rest = get().products.filter((p) => !uids.includes(p.uid));
    set({
      products: [...inLook, ...rest],
      lookSelected: uids,
      activeUid: uids[0],
      detailOpen: false,
      addMode: false,
      holdOriginalActive: false,
    });
  },

  syncStageFromSelection: () => {
    const ids = get().currentProductIds();
    const ck = ids.length ? comboKey(ids) : '';
    const cached = ck ? get().lookCache[ck] : null;
    const hasImg = !!(cached?.image_url || cached?.image_base64);

    if (!ids.length) {
      set({ stageFocus: '__original__', holdOriginalActive: false });
      get().showPersonOriginal();
      return;
    }
    if (hasImg && !get().pinPersonPreview) {
      get().showResultRow(cached!, ck);
      return;
    }
    get().showPersonOriginal();
  },

  setAddMode: (v) => {
    set({ addMode: v, activeUid: v ? null : get().activeUid });
    get().persistProducts();
    get().syncStageFromSelection();
  },

  closeProductPanel: () => {
    if (!get().addMode && !get().detailOpen) return;
    set({ addMode: false, detailOpen: false });
    get().persistProducts();
  },

  openProduct: (uid, opts) => {
    if (!uid) return;
    const toggle = opts?.toggle;
    const expanded = opts?.expanded;
    if (expanded) {
      set({ activeUid: uid, detailOpen: false, addMode: false });
      get().persistProducts();
      get().syncStageFromSelection();
      return;
    }
    if (toggle && get().activeUid === uid) {
      set({ detailOpen: !get().detailOpen });
    } else {
      set({ activeUid: uid, detailOpen: true, addMode: false });
    }
    get().persistProducts();
    get().syncStageFromSelection();
  },

  toggleLook: (uid, force) => {
    const on = force !== undefined ? force : !get().lookSelected.includes(uid);
    set({ pinPersonPreview: false });
    if (on) {
      if (get().lookSelected.includes(uid)) return true;
      const max = get().maxItems;
      if (get().lookSelected.length >= max) {
        // Тост, а не сообщение в блоке результата: лимит — это ответ на нажатие,
        // а не состояние примерки.
        showToast(`Можно выбрать максимум ${max} ${max === 1 ? 'вещь' : 'вещи'} в луке`);
        return false;
      }
      const p = get().getProduct(uid);
      if (!p?.selectedUrl) {
        set({ tryonMsg: 'Сначала выберите кадр товара.', tryonMsgKind: 'err' });
        return false;
      }
      set({ lookSelected: [...get().lookSelected, uid] });
    } else {
      set({ lookSelected: get().lookSelected.filter((id) => id !== uid) });
    }
    get().persistProducts();
    get().syncStageFromSelection();
    return true;
  },

  activatePerson: async (phash) => {
    void setActivePersonOnServer(phash).catch(() => {
      dbg('person:active-sync-failed', { phash });
    });
    const map = await loadOriginalMap();
    set({
      personHash: phash,
      originalHash: map[phash] || phash,
      personOnServer: true,
      personPreviewUri: null,
      lookCache: {},
      stageFocus: '__original__',
      expandedCacheKey: null,
      holdOriginalActive: false,
    });
    await writeUserValue(LS_PERSON_HASH, phash);
    await get().loadCacheForPerson();
    get().syncStageFromSelection();
  },

  refreshBalance: async () => {
    try {
      const balance = await getBalance();
      set({
        credits: balance.credits,
        prices: balance.price_sheet ?? get().prices,
        modelPrices: balance.model_prices ?? get().modelPrices,
        enhancePrices: balance.enhance_prices ?? get().enhancePrices,
        maxItems: balance.max_items ?? get().maxItems,
      });
    } catch (error) {
      // Без прайса подписи о списании просто не показываем: сама цена списания
      // считается на сервере, поэтому на действие это не влияет.
      dbg('balance:refresh-failed', { error: describeError(error) });
    }
  },

  enhancePerson: async (quality) => {
    const phash = get().personHash;
    if (!phash) {
      showToast('Сначала выберите фото.');
      return null;
    }
    set({ enhanceBusy: quality });
    try {
      const data = await enhancePhoto({ personHash: phash, quality });
      if (typeof data.balance === 'number') set({ credits: data.balance });
      // Новый кадр уже восстановлен: кнопки на нём больше быть не должно, а «Оригинал»
      // на нём показывает кадр до восстановления.
      set({
        enhancedFrom: { ...get().enhancedFrom, [data.person_hash]: data.source_hash },
      });
      // Удержание «Оригинал» на восстановленном фото должно показывать кадр до
      // восстановления — ту же связь, что и у загруженного фото с исходником.
      try {
        const map = await loadOriginalMap();
        map[data.person_hash] = data.source_hash;
        await saveOriginalMap(map);
      } catch (error) {
        console.warn('primerka: enhance original map', describeError(error), error);
      }
      // Результат — отдельное фото человека: делаем его текущим, иначе пользователь
      // не увидит, за что заплатил, а старое фото остаётся в списке.
      await get().activatePerson(data.person_hash);
      showToast(
        data.cached
          ? 'Такая версия уже была готова — кредиты не списаны'
          : 'Готово: фото добавлено в «свои фото»',
      );
      return data;
    } catch (e) {
      if (isOutOfCredits(e)) {
        set({ needTopup: true });
        showToast(e);
        return null;
      }
      showToast(e);
      return null;
    } finally {
      set({ enhanceBusy: null });
    }
  },

  removePersonFromMaps: async (phash) => {
    const map = await loadOriginalMap();
    const mappedSource = map[phash];
    delete map[phash];
    for (const k of Object.keys(map)) {
      if (map[k] === phash) delete map[k];
    }
    await saveOriginalMap(map);
    const current = get().personHash;
    const staleOriginal =
      get().originalHash === phash || (!!mappedSource && get().originalHash === mappedSource);
    if (staleOriginal) {
      const nextOriginal = current && current !== phash ? map[current] || current : null;
      set({ originalHash: nextOriginal });
      if (nextOriginal) await writeUserValue(LS_ORIGINAL_HASH, nextOriginal);
      else await removeUserValue(LS_ORIGINAL_HASH);
    }
    const ls = await readUserValue(LS_ORIGINAL_HASH);
    if (ls === phash || (mappedSource && ls === mappedSource)) {
      const keep = get().originalHash;
      if (keep) await writeUserValue(LS_ORIGINAL_HASH, keep);
      else await removeUserValue(LS_ORIGINAL_HASH);
    }
  },

  deleteSavedPerson: async (phash) => {
    await deletePerson(phash);
    await deleteCachedPerson(phash);
    await clearPersistedLooks(phash);
    await get().removePersonFromMaps(phash);
    if (get().personHash === phash) {
      await removeUserValue(LS_PERSON_HASH);
      set({
        personHash: null,
        personOnServer: false,
        lookCache: {},
        personPreviewUri: null,
        stageImageUri: null,
      });
      get().syncStageFromSelection();
    }
  },

  applyCroppedUpload: async (cropped, source, isNew, files) => {
    const previous = {
      personHash: get().personHash,
      originalHash: get().originalHash,
      personOnServer: get().personOnServer,
      personPreviewUri: get().personPreviewUri,
      stageImageUri: get().stageImageUri,
      stageFocus: get().stageFocus,
      pinPersonPreview: get().pinPersonPreview,
      holdOriginalActive: get().holdOriginalActive,
      lookCache: get().lookCache,
    };
    const personPart = filePart(files?.previewUri, 'person.jpg') || cropped;
    const sourcePart = filePart(files?.sourceUri, 'source.jpg') || source;
    let data: { person_hash: string; source_hash?: string };
    try {
      data = await uploadPerson(personPart, sourcePart);
    } catch (error) {
      console.warn('primerka: crop upload failed', describeError(error), error);
      set(previous);
      throw new Error(describeError(error));
    }
    const phash = data?.person_hash;
    if (!phash) {
      // Технический дамп ответа — только в лог, в UI уходит понятная фраза.
      console.warn('primerka: server returned no person_hash', data);
      set(previous);
      throw new Error('Сервер не принял фото. Попробуйте ещё раз.');
    }
    const sourceHash = isNew ? data.source_hash || phash : phash;
    try {
      const map = await loadOriginalMap();
      map[phash] = sourceHash;
      await saveOriginalMap(map);
      await writeUserValue(LS_ORIGINAL_HASH, sourceHash);
      await writeUserValue(LS_PERSON_HASH, phash);
    } catch (error) {
      console.warn('primerka: save person hash', describeError(error), error);
    }
    const stageImageUri = personImageUrl(phash, Date.now());
    set({
      personHash: phash,
      originalHash: sourceHash,
      personOnServer: true,
      personPreviewUri: stageImageUri,
      stageImageUri,
      stageFocus: '__original__',
      pinPersonPreview: true,
      holdOriginalActive: false,
      lookCache: {},
    });
    try {
      await get().loadCacheForPerson();
    } catch (error) {
      console.warn('primerka: look cache after new photo', describeError(error), error);
    }
    get().showPersonOriginal();
    get().syncStageFromSelection();
    console.warn('primerka: switched to new photo', phash);
    // Адрес возвращаем, чтобы вызывающий мог дождаться, пока кадр окажется в
    // кэше: блок результата до этого ещё показывает прежнее фото.
    return stageImageUri;
  },

  resolveNewProduct: async (url) => {
    if (!url) return;
    const card = (await resolveProduct(url)) as ProductCard & { images?: string[] };
    await get().placeCard(url, card);
  },

  importNewProduct: async (url, card) => {
    if (!url) return;
    // Сервер доводит присланный JSON-LD до обычной карточки: категория, слот, метка.
    const saved = (await importProductCard(card)) as ProductCard & { images?: string[] };
    await get().placeCard(url, saved);
  },

  placeCard: async (url, card) => {
    const uid = newUid();
    const images = card.images || [];
    const product: Product = {
      uid,
      card: { ...card, url: card.url || url },
      images,
      selectedUrl: images[0] || undefined,
      pickInfo: '',
      addedAt: Date.now(),
    };
    set({
      products: normalizeProducts([...get().products, product]),
      addMode: false,
      activeUid: uid,
      detailOpen: true,
    });
    await get().persistProducts();
    void syncProductToServer(product);
    void get().cacheSelectedImage(uid, product.selectedUrl);
    get().syncStageFromSelection();
    // Не блокируем загрузку: корень маркетплейса может ошибаться, а человеку
    // виднее. Но честно предупреждаем — примерка не-одежды выходит непредсказуемой.
    if (isLikelyNonWearable(card)) {
      showToast(
        'Похоже, это не одежда: результат примерки может быть непредсказуемым',
      );
    }
  },

  addManualProduct: async (imageUri, linkUrl, category) => {
    const uri = imageUri.trim();
    if (!uri) {
      set({ tryonMsg: 'Выберите фото вещи.', tryonMsgKind: 'err' });
      return;
    }
    const storedUri = await toDurableDataUri(uri);
    let imageUrl = storedUri;
    if (isLocalImageUri(storedUri)) {
      // Кодирование не удалось: файл пикера может исчезнуть, на сервер такое не шлём
      // (пропуск синка проверяет картинки сам).
      showToast('Фото не закодировалось — перезагрузите кадр, иначе оно не сохранится.');
    } else if (storedUri.startsWith('data:')) {
      try {
        // Один раз отдаём base64, дальше товар живёт со ссылкой: база, телефон и
        // запросы на генерацию не таскают по сто килобайт на каждое изменение.
        const uploaded = await uploadProductImage(storedUri);
        imageUrl = uploaded.url;
      } catch (e) {
        dbg('product:image-upload-failed', { error: String(e) });
        // Сервер недоступен — оставляем data-URI в памяти, синк вытянет позже.
      }
    }
    const link = linkUrl?.trim() || '';
    const id = `m_${Date.now().toString(36)}`;
    let title = 'Товар вручную';
    if (link) {
      try {
        title = new URL(link).hostname.replace(/^www\./, '');
      } catch {
        title = link.slice(0, 48);
      }
    }
    const product: Product = {
      uid: newUid(),
      card: {
        id,
        title,
        url: link || undefined,
        // Категория задаёт метку, которая уходит в промпт примерки:
        // без выбора здесь стояло обезличенное «garment».
        garment_label: GARMENT_SLOT_LABELS[category ?? 'other'] ?? 'garment',
        garment_slot: category ?? 'other',
      },
      images: [imageUrl],
      selectedUrl: imageUrl,
      localImageUrl: imageUrl.startsWith('/api/product-image/') ? imageUrl : undefined,
      localImageSource: imageUrl.startsWith('/api/product-image/') ? imageUrl : undefined,
      pickInfo: 'Фото загружено вручную.',
      addedAt: Date.now(),
    };
    set({
      products: normalizeProducts([...get().products, product]),
      addMode: false,
      activeUid: product.uid,
      detailOpen: true,
      tryonMsg: '',
      tryonMsgKind: '',
    });
    await get().persistProducts();
    void syncProductToServer(product);
    get().syncStageFromSelection();
  },

  cacheSelectedImage: async (uid, source) => {
    const current = get().getProduct(uid);
    const frame = (source || current?.selectedUrl || '').trim();
    if (!current || !frame) return;
    if (frame.startsWith('data:') || frame.startsWith('/api/product-image/')) return;
    try {
      const { url } = await cacheProductImage(uid, frame);
      set({
        products: normalizeProducts(
          get().products.map((p) =>
            p.uid === uid ? { ...p, localImageUrl: url, localImageSource: frame } : p,
          ),
        ),
      });
      await get().persistProducts();
      dbg('product:frame-cached', { uid });
    } catch (e) {
      // Не критично: картинка ещё доступна по исходной ссылке.
      dbg('product:frame-cache-failed', { uid, error: String(e) });
    }
  },

  selectProductImage: (uid, url) => {
    const current = get().getProduct(uid);
    if (!current || current.selectedUrl === url) return;
    set({
      products: normalizeProducts(
        get().products.map((p) =>
          p.uid === uid
            ? {
                ...p,
                selectedUrl: url,
                // Старая копия относится к прошлому кадру — убираем, пока не закэшируется новый.
                localImageUrl: undefined,
                localImageSource: undefined,
              }
            : p,
        ),
      ),
    });
    get().persistProducts();
    // На сервер уходит только индекс кадра: картинки уже лежат там, а слать
    // весь товар с base64 ради смены одного поля — лишние сотни килобайт.
    const index = (current.images || []).indexOf(url);
    if (index >= 0 && !(current.images || []).some(isLocalImageUri)) {
      setProductSelectedIndex(uid, index).catch((e) =>
        dbg('product:selected-sync-failed', { uid, error: String(e) }),
      );
      // И сразу тянем копию кадра: дальше товар не зависит от CDN маркетплейса.
      void get().cacheSelectedImage(uid, url);
    }
    get().syncStageFromSelection();
  },

  deleteProduct: (uid) => {
    const nextProducts = normalizeProducts(get().products.filter((p) => p.uid !== uid));
    set({
      products: nextProducts,
      lookSelected: get().lookSelected.filter((id) => id !== uid),
      activeUid: get().activeUid === uid ? nextProducts[0]?.uid || null : get().activeUid,
    });
    get().persistProducts();
    void removeProductOnServer(uid);
    get().syncStageFromSelection();
  },

  tryOnNow: async (uid) => {
    if (get().tryonBusy) return;
    const p = get().getProduct(uid);
    if (!p?.selectedUrl) {
      set({ tryonMsg: 'Сначала выберите кадр товара.', tryonMsgKind: 'err' });
      return;
    }
    if (!get().personOnServer) {
      showToast('Сначала загрузите фото для примерки');
      return;
    }
    // «Примерить сразу»: в примерке только эта вещь, генерация идёт к оригиналу.
    set({
      lookSelected: [uid],
      activeUid: uid,
      addMode: false,
      detailOpen: false,
      pinPersonPreview: false,
      holdOriginalActive: false,
    });
    await get().persistProducts();
    get().syncStageFromSelection();
    await get().runTryonRequest();
  },

  runTryonRequest: async (opts) => {
    const act = get().activeForLook();
    if (!act.length || !get().personOnServer) return;
    const ck = comboKey(get().currentProductIds());
    const bypass = !!opts?.bypassCache;
    const model = opts?.model ?? (get().tryonPrimaryModel || undefined);
    // Лоадер показывает, какая это попытка: первая или повтор на другой модели.
    set({ tryonRetryModel: opts?.retriedWithAlt ? model ?? null : null });

    // Лоадер — только когда генерация реально пойдёт. Сначала баланс:
    // нехватка кредитов открывает пополнение без стекла «идет примерка».
    // Уже сохранённый лук бесплатный — его не блокируем.
    const freeReplay = !bypass && lookHasImage(get().lookCache[ck]);
    if (!freeReplay) {
      try {
        const balance = await getBalance();
        set({
          credits: balance.credits,
          prices: balance.price_sheet ?? get().prices,
          modelPrices: balance.model_prices ?? get().modelPrices,
          enhancePrices: balance.enhance_prices ?? get().enhancePrices,
          maxItems: balance.max_items ?? get().maxItems,
        });
        const countKey = String(act.length);
        const modelSheet = balance.model_prices?.find((row) => row.model_key === model)?.prices;
        const price = Number((modelSheet ?? balance.price_sheet)?.[countKey] ?? 0);
        if (price > 0 && balance.credits < price) {
          const ph = get().personHash;
          // На сервере лук мог остаться: повтор ничего не списывает.
          const onServer = !bypass && ph ? await lookIsCached(ph, ck).catch(() => false) : false;
          if (!onServer) {
            set({ needTopup: true, tryonFailComboKey: null, tryonFailKind: null });
            showToast('Не хватает кредитов на новую генерацию — пополните баланс');
            return;
          }
        }
      } catch {
        // Баланс не прочитался — решение остаётся за /api/tryon.
      }
    }

    const seq = ++tryonGen;
    set({ tryonBusy: true, tryonFailComboKey: null, tryonMsg: '', tryonMsgKind: '' });
    const items = await Promise.all(
      act.map(async (p) => ({
        product_id: p.card.id,
        image_url: await resolveGarmentImageUrl(productSelectedImage(p)!),
        label: p.card.garment_label || 'garment',
      })),
    );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TRYON_FETCH_MS);
    const stillCurrent = () => seq === tryonGen;

    const applyLook = async (data: {
      combo_key?: string;
      product_ids?: string[];
      image_url?: string;
      cached?: boolean;
      person_hash: string;
    }) => {
      const combo = data.combo_key || ck;
      const remote = resolveMediaUrl(data.image_url) ?? lookCacheImageUrl(data.person_hash, combo);
      const row: LookCacheRow = {
        combo_key: combo,
        product_ids: data.product_ids,
        remote_url: remote,
        image_url: resolveMediaUrl(data.image_url) || remote,
        cached: !opts?.bypassCache,
      };
      set({
        lookCache: { ...get().lookCache, [row.combo_key]: row },
        personHash: data.person_hash,
      });
      await writeUserValue(LS_PERSON_HASH, data.person_hash);
      // Свежий лук сразу кладём на устройство: серверный кэш может стать недоступен.
      // Перерисованный лук качаем заново — на устройстве лежит прошлая версия.
      void (async () => {
        const local = await cacheLookImage(data.person_hash, combo, remote, {
          force: !data.cached,
        });
        if (local) {
          const next = { ...get().lookCache };
          if (next[combo]) next[combo] = { ...next[combo], image_url: local };
          set({ lookCache: next });
        }
        void savePersistedLooks(data.person_hash, toPersistedLooks(get().lookCache));
      })();
      // Сцена уже показывает этот лук, но картинка в ней другая: без refreshImage
      // showResultRow оставил бы прежний кадр.
      get().showResultRow(row, row.combo_key, { refreshImage: !data.cached });
    };

    const recoverFromCache = async () => {
      for (let i = 0; i < 12; i += 1) {
        if (!stillCurrent()) return true;
        await sleep(i === 0 ? 1500 : 5000);
        if (!stillCurrent()) return true;
        try {
          await get().loadCacheForPerson();
        } catch {
          continue;
        }
        const row = get().lookCache[ck];
        if (lookHasImage(row)) {
          get().showResultRow(row, ck, { refreshImage: true });
          return true;
        }
      }
      return false;
    };

    try {
      const data = await runTryon({
        items,
        personHash: get().personHash,
        model: opts?.model ?? (get().tryonPrimaryModel || undefined),
        bypassCache: opts?.bypassCache,
        promptExtra: opts?.promptExtra,
        signal: controller.signal,
      });
      if (!stillCurrent()) return;
      if (typeof data.balance === 'number') set({ credits: data.balance });
      await applyLook(data);
    } catch (e) {
      if (!stillCurrent()) return;
      if (isTransientTryonError(e) && (await recoverFromCache())) return;
      if (!stillCurrent()) return;
      if (isOutOfCredits(e)) {
        set({
          needTopup: true,
          tryonFailComboKey: null,
          tryonFailKind: null,
          tryonMsg: '',
          tryonMsgKind: '',
        });
        showToast(e);
        return;
      }
      showToast(e);
      // Провайдер не вернул кадр (цензура): не спрашиваем, а сразу пробуем
      // альтернативную модель — обычно она проходит. Один раз.
      const alt = get().tryonAltModel || '';
      if (isProviderNoImageError(e) && alt && alt !== model && !opts?.retriedWithAlt) {
        set({ tryonFailComboKey: null, tryonFailKind: null, tryonMsg: '', tryonMsgKind: '' });
        void get().runTryonRequest({ ...opts, model: alt, retriedWithAlt: true });
        return;
      }
      if (isProviderNoImageError(e)) {
        set({ tryonFailComboKey: ck, tryonFailKind: 'moderation', tryonMsg: '', tryonMsgKind: '' });
      } else {
        set({ tryonFailComboKey: null, tryonFailKind: null, tryonMsg: '', tryonMsgKind: '' });
      }
    } finally {
      clearTimeout(timer);
      if (stillCurrent()) {
        set({ tryonBusy: false });
        get().syncStageFromSelection();
      }
    }
  },

  setProductCategory: async (uid, slot) => {
    const label = GARMENT_SLOT_LABELS[slot] ?? 'garment';
    const products = get().products.map((p) =>
      p.uid === uid ? { ...p, card: { ...p.card, garment_slot: slot, garment_label: label } } : p,
    );
    set({ products: normalizeProducts(products) });
    await get().persistProducts();
    const updated = products.find((p) => p.uid === uid);
    if (updated) void syncProductToServer(updated);
  },

  setTryonModels: async (primary, alt) => {
    set({ tryonPrimaryModel: primary, tryonAltModel: alt });
    await Promise.all([
      writeDeviceSetting(LS_TRYON_PRIMARY, primary),
      writeDeviceSetting(LS_TRYON_ALT, alt),
    ]);
    dbg('tryon:models', { primary, alt, label: tryonModelLabel(alt, get().tryonModelCatalog) });
  },

  deleteCurrentLook: async () => {
    const ck = get().stageFocus;
    const ph = get().personHash;
    if (!ph || !ck || ck === '__original__') return;
    await deleteLook(ph, ck);
    await deleteCachedLook(ph, ck);
    const next = { ...get().lookCache };
    delete next[ck];
    set({ lookCache: next, stageFocus: '__original__' });
    void savePersistedLooks(ph, toPersistedLooks(next));
    get().showPersonOriginal();
    get().syncStageFromSelection();
  },

  setHoldOriginal: (active) => {
    // Чисто визуальный флаг: экран рисует фото оригинала оверлеем поверх сцены,
    // не перестраивая ленту — иначе ячейки перемонтируются и мелькает пустой фон.
    set({ holdOriginalActive: active });
  },

  setExpandedCacheKey: (ck) => set({ expandedCacheKey: ck }),

  setStageFocus: (f) => {
    set({ stageFocus: f });
    get().syncStageFromSelection();
  },

  slotWarning: () => duplicateLookSlotsWarning(get().products, get().lookSelected),
  resetUserData: () => {
    dbg('resetUserData');
    set({
      products: [],
      lookSelected: [],
      activeUid: null,
      detailOpen: false,
      addMode: false,
      personHash: null,
      originalHash: null,
      personOnServer: false,
      personPreviewUri: null,
      lookCache: {},
      stageFocus: '__original__',
      pinPersonPreview: false,
      holdOriginalActive: false,
      expandedCacheKey: null,
      tryonFailComboKey: null,
      tryonFailKind: null,
      tryonMsg: '',
      tryonMsgKind: '',
      // Без этого на сцене оставался лук предыдущего аккаунта: у нового пользователя
      // ни фото, ни луков, поэтому перерисовать картинку ему нечем.
      stageImageUri: null,
      tryonBusy: false,
      credits: null,
      needTopup: false,
    });
  },
}));
