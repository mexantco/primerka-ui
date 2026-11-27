/** Визуальные токены из static/index.html */
export const primerkaColors = {
  pageBg: 'transparent',
  surface: 'transparent',
  text: '#111111',
  textMuted: '#444444',
  textSecondary: '#71717a',
  border: '#e4e4e7',
  stageBg: '#27272a',
  placeholder: '#a1a1aa',
  /** Подсказка в светлом поле ввода: серая на белом не читается. */
  placeholderOnLight: 'rgba(17,17,17,0.45)',
  primary: '#111111',
  primaryFg: '#ffffff',
  secondary: '#e4e4e7',
  secondaryFg: '#111111',
  dangerBg: '#fef2f2',
  danger: '#b91c1c',
  warn: '#b45309',
  warnBg: '#fffbeb',
  warnBorder: '#fcd34d',
  ok: '#166534',
  accent: '#2563eb',
  /** Акцент интерфейса на тёмном стекле: сиреневая кромка и заливка кнопок. */
  accentSoft: '#c4b5fd',
  lookGreen: '#16a34a',
  /** Метка непрочитанной поддержки: цифра в меню профиля и точка на его кнопке. */
  supportBadge: '#86efac',
  detailBg: '#f8fafc',
  chipMeta: '#333333',
};

export const primerkaLayout = {
  maxWidth: 960,
  radius: 12,
  radiusLg: 10,
  radiusChip: 8,
  stripSize: 88,
  badgeSize: 32,
  btnRadius: 12,
  fieldRadius: 14,
};

/** Единый шрифт интерфейса — Gilroy (файлы в assets/fonts, грузятся в _layout). */
export const primerkaFontFamily = 'Gilroy';

export const primerkaSpacing = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
};
