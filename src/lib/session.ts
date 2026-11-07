import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AuthSession } from '@/lib/api';
import { setAuthToken } from '@/lib/auth-token';
import { LS_SESSION } from '@/lib/storage';

export async function loadSession(): Promise<AuthSession | null> {
  try {
    const raw = await AsyncStorage.getItem(LS_SESSION);
    if (!raw) return null;
    const data = JSON.parse(raw) as AuthSession;
    if (
      !data?.token ||
      !data.phone ||
      !data.user_id ||
      (data.channel !== 'telegram' && data.channel !== 'max')
    ) {
      return null;
    }
    setAuthToken(data.token);
    return data;
  } catch {
    return null;
  }
}

export async function saveSession(session: AuthSession): Promise<void> {
  setAuthToken(session.token);
  await AsyncStorage.setItem(LS_SESSION, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  setAuthToken(null);
  await AsyncStorage.removeItem(LS_SESSION);
}
