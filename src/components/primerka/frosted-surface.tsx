import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useBlurTarget } from '@/components/primerka/blur-target-context';

type Props = {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  borderRadius?: number;
  intensity?: number;
  accent?: boolean;
  danger?: boolean;
};

/**
 * Нативный blur (expo-blur). Android требует BlurTargetView под кнопками —
 * см. BlurTargetLayer на экране примерки.
 * tint «dark» даёт лишь затемнение — берём материал без плотной заливки.
 */
export function FrostedSurface({
  children,
  style,
  borderRadius = 0,
  intensity,
  accent,
  danger,
}: Props) {
  const blurTarget = useBlurTarget();
  const shell: StyleProp<ViewStyle> = [
    borderRadius > 0 ? { borderRadius, overflow: 'hidden' } : null,
    styles.border,
    accent && styles.borderAccent,
    danger && styles.borderDanger,
    style,
  ];

  if (Platform.OS === 'web') {
    return <View style={[styles.web, shell]}>{children}</View>;
  }

  const blurIntensity =
    intensity ??
    (Platform.OS === 'android' ? 80 : 55);
  const tint = Platform.OS === 'ios' ? 'systemThinMaterialDark' : 'default';

  return (
    <BlurView
      intensity={blurIntensity}
      tint='dark'
      blurTarget={Platform.OS === 'android' ? blurTarget ?? undefined : undefined}
      blurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
      blurReductionFactor={Platform.OS === 'android' ? 2 : undefined}
      style={shell}>
      {children}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  border: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  borderAccent: {
    borderColor: 'rgba(196,181,253,0.55)',
  },
  borderDanger: {
    borderColor: 'rgba(252,165,165,0.45)',
  },
  web: {
    backgroundColor: 'rgba(24,24,27,0.55)',
  },
});