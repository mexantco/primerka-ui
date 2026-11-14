import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { LiquidGlassView, getGlassCapabilities } from 'react-native-liquid-glassmorphism';

import { primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /**
   * Режим «Примерка»: радужная кромка и вращающийся свет — кнопка просит
   * нажать себя, пока результата ещё нет.
   */
  iridescent?: boolean;
};

/** Сила радужной кромки. Больше 0.5 читается как наклейка, а не как стекло. */
const IRIDESCENCE = 0.5;
/**
 * Полный оборот света. `lightAngle` у библиотеки в РАДИАНАХ (см. types.ts),
 * поэтому 0→360° это 0→2π. Восемь секунд — медленно enough, чтобы читалось
 * как блик по стеклу, а не как стробоскоп.
 */
const LIGHT_TURN_MS = 8000;

/**
 * Кнопка на liquid glass (react-native-liquid-glassmorphism).
 * На Android 13+ рисуется AGSL-шейдером (блюр + преломление кромки + дисперсия),
 * на iOS 26 — нативный UIGlassEffect, на iOS 15–25 — блюр, ниже API 31 на Android —
 * полупрозрачный тинт. Веб получает фолбэк без эффекта, там рисуем пилюлю.
 *
 * Подложка для эффекта — кадр примерки под кнопкой: правилу «фон должен быть
 * детальным» это соответствует, на плоском цвете преломление не видно.
 *
 * `iridescent` вешает на стекло `iridescence` и крутит `lightAngle`. Проп
 * обычный float, натив по каждому кадру делает `invalidate()` — покадровая
 * подача из JS работает. `useAnimatedProps` сюда не проведёшь: обёртка
 * `LiquidGlassView` не пробрасывает ref до нативного вью, поэтому угол
 * крутится через rAF; для одной кнопки цена одного float-пропа за кадр
 * незаметна.
 */
export function GlassBtn({ label, onPress, disabled, iridescent }: Props) {
  // getGlassCapabilities считает возможности по Platform — без монтирования вью.
  const { tier } = getGlassCapabilities();
  const glass = tier !== 'none';
  const [lightAngle, setLightAngle] = useState(0);
  const startRef = useRef(0);

  useEffect(() => {
    if (!iridescent || !glass) return;
    let raf = 0;
    startRef.current = Date.now();
    const tick = () => {
      const elapsed = (Date.now() - startRef.current) / LIGHT_TURN_MS;
      setLightAngle((elapsed % 1) * Math.PI * 2);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [iridescent, glass]);

  if (!glass) {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.fallback,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}>
        <Text style={styles.text}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <LiquidGlassView
      preset="compactControl"
      borderRadius={primerkaLayout.btnRadius}
      blurRadius={16}
      tintColor="rgba(255,255,255,0.35)"
      // rim — светящаяся кромка стекла: именно она читается как рамка вокруг
      // кнопки, поэтому выключена. Скругление задаёт borderRadius.
      rim={false}
      iridescence={iridescent ? IRIDESCENCE : undefined}
      lightAngle={iridescent ? lightAngle : undefined}
      style={styles.glass}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.press,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}>
        <Text style={styles.text}>{label}</Text>
      </Pressable>
    </LiquidGlassView>
  );
}

const styles = StyleSheet.create({
  glass: { borderRadius: primerkaLayout.btnRadius },
  press: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    borderRadius: primerkaLayout.btnRadius,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  pressed: { opacity: 0.86 },
  disabled: { opacity: 0.45 },
  text: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: '#fafafa',
  },
});
