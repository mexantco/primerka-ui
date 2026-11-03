import { Platform } from 'react-native';

type FsModule = typeof import('expo-file-system');

const ROOT_DIR = 'looks';

let fsPromise: Promise<FsModule | null> | null = null;

/**
 * На web файловой системы нет — модуль грузим лениво, чтобы сборка web
 * не падала на нативном модуле и поведение осталось прежним (только сервер).
 */
function loadFs(): Promise<FsModule | null> {
  if (Platform.OS === 'web') return Promise.resolve(null);
  if (!fsPromise) fsPromise = import('expo-file-system').catch(() => null);
  return fsPromise;
}

/** combo_key содержит «+», поэтому имя файла санируем. */
function safeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function looksDir(phash: string) {
  const fs = await loadFs();
  if (!fs) return null;
  const dir = new fs.Directory(fs.Paths.document, ROOT_DIR, safeName(phash));
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return { fs, dir };
}

/** Уже скачанная картинка лука, если файл на месте. */
export async function getCachedLookUri(phash: string, comboKey: string): Promise<string | null> {
  try {
    const ctx = await looksDir(phash);
    if (!ctx) return null;
    const file = new ctx.fs.File(ctx.dir, `${safeName(comboKey)}.jpg`);
    return file.exists && file.size > 0 ? file.uri : null;
  } catch (error) {
    console.warn('primerka: не прочитать кэш лука', error);
    return null;
  }
}

/** Скачивает картинку лука в документы приложения и возвращает локальный uri. */
export async function cacheLookImage(
  phash: string,
  comboKey: string,
  remoteUrl: string,
): Promise<string | null> {
  try {
    const ctx = await looksDir(phash);
    if (!ctx) return null;
    const file = new ctx.fs.File(ctx.dir, `${safeName(comboKey)}.jpg`);
    if (file.exists && file.size > 0) return file.uri;
    const saved = await ctx.fs.File.downloadFileAsync(remoteUrl, file);
    return saved.exists && saved.size > 0 ? saved.uri : null;
  } catch (error) {
    console.warn('primerka: не удалось скачать лук в кэш', error);
    return null;
  }
}

export async function deleteCachedLook(phash: string, comboKey: string): Promise<void> {
  try {
    const ctx = await looksDir(phash);
    if (!ctx) return;
    const file = new ctx.fs.File(ctx.dir, `${safeName(comboKey)}.jpg`);
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('primerka: не удалить кэш лука', error);
  }
}

export async function deleteCachedPerson(phash: string): Promise<void> {
  try {
    const fs = await loadFs();
    if (!fs) return;
    const dir = new fs.Directory(fs.Paths.document, ROOT_DIR, safeName(phash));
    if (dir.exists) dir.delete();
  } catch (error) {
    console.warn('primerka: не удалить кэш персоны', error);
  }
}