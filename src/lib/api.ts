import { extractApiMessage } from '@/lib/api-message';
import { dbg } from '@/lib/debug-log';
import { getAuthToken, notifySessionRejected } from '@/lib/auth-token';
import { getApiBase } from '@/lib/config';
import { File } from 'expo-file-system';

export { getApiBase } from '@/lib/config';
import type {
  Balance,
  BalanceHistory,
  EnhanceQuality,
  EnhanceResult,
  ReferralStats,
  TopupInit,
  TopupStatus,
  SupportList,
  SupportThread,
  HealthResponse,
  LookCacheRow,
  Product,
  SavedPerson,
  TryonItemPayload,
  ShowcaseCard,
  ShowcasePage,
} from '@/lib/types';

/** Ошибка API со статусом: 402 — «не хватает кредитов», по нему открываем пополнение. */
export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** 402 — сервер сказал про пополнение: стор распознаёт код и открывает баланс. */
export function isOutOfCredits(error: unknown): boolean {
  return error instanceof ApiError && error.status === 402;
}

function apiUrl(path: string): string {
  const base = getApiBase();
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Заголовок входа: данные в API привязаны к пользователю из токена. */
function authInit(init: RequestInit = {}): RequestInit {
  const token = getAuthToken();
  if (!token) {
    dbg('api:request-without-token');
    return init;
  }
  return { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } };
}

async function parseJson<T>(r: Response): Promise<T> {
  // Токен отправляли, а сервер его не принял: сессия мертва. Сообщаем об этом до
  // разбора тела — реакция одна на все запросы приложения.
  if (r.status === 401 && getAuthToken()) notifySessionRejected();
  const text = await r.text();
  let data = {} as T & { detail?: unknown };
  if (text) {
    try {
      data = JSON.parse(text) as T & { detail?: unknown };
    } catch {
      const message = extractApiMessage(text);
      if (!r.ok) throw new ApiError(message || r.statusText || 'ошибка сервера', r.status);
      throw new Error(message || 'ответ не JSON');
    }
  }
  if (!r.ok) {
    const message = extractApiMessage(data) || extractApiMessage(text);
    throw new ApiError(message || r.statusText || 'ошибка сервера', r.status);
  }
  return data;
}

/** Остаток кредитов и условия пакетов; первый заход начисляет приветственный запас. */
export async function getBalance(): Promise<Balance> {
  const r = await fetchWithTimeout(apiUrl('/api/balance'), authInit());
  return parseJson<Balance>(r);
}

export async function getBalanceHistory(limit = 50): Promise<BalanceHistory> {
  const r = await fetch(apiUrl(`/api/balance/history?limit=${limit}`), authInit());
  return parseJson<BalanceHistory>(r);
}

// Картинки человека и луков закрыты медиа-токеном: сервер отдаёт его на сессию,
// клиент подставляет в ссылку сам. Токен обновляется при каждом старте приложения.
let mediaToken: string | null = null;

export function setMediaToken(token: string | null): void {
  mediaToken = token;
}

/**
 * fetch с таймаутом для быстрых запросов запуска.
 *
 * Без него недоступный API (чёрная дыра вместо ответа, а не отказ) подвешивает
 * bootstrap навсегда: экран остаётся на лоадере, в логах — только bootstrap:start.
 * Долгие запросы (генерация до трёх минут) сюда не заворачиваем.
 */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  if (init.signal) return fetch(input, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchMediaToken(): Promise<void> {
  try {
    const r = await fetchWithTimeout(apiUrl('/api/media-token'), authInit(), 8_000);
    const data = await parseJson<{ token: string }>(r);
    mediaToken = data.token;
  } catch {
    // без токена картинки ответят 403 — не валим из-за этого загрузку профиля
  }
}

/** Единая сборка query: медиа-токен и версия файла для кэша. */
function mediaQuery(bust?: string | number): string {
  const parts: string[] = [];
  if (mediaToken) parts.push(`mt=${encodeURIComponent(mediaToken)}`);
  if (bust !== undefined && bust !== null && bust !== '') {
    parts.push(`v=${encodeURIComponent(String(bust))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export async function topupInit(packageRub: number): Promise<TopupInit> {
  const r = await fetch(
    apiUrl('/api/payments/topup-init'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ package_rub: packageRub }),
    }),
  );
  return parseJson<TopupInit>(r);
}

/** Тестовое пополнение без банка: только там, где стенд это разрешает. */
export async function mockTopup(amountRub: number): Promise<TopupStatus> {
  const r = await fetch(
    apiUrl('/api/payments/mock-topup'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount_rub: amountRub }),
    }),
  );
  return parseJson<TopupStatus>(r);
}

export async function publishShowcase(personHash: string, comboKey: string): Promise<ShowcaseCard> {
  const r = await fetch(
    apiUrl('/api/showcase/publish'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ person_hash: personHash, combo_key: comboKey }),
    }),
  );
  return parseJson<ShowcaseCard>(r);
}

export async function unpublishShowcase(personHash: string, comboKey: string): Promise<void> {
  const r = await fetch(
    apiUrl('/api/showcase/unpublish'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ person_hash: personHash, combo_key: comboKey }),
    }),
  );
  await parseJson<{ ok: boolean }>(r);
}

export async function fetchMyShowcase(): Promise<{ id: string; person_hash: string; combo_key: string }[]> {
  const r = await fetch(apiUrl('/api/showcase/mine'), authInit());
  const data = await parseJson<{ items: { id: string; person_hash: string; combo_key: string }[] }>(r);
  return data.items ?? [];
}

export async function fetchShowcase(opts: {
  sort: 'feed' | 'popular';
  authorId?: string;
  cursor?: string | null;
}): Promise<ShowcasePage> {
  const q = new URLSearchParams({ sort: opts.sort });
  if (opts.authorId) q.set('author_id', opts.authorId);
  if (opts.cursor) q.set('cursor', opts.cursor);
  const r = await fetch(apiUrl(`/api/showcase?${q.toString()}`), authInit());
  return parseJson<ShowcasePage>(r);
}

export async function fetchShowcaseLook(id: string): Promise<ShowcaseCard> {
  const r = await fetch(apiUrl(`/api/showcase/${encodeURIComponent(id)}`), authInit());
  return parseJson<ShowcaseCard>(r);
}

export async function toggleShowcaseLike(id: string): Promise<{ liked: boolean; like_count: number }> {
  const r = await fetch(
    apiUrl(`/api/showcase/${encodeURIComponent(id)}/like`),
    authInit({ method: 'POST' }),
  );
  return parseJson<{ liked: boolean; like_count: number }>(r);
}

export async function getTopup(topupId: string): Promise<TopupStatus> {
  const r = await fetch(apiUrl(`/api/payments/topup/${encodeURIComponent(topupId)}`), authInit());
  return parseJson<TopupStatus>(r);
}

/** Загрузить картинку ручного товара: раз в жизни товара, дальше живёт ссылка. */
export async function uploadProductImage(dataUri: string): Promise<{ url: string; bytes: number }> {
  const r = await fetch(
    apiUrl('/api/products/image'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data_uri: dataUri }),
    }),
  );
  return parseJson<{ url: string; bytes: number }>(r);
}

/** Сменить выбранный кадр на сервере, не отправляя сами картинки. */
export async function setProductSelectedIndex(uid: string, index: number): Promise<void> {
  const r = await fetch(
    apiUrl(`/api/products/${encodeURIComponent(uid)}/selected`),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index }),
    }),
  );
  await parseJson<{ ok: boolean }>(r);
}

/** Скопировать выбранный кадр вещи к нам и получить ссылку на свою копию. */
export async function cacheProductImage(uid: string, url: string): Promise<{ url: string }> {
  const r = await fetch(
    apiUrl(`/api/products/${encodeURIComponent(uid)}/cache-image`),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),
  );
  return parseJson<{ url: string }>(r);
}

export async function listSupport(): Promise<SupportList> {
  const r = await fetch(apiUrl('/api/support'), authInit());
  return parseJson<SupportList>(r);
}

export async function createSupport(topic: string, message: string): Promise<SupportThread> {
  const r = await fetch(
    apiUrl('/api/support'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, message }),
    }),
  );
  return parseJson<SupportThread>(r);
}

export async function getSupportThread(id: string): Promise<SupportThread> {
  const r = await fetch(apiUrl(`/api/support/${encodeURIComponent(id)}`), authInit());
  return parseJson<SupportThread>(r);
}

export async function replySupport(id: string, message: string): Promise<SupportThread> {
  const r = await fetch(
    apiUrl(`/api/support/${encodeURIComponent(id)}/messages`),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }),
  );
  return parseJson<SupportThread>(r);
}

export function personImageUrl(phash: string, bust?: string | number): string {
  return apiUrl(`/api/person/${phash}/image`) + mediaQuery(bust);
}

export function lookCacheImageUrl(phash: string, comboKey: string, bust?: string | number): string {
  return apiUrl(`/api/look-cache/${phash}/${encodeURIComponent(comboKey)}/image`) + mediaQuery(bust);
}

/** Серверные пути картинок пересобираем с токеном; чужие/локальные URL не трогаем. */
function signServerPath(pathWithQuery: string): string | null {
  const [path, query = ''] = pathWithQuery.split('?');
  const params = new URLSearchParams(query);
  const bust = params.get('v') ?? params.get('t') ?? undefined;
  const look = path.match(/^\/api\/look-cache\/([^/]+)\/(.+)\/image$/);
  if (look) {
    let combo = look[2];
    try {
      combo = decodeURIComponent(combo);
    } catch {
      /* combo stays as written */
    }
    return lookCacheImageUrl(look[1], combo, bust);
  }
  const person = path.match(/^\/api\/person\/([^/]+)\/image$/);
  if (person) return personImageUrl(person[1], bust);
  const source = path.match(/^\/api\/person\/([^/]+)\/source\/image$/);
  if (source) return apiUrl(`/api/person/${source[1]}/source/image`) + mediaQuery(bust);
  return null;
}

export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  // file:// и content:// — уже локальные файлы устройства (кэш луков), не трогаем.
  if (url.startsWith('data:') || url.startsWith('file:') || url.startsWith('content:')) {
    return url;
  }
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      // Ссылки на наш же API могли быть сохранены на устройстве без токена —
      // их надо пересобрать, иначе после обновления сервера они дадут 403.
      if (parsed.origin === getApiBase()) {
        const signed = signServerPath(parsed.pathname + parsed.search);
        if (signed) return signed;
      }
    } catch {
      /* невалидный URL — вернём как есть */
    }
    return url;
  }
  const path = url.startsWith('/') ? url : `/${url}`;
  return signServerPath(path) ?? apiUrl(path);
}

export type AuthChannel = 'telegram' | 'max';

export type AuthStartResponse = {
  request_id: string;
  phone: string;
  expires_in_sec?: number;
  telegram_deep_link?: string | null;
  max_deep_link?: string | null;
  mock?: boolean;
};

export type AuthSession = {
  token: string;
  phone: string;
  channel: AuthChannel;
  /** Неизменяемый id: к нему привязаны локальные данные на устройстве. */
  user_id: string;
  /** Личный код приглашения — им делятся с друзьями. */
  referral_code?: string;
  referral?: { applied: boolean; bonus_credits: number; reason?: string };
};

export type AuthCompletePending = {
  success: false;
  status: 'pending' | 'awaiting_contact' | 'expired' | 'failed' | 'not_found' | 'deleted';
  error?: string;
};

export type AuthCompleteOk = AuthSession & { success: true; status: 'completed' };

export type AuthCompleteResponse = AuthCompleteOk | AuthCompletePending;

/**
 * Таймаут запросов входа. Без него телефон мог висеть на ожидании вечно, если
 * сервер не отвечает, а вся анимация загрузки — включая обратную — привязана
 * к тому, что запрос завершился (успехом или падением).
 */
const AUTH_TIMEOUT_MS = 15_000;

async function authFetch(path: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    return await fetch(apiUrl(path), { ...init, signal: controller.signal });
  } catch (e) {
    if (controller.signal.aborted) {
      throw new Error('Сервер не ответил за 15 секунд — попробуйте ещё раз');
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function authStart(phone: string): Promise<AuthStartResponse> {
  const r = await authFetch('/api/auth/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
  return parseJson(r);
}

export async function authComplete(
  requestId: string,
  channel: AuthChannel,
  referralCode?: string,
): Promise<AuthCompleteResponse> {
  const code = referralCode?.trim().toUpperCase();
  const r = await authFetch('/api/auth/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request_id: requestId,
      channel,
      ...(code ? { referral_code: code } : {}),
    }),
  });
  return parseJson<AuthCompleteResponse>(r);
}

/** Реферальная программа: код, ссылка, друзья и заработанные кредиты. */
export async function getReferral(): Promise<ReferralStats> {
  const r = await fetch(apiUrl('/api/referral'), authInit());
  return parseJson<ReferralStats>(r);
}

/** Товары профиля: сервер — источник истины, телефон держит кэш для офлайна. */
export async function fetchProducts(): Promise<Product[]> {
  const r = await fetch(apiUrl('/api/products'), authInit());
  const data = await parseJson<{ items: Product[] }>(r);
  return data.items ?? [];
}

async function postJson(path: string, body: unknown): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(apiUrl(path), { method: 'POST', headers, body: JSON.stringify(body) });
  await parseJson(r);
}

export async function pushProducts(items: Product[]): Promise<void> {
  if (!items.length) return;
  await postJson('/api/products', {
    items: items.map((p) => ({
      uid: p.uid,
      product_id: String(p.card?.id ?? ''),
      data: p,
    })),
  });
}

export async function deleteProductOnServer(uid: string): Promise<void> {
  const r = await fetch(apiUrl(`/api/products/${encodeURIComponent(uid)}`), authInit({ method: 'DELETE' }));
  await parseJson(r);
}

/** Какое фото профиля активно — тоже часть профиля на сервере. */
export async function setActivePersonOnServer(personHash: string): Promise<void> {
  await postJson('/api/profile/active-person', { person_hash: personHash });
}

export async function fetchMe(): Promise<{ active_person_hash?: string | null }> {
  const r = await fetch(apiUrl('/api/auth/me'), authInit());
  return parseJson(r);
}

/**
 * Проверка токена, который лежит в хранилище. Он живёт до своего срока и выглядит
 * рабочим, даже если сервер его уже не признаёт — выход с другого устройства или
 * удалённый профиль. `offline` — сервер не ответил: сессию не трогаем, приложение
 * работает из кэша.
 */
export async function verifySession(): Promise<'ok' | 'dead' | 'offline'> {
  let r: Response;
  try {
    r = await fetchWithTimeout(apiUrl('/api/auth/me'), authInit(), 8_000);
  } catch {
    return 'offline';
  }
  // 403 считаем тем же, что 401: у /api/auth/me нет другой причины отказать.
  if (r.status === 401 || r.status === 403) return 'dead';
  return r.ok ? 'ok' : 'offline';
}

export async function fetchHealth(): Promise<HealthResponse> {
  const r = await fetchWithTimeout(apiUrl('/api/health'), {}, 8_000);
  return parseJson(r);
}

export async function fetchPersons(): Promise<SavedPerson[]> {
  const r = await fetchWithTimeout(apiUrl('/api/persons'), authInit());
  const data = await parseJson<{ persons: SavedPerson[] }>(r);
  return data.persons ?? [];
}

export async function fetchLookCache(phash: string): Promise<LookCacheRow[]> {
  const r = await fetch(apiUrl(`/api/look-cache/${phash}`), authInit());
  const data = await parseJson<{ entries: LookCacheRow[] }>(r);
  return data.entries ?? [];
}

export async function deletePerson(phash: string): Promise<void> {
  const r = await fetch(apiUrl(`/api/person/${encodeURIComponent(phash)}`), authInit({ method: 'DELETE' }));
  await parseJson(r);
}

/** Есть ли уже готовый лук: повтор бесплатный, кредиты не нужны. */
export async function lookIsCached(phash: string, comboKey: string): Promise<boolean> {
  const r = await fetch(
    apiUrl(`/api/look-cache/${phash}/${encodeURIComponent(comboKey)}`),
    authInit(),
  );
  return r.ok;
}

/**
 * Мягкое удаление профиля: сервер закрывает вход, данные остаются.
 * Токен после вызова уже недействителен — приложение обязано разлогиниться.
 */
/**
 * Выход: сервер удаляет сессию, иначе выданный токен остаётся рабочим, даже
 * если на телефоне его уже нет. Ошибку глотаем — выход не должен зависеть от сети.
 */
export async function endSession(): Promise<void> {
  try {
    await fetch(apiUrl('/api/session'), authInit({ method: 'DELETE' }));
  } catch {
    /* нет связи — токен доживёт до срока, на телефоне его всё равно нет */
  }
}

export async function deleteAccount(): Promise<void> {
  const r = await fetch(apiUrl('/api/account'), authInit({ method: 'DELETE' }));
  await parseJson(r);
}

export async function deleteLook(phash: string, comboKey: string): Promise<void> {
  const r = await fetch(
    apiUrl(`/api/look-cache/${phash}/${encodeURIComponent(comboKey)}`),
    authInit({ method: 'DELETE' }),
  );
  await parseJson(r);
}

export async function resolveProductId(productId: string) {
  const r = await fetch(
    apiUrl('/api/resolve-id'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: productId }),
    }),
  );
  return parseJson<Record<string, unknown>>(r);
}

/**
 * Карточку разобрало приложение: Lamoda отдаёт страницу только браузеру,
 * поэтому JSON-LD снимает WebView на устройстве, а сервер доводит его
 * до обычного товара.
 */
/**
 * Трасса с устройства в файл на сервере: приложение ставится APK-ом, Metro и
 * logcat рядом не всегда есть, а по шагам видно, где встал разбор карточки.
 * Ничего не возвращает и не бросает: диагностика не должна ломать импорт.
 */
export async function sendClientLog(
  tag: string,
  entries: Record<string, unknown>[],
): Promise<void> {
  if (!entries.length) return;
  try {
    await fetch(
      apiUrl('/api/client-log'),
      authInit({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag, entries: entries.slice(-100) }),
      }),
    );
  } catch {
    /* нет связи — трасса осталась в консоли */
  }
}

export async function importProductCard(card: Record<string, unknown>) {
  const r = await fetch(
    apiUrl('/api/products/import'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ card }),
    }),
  );
  return parseJson<Record<string, unknown>>(r);
}

export async function resolveProduct(url: string) {
  const r = await fetch(
    apiUrl('/api/resolve'),
    authInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),
  );
  return parseJson<Record<string, unknown>>(r);
}

export type UploadPart = Blob | { uri: string; name: string; type: string };

async function appendUpload(fd: FormData, field: string, file: UploadPart, filename: string) {
  if (typeof Blob !== 'undefined' && file instanceof Blob) {
    fd.append(field, file, filename);
    return;
  }
  const local = new File(file.uri);
  fd.append(field, {
    name: filename,
    type: file.type || 'image/jpeg',
    bytes: () => local.bytes(),
  } as unknown as Blob);
}

export async function uploadPerson(cropped: UploadPart, source?: UploadPart | null) {
  const fd = new FormData();
  await appendUpload(fd, 'person', cropped, 'person.jpg');
  if (source) await appendUpload(fd, 'source', source, 'source.jpg');
  let response: Response;
  try {
    response = await fetch(apiUrl('/api/person'), authInit({ method: 'POST', body: fd }));
  } catch (error) {
    console.warn('primerka: person upload network', error);
    throw error;
  }
  console.warn('primerka: person upload status', response.status);
  return parseJson<{ person_hash: string; source_hash?: string }>(response);
}

export type TryonOptions = {
  items: TryonItemPayload[];
  personHash?: string | null;
  personFile?: File | Blob | null;
  model?: string | null;
  bypassCache?: boolean;
  promptExtra?: string;
  signal?: AbortSignal;
};

export type EnhanceOptions = {
  personHash?: string | null;
  personFile?: Blob | File | null;
  quality: EnhanceQuality;
  signal?: AbortSignal;
};

/**
 * Довести своё фото до качества съёмки зеркальной камерой. Результат приходит
 * новым фото человека: сервер кладёт его в список «свои фото».
 */
export async function enhancePhoto(opts: EnhanceOptions) {
  const fd = new FormData();
  if (opts.personFile) fd.append('person', opts.personFile as Blob);
  else if (opts.personHash) fd.append('person_hash', opts.personHash);
  fd.append('quality', opts.quality);
  const r = await fetch(
    apiUrl('/api/enhance'),
    authInit({ method: 'POST', body: fd, signal: opts.signal }),
  );
  return parseJson<EnhanceResult>(r);
}

export async function runTryon(opts: TryonOptions) {
  const fd = new FormData();
  fd.append('items', JSON.stringify(opts.items));
  if (opts.personFile) fd.append('person', opts.personFile as Blob);
  else if (opts.personHash) fd.append('person_hash', opts.personHash);
  if (opts.model) fd.append('model', opts.model);
  if (opts.bypassCache) fd.append('bypass_cache', '1');
  if (opts.promptExtra?.trim()) fd.append('prompt_extra', opts.promptExtra.trim());
  const r = await fetch(apiUrl('/api/tryon'), authInit({ method: 'POST', body: fd, signal: opts.signal }));
  return parseJson<{
    person_hash: string;
    combo_key: string;
    product_ids?: string[];
    image_url?: string;
    image_base64?: string;
    cached?: boolean;
    /** новый баланс после операции (подтверждение списания) */
    balance?: number | null;
  }>(r);
}
