import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import { useEffect, useState, type ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { GlassBtn } from '@/components/primerka/glass-button';
import { GlassIconBtn } from '@/components/primerka/glass-icon-button';
import { useBlurTarget } from '@/components/primerka/blur-target-context';
import type { OnboardingStep, OnboardingStepId } from '@/constants/onboarding';
import type { TargetRect } from '@/hooks/use-measure-target';
import { primerkaColors, primerkaFontFamily } from '@/theme/primerka';

/** Появление и исчезновение — плавно, одной и той же длительности. */
const FADE_MS = 500;
/** Насколько вырез больше самой кнопки. */
const HOLE_PAD = 8;
const TEXT_MARGIN = 24;

type CloneIcon = ComponentProps<typeof GlassIconBtn>;

/**
 * Что нарисовать поверх размытия на месте цели.
 *
 * Кнопку приходится отрисовать заново: размытие накрывает экран целиком, а
 * вырез сделать можно только для заливки (кольцо), но не для нативного блюра —
 * маска поверх BlurView на Android не работает. Клон возвращает кнопке резкость
 * и стоит ровно на её месте, поэтому подмена незаметна.
 */
const CLONES: Record<OnboardingStepId, { icon: CloneIcon['icon']; label: string; plus?: boolean } | { product: true }> = {
  product: { product: true },
  photo: { icon: 'camera-outline', label: 'Выбрать фото', plus: true },
  showcase: { icon: 'grid-outline', label: 'Выставка' },
  profile: { icon: 'person-outline', label: 'Профиль' },
  compare: { icon: 'images-outline', label: 'Оригинал' },
  enhance: { icon: 'sparkles-outline', label: 'Качество камеры' },
};

type Props = {
  /** null — обучение закончилось: оверлей сам доигрывает затухание. */
  step: OnboardingStep | null;
  rect: TargetRect | null;
  /** Сколько шагов осталось в прогоне, включая текущий. */
  remaining: number;
  screen: { w: number; h: number };
  safeTop: number;
  onNext: () => void;
  onSkip: () => void;
};

/**
 * Затемнение с размытием и круглым вырезом под кнопку.
 *
 * Вырез круглый, потому что кнопки круглые (GlassIconBtn — круг 44×44):
 * прямоугольная дырка оставляла бы вокруг них незатемнённые углы. Сделать
 * круглый вырез четырьмя панелями нельзя, поэтому затемнение — одно кольцо:
 * вьюха во весь экран, у которой `borderRadius` равен половине размера, а
 * толщина рамки равна разнице радиусов. Внутри кольца дырка ровно нужного
 * радиуса, снаружи — сплошное затемнение до краёв.
 *
 * Размытие — обычный BlurView на весь экран, без маски. Маску поверх него
 * Android не умеет, поэтому в вырезе лежит отрисованная заново кнопка: она
 * перекрывает размытое место и возвращает цели резкость.
 */
export function OnboardingSpotlight({ step, rect, remaining, screen, safeTop, onNext, onSkip }: Props) {
  const [textH, setTextH] = useState(0);
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(0);
  const pulse = useSharedValue(0);
  // Держим последний показанный шаг, пока доигрывается затухание: родитель
  // убирает шаг сразу, а показать ещё полсекунды нужно то же самое.
  const [held, setHeld] = useState<{ step: OnboardingStep; rect: TargetRect } | null>(
    step && rect ? { step, rect } : null,
  );

  useEffect(() => {
    if (step && rect) {
      setHeld({ step, rect });
      opacity.value = withTiming(1, { duration: FADE_MS });
      return;
    }
    opacity.value = withTiming(0, { duration: FADE_MS }, (done) => {
      if (done) runOnJS(setHeld)(null);
    });
  }, [opacity, rect, step]);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(withTiming(1, { duration: 1500 }), -1, false);
  }, [pulse, reduceMotion]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const ring = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 0.85 : 0.35 + 0.5 * (1 - pulse.value),
    transform: [{ scale: reduceMotion ? 1 : 1 + 0.06 * pulse.value }],
  }));

  if (!held) return null;

  const shown = held.step;
  const box = held.rect;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const radius = Math.max(box.w, box.h) / 2 + HOLE_PAD;

  // Диск, заведомо накрывающий экран: дальний угол всегда ближе диагонали.
  const outer = Math.hypot(screen.w, screen.h) + 8;
  const cover = {
    position: 'absolute' as const,
    left: cx - outer,
    top: cy - outer,
    width: outer * 2,
    height: outer * 2,
    borderRadius: outer,
  };

  const textTop = placeText({ textH, cy, radius, screen, safeTop });

  return (
    <Animated.View style={[styles.root, fade]}>
      {/* Щит: переключаем только кнопкой «Далее», но приложение под обучением
          не должно ловить нажатия. Возврат true забирает жест себе. */}
      <View
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => true}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <BlurLayer />
      {/* Затемнение: кольцо от края экрана до границы выреза. */}
      <View pointerEvents="none" style={[cover, styles.ringDim, { borderWidth: outer - radius }]} />
      <Animated.View
        pointerEvents="none"
        style={[styles.holeRing, { left: cx - radius, top: cy - radius, width: radius * 2, height: radius * 2 }, ring]}
      />
      <View pointerEvents="none" style={[styles.clone, { left: box.x, top: box.y }]}>
        <TargetClone id={shown.id} />
      </View>
      <Pressable
        onPress={onSkip}
        hitSlop={14}
        accessibilityRole="button"
        accessibilityLabel="Пропустить обучение"
        style={({ pressed }) => [styles.close, { top: safeTop + 8 }, pressed && styles.closePressed]}>
        <Ionicons name="close" size={32} color="#ffffff" />
      </Pressable>
      <View
        style={[styles.textBlock, { top: textTop, opacity: textH > 0 ? 1 : 0 }]}
        onLayout={(e) => setTextH(e.nativeEvent.layout.height)}>
        <Text style={styles.title}>{shown.title}</Text>
        <Text style={styles.body}>{shown.body}</Text>
        <Pressable style={styles.primary} onPress={onNext} accessibilityRole="button">
          <Text style={styles.primaryText}>{remaining > 1 ? 'Далее' : 'Понятно'}</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

/** Кнопка-цель, отрисованная заново: без нажатий, только вид. */
function TargetClone({ id }: { id: OnboardingStepId }) {
  const clone = CLONES[id];
  if ('product' in clone) {
    return <GlassBtn image={require('@/assets/images/shirt-add-icon.png')} onPress={() => {}} />;
  }
  return <GlassIconBtn icon={clone.icon} label={clone.label} plus={clone.plus} />;
}

/**
 * Текст по центру экрана, но не поверх выреза: если цель оказалась в середине,
 * блок уходит над или под неё — туда, где есть место.
 */
function placeText(args: {
  textH: number;
  cy: number;
  radius: number;
  screen: { w: number; h: number };
  safeTop: number;
}): number {
  const { textH, cy, radius, screen, safeTop } = args;
  const centered = (screen.h - textH) / 2;
  const top = cy - radius;
  const bottom = cy + radius;
  const overlaps = bottom + 12 > centered && top - 12 < centered + textH;
  if (!overlaps || textH <= 0) return Math.max(safeTop + TEXT_MARGIN, centered);
  const above = top - 20 - textH;
  if (above >= safeTop + TEXT_MARGIN) return above;
  const below = bottom + 20;
  if (below + textH <= screen.h - TEXT_MARGIN) return below;
  return Math.max(safeTop + TEXT_MARGIN, Math.min(centered, screen.h - textH - TEXT_MARGIN));
}

/** Размытие на весь экран: на web expo-blur не работает, там остаётся затемнение. */
function BlurLayer() {
  const blurTarget = useBlurTarget();
  if (Platform.OS === 'web') return null;
  const android = Platform.OS === 'android';
  return (
    <BlurView
      intensity={android ? 45 : 40}
      tint="dark"
      blurTarget={android ? (blurTarget ?? undefined) : undefined}
      blurMethod={android ? 'dimezisBlurView' : undefined}
      blurReductionFactor={android ? 2 : undefined}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    />
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 92,
    elevation: 92,
  },
  ringDim: {
    borderColor: 'rgba(8,10,14,0.55)',
  },
  holeRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 2,
    borderColor: primerkaColors.accentSoft,
  },
  clone: { position: 'absolute' },
  textBlock: {
    position: 'absolute',
    left: TEXT_MARGIN + 4,
    right: TEXT_MARGIN + 4,
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: primerkaFontFamily,
    fontSize: 20,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
  },
  body: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.82)',
    textAlign: 'center',
  },
  close: { position: 'absolute', right: 14, padding: 6 },
  closePressed: { opacity: 0.6 },
  primary: {
    marginTop: 12,
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 12,
    backgroundColor: '#ffffff',
  },
  primaryText: { fontFamily: primerkaFontFamily, fontSize: 14, fontWeight: '600', color: '#111111' },
});