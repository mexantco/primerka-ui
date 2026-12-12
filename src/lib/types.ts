export type ProductCard = {
  id: string;
  title?: string;
  url?: string;
  garment_label?: string;
  garment_slot?: string;
  category?: string;
  /** Корневой раздел маркетплейса: «Одежда», «Белье», «Электроника»… */
  category_root?: string;
  brand?: string;
  images?: string[];
};

export type Product = {
  uid: string;
  card: ProductCard;
  images: string[];
  selectedUrl?: string;
  /** Наша копия выбранного кадра: маркетплейсный CDN однажды может отвалиться. */
  localImageUrl?: string;
  /** С какого кадра снята копия — по нему понимаем, актуальна ли она. */
  localImageSource?: string;
  bestIndex?: number;
  pickInfo?: string;
  /** Unix ms; лента товаров: слева новые, справа старые */
  addedAt?: number;
};

export type LookCacheRow = {
  combo_key: string;
  product_ids?: string[];
  /** Активный адрес картинки: локальный файл, если лук уже скачан на устройство. */
  image_url?: string;
  /** Серверный адрес — нужен, чтобы перекачать картинку после очистки кэша. */
  remote_url?: string;
  image_base64?: string;
  cached?: boolean;
  prompt_preview?: string;
  cost_rub?: number;
  model?: string;
};

export type SavedPerson = {
  person_hash: string;
  has_image: boolean;
  cached_combos: number;
  /** Кадр уже восстановлен до качества камеры: второй раз кнопку не показываем. */
  enhanced?: boolean;
  /** Из какого кадра восстановлен: на нём удержание «Оригинал» показывает его. */
  enhanced_from?: string | null;
};

export type ShowcaseProduct = {
  product_id: string;
  title: string;
  url?: string;
  image_url?: string;
  label?: string;
};

export type ShowcaseCard = {
  id: string;
  author_id: string;
  author_label: string;
  like_count: number;
  liked: boolean;
  mine: boolean;
  published_at?: string | null;
  width: number;
  height: number;
  image_url: string;
  product_count: number;
  products?: ShowcaseProduct[];
};

export type ShowcasePage = {
  items: ShowcaseCard[];
  next_cursor?: string | null;
};

export type TryonItemPayload = {
  product_id: string;
  image_url: string;
  label: string;
};

export type TryonModelOption = {
  id: string;
  label: string;
  isDefault?: boolean;
  isDefaultAlt?: boolean;
};

/** Строка каталога с сервера (`/api/health` → `models`). */
export type TryonModelCatalogRow = {
  id?: string;
  model_key: string;
  label: string;
  is_default?: boolean;
  is_default_alt?: boolean;
};

export type HealthResponse = {
  ok: boolean;
  routerai: boolean;
  /** Основная модель генерации по умолчанию (серверный DEFAULT). */
  tryon_model?: string;
  tryon_grok_model?: string;
  tryon_qwen_model?: string;
  tryon_seedream_model?: string;
  /** Альтернатива по умолчанию из админки (`models_catalog.is_default_alt`). */
  tryon_alt_model?: string;
  /** Включённые модели каталога — из них собирается выбор в настройках. */
  models?: TryonModelCatalogRow[];
  /** Актуальная версия в сторах: ниже неё приложение просит обновиться. */
  min_app_version?: string;
};

export type BalancePackage = {
  rub: number;
  credits: number;
  rate_rub: number;
};

export type Balance = {
  credits: number;
  welcome_credits?: number;
  packages?: BalancePackage[];
  /** Ключи терминала заданы: приложение показывает кнопки оплаты. */
  topup_available?: boolean;
  /** Стенд разрешает тестовое пополнение без банка. */
  mock_topup?: boolean;
  /** цена каждого лука в кредитах: 1..N вещей (основная модель) */
  price_sheet?: Record<string, number>;
  /** сколько вещей в луке разрешено: настройка админки, меняется без обновления app */
  max_items?: number;
  /** та же цена, но по моделям: дорогая модель списывает больше */
  model_prices?: ModelPrices[];
  /** восстановление кадра до качества камеры: {"2k": 7, "4k": 11} */
  enhance_prices?: Record<string, number>;
};

/** Тариф восстановления кадра: 2K дешевле, 4K вдвое дороже по себестоимости. */
export type EnhanceQuality = '2k' | '4k';

export type EnhanceResult = {
  /** кадр, который восстанавливали */
  source_hash: string;
  /** новое фото человека: оно же появляется в списке «свои фото» */
  person_hash: string;
  quality: string;
  /** версия уже была готова: прогона не было и кредиты не списаны */
  cached: boolean;
  credits_charged: number;
  balance?: number | null;
};

export type ModelPrices = {
  model_key: string;
  label: string;
  is_default: boolean;
  /** цена лука в кредитах по числу вещей: {"1": 5, "2": 6, ...} */
  prices: Record<string, number>;
};

export type BalanceOpKind = 'topup' | 'referral_bonus' | 'spend' | 'refund' | 'welcome' | 'manual';

export type BalanceOp = {
  kind: BalanceOpKind;
  credits: number;
  balance_after: number;
  detail?: Record<string, unknown>;
  created_at?: string | null;
};

export type BalanceHistory = {
  credits: number;
  items: BalanceOp[];
};

export type SupportTopic = 'payment' | 'generation' | 'account' | 'other';

export type SupportStatus = 'new' | 'in_progress' | 'answered' | 'closed';

export type SupportRequest = {
  id: string;
  topic: SupportTopic;
  status: SupportStatus;
  message: string;
  created_at?: string | null;
  updated_at?: string | null;
  answer?: string | null;
  unread?: boolean;
};

export type SupportList = {
  items: SupportRequest[];
  unread: number;
  topics: SupportTopic[];
};

export type SupportMessage = {
  author: 'user' | 'admin';
  body: string;
  created_at?: string | null;
};

export type SupportThread = SupportRequest & {
  messages: SupportMessage[];
};

export type TopupInit = {
  topup_id: string;
  amount_rub: number;
  credits: number;
  payment_url: string;
};

export type TopupStatus = {
  topup_id: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  amount_rub: number;
  credits: number;
  balance: number;
};

export type ReferralFriend = {
  phone: string;
  status: 'registered' | 'paid' | 'rewarded';
  created_at?: string | null;
  reward_credits: number;
};

export type ReferralStats = {
  code: string;
  link: string;
  friend_bonus_credits: number;
  /** Сколько кредитов получает новичок по коду: приветственные плюс бонус. */
  friend_total_credits?: number;
  welcome_credits?: number;
  share_pct: number;
  visits: number;
  registered: number;
  paid: number;
  earned_credits: number;
  invited: ReferralFriend[];
};
