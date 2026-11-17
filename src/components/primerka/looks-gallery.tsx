import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useAnimatedReaction,
  useSharedValue,
  withDecay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { APP_BACKGROUND_SOURCE } from '@/components/primerka/app-background';
import { primerkaColors, primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

const SCROLL_TO_SPRING = { damping: 28, stiffness: 240, mass: 0.85 } as const;
const SCROLL_RESET_MS = 280;
const OPEN_SPRING = { stiffness: 340, damping: 34, mass: 0.72 } as const;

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
  onOpenChange: (open: boolean) => void;
  /** Пружина разворота уже доехала — можно монтировать всю сетку. */
  expanded: boolean;
  /** Общий прогресс: экран прячет стекло кадра без setState. */
  progress: SharedValue<number>;
  /** Прогресс галереи товаров: пока она открыта, ленту луков не рисуем. */
  conceal: SharedValue<number>;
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
export const LooksExpandBlock = memo(function LooksExpandBlock({
  onOpenChange,
  expanded,
  progress,
  conceal,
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

  const scrollX = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const mode = useSharedValue(MODE_NONE);
  const startP = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const travel = useSharedValue(1);
  const maxX = useSharedValue(0);
  const maxY = useSharedValue(0);
  const [stripPage, setStripPage] = useState(0);
  const setStripPageJS = useRef((page: number) => {
    setStripPage((prev) => (prev === page ? prev : page));
  }).current;

  useAnimatedReaction(
    () => (progress.value > 0.02 ? -1 : Math.round(scrollX.value / CHIP_PITCH)),
    (page, prev) => {
      if (page < 0 || page === prev) return;
      runOnJS(setStripPageJS)(page);
    },
  );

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

  // Лента докручивается к выбранному луку (анимированно по триггеру focusKey).
  const stripScrollReady = useRef(false);
  useEffect(() => {
    if (progress.value > 0.02) return;
    const idx = keys.indexOf(focusKey);
    if (idx < 0) return;
    const target = Math.min(
      Math.max(0, idx * CHIP_PITCH + CHIP_X0 + CHIP_IMG / 2 - winW / 3),
      maxX.value,
    );
    cancelAnimation(scrollX);
    if (!stripScrollReady.current) {
      scrollX.value = target;
      stripScrollReady.current = true;
      return;
    }
    scrollX.value = withSpring(target, SCROLL_TO_SPRING);
  }, [focusKey, keys, winW, progress, scrollX, maxX]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(4)
        .onStart(() => {
          cancelAnimation(scrollX);
          cancelAnimation(scrollY);
          startP.value = progress.value;
          startX.value = scrollX.value;
          startY.value = scrollY.value;
          mode.value = MODE_NONE;
        })
        .onUpdate((e) => {
          const dx = e.translationX;
          const dy = e.translationY;
          if (mode.value === MODE_NONE) {
            if (startP.value > 0.98) {
              mode.value = MODE_SCROLL_Y;
              startY.value = scrollY.value + dy;
            } else if (startP.value > 0.02) {
              mode.value = MODE_PROGRESS;
            } else if (Math.abs(dx) > Math.abs(dy)) {
              mode.value = MODE_SCROLL_X;
              startX.value = scrollX.value + dx;
            } else if (dy < -8 && keys.length > 0) {
              mode.value = MODE_PROGRESS;
            } else {
              return;
            }
          }
          if (mode.value === MODE_PROGRESS) {
            const t = startP.value + -dy / travel.value;
            progress.value = Math.min(1, Math.max(0, t));
          } else if (mode.value === MODE_SCROLL_X) {
            scrollX.value = Math.min(maxX.value, Math.max(0, startX.value - dx));
          } else {
            scrollY.value = Math.min(maxY.value, Math.max(0, startY.value - dy));
          }
        })
        .onEnd((e) => {
          if (mode.value === MODE_PROGRESS) {
            // Сильный флик решает сам: вниз — закрыть, вверх — открыть;
            // иначе смотрим, какую часть пути прошли.
            const v = e.velocityY;
            const open = v > 400 ? false : v < -400 ? true : progress.value > 0.5;
            progress.value = withSpring(
              open ? 1 : 0,
              {
                velocity: -e.velocityY / Math.max(1, travel.value),
                ...OPEN_SPRING,
              },
              (finished) => {
                if (finished) runOnJS(fireOpenChange)(open);
              },
            );
            if (!open) {
              scrollY.value = withTiming(0, { duration: SCROLL_RESET_MS });
              scrollX.value = withTiming(0, { duration: SCROLL_RESET_MS });
            }
          } else if (mode.value === MODE_SCROLL_X) {
            scrollX.value = withDecay({
              velocity: -e.velocityX,
              clamp: [0, maxX.value],
              deceleration: 0.998,
            });
          } else if (mode.value === MODE_SCROLL_Y) {
            scrollY.value = withDecay({
              velocity: -e.velocityY,
              clamp: [0, maxY.value],
              deceleration: 0.998,
            });
          }
          mode.value = MODE_NONE;
        })
        .onFinalize(() => {
          mode.value = MODE_NONE;
        }),
    [progress, scrollX, scrollY, mode, startP, startX, startY, travel, maxX, maxY, fireOpenChange, keys.length],
  );

  const blockStyle = useAnimatedStyle(() => {
    const hidden = conceal.value > 0.12;
    return {
      height: interpolate(
        progress.value,
        [0, 1],
        [LOOKS_STRIP_H, Math.max(maxH, LOOKS_STRIP_H + 1)],
        Extrapolation.CLAMP,
      ),
      bottom: interpolate(progress.value, [0, 1], [Math.max(bottomPad, 0), 0], Extrapolation.CLAMP),
      opacity: hidden ? 0 : 1,
      display: hidden ? 'none' : 'flex',
    };
  });

  const wrapStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: scrollX.value * (progress.value - 1) },
      { translateY: -scrollY.value * progress.value },
    ],
  }));

  const headerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.55, 0.9], [0, 1], Extrapolation.CLAMP),
  }));
  const footerPointer = useAnimatedProps(() => ({
    pointerEvents: (progress.value > 0.7 ? 'box-none' : 'none') as 'box-none' | 'none',
  }));

  // Фон появляется только при развороте; в свёрнутом виде галерея прозрачная.
  const bgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.12, 1], [0, 1, 1], Extrapolation.CLAMP),
  }));

  const chipStart = expanded ? 0 : Math.max(0, stripPage - 2);
  const chipEnd = expanded
    ? keys.length
    : Math.min(keys.length, stripPage + Math.ceil(winW / CHIP_PITCH) + 4);

  return (
    <Animated.View style={[styles.block, blockStyle]}>
      <Animated.View
        pointerEvents="none"
        style={[styles.expandBg, { width: winW, height: maxH }, bgStyle]}>
        <Image
          source={APP_BACKGROUND_SOURCE}
          style={{ width: winW, height: maxH }}
          contentFit="fill"
        />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <View style={styles.fill}>
          <Animated.View style={[styles.items, wrapStyle]}>
            {keys.map((key, i) =>
              i < chipStart || i >= chipEnd ? null : (
                <FlyItem
                  key={key}
                  index={i}
                  progress={progress}
                  cellW={cellW}
                  uri={uriForKey(key)}
                  onPress={() => {
                    if (progress.value > 0.5) onOpenLook(key);
                    else onSelectLook(key);
                  }}
                />
              ),
            )}
          </Animated.View>

          <Animated.View
            style={[styles.footer, headerStyle, { paddingBottom: Math.max(12, bottomPad) }]}
            animatedProps={footerPointer}>
            <Text style={styles.footerTitle}>Луки</Text>
            <Pressable
              onPress={() => {
                progress.value = withSpring(0, OPEN_SPRING, (finished) => {
                  if (finished) runOnJS(fireOpenChange)(false);
                });
                cancelAnimation(scrollY);
                cancelAnimation(scrollX);
                scrollY.value = withTiming(0, { duration: SCROLL_RESET_MS });
                scrollX.value = withTiming(0, { duration: SCROLL_RESET_MS });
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
});

/** Иконка лука: летит из клетки ленты в просчитанную клетку плитки. */
function FlyItem({
  index,
  progress,
  cellW,
  uri,
  onPress,
}: {
  index: number;
  progress: SharedValue<number>;
  cellW: number;
  uri: string | null;
  onPress: () => void;
}) {
  const col = index % GALLERY_COLUMNS;
  const row = Math.floor(index / GALLERY_COLUMNS);
  const x0 = CHIP_X0 + index * CHIP_PITCH;
  const y0 = CHIP_Y0;
  const x1 = GRID_PAD + col * (cellW + GRID_GAP);
  const y1 = GRID_PAD + row * (cellW + GRID_GAP);
  const s = Math.min(index * 0.008, 0.08);
  const e = Math.min(s + 0.72, 1);
  const flyStyle = useAnimatedStyle(() => {
    const t = interpolate(progress.value, [s, e], [0, 1], Extrapolation.CLAMP);
    const extra = ((cellW - CHIP_IMG) / 2) * t;
    return {
      transform: [
        { translateX: (x1 - x0) * t + extra },
        { translateY: (y1 - y0) * t + extra },
        { scale: 1 + ((cellW - CHIP_IMG) / CHIP_IMG) * t },
      ],
    };
  });

  return (
    <Animated.View style={[styles.cell, { left: x0, top: y0, width: CHIP_IMG, height: CHIP_IMG }, flyStyle]}>
      <Pressable style={styles.tile} onPress={onPress} accessibilityRole="button" accessibilityLabel="Лук">
        {uri ? (
          <Image source={{ uri }} style={styles.tileImg} contentFit="cover" />
        ) : (
          <View style={styles.tileEmpty} />
        )}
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
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  expandBg: {
    position: 'absolute',
    top: 0,
    left: 0,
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
    backgroundColor: 'transparent',
  },
  tileImg: { width: '100%', height: '100%' },
  tileEmpty: { flex: 1, backgroundColor: 'transparent' },
});
