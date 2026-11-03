export type ProductCard = {
  id: string;
  title?: string;
  url?: string;
  garment_label?: string;
  garment_slot?: string;
  category?: string;
  brand?: string;
  images?: string[];
};

export type Product = {
  uid: string;
  card: ProductCard;
  images: string[];
  selectedUrl?: string;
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
};

export type TryonItemPayload = {
  product_id: string;
  image_url: string;
  label: string;
};

export type HealthResponse = {
  ok: boolean;
  routerai: boolean;
  tryon_grok_model?: string;
  tryon_qwen_model?: string;
  tryon_seedream_model?: string;
};
