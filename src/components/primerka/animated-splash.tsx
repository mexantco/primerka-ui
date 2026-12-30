import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { SPLASH_BACKGROUND, SPLASH_FADE_MS } from '@/constants/splash';

type Props = {
  onDone: () => void;
};

/**
 * Клон нативного сплеша: заливка его цветом, которая гаснет в прозрачность.
 *
 * Нативный сплеш нельзя ни анимировать, ни показать в нём картинку (на Android
 * его арт система обрезает маской и рисует в своём размере), поэтому он — один
 * цвет, совпадающий со средним оттенком фона приложения. Момент передачи из
 * нативного сплеша в клон из-за этого не виден: цвет тот же. Остаётся увести
 * заливку в ноль — под ней уже нарисован фон приложения с интерфейсом.
 */
export function AnimatedSplash({ onDone }: Props) {
  const fade = useSharedValue(1);
  // Гасим ровно один раз: повторный запуск сбросил бы анимацию с середины.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    SplashScreen.hideAsync().catch(() => {});
    fade.value = withTiming(0, { duration: SPLASH_FADE_MS }, (done) => {
      if (done) runOnJS(onDone)();
    });
  }, [fade, onDone]);

  const style = useAnimatedStyle(() => ({ opacity: fade.value }));

  return <Animated.View style={[styles.root, style]} pointerEvents="auto" />;
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 90,
    elevation: 90,
    backgroundColor: SPLASH_BACKGROUND,
  },
});
