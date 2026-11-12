import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type ViewStyle,
} from 'react-native';
import {
  getGlassCapabilities,
  LiquidGlassContainer,
  LiquidGlassView,
} from 'react-native-liquid-glassmorphism';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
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

/**
 * Ширина обоих тел: близко к длине номера, а не на весь экран. Маска
 * `+7 XXX XXX-XX-XX` уходит примерно в 157 dp, запас — на ширину шрифта.
 * Больше — блок выглядит пустым, меньше — номер упирается в край.
 */
const FORM_WIDTH = 200;
const FORM_PADDING = 16;
const ROW_HEIGHT = 52;
const GLASS_RADIUS = 24;
/** Зазор между телами. */
const BODY_GAP = 30;
/**
 * Круглый узел в середине зазора — это и есть перешейк. Без него шеи не будет
 * ни при каких настройках: поле расстояний широкой плашки в середине зазора
 * одинаково по всей ширине, поэтому при `k > 2g` зазор заливается разом на всю
 * ширину, а при `k <= 2g` тела не соединяются. Узкую талию задаёт только узкое
 * тело — его ширина и есть ширина перешейка.
 */
const CONNECTOR_SIZE = 28;
/**
 * Радиус слияния узла с блоками. При зазоре 30 от края узла до края блока
 * остаётся 1 dp, так что порог — `k > 2`.
 *
 * Толщина шеи (узел ⌀28): 32 даёт 44 dp, 48 — уже 88 dp, а 64 расплывается до
 * почти всей ширины. Блок теперь 200 dp, поэтому 48 давало бы шею в 41 %
 * ширины — перетягивали как связку, а не как талию. Взяли 32.
 */
const MERGE_SPACING = 32;

/**
 * Высота блока мессенджеров задана числом, а не содержимым: она участвует в
 * анимации появления, и «плавающая» высота ломала бы её. Собрана из частей,
 * чтобы правка плитки или отступа была видна рядом.
 */
const TILE_HEIGHT = 84;
const MESSENGERS_PADDING = 14;
const MESSENGERS_INNER_GAP = 10;
const HINT_LINE_HEIGHT = 18;
const MESSENGERS_HEIGHT =
  MESSENGERS_PADDING * 2 + HINT_LINE_HEIGHT + MESSENGERS_INNER_GAP + TILE_HEIGHT;

type BodyProps = {
  glass: boolean;
  radius: number;
  style?: StyleProp<ViewStyle>;
  /** У узла-перешейка содержимого нет: он задаёт только силуэт. */
  children?: ReactNode;
};

/** Одно стеклянное тело столбика; без стекла — светлая плашка, текст тот же. */
function GlassBody({ glass, radius, style, children }: BodyProps) {
  if (!glass) return <View style={[style, styles.bodyFallback]}>{children}</View>;
  return (
    <LiquidGlassView {...GLASS_MATERIAL} borderRadius={radius} style={style}>
      {children}
    </LiquidGlassView>
  );
}

/**
 * Экран входа без заголовков: один стеклянный блок с двумя полями, от него
 * отходит блок мессенджеров, и шея между ними подкреплена анимацией появления.
 *
 * Над полями пусто нарочно: плейсхолдер `+7` и так говорит, что ждут номер.
 * Два поля сведены в одну форму — они одинаковые по природе, и распорка между
 * ними читается как узор. Одна форма → перешеек → действия: у единственной шеи
 * есть содержание — блок вырастает из формы, когда номер стал валидным.
 *
 * Слияние считает `LiquidGlassContainer`: он собирает геометрию стеклянных детей
 * и гладко объединяет их прямоугольники в шейдере. `secondaryShape` +
 * `shapeSmoothing` дают тот же силуэт одной деталью, но запекают поле расстояний
 * на CPU прямо в `onDraw` (~361 мс по замерам библиотеки), и экран замирал бы.
 * Поэтому и тела — скруглённые прямоугольники: контейнер сливает только их.
 *
 * Текст тёмный: фон приложения светлый, стекло поверх него остаётся светлым.
 *
 * Где слияния нет (веб, Android ниже 13, iOS ниже 26) — тела рисуются
 * по отдельности, без перешейков.
 */
export function AuthScreen({ onSignedIn }: { onSignedIn: (session: AuthSession) => void }) {
  const [phone, setPhone] = useState('+7');
  const [inviteCode, setInviteCode] = useState('');
  const phoneRef = useRef<TextInputInstance>(null);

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

  /**
   * Появление блока мессенджеров: он выезжает из формы и останавливается с
   * перешейком. Анимируем не только отступ, но и высоту — тогда раскладка растёт
   * плавно вместе с телом, и форма с полями не дёргаются на появлении блока.
   *
   * В начале `marginTop` равен -BODY_GAP: тело прижато к нижней кромке формы и
   * высота нулевая, поэтому в раскладке оно занимает ровно ноль и подмены нет.
   * Дальше высота растёт (тело разворачивается вниз), а отступ уходит в ноль —
   * тело отходит от формы, и на этом зазоре вытягивается шея.
   */
  const emerge = useSharedValue(0);
  const [messengersShown, setMessengersShown] = useState(false);

  // Появление блока вычисляем прямо на рендере: React допускает подстройку
  // состояния из производного значения, и это не попадает под запрет на setState
  // в эффекте. Обратное — размонтирование — остаётся в конце анимации.
  if (normalized && !messengersShown) {
    setMessengersShown(true);
  }

  useEffect(() => {
    if (normalized) {
      emerge.value = withTiming(1, { duration: 620, easing: Easing.out(Easing.cubic) });
      return;
    }
    emerge.value = withTiming(0, { duration: 360, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) runOnJS(setMessengersShown)(false);
    });
  }, [normalized, emerge]);

  // Последняя цифра набрана — номер заполнен: убираем фокус, клавиатура прячется.
  // Зависимость только от normalized, поэтому после этого набор не сбивает
  // фокус повторно: эффект сработает лишь на смене самой валидности.
  useEffect(() => {
    if (normalized) phoneRef.current?.blur();
  }, [normalized]);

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
  // делятся отрицательными отступами пополам.
  const connector = <GlassBody glass radius={CONNECTOR_SIZE / 2} style={styles.connector} />;

  const messengersStyle = useAnimatedStyle(() => ({
    // Без слияния отходить от формы некуда: тело просто раскрывается на месте.
    marginTop: (merge ? -BODY_GAP : 0) * (1 - emerge.value),
    height: MESSENGERS_HEIGHT * emerge.value,
    opacity: emerge.value,
  }));

  const bodies = (
    <>
      <GlassBody glass={glass} radius={GLASS_RADIUS} style={styles.form}>
        <TextInput
          ref={phoneRef}
          value={phone}
          onChangeText={(value) => setPhone(formatRuPhoneInput(value))}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          placeholder="+7"
          placeholderTextColor={primerkaColors.placeholder}
          style={styles.row}
          editable={!busy}
        />
        <View style={styles.divider} />
        <TextInput
          value={inviteCode}
          onChangeText={(value) => setInviteCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={8}
          placeholder="Код друга"
          placeholderTextColor={primerkaColors.placeholder}
          style={styles.row}
          editable={!busy}
        />
      </GlassBody>
      {merge ? connector : null}
      {messengersShown ? (
        <Reanimated.View style={messengersStyle}>
          <GlassBody glass={glass} radius={GLASS_RADIUS} style={styles.messengers}>
            <Text style={styles.hint}>Подтвердить номер</Text>
            <View style={styles.rowTiles}>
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
        </Reanimated.View>
      ) : null}
    </>
  );

  return (
    <View style={styles.root}>
      <AppBackground />
      <SafeAreaView style={styles.safe}>
        {merge ? (
          <LiquidGlassContainer spacing={MERGE_SPACING} style={styles.stack}>
            {bodies}
          </LiquidGlassContainer>
        ) : (
          <View style={styles.stack}>{bodies}</View>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  // Тела фиксированной ширины, поэтому столбик центрируем на уровне себя.
  stack: { alignSelf: 'center', gap: BODY_GAP },
  form: { width: FORM_WIDTH, paddingHorizontal: FORM_PADDING },
  bodyFallback: {
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(17,17,17,0.08)',
  },
  row: { height: ROW_HEIGHT, fontSize: 20, color: primerkaColors.text, padding: 0, ...font },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(17,17,17,0.12)',
  },
  // Высоту стека узел не меняет: зазор BODY_GAP плюс его собственная высота
  // делятся отрицательными отступами пополам, остаётся по 15 dp сверху и снизу.
  connector: {
    width: CONNECTOR_SIZE,
    height: CONNECTOR_SIZE,
    alignSelf: 'center',
    marginVertical: -(BODY_GAP + CONNECTOR_SIZE) / 2,
  },
  messengers: {
    width: FORM_WIDTH,
    height: MESSENGERS_HEIGHT,
    padding: MESSENGERS_PADDING,
    gap: MESSENGERS_INNER_GAP,
    overflow: 'hidden',
  },
  hint: { fontSize: 14, color: primerkaColors.textMuted, ...font },
  rowTiles: { flexDirection: 'row', gap: 10 },
  messenger: {
    flex: 1,
    height: TILE_HEIGHT,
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