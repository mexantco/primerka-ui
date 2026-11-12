/** Российский номер в виде 7XXXXXXXXXX либо null. */
export function normalizeRuPhone(raw: string): string | null {
  // Поле с маской всегда отдаёт строку с `+` — префикс в ней уже лежит среди
  // цифр. Тогда к десяти цифрам добавлять семёрку нельзя: «7» от маски плюс
  // девять набранных цифр как раз и дают 10 знаков, из которых склеивался бы
  // номер 77… — валидный по проверке и неверный по смыслу, причём уже на
  // предпоследней цифре.
  const prefixed = raw.includes('+');
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('8')) digits = `7${digits.slice(1)}`;
  else if (digits.length === 10 && !prefixed) digits = `7${digits}`;
  return /^7\d{10}$/.test(digits) ? digits : null;
}

/** Маска +7 XXX XXX-XX-XX. Ввод хранит только цифры абонента. */
export function formatRuPhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('8')) digits = `7${digits.slice(1)}`;
  if (digits.startsWith('7')) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  const a = digits.slice(0, 3);
  const b = digits.slice(3, 6);
  const c = digits.slice(6, 8);
  const d = digits.slice(8, 10);
  let out = '+7';
  if (a) out += ` ${a}`;
  if (b) out += ` ${b}`;
  if (c) out += `-${c}`;
  if (d) out += `-${d}`;
  return out;
}
