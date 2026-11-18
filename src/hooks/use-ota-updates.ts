import * as Updates from 'expo-updates';
import { useEffect, useRef } from 'react';
import { Alert, AppState, Platform } from 'react-native';

import { showToast } from '@/components/primerka/toast';

/** OTA живёт только в релизной сборке: в dev JS приходит с Metro. */
function updatesAvailable(): boolean {
  return !__DEV__ && Platform.OS !== 'web' && Updates.isEnabled;
}

async function checkFetchAndOffer(): Promise<void> {
  const check = await Updates.checkForUpdateAsync();
  if (!check.isAvailable) return;

  await Updates.fetchUpdateAsync();
  Alert.alert(
    'Обновление',
    'Загружена новая версия приложения. Перезапустить сейчас?',
    [
      { text: 'Позже', style: 'cancel' },
      { text: 'Обновить', onPress: () => void Updates.reloadAsync() },
    ],
    { cancelable: true },
  );
}

/**
 * Проверка EAS Update при старте и при возврате в приложение.
 * Один прогон за раз: повторный вход в active не запускает параллельную проверку.
 */
export function useOtaUpdates() {
  const busy = useRef(false);

  useEffect(() => {
    if (!updatesAvailable()) return;

    const run = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        await checkFetchAndOffer();
      } catch (e) {
        // Сеть/канал недоступны — молча: обновление не критично для работы.
        console.warn('primerka: ota check failed', e);
      } finally {
        busy.current = false;
      }
    };

    void run();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });
    return () => sub.remove();
  }, []);
}

/** Ручная проверка из настроек: говорит вслух, когда обновиться нечему. */
export async function manualOtaCheck(): Promise<void> {
  if (__DEV__ || Platform.OS === 'web') {
    showToast('Обновления доступны только в собранном приложении');
    return;
  }
  if (!Updates.isEnabled) {
    showToast('Сервис обновлений отключён в этой сборке');
    return;
  }
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      showToast('У вас уже последняя версия');
      return;
    }
    await Updates.fetchUpdateAsync();
    Alert.alert('Обновление', 'Загружено. Перезапустить?', [
      { text: 'Позже', style: 'cancel' },
      { text: 'Обновить', onPress: () => void Updates.reloadAsync() },
    ]);
  } catch (e) {
    console.warn('primerka: manual ota check failed', e);
    showToast('Не удалось проверить обновление');
  }
}