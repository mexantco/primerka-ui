import { Ionicons } from '@expo/vector-icons';
import { LiquidGlassView } from 'react-native-liquid-glassmorphism';
import { Pressable, StyleSheet, View } from 'react-native';

import { primerkaLayout } from '@/theme/primerka';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  disabled?: boolean;
  danger?: boolean;
};

/**
 * Круглая кнопка-иконка на liquid glass — для панели управления поверх кадра.
 * Параметры стекла те же, что у GlassBtn: blurRadius 8, tintColor 0.1, rim=false
 * (без светящейся кромки), чтобы не было рамки.
 *
 * На Android 13+ рисуется AGSL-шейдером, на iOS 26 — нативный UIGlassEffect,
 * на iOS 15–25 — блюр, ниже API 31 на Android — полупрозрачный тинт.
 * Веб получает фолбэк без эффекта (серая пилюля).
 */
export function GlassIconBtn({ icon, label, onPress, onPressIn, onPressOut, disabled, danger }: Props) {
  const { tier } = require('react-native-liquid-glassmorphism').getGlassCapabilities();
  const glass = tier !== 'none';

  if (!glass) {
    return (
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.fallback,
          pressed && styles.pressed,
          disabled && styles.disabled,
          danger && styles.danger,
        ]}>
        <Ionicons name={icon} size={22} color="#fafafa" />
      </Pressable>
    );
  }

  return (
    <LiquidGlassView
      preset="compactControl"
      borderRadius={22}
      blurRadius={8}
      tintColor="rgba(255,255,255,0.1)"
      rim={false}
      style={styles.glass}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        accessibilityLabel={label}
        style={({ pressed }) => [
          styles.press,
          pressed && styles.pressed,
          disabled && styles.disabled,
          danger && styles.danger,
        ]}>
        <Ionicons name={icon} size={22} color="#fafafa" />
      </Pressable>
    </LiquidGlassView>
  );
}

const styles = StyleSheet.create({
  glass: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(24,24,27,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  press: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
  danger: { opacity: 0.9 },
});