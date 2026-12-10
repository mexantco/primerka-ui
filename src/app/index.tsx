import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { useMinAppVersion } from '@/hooks/use-min-app-version';
import { deleteAccount, endSession, verifySession, type AuthSession } from '@/lib/api';
import { setSessionRejectedHandler } from '@/lib/auth-token';
import { dbg } from '@/lib/debug-log';
import { clearSession, loadSession, saveSession } from '@/lib/session';
import { setStorageScope } from '@/lib/storage';
import { capturePendingReferral } from '@/lib/store-referrer';
import { AuthScreen } from '@/screens/auth-screen';
import { PrimerkaScreen } from '@/screens/primerka-screen';
import { UpdateRequiredScreen } from '@/screens/update-required-screen';
import { usePrimerkaStore } from '@/store/primerka-store';

/**
 * Минимум, что держим круг с индикатором на входе: даже если приложение
 * собралось быстрее, анимация схлопывания должна успеть дойти до конца.
 */
const LOADING_HOLD_MS = 700;

export default function Home() {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  /** Вход пройден и данные приложения загружены — только тогда показываем экран. */
  const [entered, setEntered] = useState(false);
  const { outdated, minVersion } = useMinAppVersion();

  /**
   * Сессия мертва: сервер не принимает токен — выйти могли с другого устройства,
   * профиль удалить, срок истечь. Гасим вход только локально: токен на сервере уже
   * недействителен, стучаться туда нечем и незачем.
   */
  const dropDeadSession = useCallback((reason: string) => {
    dbg('session:rejected', { reason });
    setStorageScope(null);
    setEntered(false);
    setSession(null);
    usePrimerkaStore.getState().resetUserData();
    void clearSession();
  }, []);

  // 401 из любого запроса — тот же выход. Без этого человек остаётся на «вошедшем»
  // экране, где ничего не работает, и покинуть его можно только кнопкой «Выход».
  useEffect(() => {
    setSessionRejectedHandler(() => dropDeadSession('401'));
    return () => setSessionRejectedHandler(null);
  }, [dropDeadSession]);

  useEffect(() => {
    let cancelled = false;
    // Магазин отдаёт код установки только один раз — забираем при первом запуске
    // и храним до регистрации (она может случиться позже).
    void capturePendingReferral();
    loadSession()
      .then((saved) => {
        // Скоуп до первого чтения хранилища: иначе стор возьмёт чужие данные.
        dbg('session:loaded', { phone: saved?.phone ?? null });
        setStorageScope(saved?.user_id ?? null);
        if (!cancelled) setSession(saved);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Данные грузим под экраном входа: раньше вход отдавал сессию сразу, основной
  // экран отрисовывался и висел со своей надписью «Загрузка…». Теперь круг с
  // индикатором на входе закрывает и запросы, и загрузку данных одним движением.
  // Там же проверяем сам токен: в хранилище он переживает и выход, и удаление
  // профиля, поэтому «вошедший» экран показываем только после ответа сервера.
  useEffect(() => {
    if (!ready || !session || entered) return;
    let alive = true;
    void Promise.all([
      usePrimerkaStore.getState().bootstrap().catch(() => {}),
      verifySession(),
      new Promise((resolve) => setTimeout(resolve, LOADING_HOLD_MS)),
    ]).then(([, state]) => {
      if (!alive) return;
      if (state === 'dead') {
        dropDeadSession('startup');
        return;
      }
      setEntered(true);
    });
    return () => {
      alive = false;
    };
  }, [dropDeadSession, entered, ready, session]);

  if (!ready) return <View style={{ flex: 1 }} />;

  // Сборка старше версии в сторах: навигация не нужна вовсе — обновиться.
  if (outdated) return <UpdateRequiredScreen minVersion={minVersion} />;

  if (!session || !entered) {
    return (
      <AuthScreen
        appLoading={session != null}
        onSignedIn={(next) => {
          dbg('session:signin', { phone: next.phone });
          // Чистим память до монтирования экрана: вход мог случиться и без «Выхода»,
          // а держать в сторе чужой профиль нельзя.
          usePrimerkaStore.getState().resetUserData();
          setStorageScope(next.user_id);
          setEntered(false);
          setSession(next);
          void saveSession(next);
        }}
      />
    );
  }

  // Локальный выход одинаков для «Выхода» и для удаления профиля: после удаления
  // токен на сервере уже мёртв, поэтому порядок «сначала API, потом чистка».
  const signOutLocally = (phone: string) => {
    dbg('session:signout', { phone });
    // Сессию гасим на сервере: локально забытый токен остался бы рабочим.
    void endSession();
    setStorageScope(null);
    setEntered(false);
    setSession(null);
    usePrimerkaStore.getState().resetUserData();
    void clearSession();
  };

  return (
    <PrimerkaScreen
      accountPhone={session.phone}
      onSignOut={() => signOutLocally(session.phone)}
      onDeleteAccount={async () => {
        await deleteAccount();
        dbg('session:account-deleted', { phone: session.phone });
        signOutLocally(session.phone);
      }}
    />
  );
}
