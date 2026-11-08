import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { getGlassCapabilities, LiquidGlassView } from 'react-native-liquid-glassmorphism';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getBalance, getBalanceHistory, getTopup, topupInit } from '@/lib/api';
import { showToast } from '@/components/primerka/toast';
import { describeError } from '@/lib/errors';
import type { BalanceOp, BalancePackage } from '@/lib/types';
import { usePrimerkaStore } from '@/store/primerka-store';
import { primerkaFontFamily } from '@/theme/primerka';

const KIND_LABEL: Record<string, string> = {
  welcome: 'Приветственный запас',
  spend: 'Генерация',
  refund: 'Возврат за неудачную генерацию',
  topup: 'Пополнение',
  referral_bonus: 'Бонус за приглашение',
  manual: 'Служебное начисление',
};

type Props = {
  visible: boolean;
  onClose: () => void;
};

/**
 * Нижний шит баланса: остаток, цена луков, покупные пакеты и история операций.
 * Стекло и скелет — те же параметры, что у ProfileSheet: оба шита лежат над
 * одним кадром и читаются одним слоем.
 *
 * Оплата в S2: там же появится кнопка «Пополнить», а пока пакеты показываются
 * справочно, чтобы оффер «200 ₽ → 130 кредитов» уже был знаком пользователю.
 */
export function BalanceSheet({ visible, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);
  const cachedCredits = usePrimerkaStore((s) => s.credits);

  const [credits, setCredits] = useState<number | null>(cachedCredits);
  const [packages, setPackages] = useState<BalancePackage[]>([]);
  const [priceSheet, setPriceSheet] = useState<Record<string, number>>({});
  const [ops, setOps] = useState<BalanceOp[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const [busyRub, setBusyRub] = useState<number | null>(null);
  const [waitingId, setWaitingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [balance, history] = await Promise.all([getBalance(), getBalanceHistory(30)]);
      setCredits(balance.credits);
      setPackages(balance.packages ?? []);
      setAvailable(!!balance.topup_available);
      if (balance.price_sheet) setPriceSheet(balance.price_sheet);
      setOps(history.items);
      usePrimerkaStore.setState({ credits: balance.credits });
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

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  // Банк подтверждает оплату уведомлением, поэтому ждём статус опросом:
  // успешный возврат из банка сам по себе ещё не значит, что деньги пришли.
  const waitForPayment = useCallback(async (topupId: string) => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const state = await getTopup(topupId);
      if (state.status === 'paid') return state;
      if (state.status === 'failed') throw new Error('Банк отклонил платёж');
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    return null;
  }, []);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * 360 }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  if (!mounted) return null;

  const { tier } = getGlassCapabilities();
  const glass = tier !== 'none';


  const startTopup = async (rub: number) => {
    if (busyRub) return;
    setBusyRub(rub);
    try {
      const init = await topupInit(rub);
      setWaitingId(init.topup_id);
      await WebBrowser.openAuthSessionAsync(init.payment_url, 'primerka://');
      const paid = await waitForPayment(init.topup_id);
      if (paid) {
        showToast(`Зачислено ${paid.credits} кредитов`);
        await load();
      } else {
        showToast('Платёж пока не подтверждён — загляните через минуту');
      }
    } catch (e) {
      showToast(e);
    } finally {
      setWaitingId(null);
      setBusyRub(null);
    }
  };

  // Цена лука из прайса: чем больше вещей в примерке, тем дороже лук.
  const lookPrice = priceSheet['2'] ?? priceSheet['3'] ?? null;

  const body = (
    <View style={styles.grid}>
      <View style={styles.headline}>
        <Text numberOfLines={1} style={styles.credits}>
          {credits === null ? '…' : `${credits}`}
        </Text>
        <Text style={styles.creditsLabel}>{loading ? 'обновляем…' : 'кредитов'}</Text>
        {lookPrice ? (
          <Text style={styles.hint}>Лук из двух вещей — {lookPrice} кредитов, из четырёх — {priceSheet['4']}</Text>
        ) : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {packages.length ? (
        <View style={styles.packages}>
          {packages.map((p) => (
            <Pressable
              key={p.rub}
              disabled={!available || busyRub !== null}
              onPress={() => void startTopup(p.rub)}
              accessibilityRole="button"
              accessibilityLabel={`Пополнить на ${p.rub} рублей`}
              style={({ pressed }) => [
                styles.packageChip,
                available && styles.packageChipActive,
                pressed && { opacity: 0.8 },
              ]}>
              {busyRub === p.rub ? (
                <ActivityIndicator size="small" color="#0b0b0e" />
              ) : (
                <>
                  <Text style={[styles.packageRub, available && styles.packageTextActive]}>
                    {p.rub} ₽
                  </Text>
                  <Text style={[styles.packageCredits, available && styles.packageTextActive]}>
                    {p.credits} кр
                  </Text>
                </>
              )}
            </Pressable>
          ))}
        </View>
      ) : null}
      {!available ? (
        <Text style={styles.hint}>Пополнение подключается — терминал банка ещё не настроен</Text>
      ) : waitingId ? (
        <Text style={styles.hint}>Проверяем платёж…</Text>
      ) : null}

      <ScrollView style={styles.history} contentContainerStyle={styles.historyContent}>
        {ops.length === 0 ? (
          <Text style={styles.empty}>Операций пока нет</Text>
        ) : (
          ops.map((op, i) => {
            const label = KIND_LABEL[op.kind] ?? op.kind;
            const when = op.created_at ? new Date(op.created_at) : null;
            const day = when
              ? when.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
              : '';
            const sign = op.credits > 0 ? '+' : '';
            return (
              <View key={`${op.kind}-${i}-${op.created_at ?? ''}`} style={styles.opRow}>
                <Text numberOfLines={1} style={styles.opLabel}>
                  {label}
                </Text>
                <Text style={styles.opDay}>{day}</Text>
                <Text style={[styles.opCredits, op.credits > 0 ? styles.opPlus : styles.opMinus]}>
                  {sign}
                  {op.credits}
                </Text>
              </View>
            );
          })
        )}
      </ScrollView>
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
          accessibilityLabel="Закрыть баланс"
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
            style={[styles.sheet, bottomGap]}
          >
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
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 45, elevation: 45 },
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
  grid: { height: 320, gap: 12 },
  headline: { alignItems: 'center', gap: 2, paddingVertical: 4 },
  creditsLabel: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.72)',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  credits: {
    fontFamily: primerkaFontFamily,
    fontSize: 44,
    fontWeight: '700',
    color: '#fafafa',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    color: 'rgba(250,250,250,0.55)',
    marginTop: 4,
    textAlign: 'center',
  },
  error: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    color: '#fca5a5',
    textAlign: 'center',
  },
  packages: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  packageChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 104,
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  packageChipActive: { backgroundColor: '#fafafa', borderColor: '#fafafa' },
  packageTextActive: { color: '#0b0b0e' },
  packageRub: { fontFamily: primerkaFontFamily, fontSize: 13, fontWeight: '600', color: '#fafafa' },
  packageCredits: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.65)' },
  history: { flexGrow: 0, flexShrink: 1 },
  historyContent: { gap: 8, paddingBottom: 4 },
  empty: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.5)',
    textAlign: 'center',
    marginTop: 8,
  },
  opRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  opLabel: {
    flex: 1,
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.9)',
  },
  opDay: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.5)' },
  opCredits: { fontFamily: primerkaFontFamily, fontSize: 14, fontWeight: '700', minWidth: 44, textAlign: 'right' },
  opPlus: { color: '#86efac' },
  opMinus: { color: 'rgba(250,250,250,0.78)' },
});