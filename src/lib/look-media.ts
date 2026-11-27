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

/**
 * Версия картинки из адреса сервера («?v=…», отдаётся по времени файла).
 * Перегенерация меняет её, поэтому по версии видно, что локальная копия устарела.
 */
export function lookImageVersion(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const query = url.split('?')[1];
  if (!query) return undefined;
  const version = new URLSearchParams(query).get('v');
  return version || undefined;
}

/** Имя файла с версией: у перерисованного лука меняется и адрес, и путь на диске. */
function lookFileName(comboKey: string, version?: string): string {
  return version
    ? `${safeName(comboKey)}@${safeName(version)}.jpg`
    : `${safeName(comboKey)}.jpg`;
}

async function looksDir(phash: string) {
  const fs = await loadFs();
  if (!fs) return null;
  const dir = new fs.Directory(fs.Paths.document, ROOT_DIR, safeName(phash));
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return { fs, dir };
}

/** Все скачанные копии одного лука: старая без версии и версии после перегенераций. */
function lookFiles(ctx: NonNullable<Awaited<ReturnType<typeof looksDir>>>, comboKey: string) {
  const legacy = `${safeName(comboKey)}.jpg`;
  const versioned = `${safeName(comboKey)}@`;
  return ctx.dir
    .list()
    .filter((entry) => entry instanceof ctx.fs.File)
    .filter((entry) => entry.name === legacy || entry.name.startsWith(versioned));
}

/** Уже скачанная картинка лука, если файл на месте. */
export async function getCachedLookUri(
  phash: string,
  comboKey: string,
  version?: string,
): Promise<string | null> {
  try {
    const ctx = await looksDir(phash);
    if (!ctx) return null;
    const exact = new ctx.fs.File(ctx.dir, lookFileName(comboKey, version));
    if (exact.exists && exact.size > 0) return exact.uri;
    // Версия известна, а файла под неё нет: копия устарела — пусть caller возьмёт сеть.
    if (version) return null;
    const latest = lookFiles(ctx, comboKey)
      .filter((file) => file.exists && file.size > 0)
      .sort((a, b) => b.name.localeCompare(a.name))[0];
    return latest?.uri ?? null;
  } catch (error) {
    console.warn('primerka: не прочитать кэш лука', error);
    return null;
  }
}

/**
 * Скачивает картинку лука в документы приложения и возвращает локальный uri.
 * force — перегенерированный лук: старая копия больше не годится.
 */
export async function cacheLookImage(
  phash: string,
  comboKey: string,
  remoteUrl: string,
  opts?: { force?: boolean },
): Promise<string | null> {
  try {
    const ctx = await looksDir(phash);
    if (!ctx) return null;
    const file = new ctx.fs.File(ctx.dir, lookFileName(comboKey, lookImageVersion(remoteUrl)));
    if (!opts?.force && file.exists && file.size > 0) return file.uri;
    if (file.exists) file.delete();
    const saved = await ctx.fs.File.downloadFileAsync(remoteUrl, file);
    if (!saved.exists || saved.size === 0) return null;
    for (const stale of lookFiles(ctx, comboKey)) {
      if (stale.name === file.name) continue;
      try {
        stale.delete();
      } catch {
        /* старую копию уберёт следующая загрузка */
      }
    }
    return saved.uri;
  } catch (error) {
    console.warn('primerka: не удалось скачать лук в кэш', error);
    return null;
  }
}

export async function deleteCachedLook(phash: string, comboKey: string): Promise<void> {
  try {
    const ctx = await looksDir(phash);
    if (!ctx) return;
    for (const file of lookFiles(ctx, comboKey)) {
      try {
        file.delete();
      } catch {
        /* файла уже нет */
      }
    }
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