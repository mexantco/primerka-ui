import React, { useEffect } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { LiquidGlassView } from 'react-native-liquid-glassmorphism';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { primerkaLayout } from '@/theme/primerka';

const { width, height } = Dimensions.get('window');
const RADIUS = 24; // половина шарика за экраном

// Длина периметра: верх + право + низ + лево.
const PERIMETER = width * 2 + height * 2;

type Props = {
  visible: boolean;
};

/**
 * Лоадер на весь экран: стекло + белый шарик, летающий по периметру экрана.
 * Шарик позиционирован так, что его центр на границе экрана — половина за экраном.
 */
export function FullscreenLoader({ visible }: Props) {
  // Прогресс от 0 до PERIMETER (движение вдоль периметра).
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      cancelAnimation(progress);
      progress.value = 0;
      return;
    }

    // Движение по периметру: 0 → PERIMETER за 4 секунды, бесконечный повтор.
    progress.value = withRepeat(
      withTiming(PERIMETER, { duration: 4000 }),
      -1, // бесконечно
      false, // не перезапускать, а продолжать (плавный цикл)
    );
  }, [visible]);

  const ballStyle = useAnimatedStyle(() => {
    const p = progress.value % PERIMETER;

    let x: number;
    let y: number;

    // Верхняя сторона: слева направо (y = 0, x от 0 до width)
    if (p < width) {
      x = p - RADIUS;
      y = -RADIUS;
    }
    // Правая сторона: сверху вниз (x = width, y от 0 до height)
    else if (p < width + height) {
      x = width - RADIUS;
      y = p - width - RADIUS;
    }
    // Нижняя сторона: справа налево (y = height, x от width до 0)
    else if (p < width * 2 + height) {
      x = width - (p - width - height) - RADIUS;
      y = height - RADIUS;
    }
    // Левая сторона: снизу вверх (x = 0, y от height до 0)
    else {
      x = -RADIUS;
      y = height - (p - width * 2 - height) - RADIUS;
    }

    return {
      transform: [{ translateX: x }, { translateY: y }],
    };
  });

  if (!visible) return null;

  return (
    <View style={styles.root} pointerEvents="none">
      {/* Шарик под стеклом */}
      <Animated.View style={[styles.ball, ballStyle]} />
      {/* Стекло поверх шарика — упрощено до тинта без захвата фона */}
      <LiquidGlassView
        // Отключаем всё тяжёлое: захват фона, блюр, шейдеры.
        // Оставляем только полупрозрачный тинт — шарик будет виден.
        blurRadius={0}
        rim={false}
        specular={false}
        thickness={0}
        tintColor="rgba(255,255,255,0.12)"
        // paused={true} — отключаем захват фона каждый кадр (Android)
        paused
        style={styles.glass}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
    backgroundColor: 'transparent',
  },
  glass: {
    ...StyleSheet.absoluteFill,
    borderRadius: 0,
  },
  ball: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: RADIUS * 2,
    height: RADIUS * 2,
    borderRadius: RADIUS,
    backgroundColor: '#ffffff',
    shadowColor: '#ffffff',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 16,
    elevation: 12,
  },
});
