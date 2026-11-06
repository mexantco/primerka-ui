import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { getGlassCapabilities, LiquidGlassView } from 'react-native-liquid-glassmorphism';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { primerkaFontFamily } from '@/theme/primerka';

type Tile = {
  key: 'balance' | 'settings' | 'about' | 'signout';
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const TILES: Tile[] = [
  { key: 'balance', label: 'Баланс', icon: 'wallet-outline' },
  { key: 'settings', label: 'Настройки', icon: 'settings-outline' },
  { key: 'about', label: 'О приложении', icon: 'information-circle-outline' },
  { key: 'signout', label: 'Выход', icon: 'log-out-outline' },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  onSignOut: () => void;
};

/**
 * Нижний шит профиля. Стекло тех же параметров, что у кнопки
 * «Перегенерировать» (blurRadius 16, тинт 0.35, без кромки), поэтому шит
 * читается как часть того же слоя над кадром.
 *
 * Живёт в разметке экрана, а не в Modal: библиотека захватывает подложку в
 * пределах своего root, а модалка — отдельный root, где под стеклом нет
 * ничего кроме затемнения. С модалкой стекло выходило мутным и не реагировало
 * на blurRadius/thickness — размывать было нечего.
 *
 * Работает только «Выход»: остальные плитки — заглушки до появления экранов.
 */
export function ProfileSheet({ visible, onClose, onSignOut }: Props) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
      return;
    }
    // Держим шит смонтированным, пока идёт анимация закрытия.
    progress.value = withTiming(0, { duration: 180, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) runOnJS(setMounted)(false);
    });
  }, [visible, progress]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * 360 }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  if (!mounted) return null;

  const { tier } = getGlassCapabilities();
  const glass = tier !== 'none';

  const body = (
    <View style={[styles.grid, { paddingBottom: insets.bottom + 16 }]}>
      {TILES.map((tile) => {
        const danger = tile.key === 'signout';
        return (
          <Pressable
            key={tile.key}
            accessibilityRole="button"
            accessibilityLabel={tile.label}
            onPress={() => {
              if (!danger) return;
              onClose();
              onSignOut();
            }}
            style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}>
            <Ionicons name={tile.icon} size={24} color={danger ? '#fca5a5' : '#fafafa'} />
            <Text style={[styles.tileLabel, danger && styles.tileLabelDanger]}>{tile.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <View style={styles.root}>
      <Reanimated.View style={[styles.backdropWrap, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть профиль"
        />
      </Reanimated.View>
      <Reanimated.View style={[styles.sheetWrap, sheetStyle]}>
        {glass ? (
          <LiquidGlassView
            preset="compactControl"
            borderRadius={24}
            blurRadius={16}
            tintColor="rgba(255,255,255,0.35)"
            rim={false}
            style={styles.sheet}>
            {body}
          </LiquidGlassView>
        ) : (
          <View style={[styles.sheet, styles.sheetFallback]}>{body}</View>
        )}
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 40, elevation: 40 },
  backdropWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheetWrap: { width: '100%' },
  sheet: {
    marginHorizontal: 0,
    marginBottom: 12,
    borderRadius: 24,
    overflow: 'hidden',
    paddingTop: 16,
    paddingHorizontal: 16,
  },
  sheetFallback: {
    backgroundColor: 'rgba(24,24,27,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  tile: {
    width: '48.5%',
    marginBottom: 10,
    height: 76,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  tilePressed: { opacity: 0.75 },
  tileLabel: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#fafafa',
  },
  tileLabelDanger: { color: '#fca5a5' },
});