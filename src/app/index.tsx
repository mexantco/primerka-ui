import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { AuthSession } from '@/lib/api';
import { dbg } from '@/lib/debug-log';
import { clearSession, loadSession, saveSession } from '@/lib/session';
import { setStorageScope } from '@/lib/storage';
import { capturePendingReferral } from '@/lib/store-referrer';
import { AuthScreen } from '@/screens/auth-screen';
import { PrimerkaScreen } from '@/screens/primerka-screen';
import { usePrimerkaStore } from '@/store/primerka-store';

export default function Home() {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);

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

  if (!ready) return <View style={{ flex: 1 }} />;
  if (!session) {
    return (
      <AuthScreen
        onSignedIn={(next) => {
          dbg('session:signin', { phone: next.phone });
          // Чистим память до монтирования экрана: вход мог случиться и без «Выхода»,
          // а держать в сторе чужой профиль нельзя.
          usePrimerkaStore.getState().resetUserData();
          setStorageScope(next.user_id);
          setSession(next);
          void saveSession(next);
        }}
      />
    );
  }
  return (
    <PrimerkaScreen
      accountPhone={session.phone}
      onSignOut={() => {
        dbg('session:signout', { phone: session.phone });
        setStorageScope(null);
        setSession(null);
        usePrimerkaStore.getState().resetUserData();
        void clearSession();
      }}
    />
  );
}
