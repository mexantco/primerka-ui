import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Alert, BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { getGlassCapabilities, LiquidGlassView } from 'react-native-liquid-glassmorphism';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatRuPhoneInput } from '@/lib/phone';
import { primerkaFontFamily } from '@/theme/primerka';

type Tile = {
  key: 'balance' | 'invite' | 'support' | 'settings' | 'about' | 'signout';
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const TILES: Tile[] = [
  { key: 'balance', label: 'Баланс', icon: 'wallet-outline' },
  { key: 'invite', label: 'Пригласить', icon: 'gift-outline' },
  { key: 'support', label: 'Поддержка', icon: 'chatbubble-ellipses-outline' },
  { key: 'settings', label: 'Настройки', icon: 'settings-outline' },
  { key: 'about', label: 'О приложении', icon: 'information-circle-outline' },
  { key: 'signout', label: 'Выход', icon: 'log-out-outline' },
];

/** Плитки раскладываем парами: нечётная последняя занимает всю строку. */
function tileRows(tiles: Tile[]): Tile[][] {
  const rows: Tile[][] = [];
  for (let i = 0; i < tiles.length; i += 2) {
    rows.push(tiles.slice(i, i + 2));
  }
  return rows;
}

type Props = {
  visible: boolean;
  onClose: () => void;
  onSignOut: () => void;
  account?: string | null;
  /** Сброс локальных данных аккаунта: товары и фото на устройстве. */
  onResetData?: () => void;
  /** Поднять шит баланса (живёт на экране из-за стекла-подложки). */
  onShowBalance?: () => void;
  /** Поднять шит поддержки. */
  onShowSupport?: () => void;
  /** Поднять шит приглашения друга. */
  onShowInvite?: () => void;
  /** Сколько обращений с непрочитанным ответом. */
  supportUnread?: number;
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
 * «Выход» завершает сессию, «Баланс» открывает одноимённый шит, «Настройки»
 * сбрасывает локальные данные — «О приложении» пока заглушка.
 */
export function ProfileSheet({
  visible,
  onClose,
  onSignOut,
  account,
  onResetData,
  onShowBalance,
  onShowSupport,
  onShowInvite,
  supportUnread = 0,
}: Props) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.exp) });
      return;
    }
    // Держим шит смонтированным, пока идёт анимация закрытия.
    progress.value = withTiming(0, { duration: 300, easing: Easing.in(Easing.cubic) }, (done) => {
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
    <View style={styles.grid}>
      {account ? (
        <Text style={styles.account}>{formatRuPhoneInput(account)}</Text>
      ) : null}
      {tileRows(TILES).map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((tile) => {
            const danger = tile.key === 'signout';
            return (
              <Pressable
                key={tile.key}
                accessibilityRole="button"
                accessibilityLabel={tile.label}
                onPress={() => {
                  if (danger) {
                    onClose();
                    onSignOut();
                    return;
                  }
                  if (tile.key === 'balance' && onShowBalance) {
                    onClose();
                    onShowBalance();
                    return;
                  }
                  if (tile.key === 'invite' && onShowInvite) {
                    onClose();
                    onShowInvite();
                    return;
                  }
                  if (tile.key === 'support' && onShowSupport) {
                    onClose();
                    onShowSupport();
                    return;
                  }
                  if (tile.key === 'settings' && onResetData) {
                    Alert.alert(
                      'Сбросить данные на устройстве?',
                      'Удалятся товары и фото этого аккаунта на телефоне. Луки останутся на сервере.',
                      [
                        { text: 'Отмена', style: 'cancel' },
                        {
                          text: 'Сбросить',
                          style: 'destructive',
                          onPress: () => {
                            onClose();
                            onResetData();
                          },
                        },
                      ],
                    );
                  }
                }}
                style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}>
                <Ionicons name={tile.icon} size={24} color={danger ? '#fca5a5' : '#fafafa'} />
                <Text style={[styles.tileLabel, danger && styles.tileLabelDanger]}>{tile.label}</Text>
                {tile.key === 'support' && supportUnread > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{supportUnread}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );

  // Шит поднимаем над панелью навигации Android: её высота приходит в insets.bottom.
  // Пол как в PrimerkaScreen: на Android inset иногда приходит нулевым.
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 0);
  const bottomGap = { marginBottom: bottomInset + 12 };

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
            // preset=''
            borderRadius={24}
            variant='clear'
            blurRadius={8}
            edgeReflectionStrength={1}
            // legibilityFloor={0.5}
            interactive
            tintColor="rgba(100,100,100,0.2)"
            refraction
            thickness={0.5}
            // specularSharpness={1}
            saturation={1.1}
            // brightness={0.7}
            magnification={1.05}
            ior={1.8}
            // dim={0.1}
            rim={false}
            style={[styles.sheet, bottomGap]}>
            {body}
          </LiquidGlassView>
        ) : (
          <View style={[styles.sheet, styles.sheetFallback, bottomGap]}>{body}</View>
        )}
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 40, elevation: 40 },
  backdropWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheetWrap: { width: '100%' },
  sheet: {
    marginHorizontal: 0,
    borderRadius: 24,
    overflow: 'hidden',
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  sheetFallback: {
    backgroundColor: 'rgba(24,24,27,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  // Фиксированная высота: ряды делят её поровну, поэтому плитки ровные.
  grid: { height: 288, gap: 10 },
  row: { flex: 1, flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(100,100,100,0)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0)',
  },
  tilePressed: { opacity: 0.75 },
  account: {
    width: '100%',
    marginBottom: 12,
    textAlign: 'center',
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(250,250,250,0.72)',
    letterSpacing: 0.3,
  },
  badge: {
    position: 'absolute',
    top: 8,
    right: 12,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: '#86efac',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: primerkaFontFamily, fontSize: 12, fontWeight: '700', color: '#0b0b0e' },
  tileLabel: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#fafafa',
  },
  tileLabelDanger: { color: '#fca5a5' },
});