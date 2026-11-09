import * as Clipboard from 'expo-clipboard';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { dbg } from '@/lib/debug-log';
import { CODE_ALPHABET, readPendingReferral, writePendingReferral } from '@/lib/storage';

/**
 * Код приглашения, который магазин отдал при установке.
 *
 * Android: RuStore отдаёт `referrerId`, Google Play — `referrer`; оба читаются
 * нашим нативным модулем. iOS такого механизма не имеет, поэтому там работает
 * буфер обмена: на странице приглашения есть кнопка «Скопировать код».
 */
type StoreReferrer = { store: 'rustore' | 'google' | null; value: string | null };

type NativeReferrerModule = {
  getReferrer(): Promise<StoreReferrer>;
};

const nativeModule =
  Platform.OS === 'android'
    ? (requireOptionalNativeModule<NativeReferrerModule>('InstallReferrer') ?? null)
    : null;

/** Достать код из любой формы, в которой он может приехать. */
export function extractReferralCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = String(raw);
  // `referrer=CODE`, `referrerId=CODE`, ссылка /r/CODE или просто код.
  const candidates = [
    ...text.matchAll(/(?:referrerId|referrer)=([A-Za-z0-9]{4,24})/g),
    ...text.matchAll(/\/r\/([A-Za-z0-9]{4,24})/g),
    ...text.matchAll(new RegExp(`(?:^|[^A-Za-z0-9])([${CODE_ALPHABET}]{8})(?:$|[^A-Za-z0-9])`, 'g')),
  ];
  for (const match of candidates) {
    const code = (match[1] || '').toUpperCase();
    if (code.length === 8 && [...code].every((ch) => CODE_ALPHABET.includes(ch))) return code;
  }
  return null;
}

async function readFromStore(): Promise<StoreReferrer | null> {
  if (!nativeModule) return null;
  try {
    return await nativeModule.getReferrer();
  } catch (e) {
    dbg('referrer:native-failed', { error: String(e) });
    return null;
  }
}

async function readFromClipboard(): Promise<string | null> {
  try {
    const text = await Clipboard.getStringAsync();
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Найти код приглашения при запуске и запомнить его до регистрации.
 *
 * Вызывается один раз при старте: магазин отдаёт referrer только один раз, а
 * регистрация может случиться позже — поэтому код сохраняется на устройстве.
 */
export async function capturePendingReferral(): Promise<string | null> {
  const existing = await readPendingReferral();
  if (existing) return existing;

  const fromStore = await readFromStore();
  const storeCode = extractReferralCode(fromStore?.value);
  if (storeCode) {
    await writePendingReferral(storeCode);
    dbg('referrer:from-store', { store: fromStore?.store, code: storeCode });
    return storeCode;
  }

  // iOS и все случаи, когда магазин ничего не передал: код мог остаться в буфере.
  const clipboardCode = extractReferralCode(await readFromClipboard());
  if (clipboardCode) {
    await writePendingReferral(clipboardCode);
    dbg('referrer:from-clipboard', { code: clipboardCode });
    return clipboardCode;
  }

  dbg('referrer:none');
  return null;
}

export { readPendingReferral, writePendingReferral };