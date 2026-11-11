import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  getGlassCapabilities,
  LiquidGlassContainer,
  LiquidGlassView,
} from 'react-native-liquid-glassmorphism';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBackground } from '@/components/primerka/app-background';
import { showToast } from '@/components/primerka/toast';
import { authComplete, authStart, type AuthChannel, type AuthSession } from '@/lib/api';
import { formatRuPhoneInput, normalizeRuPhone } from '@/lib/phone';
import { readPendingReferral, writePendingReferral } from '@/lib/storage';
import { primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

const font = { fontFamily: primerkaFontFamily };
/** Светлые тексты и плейсхолдеры: под стеклом фон затемняется тинтом. */
const ink = '#fafafa';
const inkMuted = 'rgba(250,250,250,0.72)';
const placeholderInk = 'rgba(250,250,250,0.55)';

/**
 * Материал стекла — тот же, что у шитов профиля. Задаём обоим телам: контейнер
 * берёт материал у первого стеклянного потомка и глушит отрисовку остальным, а
 * какой из двух окажется первым, лучше не зависеть.
 */
const GLASS_MATERIAL = {
  variant: 'clear',
  blurRadius: 8,
  edgeReflectionStrength: 1,
  interactive: true,
  tintColor: 'rgba(100,100,100,0.2)',
  refraction: true,
  thickness: 0.5,
  saturation: 1.1,
  magnification: 1.05,
  ior: 1.8,
  rim: false,
} as const;

/**
 * Насколько сильно тела слипаются: это радиус слияния для smooth-min, поэтому
 * больше — шире и мягче шея. Для капли 44 dp рабочее значение 28.
 */
const MERGE_SPACING = 28;
/** Капля нависает над карточкой: отрицательный отступ и создаёт нахлёст. */
const DROP_OVERLAP = 12;
const DROP_SIZE = 44;

/**
 * Экран входа на том же стекле, что и шиты профиля: те же параметры подложки
 * (blurRadius 8, тинт 0.2, thickness 0.5, ior 1.8), поэтому панель читается как
 * часть того же слоя над фоном.
 *
 * Поверх карточки — вторая стеклянная капля, сросшаяся с ней через
 * `LiquidGlassContainer`: он считает слияние аналитически в шейдере по
 * прямоугольникам детей. `secondaryShape` + `shapeSmoothing` дали бы тот же
 * силуэт одной деталью, но упираются в цену: поле расстояний запекается на CPU
 * прямо в `onDraw` (~361 мс на тело 340×190 dp по замерам самой библиотеки), то
 * есть экран замирал бы на монтировании. Контейнер стоит одного аплоада
 * uniform-ов за кадр.
 *
 * Поэтому же капля — круг из `borderRadius`, а не кастомный `shape`: контейнер
 * сливает только скруглённые прямоугольники.
 *
 * Где слияния нет (веб, Android ниже 13, iOS ниже 26) — каплю не рисуем вовсе,
 * иначе она висела бы отдельным кружком; карточка остаётся обычным стеклом.
 *
 * Важно: экран живёт прямо в разметке, а не в Modal. Стекло захватывает то, что
 * нарисовано под ним в его root; в модалке под ним нет ничего, кроме затемнения.
 */
export function AuthScreen({ onSignedIn }: { onSignedIn: (session: AuthSession) => void }) {
  const [phone, setPhone] = useState('+7');
  const [inviteCode, setInviteCode] = useState('');

  // Код мог приехать из магазина (referrer) или из буфера обмена — подставляем сами.
  useEffect(() => {
    let alive = true;
    void readPendingReferral().then((code) => {
      if (alive && code) setInviteCode(code);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [busy, setBusy] = useState<AuthChannel | null>(null);
  const normalized = normalizeRuPhone(phone);

  const signIn = async (channel: AuthChannel) => {
    if (!normalized || busy) return;
    setBusy(channel);
    try {
      const started = await authStart(normalized);
      const session = await authComplete(started.request_id, channel, inviteCode);
      if (session.referral?.applied) {
        showToast(`Код принят: +${session.referral.bonus_credits} кредитов к бесплатным примеркам`);
        void writePendingReferral(null);
      }
      onSignedIn(session);
    } catch (error) {
      showToast(error);
    } finally {
      setBusy(null);
    }
  };

  const body = (
    <>
      <Text style={styles.title}>Вход</Text>
      <Text style={styles.subtitle}>Введите номер телефона. Подтверждение — через Telegram или MAX.</Text>
      <TextInput
        value={phone}
        onChangeText={(value) => setPhone(formatRuPhoneInput(value))}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        placeholder="+7"
        placeholderTextColor={placeholderInk}
        style={styles.input}
        editable={!busy}
      />
      <TextInput
        value={inviteCode}
        onChangeText={(value) => setInviteCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={8}
        placeholder="Код друга (если есть)"
        placeholderTextColor={placeholderInk}
        style={styles.input}
        editable={!busy}
      />
      {normalized ? (
        <View style={styles.messengers}>
          <Text style={styles.hint}>Подтвердить номер</Text>
          <View style={styles.row}>
            <Pressable
              style={({ pressed }) => [styles.messenger, pressed && styles.pressed]}
              disabled={!!busy}
              onPress={() => signIn('telegram')}
              accessibilityRole="button"
              accessibilityLabel="Войти через Telegram">
              {busy === 'telegram' ? (
                <ActivityIndicator color="#2AABEE" />
              ) : (
                <Ionicons name="paper-plane" size={28} color="#2AABEE" />
              )}
              <Text style={styles.messengerLabel}>Telegram</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.messenger, pressed && styles.pressed]}
              disabled={!!busy}
              onPress={() => signIn('max')}
              accessibilityRole="button"
              accessibilityLabel="Войти через MAX">
              {busy === 'max' ? (
                <ActivityIndicator color={ink} />
              ) : (
                <View style={styles.maxMark}>
                  <Text style={styles.maxMarkText}>M</Text>
                </View>
              )}
              <Text style={styles.messengerLabel}>MAX</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </>
  );

  const { tier, supportsNativeGlass, supportsRefraction } = getGlassCapabilities();
  const glass = tier !== 'none';
  const canMerge = supportsNativeGlass || supportsRefraction;

  const card = glass ? (
    <LiquidGlassView {...GLASS_MATERIAL} borderRadius={24} style={styles.card}>
      {body}
    </LiquidGlassView>
  ) : (
    <View style={[styles.card, styles.cardFallback]}>{body}</View>
  );

  return (
    <View style={styles.root}>
      <AppBackground />
      <SafeAreaView style={styles.safe}>
        {glass && canMerge ? (
          <LiquidGlassContainer spacing={MERGE_SPACING} style={styles.stage}>
            <LiquidGlassView
              {...GLASS_MATERIAL}
              borderRadius={DROP_SIZE / 2}
              style={styles.drop}
            />
            {card}
          </LiquidGlassContainer>
        ) : (
          <View style={styles.stage}>{card}</View>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  // Рамку задаёт сцена: и контейнеру, и обычной обёртке нужны одни и те же границы.
  stage: { alignSelf: 'center', width: '100%', maxWidth: 420 },
  card: {
    width: '100%',
    borderRadius: 24,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 22,
    gap: 10,
  },
  cardFallback: {
    backgroundColor: 'rgba(24,24,27,0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  // Капля нависает над карточкой: отрицательный отступ снизу и даёт нахлёст,
  // из которого контейнер вытягивает шею.
  drop: {
    width: DROP_SIZE,
    height: DROP_SIZE,
    borderRadius: DROP_SIZE / 2,
    alignSelf: 'center',
    marginBottom: -DROP_OVERLAP,
  },
  title: { fontSize: 24, fontWeight: '600', color: ink, ...font },
  subtitle: { fontSize: 15, lineHeight: 21, color: inkMuted, ...font },
  input: {
    marginTop: 8,
    height: 52,
    borderRadius: primerkaLayout.fieldRadius,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 14,
    fontSize: 20,
    color: ink,
    ...font,
  },
  messengers: { marginTop: 8, gap: 10 },
  hint: { fontSize: 14, color: inkMuted, ...font },
  row: { flexDirection: 'row', gap: 12 },
  messenger: {
    flex: 1,
    minHeight: 92,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  pressed: { opacity: 0.72 },
  messengerLabel: { fontSize: 14, color: ink, ...font },
  maxMark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  maxMarkText: { color: '#111111', fontSize: 16, fontWeight: '700', ...font },
});