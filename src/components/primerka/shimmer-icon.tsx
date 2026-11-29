import Ionicons from '@expo/vector-icons/Ionicons';
import MaskedViewBase from '@react-native-masked-view/masked-view';
import { useEffect, type ComponentType, type ReactElement, type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

/**
 * Типы пакета 0.3.2 ждут `ViewProps` из старого react-native и в новых типах
 * перестали сходиться с JSX. Описываем то, что реально используем.
 */
const MaskedView = MaskedViewBase as unknown as ComponentType<{
  style?: StyleProp<ViewStyle>;
  maskElement: ReactElement;
  children?: ReactNode;
}>;

/** Ширина полосы блика: тонкий отблеск, а не заливка. */
const BAR_WIDTH = 2;
/** Наклон полосы — «косая», как свет по стеклу. */
const BAR_TILT_DEG = 16;
const SWEEP_MS = 1500;
const DIM_MS = 140;
const RESTORE_MS = 260;
/** Насколько иконка притухает, пока по ней идёт блик. */
const DIM_TO = 0.45;

type Props = {
  name: keyof typeof Ionicons.glyphMap;
  size: number;
  /** Обычный цвет иконки. Блик всегда белый: он должен быть ярче заливки. */
  color?: string;
  /** Пауза перед бликом — шит профиля успевает выехать. */
  delayMs?: number;
};

/**
 * Иконка с однократным бликом: слева направо по ней пробегает косая полоса.
 *
 * Маска — сам глиф, поэтому полоса видна только внутри иконки, а не поверх
 * прямоугольника значка. Глиф почти белый, и белой полосе нечем было бы от
 * него отличаться: на время прохода иконка притухает и потом возвращается в
 * обычный цвет. Проигрывается один раз на монтирование — шит профиля
 * размонтируется при закрытии, значит блик идёт при каждом открытии меню.
 */
export function ShimmerIcon({ name, size, color = '#fafafa', delayMs = 500 }: Props) {
  const sweep = useSharedValue(-size * 0.5);
  const dim = useSharedValue(1);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const timer = setTimeout(() => {
      sweep.value = -size * 0.5;
      sweep.value = withTiming(size * 1.5, {
        duration: SWEEP_MS,
        easing: Easing.inOut(Easing.quad),
      });
      dim.value = withSequence(
        withTiming(DIM_TO, { duration: DIM_MS }),
        withDelay(SWEEP_MS, withTiming(1, { duration: RESTORE_MS })),
      );
    }, delayMs);
    return () => {
      clearTimeout(timer);
      cancelAnimation(sweep);
      cancelAnimation(dim);
    };
  }, [delayMs, dim, size, sweep]);

  const barStyle = useAnimatedStyle(() => ({ transform: [{ translateX: sweep.value }] }));
  const baseStyle = useAnimatedStyle(() => ({ opacity: dim.value }));

  // На вебе MaskedView не поддерживается — там иконка без блика.
  if (Platform.OS === 'web') {
    return <Ionicons name={name} size={size} color={color} />;
  }

  return (
    <MaskedView
      style={{ width: size, height: size }}
      maskElement={
        <View style={styles.mask}>
          <Ionicons name={name} size={size} color="#ffffff" />
        </View>
      }>
      <Reanimated.View style={[styles.base, { backgroundColor: color }, baseStyle]} />
      <Reanimated.View style={[styles.track, barStyle]}>
        <View style={[styles.bar, { height: size * 1.8 }]} />
      </Reanimated.View>
    </MaskedView>
  );
}

const styles = StyleSheet.create({
  mask: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  base: { ...StyleSheet.absoluteFill },
  track: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  bar: {
    width: BAR_WIDTH,
    borderRadius: BAR_WIDTH / 2,
    backgroundColor: '#ffffff',
    transform: [{ rotate: `${BAR_TILT_DEG}deg` }],
  },
});