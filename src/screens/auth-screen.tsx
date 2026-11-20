import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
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
  useAnimatedReaction,
  withDelay,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { LEGAL_PRIVACY, LEGAL_TERMS } from '@/lib/legal';

import { AppBackground } from '@/components/primerka/app-background';
import { showToast } from '@/components/primerka/toast';
import { authComplete, authStart, type AuthChannel, type AuthSession } from '@/lib/api';
import { openMessengerDeepLink } from '@/lib/open-messenger';
import { formatRuPhoneInput, normalizeRuPhone } from '@/lib/phone';
import { dbg } from '@/lib/debug-log';
import { readPendingReferral, writePendingReferral } from '@/lib/storage';
import { extractReferralCode } from '@/lib/store-referrer';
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
 * С чего тело начинает: диаметр шеи в спокойном состоянии. Шея — это узел
 * плюс его диффузия по `k / 2`, то есть 28 + 16 = 44. Круг таких же габаритов
 * выглядит продолжением шеи, а не случайной точкой.
 */
const NECK_WIDTH = CONNECTOR_SIZE + MERGE_SPACING / 2;
/** Фаза отделения тела: от круга внутри формы до готового блока. */
const BUD_DURATION = 640;
/**
 * Содержимое стартует, когда геометрия уже готова: тело набирает полную высоту
 * только в конце, и до тех пор плитки подсвечивались бы подрезанными.
 */
const CONTENT_DELAY = BUD_DURATION;
const ICON_DELAY_FIRST = 720;
const ICON_DELAY_STEP = 120;
const AUTH_POLL_MS = 2000;
const AUTH_WAIT_MS = 300_000;

function formatWaitClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${ss.toString().padStart(2, '0')}`;
}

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

/** Высота формы: две строки поля разделены волосяной линией. */
const FORM_HEIGHT = ROW_HEIGHT * 2 + 1;
/**
 * Круг, в который блоки схлопываются при загрузке. Дважды радиус — и статический
 * `GLASS_RADIUS` даёт настоящую окружность: `effectiveCornerPx` обрезает радиус
 * половиной меньшей стороны, так что на 48×48 он сам становится 24, а дальше
 * и до 48 поднимать его не нужно.
 */
const SPINNER_CIRCLE = GLASS_RADIUS * 2;
/**
 * Доля остатка второго тела при схлопывании. Не «1 − c»: в логе `collapse: 1` —
 * это округление, а на деле 0.999x, и остаток остаётся субпиксельным, но
 * ненулевым. Контейнер такое тело не отбрасывает, оно участвует в smin и даёт
 * кругу раздутие — то самое «не полностью круглый». Здесь остаток гаснет в
 * ровный ноль к 85 %, дальше тела в слиянии не участвуют, и состояние повторного
 * входа совпадает с холодным (там второго тела нет сразу).
 */
const vanishRatio = (collapse: number) => {
  'worklet';
  // Линейно к нулю к 85 % схлопывания (не к 100 %): остаток второго тела
  // гаснет ровно в ноль ещё до конца, и smin не раздувает круг. Прежняя
  // кривая `(1 - c) / 0.15` держала тело полным до 85 % и схлопывала его
  // рывком в последние 15 % — блок выглядел прямоугольником почти всю
  // анимацию.
  return Math.min(1, Math.max(0, (0.85 - collapse) / 0.85));
};

/** Схлопывание блоков в круг и обратно. */
const COLLAPSE_DURATION = 420;
const REOPEN_DURATION = 380;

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
  // Без onPipelineReady/onError: контейнер глушит тела (`glassSuppressed`),
  // их onDraw выходит до emit, а у LiquidGlassContainer этих событий нет
  // в codegen — лог с тел не приходит никогда.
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
type Props = {
  onSignedIn: (session: AuthSession) => void;
  /**
   * Вход пройден, но приложение ещё собирает свои данные. Экран в этом случае
   * не уходит, а держит круг с индикатором — под ним происходит грузка, из-за
   * которой раньше мигала надпись «Загрузка…» на основном экране.
   */
  appLoading?: boolean;
};

export function AuthScreen({ onSignedIn, appLoading = false }: Props) {
  const [phone, setPhone] = useState('+7');
  /** Сырой текст: это может быть и код, и ссылка целиком. */
  const [inviteText, setInviteText] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const phoneRef = useRef<TextInputInstance>(null);
  const inviteRef = useRef<TextInputInstance>(null);
  /** Показывать поле с кодом сразу с фокусом — только по тапу на ссылку. */
  const focusOnOpen = useRef(false);

  // Код мог приехать из магазина (referrer) или из буфера обмена — подставляем сами.
  useEffect(() => {
    let alive = true;
    void readPendingReferral().then((code) => {
      if (!alive || !code) return;
      // Код уже пришёл — прячем его за ссылкой нельзя, показываем сразу.
      setInviteText(code);
      setShowInvite(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [busy, setBusy] = useState<AuthChannel | null>(null);
  /** До какого момента живёт запрос в боте; 0 — не ждём. */
  const [waitExpiresAt, setWaitExpiresAt] = useState(0);
  /** Какая юридическая модалка открыта: соглашение или политика. */
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);
  const insets = useSafeAreaInsets();
  const [secondsLeft, setSecondsLeft] = useState(0);
  const waitGen = useRef(0);
  const waitDeadlineRef = useRef(0);
  const normalized = normalizeRuPhone(phone);

  /**
   * Отделение блока мессенджеров, три фазы: сначала геометрия (круг внутри
   * формы выходит наружу и разворачивается в блок), затем по очереди контент.
   *
   * Анимируем ширину, высоту и отступ разом — раскладка растёт вместе с телом,
   * поэтому центрированная форма и поля не дёргаются. Вклад тела в раскладку
   * на старте ровно ноль: `30 (зазор) + marginTop + высота = 30 − 74 + 44 = 0`,
   * и без слияния та же картина — `30 − 30 + 0 = 0`. Монтирование и
   * размонтирование в начале движения ничего не меняют на экране.
   */
  /**
   * ВРЕМЕННО: снимок на первом появлении индикатора. Лог важен тем, что рядом с
   * размерами тел показывает и сам контейнер: если его коробка меньше круга —
   * контейнер режет стекло, и край становится прямым. Убрать после разбора.
   */
  const formBox = useRef({ w: 0, h: 0 });
  const msgsBox = useRef({ w: 0, h: 0 });
  const stackBox = useRef({ w: 0, h: 0 });
  const captureSnapshot = useCallback((collapseNow: number, emergeNow: number) => {
    dbg('auth:collapse', {
      collapse: Number(collapseNow.toFixed(4)),
      emerge: Number(emergeNow.toFixed(4)),
      form: `${formBox.current.w}x${formBox.current.h}`,
      msgs: `${msgsBox.current.w}x${msgsBox.current.h}`,
      stack: `${stackBox.current.w}x${stackBox.current.h}`,
    });
  }, []);

  const emerge = useSharedValue(0);
  const hintIn = useSharedValue(0);
  const iconFirst = useSharedValue(0);
  const iconSecond = useSharedValue(0);
  const collapse = useSharedValue(0);
  const spinnerIn = useSharedValue(0);
  const [messengersShown, setMessengersShown] = useState(false);
  /**
   * Тела схлопнулись — снимаем их с дерева. Контейнер с одним телом рисует
   * круг; с нулевыми детьми в повторном входе он красил свой прямоугольник.
   * Снимаем чуть раньше порога vanish=0 (см. реакцию ниже).
   */
  const [bodiesFolded, setBodiesFolded] = useState(false);

  // Появление блока вычисляем прямо на рендере: React допускает подстройку
  // состояния из производного значения, и это не попадает под запрет на setState
  // в эффекте. Обратное — размонтирование — остаётся в конце анимации.
  if (normalized && !messengersShown) {
    setMessengersShown(true);
  }

  useEffect(() => {
    if (normalized) {
      // Сначала геометрия — от круга диаметром с шею до готового блока.
      emerge.value = withTiming(1, {
        duration: BUD_DURATION,
        easing: Easing.out(Easing.cubic),
      });
      // И только после того, как тело развернулось, — содержимое, по очереди.
      hintIn.value = withDelay(
        CONTENT_DELAY,
        withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) }),
      );
      iconFirst.value = withDelay(
        ICON_DELAY_FIRST,
        withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) }),
      );
      iconSecond.value = withDelay(
        ICON_DELAY_FIRST + ICON_DELAY_STEP,
        withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) }),
      );
      return;
    }
    // Обратно контент гаснет сразу, а тело схлопывается следом.
    hintIn.value = withTiming(0, { duration: 130 });
    iconFirst.value = withTiming(0, { duration: 130 });
    iconSecond.value = withTiming(0, { duration: 130 });
    emerge.value = withDelay(
      90,
      withTiming(0, { duration: 320, easing: Easing.in(Easing.cubic) }, (done) => {
        if (done) runOnJS(setMessengersShown)(false);
      }),
    );
  }, [emerge, hintIn, iconFirst, iconSecond, normalized]);

  /**
   * Загрузка: блоки сливаются в один и уменьшаются до круга, внутри которого
   * появляется индикатор. Обратно — когда запрос упал (в том числе по таймауту
   * из AUTH_TIMEOUT_MS) и приложение не приготовилось.
   */
  const loading = busy != null || appLoading;

  useEffect(() => {
    if (loading) {
      collapse.value = withTiming(1, {
        duration: COLLAPSE_DURATION,
        easing: Easing.inOut(Easing.cubic),
      });
      // Ровно к концу схлопывания: раньше индикатор встаёт в прямоугольник
      // 116×74, который читается как квадрат со слегка скруглёнными углами,
      // а не как круг — на середине анимации форма ещё не успела стать кругом.
      spinnerIn.value = withDelay(COLLAPSE_DURATION, withTiming(1, { duration: 180 }));
      return;
    }
    spinnerIn.value = withTiming(0, { duration: 120 });
    collapse.value = withDelay(60, withTiming(0, { duration: REOPEN_DURATION, easing: Easing.out(Easing.cubic) }));
  }, [collapse, loading, spinnerIn]);

  // Фокус после тапа на «Есть промокод?»: клавиатуру не поднимаем, если поле
  // открылось само — код пришёл из магазина или буфера.
  useEffect(() => {
    if (showInvite && focusOnOpen.current) {
      focusOnOpen.current = false;
      inviteRef.current?.focus();
    }
  }, [showInvite]);

  // Последняя цифра набрана — номер заполнен: убираем фокус, клавиатура прячется.
  // Зависимость только от normalized, поэтому после этого набор не сбивает
  // фокус повторно: эффект сработает лишь на смене самой валидности.
  useEffect(() => {
    if (normalized) phoneRef.current?.blur();
  }, [normalized]);

  const finishSession = useCallback(
    (session: Parameters<typeof onSignedIn>[0], typedInvite: string) => {
      if (session.referral?.applied) {
        showToast(`Код принят: +${session.referral.bonus_credits} кредитов к бесплатным примеркам`);
        void writePendingReferral(null);
      } else if (typedInvite) {
        showToast(session.referral?.reason || 'Код не применился');
      }
      onSignedIn(session);
    },
    [onSignedIn],
  );

  const stopWaiting = useCallback((expired: boolean) => {
    waitGen.current += 1;
    waitDeadlineRef.current = 0;
    setWaitExpiresAt(0);
    setSecondsLeft(0);
    setBusy(null);
    if (expired) {
      showToast('Время на подтверждение истекло. Введите номер снова.');
    }
  }, []);

  useEffect(() => {
    if (!waitExpiresAt) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.ceil((waitExpiresAt - Date.now()) / 1000);
      if (left <= 0) {
        setSecondsLeft(0);
        stopWaiting(true);
        return;
      }
      setSecondsLeft(left);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [stopWaiting, waitExpiresAt]);

  const pollComplete = useCallback(
    async (requestId: string, channel: AuthChannel, referral: string | undefined, gen: number) => {
      while (waitGen.current === gen) {
        const deadline = waitDeadlineRef.current;
        if (deadline > 0 && Date.now() >= deadline) {
          return null;
        }
        const result = await authComplete(requestId, channel, referral);
        if (waitGen.current !== gen) return null;
        if (!result.success) {
          if (result.status === 'pending' || result.status === 'awaiting_contact') {
            await new Promise((r) => setTimeout(r, AUTH_POLL_MS));
            continue;
          }
          if (result.status === 'expired') {
            stopWaiting(true);
            return null;
          }
          throw new Error(result.error || 'Не удалось подтвердить номер в мессенджере');
        }
        return result;
      }
      return null;
    },
    [stopWaiting],
  );

  const signIn = async (channel: AuthChannel) => {
    if (!normalized || busy) return;
    const typed = inviteText.trim();
    const code = extractReferralCode(typed);
    if (typed && !code) {
      showToast('Похоже, это не ссылка и не код приглашения');
      return;
    }
    const gen = ++waitGen.current;
    setBusy(channel);
    try {
      const started = await authStart(normalized);
      if (waitGen.current !== gen) return;
      if (started.mock) {
        const session = await authComplete(started.request_id, channel, code ?? undefined);
        if (session.success) finishSession(session, typed);
        return;
      }
      const deep =
        channel === 'telegram' ? started.telegram_deep_link : started.max_deep_link;
      if (!deep) {
        showToast('Ссылка на бота не настроена на сервере');
        setBusy(null);
        return;
      }
      const ttlSec = started.expires_in_sec && started.expires_in_sec > 0 ? started.expires_in_sec : AUTH_WAIT_MS / 1000;
      const until = Date.now() + ttlSec * 1000;
      waitDeadlineRef.current = until;
      setWaitExpiresAt(until);
      setSecondsLeft(Math.ceil(ttlSec));
      try {
        await openMessengerDeepLink(deep, channel);
      } catch {
        showToast(`Не удалось открыть ${channel === 'telegram' ? 'Telegram' : 'MAX'}. Установите приложение.`);
      }

      const session = await pollComplete(started.request_id, channel, code ?? undefined, gen);
      if (waitGen.current !== gen || !session) return;
      setWaitExpiresAt(0);
      finishSession(session, typed);
    } catch (error) {
      if (waitGen.current !== gen) return;
      showToast(error);
      setWaitExpiresAt(0);
      setBusy(null);
    }
  };

  const { tier, supportsNativeGlass, supportsRefraction } = getGlassCapabilities();
  const glass = tier !== 'none';
  const merge = glass && (supportsNativeGlass || supportsRefraction);

  // Узел растёт вместе с телом вокруг центра середины зазора: его вклад в
  // раскладку ровно BODY_GAP при любом размере, поэтому позиции не плывут.
  /** Форма и блок действий сходятся в один круг — и по положению, и по габаритам. */
  const formStyle = useAnimatedStyle(() => ({
    width: FORM_WIDTH + (SPINNER_CIRCLE - FORM_WIDTH) * collapse.value,
    height: FORM_HEIGHT + (SPINNER_CIRCLE - FORM_HEIGHT) * collapse.value,
  }));

  const nodeStyle = useAnimatedStyle(() => {
    const vanish = vanishRatio(collapse.value);
    const size = CONNECTOR_SIZE * emerge.value * vanish;
    // Стопка gap (30) перед узлом. При любом размере узел + отступы дают
    // ровно BODY_GAP, поэтому позиции не плывут. Когда vanish гаснет, второе
    // слагаемое догасит остаток зазора: узел уходит из раскладки без скачка,
    // и снятие его с дерева в конце ничего не двигает.
    //
    // Ровно эти −15/−15 при size=0, vanish=1 — иначе узел прыгает в край
    // формы в первый кадр эмердженса, и блок мессенджеров уезжает от перемычки.
    return {
      width: size,
      height: size,
      marginVertical:
        -(BODY_GAP + size) * vanish * 0.5 - (1 - vanish) * BODY_GAP * 0.5,
    };
  });

  /**
   * Тело отделения. Со слиянием оно стартует кругом диаметром с шею и лежит
   * ВНУТРИ формы: силуэт на старте не меняется вовсе, а дальше круг выходит
   * наружу и разворачивается в блок. Радиус анимировать не надо —
   * `effectiveCornerPx` зажимает его половиной меньшей стороны, поэтому из
   * 44×44 с радиусом 24 сам собой получается круг, а к финалу остаётся 24.
   *
   * Без слияния внутри формы выезжать нечем: стекло не сольётся и тело ляжет
   * отдельной плашкой сверху. Там тело растёт из нулевой высоты на своём месте.
   */
  const messengersStyle = useAnimatedStyle(() => {
    const e = emerge.value;
    const c = collapse.value;
    const openFrom = merge ? NECK_WIDTH : 0;
    const openW = openFrom + (FORM_WIDTH - openFrom) * e;
    const openH = openFrom + (MESSENGERS_HEIGHT - openFrom) * e;
    const openTop = (merge ? -(BODY_GAP + NECK_WIDTH) : -BODY_GAP) * (1 - e);
    // К концу блок схлопывается в ноль, и остаётся ровно одно тело — форма.
    // Это важно: два слипшихся тела дают smin-раздутие на k/4 (8 dp), а границы
    // контейнера равны коробке детей, поэтому раздутый круг срезался ими и
    // превращался в квадрат со скруглёнными углами. С одним телом smin не
    // выполняется, раздутия нет — круг чистый.
    //
    // Отступ гасится вместе со схлопыванием (`openTop * (1 - c)`), а не живёт
    // до конца: иначе тап по мессенджеру до конца анимации выезда оставлял
    // отрицательный хвост, стек сжимался ниже круга, и контейнер срезал круг
    // снизу — получался блок, а не круг. В конце отступ закрывает оба
    // постоянных зазора (30 + 30): 60 + (-60) + 0 = 0.
    const vanish = vanishRatio(c);
    // Зазоров в стеке два (30+30). Пока узел жив, он гасит один из них и
    // мессенджеры закрывают второй; когда vanish снял узел — мессенджеры
    // закрывают оба. Плавно, без скачка на границе.
    const gapCancel = BODY_GAP * (1 + vanish);
    return {
      width: openW * vanish,
      height: openH * vanish,
      marginTop: openTop * vanish - gapCancel * c,
    };
  });

  const formContentFade = useAnimatedStyle(() => ({ opacity: 1 - collapse.value }));
  const messengersContentFade = useAnimatedStyle(() => ({ opacity: 1 - collapse.value }));
  const spinnerStyle = useAnimatedStyle(() => ({ opacity: spinnerIn.value }));

  // ВРЕМЕННО: снимок в момент первого показа индикатора — состояние, на которое
  // жалуются. Ловим переход по предыдущему значению, писать в эффектах нечего.
  useAnimatedReaction(
    () => spinnerIn.value,
    (value, prev) => {
      if (prev != null && prev <= 0.02 && value > 0.02) {
        runOnJS(captureSnapshot)(collapse.value, emerge.value);
      }
    },
  );

  // Тела снимаем, когда vanish уже 0 (85 % схлопывания): раньше они ещё
  // видны, снятие дёргало бы блок; позже контейнер успевает нарисовать
  // свой прямоугольник с bodyCount=0.
  useAnimatedReaction(
    () => vanishRatio(collapse.value),
    (value, prev) => {
      if (prev == null) return;
      if (prev > 0 && value <= 0) runOnJS(setBodiesFolded)(true);
      if (prev <= 0 && value > 0) runOnJS(setBodiesFolded)(false);
    },
  );

  const hintStyle = useAnimatedStyle(() => ({ opacity: hintIn.value }));
  const iconFirstStyle = useAnimatedStyle(() => ({ opacity: iconFirst.value }));
  const iconSecondStyle = useAnimatedStyle(() => ({ opacity: iconSecond.value }));

  const bodies = (
    <>
      <Reanimated.View
        style={[styles.formWrap, formStyle]}
        onLayout={(e) => {
          formBox.current = {
            w: Math.round(e.nativeEvent.layout.width),
            h: Math.round(e.nativeEvent.layout.height),
          };
        }}>
        <GlassBody glass={glass} radius={GLASS_RADIUS} style={styles.form}>
          <Reanimated.View style={formContentFade} pointerEvents={loading ? 'none' : 'auto'}>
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
            {showInvite ? (
              <TextInput
                ref={inviteRef}
                value={inviteText}
                onChangeText={setInviteText}
                placeholder="Код или ссылка"
                placeholderTextColor={primerkaColors.placeholder}
                style={styles.row}
                editable={!busy}
                maxLength={200}
                autoCapitalize="none"
                autoCorrect={false}
              />
            ) : (
              <Pressable
                style={({ pressed }) => [styles.inviteLinkRow, pressed && styles.pressed]}
                disabled={!!busy}
                onPress={() => {
                  focusOnOpen.current = true;
                  setShowInvite(true);
                }}
                accessibilityRole="button"
                accessibilityLabel="Есть промокод?">
                <Text style={styles.inviteLink}>Есть промокод?</Text>
              </Pressable>
            )}
          </Reanimated.View>
          {/* Заполнитель строки пропал вместе с содержимым — сейчас это только круг. */}
          <Reanimated.View style={[styles.spinner, spinnerStyle]} pointerEvents="none">
            <ActivityIndicator size="small" color={primerkaColors.text} />
          </Reanimated.View>
        </GlassBody>
      </Reanimated.View>
      {merge && !bodiesFolded ? (
        <Reanimated.View style={[styles.nodeWrap, nodeStyle]}>
          <GlassBody glass radius={CONNECTOR_SIZE / 2} style={styles.node} />
        </Reanimated.View>
      ) : null}
      {messengersShown && !bodiesFolded ? (
        <Reanimated.View
          style={[styles.messengersWrap, messengersStyle]}
          onLayout={(e) => {
            msgsBox.current = {
              w: Math.round(e.nativeEvent.layout.width),
              h: Math.round(e.nativeEvent.layout.height),
            };
          }}>
          <GlassBody glass={glass} radius={GLASS_RADIUS} style={styles.messengers}>
            <Reanimated.View
              style={messengersContentFade}
              pointerEvents={loading ? 'none' : 'auto'}>
              <Reanimated.View style={hintStyle}>
                <Text style={styles.hint}>Подтвердите номер в боте</Text>
              </Reanimated.View>
              <View style={styles.rowTiles}>
                <Reanimated.View style={[styles.tileWrap, iconFirstStyle]}>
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
                </Reanimated.View>
                <Reanimated.View style={[styles.tileWrap, iconSecondStyle]}>
                  <Pressable
                    style={({ pressed }) => [styles.messenger, pressed && styles.pressed]}
                    disabled={!!busy}
                    onPress={() => signIn('max')}
                    accessibilityRole="button"
                    accessibilityLabel="Войти через MAX">
                    {busy === 'max' ? (
                      <ActivityIndicator color="#6E1AFF" />
                    ) : (
                      <Image
                        source={require('@/assets/images/max-logo.png')}
                        style={styles.maxIcon}
                        contentFit="contain"
                        accessibilityIgnoresInvertColors
                      />
                    )}
                    <Text style={styles.messengerLabel}>MAX</Text>
                  </Pressable>
                </Reanimated.View>
              </View>
            </Reanimated.View>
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
          <LiquidGlassContainer
            spacing={MERGE_SPACING}
            style={styles.stack}
            onLayout={(e) => {
              stackBox.current = {
                w: Math.round(e.nativeEvent.layout.width),
                h: Math.round(e.nativeEvent.layout.height),
              };
            }}>
            {bodies}
          </LiquidGlassContainer>
        ) : (
          <View
            style={styles.stack}
            onLayout={(e) => {
              stackBox.current = {
                w: Math.round(e.nativeEvent.layout.width),
                h: Math.round(e.nativeEvent.layout.height),
              };
            }}>
            {bodies}
          </View>
        )}
        {waitExpiresAt > 0 && busy && !appLoading ? (
          <View style={styles.waitBar}>
            <Text style={styles.waitClock}>{formatWaitClock(secondsLeft)}</Text>
            <Text style={styles.waitHint}>Подтвердите номер в мессенджере</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Вернуться к вводу номера"
              onPress={() => stopWaiting(false)}
              style={({ pressed }) => [styles.waitBack, pressed && styles.pressed]}>
              <Text style={styles.waitBackText}>Назад к номеру</Text>
            </Pressable>
          </View>
        ) : null}
      </SafeAreaView>

      <Text style={[styles.legalText, { bottom: insets.bottom + 10 }]}>
        Продолжая использовать приложение, вы соглашаетесь с{' '}
        <Text style={styles.legalLink} onPress={() => setLegal('terms')}>
          пользовательским соглашением
        </Text>{' '}
        и{' '}
        <Text style={styles.legalLink} onPress={() => setLegal('privacy')}>
          политикой конфиденциальности
        </Text>
      </Text>

      <Modal
        visible={legal !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setLegal(null)}>
        <View style={styles.legalModalRoot}>
          <Pressable
            style={styles.legalBackdrop}
            accessibilityRole="button"
            accessibilityLabel="Закрыть документ"
            onPress={() => setLegal(null)}
          />
          <View style={styles.legalPanel}>
            <ScrollView style={styles.legalScroll} contentContainerStyle={styles.legalScrollBody}>
              <Text style={styles.legalBody}>
                {legal === 'privacy' ? LEGAL_PRIVACY : LEGAL_TERMS}
              </Text>
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              onPress={() => setLegal(null)}
              style={({ pressed }) => [styles.legalClose, pressed && styles.pressed]}>
              <Text style={styles.legalCloseText}>Закрыть</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  legalText: {
    position: 'absolute',
    left: 24,
    right: 24,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    color: 'rgba(24,24,27,0.62)',
  },
  legalLink: { color: '#18181b', fontWeight: '700', textDecorationLine: 'underline' },
  legalModalRoot: { ...StyleSheet.absoluteFill, justifyContent: 'center', paddingHorizontal: 18 },
  legalBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  legalPanel: {
    maxHeight: '82%',
    borderRadius: 18,
    paddingTop: 18,
    paddingBottom: 12,
    backgroundColor: 'rgba(24,24,27,0.97)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  legalScroll: { paddingHorizontal: 18 },
  legalScrollBody: { paddingBottom: 14 },
  legalBody: { color: 'rgba(250,250,250,0.86)', fontSize: 13, lineHeight: 19 },
  legalClose: {
    marginTop: 6,
    marginHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  legalCloseText: { color: '#fafafa', fontSize: 15, fontWeight: '600' },

  root: { flex: 1 },
  safe: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  // Тела фиксированной ширины, поэтому столбик центрируем на уровне себя.
  // Зазор остаётся постоянным: тела расходятся и сходятся отступами детей.
  // padding — страховка от обрезки: контейнер режет стекло по своим границам,
  // а smin-вспучивание и любой остаток второй тела вылезают за коробку детей.
  // 10 dp с каждой стороны закрывают и вспучивание k/4 (8 dp), и случай, когда
  // круг по какой-то причине оказывается чуть больше своей коробки.
  stack: { alignSelf: 'center', gap: BODY_GAP, padding: 10 },
  formWrap: { alignSelf: 'center' },
  // overflow, чтобы содержимое никогда не вылезало за скруглённый силуэт тела
  // (это же и прячет поле под появляющимся индикатором).
  form: { width: '100%', height: '100%', paddingHorizontal: FORM_PADDING, overflow: 'hidden' },
  // Заставка индикатора: лежит поверх полей и центрируется в их коробке.
  spinner: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteLinkRow: {
    height: ROW_HEIGHT,
    marginHorizontal: -FORM_PADDING,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteLink: {
    fontSize: 14,
    color: primerkaColors.textSecondary,
    textDecorationLine: 'underline',
    ...font,
  },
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
  nodeWrap: { alignSelf: 'center' },
  node: { width: '100%', height: '100%' },
  messengersWrap: { alignSelf: 'center' },
  // Размер и отступы приходят с анимации, тело просто заполняет обёртку.
  messengers: {
    width: '100%',
    height: '100%',
    padding: MESSENGERS_PADDING,
    gap: MESSENGERS_INNER_GAP,
    overflow: 'hidden',
  },
  hint: { fontSize: 14, color: primerkaColors.textMuted, ...font },
  rowTiles: { flexDirection: 'row', gap: 10 },
  // Обёрткам достались размеры плиток, чтобы содержимое проявлялось целиком.
  tileWrap: { flex: 1, height: TILE_HEIGHT },
  messenger: {
    flex: 1,
    height: '100%',
    borderRadius: 14,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  pressed: { opacity: 0.72 },
  messengerLabel: { fontSize: 14, color: primerkaColors.text, ...font },
  maxIcon: { width: 32, height: 32, borderRadius: 8 },
  waitBar: {
    marginTop: 28,
    alignItems: 'center',
    gap: 8,
  },
  waitClock: {
    fontSize: 28,
    fontWeight: '600',
    color: primerkaColors.text,
    fontVariant: ['tabular-nums'],
    ...font,
  },
  waitHint: {
    fontSize: 14,
    color: primerkaColors.textMuted,
    textAlign: 'center',
    ...font,
  },
  waitBack: {
    marginTop: 4,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  waitBackText: {
    fontSize: 15,
    color: primerkaColors.text,
    textDecorationLine: 'underline',
    ...font,
  },
});