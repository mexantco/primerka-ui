import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LiquidGlassView, getGlassCapabilities } from 'react-native-liquid-glassmorphism';

import { primerkaColors, primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
};

/**
 * Кнопка на liquid glass (react-native-liquid-glassmorphism).
 * На Android 13+ рисуется AGSL-шейдером (блюр + преломление кромки + дисперсия),
 * на iOS 26 — нативный UIGlassEffect, на iOS 15–25 — блюр, ниже API 31 на Android —
 * полупрозрачный тинт. Веб получает фолбэк без эффекта, там рисуем пилюлю.
 *
 * Подложка для эффекта — кадр примерки под кнопкой: правилу «фон должен быть
 * детальным» это соответствует, на плоском цвете преломление не видно.
 */
export function GlassBtn({ label, onPress, disabled }: Props) {
  // getGlassCapabilities считает возможности по Platform — без монтирования вью.
  const { tier } = getGlassCapabilities();
  const glass = tier !== 'none';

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
    color: primerkaColors.text,
  },
});