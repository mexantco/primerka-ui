import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { getBalance, getBalanceHistory, getTopup, mockTopup, topupInit } from '@/lib/api';
import { showToast } from '@/components/primerka/toast';
import { describeError } from '@/lib/errors';
import type { BalanceOp, BalancePackage, ModelPrices } from '@/lib/types';
import { usePrimerkaStore } from '@/store/primerka-store';
import { primerkaFontFamily } from '@/theme/primerka';

const KIND_LABEL: Record<string, string> = {
  welcome: 'Приветственный запас',
  spend: 'Генерация',
  refund: 'Возврат за неудачную генерацию',
  topup: 'Пополнение',
  referral_bonus: 'Бонус за друга',
  manual: 'Служебное начисление',
};

const QUICK_AMOUNTS = [200, 500, 1000];

type Props = {
  /** Закрыть весь шит профиля. */
  onClose: () => void;
};

/**
 * Баланс и пополнение — секция внутри шита профиля, без своего стекла.
 * Внутренняя навигация: баланс ↔ пополнение; назад в меню — общая шапка.
 */
export function BalanceSection({ onClose }: Props) {
  const cachedCredits = usePrimerkaStore((s) => s.credits);

  const [view, setView] = useState<'balance' | 'topup'>('balance');
  const [credits, setCredits] = useState<number | null>(cachedCredits);
  const [packages, setPackages] = useState<BalancePackage[]>([]);
  const [priceSheet, setPriceSheet] = useState<Record<string, number>>({});
  const [modelPrices, setModelPrices] = useState<ModelPrices[]>([]);
  const [ops, setOps] = useState<BalanceOp[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const [mockAllowed, setMockAllowed] = useState(false);
  const [busyRub, setBusyRub] = useState<number | null>(null);
  const [waitingId, setWaitingId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [mockBusy, setMockBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [balance, history] = await Promise.all([getBalance(), getBalanceHistory(30)]);
      setCredits(balance.credits);
      setPackages(balance.packages ?? []);
      setAvailable(!!balance.topup_available);
      setMockAllowed(!!balance.mock_topup);
      if (balance.price_sheet) setPriceSheet(balance.price_sheet);
      setModelPrices(balance.model_prices ?? []);
      setOps(history.items);
      usePrimerkaStore.setState({ credits: balance.credits });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Банк подтверждает оплату уведомлением, поэтому ждём статус опросом.
  const waitForPayment = useCallback(async (topupId: string) => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const state = await getTopup(topupId);
      if (state.status === 'paid') return state;
      if (state.status === 'failed') throw new Error('Банк отклонил платёж');
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    return null;
  }, []);

  const canTopUp = available || mockAllowed;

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
        setView('balance');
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

  const runMockTopup = async () => {
    const rub = Number(amount.replace(',', '.'));
    if (!Number.isFinite(rub) || rub < 200) {
      showToast('Минимальное пополнение — 200 ₽');
      return;
    }
    setMockBusy(true);
    try {
      const done = await mockTopup(Math.round(rub));
      showToast(`Зачислено ${done.credits} кредитов (тестовое пополнение)`);
      setAmount('');
      setView('balance');
      await load();
    } catch (e) {
      showToast(e);
    } finally {
      setMockBusy(false);
    }
  };

  // Цена различается по моделям: обещаем диапазон примерок, а не одно число.
  const lookPrice = priceSheet['2'] ?? priceSheet['3'] ?? null;
  const pricesForTwo = modelPrices
    .map((m) => m.prices['2'])
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const reservePrice = pricesForTwo.length ? Math.max(...pricesForTwo) : null;
  const minPrice = pricesForTwo.length ? Math.min(...pricesForTwo) : null;
  const lookRange =
    minPrice && reservePrice && packages.length
      ? {
          packCredits: packages[0].credits,
          looksMin: Math.max(0, Math.floor(packages[0].credits / reservePrice)),
          looksMax: Math.max(0, Math.floor(packages[0].credits / minPrice)),
        }
      : null;

  return (
    <View style={styles.wrap}>
      {view === 'topup' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Назад к балансу"
          onPress={() => setView('balance')}
          style={styles.backBtn}>
          <Ionicons name="chevron-back" size={20} color="#fafafa" />
          <Text style={styles.backText}>Баланс</Text>
        </Pressable>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {view === 'balance' ? (
        <>
          <View style={styles.headline}>
            <Text numberOfLines={1} style={styles.credits}>
              {credits === null ? '…' : `${credits}`}
            </Text>
            <Text style={styles.creditsLabel}>{loading ? 'обновляем…' : 'кредитов'}</Text>
            {lookPrice ? (
              <Text style={styles.hint}>
                Лук из двух вещей — {lookPrice} кредитов
                {reservePrice ? `, на резервной модели ${reservePrice}` : ''}
              </Text>
            ) : null}
            {lookRange ? (
              <Text style={styles.hint}>
                {lookRange.looksMin === lookRange.looksMax
                  ? `В пакете ${lookRange.packCredits} кредитов — ${lookRange.looksMin} примерок`
                  : `В пакете ${lookRange.packCredits} кредитов — от ${lookRange.looksMin} до ${lookRange.looksMax} примерок в зависимости от модели`}
              </Text>
            ) : null}
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.historyContent}>
            {ops.length === 0 ? (
              <Text style={styles.empty}>Операций пока нет</Text>
            ) : (
              ops.map((op, i) => {
                const items = Number(op.detail?.items ?? 0);
                const modelTail = String(op.detail?.model ?? '').split('/').pop();
                const label =
                  op.kind === 'spend'
                    ? `${KIND_LABEL.spend}${items ? ` · ${items} вещи` : ''}${modelTail ? ` · ${modelTail}` : ''}`
                    : KIND_LABEL[op.kind] ?? op.kind;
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
        </>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.topupContent}>
          {available ? (
            <>
              <Text style={styles.sectionTitle}>Выберите пакет</Text>
              {packages.map((p) => (
                <Pressable
                  key={p.rub}
                  disabled={busyRub !== null}
                  onPress={() => void startTopup(p.rub)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.packRow, pressed && { opacity: 0.8 }]}>
                  <View>
                    <Text style={styles.packRub}>{p.rub} ₽</Text>
                    <Text style={styles.packCredits}>{p.credits} кредитов</Text>
                  </View>
                  {busyRub === p.rub ? (
                    <ActivityIndicator size="small" color="#fafafa" />
                  ) : (
                    <Ionicons name="chevron-forward" size={18} color="rgba(250,250,250,0.6)" />
                  )}
                </Pressable>
              ))}
              {waitingId ? <Text style={styles.hint}>Проверяем платёж…</Text> : null}
            </>
          ) : mockAllowed ? (
            <>
              <Text style={styles.sectionTitle}>Сумма пополнения</Text>
              <TextInput
                value={amount}
                onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                placeholder="200"
                placeholderTextColor="rgba(250,250,250,0.35)"
                style={styles.amountInput}
                editable={!mockBusy}
              />
              <View style={styles.quickRow}>
                {QUICK_AMOUNTS.map((rub) => (
                  <Pressable
                    key={rub}
                    onPress={() => setAmount(String(rub))}
                    style={({ pressed }) => [styles.quickChip, pressed && { opacity: 0.8 }]}>
                    <Text style={styles.quickText}>{rub} ₽</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.hint}>
                Тестовое пополнение: банк не участвует, деньги не списываются, кредиты
                зачисляются сразу. Минимум 200 ₽, курс как в пакетах.
              </Text>
            </>
          ) : (
            <Text style={styles.hint}>Пополнение подключается — терминал банка ещё не настроен.</Text>
          )}
        </ScrollView>
      )}

      {view === 'balance' ? (
        <Pressable
          accessibilityRole="button"
          disabled={!canTopUp && !mockAllowed}
          onPress={() => setView('topup')}
          style={({ pressed }) => [
            styles.primaryBtn,
            !canTopUp && styles.primaryBtnDisabled,
            pressed && { opacity: 0.85 },
          ]}>
          <Ionicons name="add" size={18} color="#0b0b0e" />
          <Text style={styles.primaryText}>
            {available ? 'Пополнить баланс' : 'Тестовое пополнение'}
          </Text>
        </Pressable>
      ) : available ? null : mockAllowed ? (
        <Pressable
          accessibilityRole="button"
          disabled={mockBusy}
          onPress={() => void runMockTopup()}
          style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}>
          {mockBusy ? (
            <ActivityIndicator size="small" color="#0b0b0e" />
          ) : (
            <>
              <Ionicons name="flash" size={18} color="#0b0b0e" />
              <Text style={styles.primaryText}>Оплатить</Text>
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 360 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', marginBottom: 4 },
  backText: { fontFamily: primerkaFontFamily, fontSize: 14, color: '#fafafa' },
  headline: { alignItems: 'center', gap: 2, paddingVertical: 6 },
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
    lineHeight: 17,
    color: 'rgba(250,250,250,0.55)',
    marginTop: 6,
  },
  error: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    color: '#fca5a5',
    textAlign: 'center',
    marginTop: 6,
  },
  scroll: { flex: 1 },
  historyContent: { gap: 8, paddingVertical: 10 },
  topupContent: { gap: 12, paddingVertical: 14 },
  sectionTitle: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: 'rgba(250,250,250,0.6)',
  },
  empty: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.5)',
    textAlign: 'center',
    marginTop: 12,
  },
  opRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  opLabel: {
    flex: 1,
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.9)',
  },
  opDay: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.5)' },
  opCredits: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '700',
    minWidth: 44,
    textAlign: 'right',
  },
  opPlus: { color: '#86efac' },
  opMinus: { color: 'rgba(250,250,250,0.78)' },
  packRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  packRub: { fontFamily: primerkaFontFamily, fontSize: 16, fontWeight: '700', color: '#fafafa' },
  packCredits: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.6)' },
  amountInput: {
    fontFamily: primerkaFontFamily,
    fontSize: 28,
    fontWeight: '700',
    color: '#fafafa',
    textAlign: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  quickRow: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  quickChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  quickText: { fontFamily: primerkaFontFamily, fontSize: 13, color: '#fafafa' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#fafafa',
  },
  primaryBtnDisabled: { backgroundColor: 'rgba(250,250,250,0.35)' },
  primaryText: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: '#0b0b0e',
  },
});
