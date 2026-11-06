import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { AuthSession } from '@/lib/api';
import { loadSession, saveSession } from '@/lib/session';
import { AuthScreen } from '@/screens/auth-screen';
import { PrimerkaScreen } from '@/screens/primerka-screen';

export default function Home() {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadSession()
      .then((saved) => {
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
          setSession(next);
          void saveSession(next);
        }}
      />
    );
  }
  return <PrimerkaScreen />;
}
