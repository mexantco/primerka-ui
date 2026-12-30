import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FrostedSurface } from '@/components/primerka/frosted-surface';
import { ShimmerIcon } from '@/components/primerka/shimmer-icon';
import { formatRuPhoneInput } from '@/lib/phone';
import { primerkaColors, primerkaFontFamily } from '@/theme/primerka';
import { BalanceSection } from '@/components/primerka/profile/balance-section';
import { InviteSection } from '@/components/primerka/profile/invite-section';
import { AboutSection } from '@/components/primerka/profile/about-section';
import { SettingsSection } from '@/components/primerka/profile/settings-section';
import { SupportSection } from '@/components/primerka/profile/support-section';

type Section = 'menu' | 'balance' | 'invite' | 'support' | 'settings' | 'about';

type Tile = {
  key: Section | 'signout';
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

const SECTION_TITLE: Partial<Record<Section, string>> = {
  balance: 'Баланс',
  invite: 'Пригласить',
  support: 'Поддержка',
  settings: 'Настройки',
  about: 'О приложении',
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onSignOut: () => void;
  account?: string | null;
  /** Показать обучение по кнопкам заново (в разделе настроек). */
  onReplayOnboarding?: () => void;
  /** Сброс локальных данных аккаунта (в разделе настроек). */
  onResetData?: () => void;
  /** Мягкое удаление профиля: подтверждение спрашивает экран. */
  onDeleteAccount?: () => void;
  /** Сколько обращений с непрочитанным ответом. */
  supportUnread?: number;
  /** Поддержка сообщила новый счётчик непрочитанных. */
  onUnreadChange?: (count: number) => void;
  /** Открыть сразу раздел (например баланс после 402), иначе меню. */
  startSection?: Section;
};

/**
 * Нижний шит профиля: меню и все его разделы в одном стекле.
 *
 * Баланс, приглашение, поддержка и настройки — секции внутри этого же
 * стекла, отдельные шиты больше не поднимаются: иначе каждый переход
 * пересоздавал слой стекла и разрывал шит.
 *
 * Живёт в разметке экрана, а не в Modal: библиотека захватывает подложку в
 * пределах своего root, а модалка — отдельный root, где под стеклом нет
 * ничего кроме затемнения.
 */
export function ProfileSheet({
  visible,
  onClose,
  onSignOut,
  account,
  onReplayOnboarding,
  onResetData,
  onDeleteAccount,
  supportUnread = 0,
  onUnreadChange,
  startSection = 'menu',
}: Props) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);
  const [section, setSection] = useState<Section>(startSection);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setSection(startSection);
      progress.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.exp) });
      return;
    }
    // Держим шит смонтированным, пока идёт анимация закрытия.
    progress.value = withTiming(0, { duration: 300, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) {
        runOnJS(setMounted)(false);
        runOnJS(setSection)('menu');
      }
    });
  }, [visible, progress, startSection]);

  // Аппаратная «назад»: сначала из раздела в меню, потом закрыть шит.
  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (section !== 'menu') {
        setSection('menu');
        return true;
      }
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose, section]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * 360 + 150 }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  if (!mounted) return null;

  const openSection = (key: Section | 'signout') => {
    if (key === 'signout') {
      onClose();
      onSignOut();
      return;
    }
    setSection(key);
  };

  const menu = (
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
                onPress={() => openSection(tile.key)}
                style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}>
                {tile.key === 'invite' ? (
                  <ShimmerIcon name={tile.icon} size={24} />
                ) : (
                  <Ionicons name={tile.icon} size={24} color={danger ? '#fca5a5' : '#fafafa'} />
                )}
                <Text style={[styles.tileLabel, danger && styles.tileLabelDanger]}>
                  {tile.label}
                </Text>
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

  const body = (
    <View style={styles.body}>
      {section !== 'menu' ? (
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Назад в меню профиля"
            onPress={() => setSection('menu')}
            style={styles.backBtn}>
            <Ionicons name="chevron-back" size={20} color="#fafafa" />
            <Text style={styles.backText}>Профиль</Text>
          </Pressable>
          <Text style={styles.title}>{SECTION_TITLE[section]}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Закрыть"
            onPress={onClose}
            style={styles.closeBtn}>
            <Ionicons name="close" size={20} color="rgba(250,250,250,0.8)" />
          </Pressable>
        </View>
      ) : null}

      {section === 'menu' ? menu : null}
      {section === 'balance' ? <BalanceSection onClose={onClose} /> : null}
      {section === 'invite' ? <InviteSection onClose={onClose} /> : null}
      {section === 'support' ? <SupportSection onUnreadChange={onUnreadChange} /> : null}
      {section === 'settings' ? (
        <SettingsSection
          onReplayOnboarding={onReplayOnboarding}
          onResetData={onResetData}
          onDeleteAccount={onDeleteAccount}
        />
      ) : null}
      {section === 'about' ? <AboutSection /> : null}
    </View>
  );

  // Шит поднимаем над панелью навигации Android: её высота приходит в insets.bottom.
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
        <FrostedSurface
          borderRadius={24}
          intensity={42}
          style={[styles.sheet, bottomGap, { paddingBottom: 150 }]}>
          {body}
        </FrostedSurface>
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 80, elevation: 24 },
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
  body: { minHeight: 288 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  title: {
    fontFamily: primerkaFontFamily,
    fontSize: 16,
    fontWeight: '700',
    color: '#fafafa',
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { fontFamily: primerkaFontFamily, fontSize: 14, color: '#fafafa' },
  closeBtn: { padding: 6 },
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
    backgroundColor: primerkaColors.supportBadge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    fontWeight: '700',
    color: '#0b0b0e',
  },
  tileLabel: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#fafafa',
  },
  tileLabelDanger: { color: '#fca5a5' },
});
