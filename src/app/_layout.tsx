import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as Font from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { ShareIntentProvider } from 'expo-share-intent';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ToastHost } from '@/components/primerka/toast';
import { useOtaUpdates } from '@/hooks/use-ota-updates';
import '@/global.css';

SplashScreen.preventAutoHideAsync();

/**
 * Gilroy: один fontFamily, несколько весов — expo-font соберёт multi-face
 * typeface, и `fontWeight` в стилях сам подберёт файл (Android API 29+;
 * ниже подхватится Regular, bold синтезируется).
 */
const GILROY_FACES: Parameters<typeof Font.loadAsync>[0] = [
  {
    fontFamily: 'Gilroy',
    fontDefinitions: [
      { path: require('../../assets/fonts/Gilroy-Light.ttf'), weight: '300' },
      { path: require('../../assets/fonts/Gilroy-Regular.ttf'), weight: '400' },
      { path: require('../../assets/fonts/Gilroy-Medium.ttf'), weight: '500' },
      { path: require('../../assets/fonts/Gilroy-Semibold.ttf'), weight: '600' },
      { path: require('../../assets/fonts/Gilroy-Bold.ttf'), weight: '700' },
      { path: require('../../assets/fonts/Gilroy-Extrabold.ttf'), weight: '800' },
    ],
  },
];

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

export default function RootLayout() {
  const [fontsReady, setFontsReady] = useState(false);
  useOtaUpdates();

  useEffect(() => {
    let alive = true;
    // Сплэш держим, пока не встали начертания — иначе первый кадр мигнёт системным шрифтом.
    Font.loadAsync(GILROY_FACES)
      .catch((e) => console.warn('primerka: font load', e))
      .finally(() => {
        if (alive) setFontsReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync();
  }, [fontsReady]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ShareIntentProvider options={{ resetOnBackground: true }}>
        <QueryClientProvider client={queryClient}>
          <View style={{ flex: 1 }}>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="index" />
            </Stack>
            <ToastHost />
          </View>
        </QueryClientProvider>
      </ShareIntentProvider>
    </GestureHandlerRootView>
  );
}
