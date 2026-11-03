import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';

import { primerkaColors, primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

export const GALLERY_COLUMNS = 3;
/** Высота нижней ленты луков (под неё в потоке остаётся резерв). */
export const LOOKS_STRIP_H = 58;

// Геометрия ленты (как у cacheChip/chipImg).
const CHIP_IMG = 48;
const CHIP_PITCH = 60;
const CHIP_X0 = 4;
const CHIP_Y0 = (LOOKS_STRIP_H - CHIP_IMG) / 2;

// Геометрия плитки.
const GRID_PAD = 10;
const GRID_GAP = 8;
/** Футер с названием и кнопкой закрытия (под пальцем). */
const FOOTER_H = 52;

const MODE_NONE = 0;
const MODE_PROGRESS = 1;
const MODE_SCROLL_X = 2;
const MODE_SCROLL_Y = 3;

type Props = {
  /** Скрыт, когда открыта другая галерея. */
  visible: boolean;
  onOpenChange: (open: boolean) => void;
  keys: string[];
  focusKey: string;
  uriForKey: (key: string) => string | null;
  maxH: number;
  bottomPad: number;
  /** Тап в свёрнутом состоянии — выбрать лук. */
  onSelectLook: (key: string) => void;
  /** Тап в развороте — открыть лук в полноэкранном просмотре. */
  onOpenLook: (key: string) => void;
};

/**
 * Блок луков: внизу горизонтальная лента, свайп вверх ведёт иконки в
 * просчитанные клетки плитки. Вся анимация — на UI-потоке (Reanimated + RNGH):
 * жест меняет shared values, стили пересчитываются в worklet'ах, JS в кадре
 * не участвует.
 */
export function LooksExpandBlock({
  visible,
  onOpenChange,
  keys,
  focusKey,
  uriForKey,
  maxH,
  bottomPad,
  onSelectLook,
  onOpenLook,
}: Props) {
  const { width: winW } = useWindowDimensions();
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;
  const fireOpenChange = useRef((open: boolean) => {
    openChangeRef.current(open);
  }).current;

  const progress = useSharedValue(0);
  const scrollX = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const mode = useSharedValue(MODE_NONE);
  const startP = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const travel = useSharedValue(1);
  const maxX = useSharedValue(0);
  const maxY = useSharedValue(0);

  const cellW = useMemo(() => {
    const inner = winW - GRID_PAD * 2 - GRID_GAP * (GALLERY_COLUMNS - 1);
    return Math.max(64, Math.floor(inner / GALLERY_COLUMNS));
  }, [winW]);

  useEffect(() => {
    travel.value = Math.max(1, maxH - LOOKS_STRIP_H);
    maxX.value = Math.max(0, keys.length * CHIP_PITCH + CHIP_X0 + GRID_PAD - winW);
    const rows = Math.ceil(keys.length / GALLERY_COLUMNS);
    const footerReserve = FOOTER_H + Math.max(12, bottomPad);
    const contentH = GRID_PAD * 2 + rows * (cellW + GRID_GAP) + footerReserve;
    maxY.value = Math.max(0, contentH - maxH);
  }, [keys.length, cellW, winW, maxH, bottomPad, travel, maxX, maxY]);

  // Лента докручивается к выбранному луку.
  useEffect(() => {
    if (progress.value > 0.02) return;
    const idx = keys.indexOf(focusKey);
    if (idx < 0) return;
    scrollX.value = Math.min(
      Math.max(0, idx * CHIP_PITCH + CHIP_X0 + CHIP_IMG / 2 - winW / 3),
      maxX.value,
    );
  }, [focusKey, keys, winW, progress, scrollX, maxX]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(8)
        .onStart((e) => {
          startP.value = progress.value;
          startX.value = scrollX.value;
          startY.value = scrollY.value;
          mode.value = MODE_NONE;
        })
        .onUpdate((e) => {
          if (mode.value === MODE_NONE) {
            const dx = e.translationX;
            const dy = e.translationY;
            if (startP.value > 0.98) {
              // Открытая галерея: вертикальный жест всегда скроллит,
              // закрытие — только кнопкой в футере.
              mode.value = MODE_SCROLL_Y;
            } else if (startP.value < 0.02 && Math.abs(dx) > Math.abs(dy)) {
              mode.value = MODE_SCROLL_X;
            } else {
              // Начали разворот — сразу просим экран убрать вторую галерею,
              // иначе её лента будет просвечивать поверх подложки.
              mode.value = MODE_PROGRESS;
              runOnJS(fireOpenChange)(true);
            }
          }
          if (mode.value === MODE_PROGRESS) {
            const t = startP.value + -e.translationY / travel.value;
            progress.value = Math.min(1, Math.max(0, t));
          } else if (mode.value === MODE_SCROLL_X) {
            scrollX.value = Math.min(maxX.value, Math.max(0, startX.value - e.translationX));
          } else {
            scrollY.value = Math.min(maxY.value, Math.max(0, startY.value - e.translationY));
          }
        })
        .onEnd((e) => {
          if (mode.value === MODE_PROGRESS) {
            // Сильный флик решает сам: вниз — закрыть, вверх — открыть;
            // иначе смотрим, какую часть пути прошли.
            const v = e.velocityY;
            const open = v > 400 ? false : v < -400 ? true : progress.value > 0.5;
            progress.value = withSpring(open ? 1 : 0, {
              velocity: -e.velocityY / Math.max(1, travel.value),
              stiffness: 180,
              damping: 24,
              mass: 0.9,
            });
            runOnJS(fireOpenChange)(open);
          }
          mode.value = MODE_NONE;
        })
        .onFinalize(() => {
          mode.value = MODE_NONE;
        }),
    [progress, scrollX, scrollY, mode, startP, startX, startY, travel, maxX, maxY],
  );

  const blockStyle = useAnimatedStyle(() => ({
    height: interpolate(
      progress.value,
      [0, 1],
      [LOOKS_STRIP_H, Math.max(maxH, LOOKS_STRIP_H + 1)],
      Extrapolation.CLAMP,
    ),
    bottom: interpolate(progress.value, [0, 1], [Math.max(bottomPad, 0), 0], Extrapolation.CLAMP),
  }));

  const wrapStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: scrollX.value * (progress.value - 1) },
      { translateY: scrollY.value * (progress.value - 1) },
    ],
  }));

  const headerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.55, 0.9], [0, 1], Extrapolation.CLAMP),
  }));

  if (!visible) return null;

  return (
    <Animated.View style={[styles.block, blockStyle]}>
      <GestureDetector gesture={pan}>
        <View style={styles.fill}>
          <Animated.View style={[styles.items, wrapStyle]}>
            {keys.map((key, i) => (
              <FlyItem
                key={key}
                index={i}
                progress={progress}
                cellW={cellW}
                uri={uriForKey(key)}
                focused={key === focusKey}
                onPress={() => {
                  if (progress.value > 0.5) onOpenLook(key);
                  else onSelectLook(key);
                }}
              />
            ))}
          </Animated.View>

          <Animated.View
            style={[styles.footer, headerStyle, { paddingBottom: Math.max(12, bottomPad) }]}>
            <Text style={styles.footerTitle}>Луки</Text>
            <Pressable
              onPress={() => {
                progress.value = withSpring(0, { stiffness: 180, damping: 24, mass: 0.9 });
                onOpenChange(false);
              }}
              hitSlop={12}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Свернуть галерею луков">
              <Ionicons name="chevron-down" size={24} color={primerkaColors.text} />
            </Pressable>
          </Animated.View>
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

/** Иконка лука: летит из клетки ленты в просчитанную клетку плитки. */
function FlyItem({
  index,
  progress,
  cellW,
  uri,
  focused,
  onPress,
}: {
  index: number;
  progress: SharedValue<number>;
  cellW: number;
  uri: string | null;
  focused: boolean;
  onPress: () => void;
}) {
  const col = index % GALLERY_COLUMNS;
  const row = Math.floor(index / GALLERY_COLUMNS);
  const x0 = CHIP_X0 + index * CHIP_PITCH;
  const y0 = CHIP_Y0;
  const x1 = GRID_PAD + col * (cellW + GRID_GAP);
  const y1 = GRID_PAD + row * (cellW + GRID_GAP);
  // Лёгкий сдвиг по индексу: первые иконки стартуют раньше.
  const s = Math.min(index * 0.02, 0.3);
  const e = Math.min(Math.max(0.85 + index * 0.02, s + 0.3), 1);
  const adj = (cellW - CHIP_IMG) / 2;
  const scale0 = CHIP_IMG / cellW;
  const tx0 = x0 - x1 - adj;
  const ty0 = y0 - y1 - adj;

  const flyStyle = useAnimatedStyle(() => {
    const t = interpolate(progress.value, [s, e], [0, 1], Extrapolation.CLAMP);
    const inv = 1 - t;
    return {
      transform: [
        { translateX: tx0 * inv },
        { translateY: ty0 * inv },
        { scale: scale0 + (1 - scale0) * t },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.cell,
        { left: x1, top: y1, width: cellW, height: cellW },
        flyStyle,
      ]}>
      <Pressable style={styles.tile} onPress={onPress} accessibilityRole="button" accessibilityLabel="Лук">
        {uri ? (
          <Image source={{ uri }} style={styles.tileImg} contentFit="cover" />
        ) : (
          <View style={styles.tileEmpty} />
        )}
        {focused ? <View style={styles.focusRing} pointerEvents="none" /> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  block: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 100,
    backgroundColor: primerkaColors.pageBg,
    overflow: 'hidden',
  },
  fill: { flex: 1 },
  items: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: FOOTER_H,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    pointerEvents: 'box-none',
  },
  footerTitle: {
    fontFamily: primerkaFontFamily,
    fontSize: 16,
    fontWeight: '600',
    color: primerkaColors.text,
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cell: { position: 'absolute' },
  tile: {
    width: '100%',
    height: '100%',
    borderRadius: primerkaLayout.radiusChip,
    overflow: 'hidden',
    backgroundColor: primerkaColors.surface,
  },
  tileImg: { width: '100%', height: '100%' },
  tileEmpty: { flex: 1, backgroundColor: primerkaColors.surface },
  focusRing: {
    position: 'absolute',
    left: -3,
    top: -3,
    right: -3,
    bottom: -3,
    borderRadius: primerkaLayout.radiusChip + 3,
    borderWidth: 2,
    borderColor: primerkaColors.lookGreen,
  },
});
