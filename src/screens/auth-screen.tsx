import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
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
import { primerkaColors, primerkaFontFamily } from '@/theme/primerka';

const font = { fontFamily: primerkaFontFamily };

/**
 * Материал стекла — тот же, что у шитов профиля. Задаём каждому телу: контейнер
 * берёт материал у первого стеклянного потомка и глушит отрисовку остальным.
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

const FIELD_HEIGHT = 52;
/** Зазор между телами равен высоте инпута — так просили. */
const BODY_GAP = FIELD_HEIGHT;
/**
 * Круглый узел в середине зазора — это и есть перешеек.
 *
 * Без него шеи не будет ни при каких настройках, и причина геометрическая: поле
 * расстояний широкой плашки в середине зазора одинаково по всей ширине. Поэтому
 * при `k > 2g` зазор заливается стеклом разом на всю ширину (талия выходит уже
 * блока на пару dp, то есть не видна), а при `k <= 2g` тела не соединяются вовсе.
 * Узкую талию задаёт только узкое тело — его ширина и есть ширина перешейка.
 */
const CONNECTOR_SIZE = 28;
/**
 * Радиус слияния узла с блоками. От края узла до края блока 12 dp, значит порог
 * `k > 24`. При 48 шея выходит около 45 dp при блоке 350 dp — талия видна.
 * Больше k — шея толще и мягче (64 даёт уже 74 dp), меньше — тоньше и резче.
 *
 * Оговорка: длинным фланец быть не может одновременно с узкой шеей. Чтобы фланец
 * дошёл до середины блока, нужно `k / 4 = 26`, то есть `k = 104`, а тогда шея
 * распухает примерно до половины ширины блока. Выбираем узкую шею.
 */
const MERGE_SPACING = 48;
const FIELD_RADIUS = 18;
const MESSENGERS_RADIUS = 20;

type BodyProps = {
  glass: boolean;
  radius: number;
  style?: StyleProp<ViewStyle>;
  /** У узла-перешейка содержимого нет: он задаёт только силуэт. */
  children?: ReactNode;
};

/** Одно стеклянное тело стека; без стекла — светлая плашка, текст тот же. */
function GlassBody({ glass, radius, style, children }: BodyProps) {
  if (!glass) return <View style={[style, styles.bodyFallback]}>{children}</View>;
  return (
    <LiquidGlassView {...GLASS_MATERIAL} borderRadius={radius} style={style}>
      {children}
    </LiquidGlassView>
  );
}

/**
 * Экран входа: общей карточки нет, стеклянные — сами поля и блок мессенджеров,
 * и они срастаются перешейками в один жидкий столбик.
 *
 * Слияние считает `LiquidGlassContainer`: он собирает геометрию стеклянных детей
 * и гладко объединяет их прямоугольники в шейдере. `secondaryShape` +
 * `shapeSmoothing` дали бы тот же силуэт одной деталью, но запекают поле
 * расстояний на CPU прямо в `onDraw` (~361 мс по замерам библиотеки), то есть
 * экран замирал бы при появлении. Поэтому и тела — скруглённые прямоугольники:
 * контейнер сливает только их.
 *
 * Текст тёмный: фон приложения светлый, стекло поверх него остаётся светлым,
 * и белые буквы на нём не читаются.
 *
 * Где слияния нет (веб, Android ниже 13, iOS ниже 26) — тела рисуются
 * по отдельности, без перешейков; на совсем старых — светлыми плашками.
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

  const { tier, supportsNativeGlass, supportsRefraction } = getGlassCapabilities();
  const glass = tier !== 'none';
  const merge = glass && (supportsNativeGlass || supportsRefraction);

  // Узел стоит в зазоре, не добавляя высоты: зазор плюс его собственная высота
  // делятся отрицательными отступами, по 12 dp сверху и снизу.
  const connector = <GlassBody glass radius={CONNECTOR_SIZE / 2} style={styles.connector} />;

  const bodies = (
    <>
      <GlassBody glass={glass} radius={FIELD_RADIUS} style={styles.field}>
        <TextInput
          value={phone}
          onChangeText={(value) => setPhone(formatRuPhoneInput(value))}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          placeholder="+7"
          placeholderTextColor={primerkaColors.placeholder}
          style={styles.input}
          editable={!busy}
        />
      </GlassBody>
      {merge ? connector : null}
      <GlassBody glass={glass} radius={FIELD_RADIUS} style={styles.field}>
        <TextInput
          value={inviteCode}
          onChangeText={(value) => setInviteCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={8}
          placeholder="Код друга (если есть)"
          placeholderTextColor={primerkaColors.placeholder}
          style={styles.input}
          editable={!busy}
        />
      </GlassBody>
      {merge && normalized ? connector : null}
      {normalized ? (
        <GlassBody glass={glass} radius={MESSENGERS_RADIUS} style={styles.messengers}>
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
                <ActivityIndicator color={primerkaColors.text} />
              ) : (
                <View style={styles.maxMark}>
                  <Text style={styles.maxMarkText}>M</Text>
                </View>
              )}
              <Text style={styles.messengerLabel}>MAX</Text>
            </Pressable>
          </View>
        </GlassBody>
      ) : null}
    </>
  );

  return (
    <View style={styles.root}>
      <AppBackground />
      <SafeAreaView style={styles.safe}>
        <View style={styles.stage}>
          <Text style={styles.title}>Вход</Text>
          <Text style={styles.subtitle}>
            Введите номер телефона. Подтверждение — через Telegram или MAX.
          </Text>
          {merge ? (
            <LiquidGlassContainer spacing={MERGE_SPACING} style={styles.stack}>
              {bodies}
            </LiquidGlassContainer>
          ) : (
            <View style={styles.stack}>{bodies}</View>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  stage: { alignSelf: 'center', width: '100%', maxWidth: 420 },
  // Зазор задаёт не только ритм, но и длину перешейка между телами.
  stack: { marginTop: 18, gap: BODY_GAP },
  field: { height: FIELD_HEIGHT, justifyContent: 'center', paddingHorizontal: 14 },
  // Высоту стека узел не меняет: зазор BODY_GAP плюс его собственная высота
  // делятся отрицательными отступами пополам, остаётся по 12 dp сверху и снизу.
  connector: {
    width: CONNECTOR_SIZE,
    height: CONNECTOR_SIZE,
    alignSelf: 'center',
    marginVertical: -(BODY_GAP + CONNECTOR_SIZE) / 2,
  },
  bodyFallback: {
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(17,17,17,0.08)',
  },
  title: { fontSize: 30, fontWeight: '700', color: primerkaColors.text, ...font },
  subtitle: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 21,
    color: primerkaColors.textMuted,
    ...font,
  },
  input: { fontSize: 20, color: primerkaColors.text, padding: 0, ...font },
  messengers: { padding: 14, gap: 10 },
  hint: { fontSize: 14, color: primerkaColors.textMuted, ...font },
  row: { flexDirection: 'row', gap: 10 },
  messenger: {
    flex: 1,
    minHeight: 84,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.5)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(17,17,17,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  pressed: { opacity: 0.72 },
  messengerLabel: { fontSize: 14, color: primerkaColors.text, ...font },
  maxMark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  maxMarkText: { color: '#ffffff', fontSize: 16, fontWeight: '700', ...font },
});