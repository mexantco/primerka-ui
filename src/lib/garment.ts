import type { Product } from '@/lib/types';

export const GARMENT_SLOT_LABELS: Record<string, string> = {
  head: 'головной убор',
  top: 'верх',
  bottom: 'низ',
  dress: 'платье / цельный образ',
  underwear: 'бельё / купальник',
  shoes: 'обувь',
  outerwear: 'верхняя одежда',
  bag: 'сумка',
  accessory: 'аксессуар',
  other: 'не определён',
};

/**
 * Слот вещи по названию категории/товара. Один список на слот: порядок слотов
 * задаёт приоритет (платье раньше «верха»), внутри слота порядок не важен.
 *
 * Словарь смешанный: WB («Костюмы купальные», «Полукомбинезоны») и Lamoda
 * («Блузки и рубашки», «Свитшоты и толстовки», «Боди») называют категории
 * по-разному, а проверка «две вещи одного типа в луке» опирается на этот слот.
 */
const GARMENT_SLOT_RULES: [string, RegExp[]][] = [
  ['dress', [/плать/i, /сарафан/i, /комбинезон/i, /боди/i, /\bdress\b/i, /jumpsuit/i, /\bbody\b/i]],
  [
    'underwear',
    [/бюстгальтер/i, /\bбра\b/i, /трус/i, /нижн\S*\s+бель/i, /комплект\S*\s+бель/i, /\bбель[её]/i, /\bлиф\b/i, /купальник/i, /купальн/i, /плавк/i, /плавок/i, /бикини/i, /lingerie/i, /underwear/i, /panties/i],
  ],
  [
    'shoes',
    [/обув/i, /туфл/i, /кроссов/i, /ботин/i, /сапог/i, /балетк/i, /шлеп/i, /сандал/i, /сандалии/i, /лофер/i, /мокасин/i, /босоножк/i, /эспадриль/i, /слипон/i, /кеды/i, /чешки/i, /\bshoe/i, /sneaker/i, /boots/i],
  ],
  ['head', [/шляп/i, /кепк/i, /бейсболк/i, /панам/i, /берет/i, /шапк/i, /козыр/i, /капор/i, /бандан/i, /\bhat\b/i, /\bcap\b/i]],
  [
    'bottom',
    [/джинс/i, /брюк/i, /штаны/i, /юбк/i, /шорт/i, /леггинс/i, /лосин/i, /бридж/i, /чинос/i, /карго/i, /капри/i, /галифе/i, /\bjeans\b/i, /\bpants\b/i, /\bskirt\b/i, /trousers/i],
  ],
  [
    'outerwear',
    [/куртк/i, /пальто/i, /пухов/i, /плащ/i, /ветровк/i, /парк/i, /дублен/i, /тренч/i, /бомбер/i, /косух/i, /шуб/i, /анорак/i, /\bcoat\b/i, /\bjacket\b/i],
  ],
  ['bag', [/сумк/i, /рюкзак/i, /клатч/i, /шоппер/i, /\bbag\b/i, /backpack/i]],
  [
    'top',
    [/футбол/i, /рубаш/i, /блуз/i, /свитер/i, /худи/i, /толстов/i, /свитшот/i, /лонгслив/i, /джемпер/i, /пуловер/i, /туник/i, /кофт/i, /корсет/i, /\bтоп\b/i, /майк/i, /водолаз/i, /жакет/i, /кардиган/i, /пиджак/i, /\bshirt\b/i, /blouse/i, /hoodie/i, /sweater/i],
  ],
  [
    'accessory',
    [/ремен/i, /ремн/i, /шарф/i, /перчат/i, /варежк/i, /очк/i, /украшен/i, /бижут/i, /серьг/i, /браслет/i, /кольц/i, /колье/i, /подвеск/i, /брош/i, /платок/i, /галстук/i, /бабочк/i, /цепочк/i, /\bbelt\b/i, /scarf/i, /glove/i],
  ],
];

/**
 * Корневые разделы маркетплейсов, которые считаем одеждой и аксессуарами.
 *
 * WB отдаёт `subj_root_name` (`category_root`): «Одежда», «Белье», «Электроника»…
 * Lamoda — уровень крошек («Одежда», «Обувь», «Аксессуары»). Всё, чего здесь
 * нет, помечаем как «вероятно, не одежда» — товар грузим, но предупреждаем.
 */
const WEARABLE_ROOTS = new Set(
  [
    'одежда',
    'белье',
    'бельё',
    'спортивная одежда',
    'спецодежда и сизы',
    'обувь',
    'аксессуары',
    'бижутерия',
    'спортивные аксессуары',
    'головные уборы',
    'часы и украшения',
  ].map((x) => x.toLowerCase()),
);

/** Корень не в списке «одежда/аксессуары»: примерка может выйти странной. */
export function isLikelyNonWearable(card?: { category_root?: string } | null): boolean {
  const root = (card?.category_root || '').trim().toLowerCase();
  if (!root) return false; // не знаем корень — не пугаем зря
  return !WEARABLE_ROOTS.has(root);
}

export function slotLabelRu(slot: string): string {
  return GARMENT_SLOT_LABELS[slot] ?? GARMENT_SLOT_LABELS.other;
}

export function guessGarmentSlot(category?: string, title?: string, garmentLabel?: string): string {
  const blob = `${category || ''} ${title || ''} ${garmentLabel || ''}`.toLowerCase().replace(/\s+/g, ' ');
  for (const [slot, patterns] of GARMENT_SLOT_RULES) {
    if (patterns.some((re) => re.test(blob))) return slot;
  }
  return 'other';
}

export function garmentSlotForProduct(p: Product): string {
  if (!p?.card) return 'other';
  if (p.card.garment_slot) return p.card.garment_slot;
  return guessGarmentSlot(p.card.category, p.card.title, p.card.garment_label);
}

export function duplicateLookSlotsWarning(products: Product[], lookSelected: string[]): string | null {
  const bySlot = new Map<string, Product[]>();
  for (const uid of lookSelected) {
    const p = products.find((x) => x.uid === uid);
    if (!p?.card?.id || !p.selectedUrl) continue;
    const slot = garmentSlotForProduct(p);
    if (slot === 'other') continue;
    if (!bySlot.has(slot)) bySlot.set(slot, []);
    bySlot.get(slot)!.push(p);
  }
  const parts: string[] = [];
  for (const [slot, list] of bySlot) {
    if (list.length < 2) continue;
    const names = list.map((x) => (x.card?.title || 'товар').slice(0, 45)).join('», «');
    parts.push(`«${slotLabelRu(slot)}» — ${list.length} шт.: «${names}»`);
  }
  if (!parts.length) return null;
  return (
    'Предупреждение: в луке несколько вещей одного типа.\n'
    + parts.join('\n')
    + '\n\nМодель часто надевает только одну — как у вас на результате. Лучше оставить один вариант или разные типы (верх + низ).'
  );
}
