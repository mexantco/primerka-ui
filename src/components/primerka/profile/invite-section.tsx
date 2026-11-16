import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { showToast } from '@/components/primerka/toast';
import { getReferral } from '@/lib/api';
import { describeError } from '@/lib/errors';
import type { ReferralStats } from '@/lib/types';
import { primerkaFontFamily } from '@/theme/primerka';

type Props = {
  onClose: () => void;
};

/** Приглашение друга — секция внутри шита профиля. */
export function InviteSection({ onClose }: Props) {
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
    void load();
  }, [load]);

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

  return (
    <View style={styles.wrap}>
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
                  <Text
                    style={[styles.rowStatus, f.status !== 'registered' ? styles.rowStatusPaid : null]}>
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
}

const styles = StyleSheet.create({
  wrap: { height: 360 },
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
  codeHint: {
    fontFamily: primerkaFontFamily,
    fontSize: 11,
    color: 'rgba(250,250,250,0.5)',
    marginTop: 4,
  },
  explain: {
    fontFamily: primerkaFontFamily,
    fontSize: 12.5,
    lineHeight: 18,
    color: 'rgba(250,250,250,0.75)',
  },
  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  statValue: {
    fontFamily: primerkaFontFamily,
    fontSize: 20,
    fontWeight: '700',
    color: '#fafafa',
  },
  statLabel: {
    fontFamily: primerkaFontFamily,
    fontSize: 11,
    color: 'rgba(250,250,250,0.6)',
    marginTop: 2,
    textAlign: 'center',
  },
  list: { gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowPhone: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.85)',
  },
  rowStatus: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    color: 'rgba(250,250,250,0.45)',
  },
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
  shareText: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: '#0b0b0e',
  },
  error: { fontFamily: primerkaFontFamily, fontSize: 12, color: '#fca5a5', marginTop: 6 },
});
