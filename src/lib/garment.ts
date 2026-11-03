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

const GARMENT_SLOT_RULES: [string, RegExp[]][] = [
  ['dress', [/плать/i, /сарафан/i, /комбинезон/i, /\bdress\b/i, /jumpsuit/i]],
  ['underwear', [/бюстгальтер/i, /\bбра\b/i, /трус/i, /нижн\w*\s+бель/i, /комплект\w*\s+бель/i, /\bбель[её]/i, /\bлиф\b/i, /купальник/i, /плавк/i, /бикини/i, /lingerie/i, /underwear/i, /panties/i]],
  ['shoes', [/обув/i, /туфл/i, /кроссов/i, /ботин/i, /сапог/i, /балетк/i, /шлеп/i, /сандал/i, /лофер/i, /мокасин/i, /\bshoe/i, /sneaker/i, /boots/i]],
  ['head', [/шляп/i, /кепк/i, /панам/i, /берет/i, /шапк/i, /козыр/i, /\bhat\b/i, /\bcap\b/i]],
  ['bottom', [/джинс/i, /брюк/i, /штаны/i, /юбк/i, /шорт/i, /леггинс/i, /лосин/i, /бридж/i, /\bjeans\b/i, /\bpants\b/i, /\bskirt\b/i, /trousers/i]],
  ['outerwear', [/куртк/i, /пальто/i, /пухов/i, /плащ/i, /ветровк/i, /парк/i, /дублен/i, /тренч/i, /\bcoat\b/i, /\bjacket\b/i]],
  ['bag', [/сумк/i, /рюкзак/i, /клатч/i, /шоппер/i, /\bbag\b/i, /backpack/i]],
  ['top', [/футбол/i, /рубаш/i, /блуз/i, /свитер/i, /худи/i, /толстов/i, /корсет/i, /\bтоп\b/i, /майк/i, /водолаз/i, /жакет/i, /кардиган/i, /пиджак/i, /\bshirt\b/i, /blouse/i, /hoodie/i, /sweater/i]],
  ['accessory', [/ремен/i, /шарф/i, /перчат/i, /очк/i, /украшен/i, /бижут/i, /\bbelt\b/i, /scarf/i, /glove/i]],
];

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
