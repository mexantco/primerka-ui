import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { getGlassCapabilities, LiquidGlassView } from 'react-native-liquid-glassmorphism';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast } from '@/components/primerka/toast';
import { getReferral } from '@/lib/api';
import { describeError } from '@/lib/errors';
import type { ReferralStats } from '@/lib/types';
import { primerkaFontFamily } from '@/theme/primerka';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Вернуться в профиль — приглашение открывается из него. */
  onBack?: () => void;
};

/**
 * Приглашение друга: код, ссылка, что получает друг и что получаешь ты.
 * Стекло и скелет — как у остальных шитов экрана.
 */
export function InviteSheet({ visible, onClose, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);

  const [data, setData] = useState<ReferralStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await getReferral());
    } catch (e) {
      setError(describeError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.exp) });
      void load();
      return;
    }
    progress.value = withTiming(0, { duration: 300, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) runOnJS(setMounted)(false);
    });
  }, [visible, progress, load]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * 360 }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  if (!mounted) return null;

  const { tier } = getGlassCapabilities();
  const glass = tier !== 'none';

  const share = async () => {
    if (!data) return;
    try {
      await Share.share({
        message:
          `Примеряю одежду на себя, не выходя из дома — вот что получилось. ` +
          `Введи мой код ${data.code} при регистрации, первый лук будет бесплатным: ${data.link}`,
        url: data.link,
      });
    } catch (e) {
      showToast(e);
    }
  };

  const body = (
    <View style={styles.body}>
      <View style={styles.header}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Назад в профиль"
            onPress={onBack}
            style={styles.backBtn}>
            <Ionicons name="chevron-back" size={20} color="#fafafa" />
            <Text style={styles.backText}>Профиль</Text>
          </Pressable>
        ) : (
          <Text style={styles.title}>Пригласить друга</Text>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.closeBtn}>
          <Ionicons name="close" size={20} color="rgba(250,250,250,0.8)" />
        </Pressable>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {loading && !data ? (
        <ActivityIndicator color="#fafafa" style={{ marginTop: 24 }} />
      ) : data ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
          <View style={styles.codeBox}>
            <Text selectable style={styles.code}>
              {data.code}
            </Text>
            <Text style={styles.codeHint}>удержайте код, чтобы скопировать</Text>
          </View>

          <Text style={styles.explain}>
            Без кода новичку дают {data.welcome_credits ?? 6} кредитов, а по вашему коду —
            {data.friend_total_credits ?? (data.welcome_credits ?? 6) + data.friend_bonus_credits}.
            Вам приходит доля маржи с его первого пополнения.
          </Text>

          <View style={styles.stats}>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{data.registered}</Text>
              <Text style={styles.statLabel}>пришли по коду</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{data.paid}</Text>
              <Text style={styles.statLabel}>пополнили</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{data.earned_credits}</Text>
              <Text style={styles.statLabel}>кредитов с них</Text>
            </View>
          </View>

          {data.invited.length ? (
            <View style={styles.list}>
              {data.invited.map((f, i) => (
                <View key={`${f.phone}-${i}`} style={styles.row}>
                  <Text style={styles.rowPhone}>{f.phone}</Text>
                  <Text style={[styles.rowStatus, f.status !== 'registered' ? styles.rowStatusPaid : null]}>
                    {f.status === 'registered' ? 'не пополнил' : `+${f.reward_credits} вам`}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.empty}>Пока никто не пришёл по вашему коду</Text>
          )}
        </ScrollView>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => void share()}
        disabled={!data}
        style={({ pressed }) => [styles.shareBtn, pressed && { opacity: 0.85 }]}>
        <Ionicons name="share-outline" size={18} color="#0b0b0e" />
        <Text style={styles.shareText}>Поделиться ссылкой</Text>
      </Pressable>
    </View>
  );

  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 0);
  const bottomGap = { marginBottom: bottomInset + 12 };

  return (
    <View style={styles.root}>
      <Reanimated.View style={[styles.backdropWrap, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть приглашение"
        />
      </Reanimated.View>
      <Reanimated.View style={[styles.sheetWrap, sheetStyle]}>
        {glass ? (
          <LiquidGlassView
            borderRadius={24}
            variant="clear"
            blurRadius={8}
            edgeReflectionStrength={1}
            interactive
            tintColor="rgba(100,100,100,0.2)"
            refraction
            thickness={0.5}
            saturation={1.1}
            magnification={1.05}
            ior={1.8}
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
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 46, elevation: 46 },
  backdropWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheetWrap: { width: '100%' },
  sheet: {
    borderRadius: 24,
    overflow: 'hidden',
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  sheetFallback: {
    backgroundColor: 'rgba(24,24,27,0.88)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  body: { height: 400 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: primerkaFontFamily, fontSize: 16, fontWeight: '700', color: '#fafafa' },
  closeBtn: { padding: 6 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { fontFamily: primerkaFontFamily, fontSize: 14, color: '#fafafa' },
  scroll: { flex: 1 },
  content: { gap: 12, paddingVertical: 12, alignItems: 'stretch' },
  codeBox: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.24)',
  },
  code: {
    fontFamily: primerkaFontFamily,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 3,
    color: '#fafafa',
  },
  codeHint: { fontFamily: primerkaFontFamily, fontSize: 11, color: 'rgba(250,250,250,0.5)', marginTop: 4 },
  explain: { fontFamily: primerkaFontFamily, fontSize: 12.5, lineHeight: 18, color: 'rgba(250,250,250,0.75)' },
  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  statValue: { fontFamily: primerkaFontFamily, fontSize: 20, fontWeight: '700', color: '#fafafa' },
  statLabel: { fontFamily: primerkaFontFamily, fontSize: 11, color: 'rgba(250,250,250,0.6)', marginTop: 2, textAlign: 'center' },
  list: { gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowPhone: { fontFamily: primerkaFontFamily, fontSize: 13, color: 'rgba(250,250,250,0.85)' },
  rowStatus: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.45)' },
  rowStatusPaid: { color: '#86efac' },
  empty: {
    fontFamily: primerkaFontFamily,
    fontSize: 12.5,
    color: 'rgba(250,250,250,0.45)',
    textAlign: 'center',
    marginTop: 6,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#fafafa',
  },
  shareText: { fontFamily: primerkaFontFamily, fontSize: 14, fontWeight: '600', color: '#0b0b0e' },
  error: { fontFamily: primerkaFontFamily, fontSize: 12, color: '#fca5a5', marginTop: 6 },
});