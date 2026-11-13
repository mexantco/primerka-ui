import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useAnimatedReaction,
  useSharedValue,
  withDecay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { APP_BACKGROUND_SOURCE } from '@/components/primerka/app-background';
import { slotLabelRu } from '@/lib/garment';
import type { Product } from '@/lib/types';
import { primerkaColors, primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

/** Доскролл по триггеру (выбор лука / товара). */
const SCROLL_TO_SPRING = { damping: 28, stiffness: 240, mass: 0.85 } as const;
const SCROLL_RESET_MS = 280;
/** Разворот: чуть быстрее прежнего и без отскока — жест не «залипает» на отпускании. */
const OPEN_SPRING = { stiffness: 340, damping: 34, mass: 0.72 } as const;

export const PRODUCTS_GRID_COLUMNS = 3;

// Лента: плитка 88 + зазор 6.
const TILE = primerkaLayout.stripSize;
const TILE_GAP = 6;
const PITCH = TILE + TILE_GAP;
const STRIP_X = 13;
const STRIP_TOP = 7;

export const PRODUCTS_STRIP_H = TILE;
const REST_H = STRIP_TOP + TILE;

// Плитка развёрнутого вида.
const GRID_PAD = 10;
const GRID_GAP = 8;
const SECTION_TITLE_H = 20;
const SECTION_TITLE_GAP = 6;
const SECTION_GAP = 14;
const FOOTER_H = 52;
const INSERT_GAP = 10;
const DEFAULT_EMBED_H = 168;

function isSingleLookToggle(prev: string[], next: string[]) {
  if (Math.abs(prev.length - next.length) !== 1) return false;
  const [shorter, longer] = prev.length < next.length ? [prev, next] : [next, prev];
  return shorter.every((id) => longer.includes(id));
}

const CATEGORY_ORDER = [
  'top',
  'bottom',
  'dress',
  'outerwear',
  'underwear',
  'shoes',
  'head',
  'bag',
  'accessory',
  'other',
];

const MODE_NONE = 0;
const MODE_PROGRESS = 1;
const MODE_SCROLL_X = 2;
const MODE_SCROLL_Y = 3;

type Cell = { x: number; y: number };
type SectionTitle = { slot: string; label: string; count: number; y: number };

type Props = {
  visible: boolean;
  products: Product[];
  lookSelected: string[];
  activeUid: string | null;
  /** Приглушить остальные плитки (только когда открыт блок товара). */
  dimOthers?: boolean;
  slotOf: (uid: string) => string;
  uriFor: (uid: string) => string | null;
  maxH: number;
  topInset: number;
  bottomPad: number;
  onOpenProduct: (uid: string) => void;
  onToggleLook: (uid: string) => void;
  onAddProduct: () => void;
  onOpenChange: (open: boolean) => void;
  /** progress > 0 — разворот начался (для отключения тяжёлых overlay на сцене). */
  onExpandVisualChange?: (expanded: boolean) => void;
  /** Развёрнута ли галерея — в этом режиме внутри показывается карточка/добавление. */
  expanded: boolean;
  /**
   * Карточка товара или форма добавления. `null` afterUid — сразу под кнопкой «+»;
   * uid — под рядом выбранного товара.
   */
  embed?: ReactNode;
  embedAfterUid?: string | null;
};

/**
 * Галерея товаров: свайп ВНИЗ от ленты разворачивает блок вниз, плитки летят
 * в просчитанную заранее сетку с секциями категорий. Учитывает SafeArea (top/bottom),
 * имеет футер для сворачивания.
 */
export function ProductsExpandBlock({
  visible,
  products,
  lookSelected,
  activeUid,
  dimOthers = false,
  slotOf,
  uriFor,
  maxH,
  topInset,
  bottomPad,
  onOpenProduct,
  onToggleLook,
  onAddProduct,
  onOpenChange,
  onExpandVisualChange,
  expanded,
  embed,
  embedAfterUid,
}: Props) {
  const { width: winW } = useWindowDimensions();
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;
  const fireOpenChange = useRef((open: boolean) => {
    openChangeRef.current(open);
  }).current;
  const expandVisualRef = useRef(onExpandVisualChange);
  expandVisualRef.current = onExpandVisualChange;
  const fireExpandVisual = useRef((expanded: boolean) => {
    expandVisualRef.current?.(expanded);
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
  const count = useSharedValue(0);
  const topBarH = useSharedValue(REST_H);
  const footerClip = useSharedValue(footerH);

  // Футер фиксированной высоты: под ним уходит safe-area, поэтому он прилипает
  // к нижней грани экрана, а контент остаётся над home-индикатором.
  const footerPad = Math.max(12, bottomPad);
  const footerH = FOOTER_H + footerPad;
  const [embedH, setEmbedH] = useState(DEFAULT_EMBED_H);

  useAnimatedReaction(
    () => progress.value > 0.02,
    (expanded, prev) => {
      if (prev === null || expanded === prev) return;
      runOnJS(fireExpandVisual)(expanded);
    },
  );

  useEffect(() => {
    if (!visible) fireExpandVisual(false);
  }, [visible, fireExpandVisual]);

  const plan = useMemo(() => {
    const cell = Math.max(
      64,
      Math.floor(
        (winW - GRID_PAD * 2 - GRID_GAP * (PRODUCTS_GRID_COLUMNS - 1)) / PRODUCTS_GRID_COLUMNS,
      ),
    );
    const bySlot = new Map<string, Product[]>();
    for (const p of products) {
      const slot = slotOf(p.uid) || 'other';
      const list = bySlot.get(slot);
      if (list) list.push(p);
      else bySlot.set(slot, [p]);
    }
    const rank = (slot: string) => {
      const i = CATEGORY_ORDER.indexOf(slot);
      return i < 0 ? CATEGORY_ORDER.length : i;
    };
    const ordered = [...bySlot.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));

    const cells = new Map<string, Cell>();
    const titles: SectionTitle[] = [];
    const showEmbed = expanded && !!embed;
    const insertAtPlus = showEmbed && embedAfterUid == null;
    const insertUid = showEmbed && embedAfterUid ? embedAfterUid : null;
    // Форма «+» закреплена в вьюпорте (не в скролле) — резервируем высоту под ней.
    // Карточка товара — внутри скролла под выбранной плиткой.
    const plusReserve = insertAtPlus ? Math.max(TILE, embedH) + INSERT_GAP : TILE;
    const rowExtra = insertUid ? embedH + INSERT_GAP : 0;
    const topBarH = STRIP_TOP + plusReserve;

    let y = topBarH + GRID_PAD;

    let insertRowY: number | null = null;
    for (const [slot, list] of ordered) {
      titles.push({ slot, label: slotLabelRu(slot), count: list.length, y });
      y += SECTION_TITLE_H + SECTION_TITLE_GAP;
      list.forEach((p, i) => {
        const col = i % PRODUCTS_GRID_COLUMNS;
        const row = Math.floor(i / PRODUCTS_GRID_COLUMNS);
        const cy = y + row * (cell + GRID_GAP);
        cells.set(p.uid, {
          x: GRID_PAD + col * (cell + GRID_GAP),
          y: cy,
        });
        if (insertUid === p.uid) insertRowY = cy;
      });
      const rows = Math.ceil(list.length / PRODUCTS_GRID_COLUMNS);
      y += rows * (cell + GRID_GAP) + SECTION_GAP;
    }

    if (insertRowY != null && rowExtra > 0) {
      for (const c of cells.values()) {
        if (c.y > insertRowY) c.y += rowExtra;
      }
      for (const t of titles) {
        if (t.y > insertRowY) t.y += rowExtra;
      }
      y += rowExtra;
    }

    // Только карточка товара в скролле; форма добавления рисуется вне items.
    const embedPos =
      insertUid && insertRowY != null
        ? { x: GRID_PAD, y: insertRowY + cell + GRID_GAP, w: winW - GRID_PAD * 2 }
        : null;

    const contentBottom = Math.max(topBarH, y - SECTION_GAP + GRID_PAD);
    return { cell, cells, titles, contentBottom, topBarH, embedPos, insertAtPlus };
  }, [products, slotOf, winW, footerH, embed, embedAfterUid, embedH, expanded]);

  const stripViewW = winW;

  useEffect(() => {
    travel.value = Math.max(1, maxH - REST_H);
    count.value = products.length;
    maxX.value = Math.max(0, STRIP_X + products.length * PITCH + TILE + 8 - stripViewW);
    topBarH.value = plan.topBarH;
    footerClip.value = footerH;
    // В развороте видно [topBarH, maxH - footerH]; скролл до низа контента.
    maxY.value = Math.max(0, plan.contentBottom - (maxH - footerH));
  }, [
    products.length,
    plan.contentBottom,
    plan.topBarH,
    stripViewW,
    maxH,
    footerH,
    travel,
    maxX,
    maxY,
    count,
    topBarH,
    footerClip,
  ]);

  // Смена лука возвращает список в самое начало. Товары этого лука store уже
  // поставил первыми, поэтому искать их в глубине ленты не нужно — сразу на
  // первых позициях. Срабатывает при смене лука целиком: при тапе по плитке и
  // при одной галочке порядок не трогаем.
  const lookKey = lookSelected.join('+');
  const prevLookKey = useRef(lookKey);
  useEffect(() => {
    const prev = prevLookKey.current;
    prevLookKey.current = lookKey;
    if (prev === lookKey) return;
    const prevIds = prev ? prev.split('+') : [];
    if (isSingleLookToggle(prevIds, lookSelected)) return;
    cancelAnimation(scrollX);
    scrollX.value = withSpring(0, SCROLL_TO_SPRING);
    // И развёрнутая сетка тоже уходит наверх: порядок в ней тот же.
    cancelAnimation(scrollY);
    scrollY.value = withTiming(0, { duration: SCROLL_RESET_MS });
  }, [lookKey, lookSelected, scrollX, scrollY]);

  const handleAddProduct = useCallback(() => {
    onAddProduct();
  }, [onAddProduct]);

  const showAddEmbed = expanded && !!embed && embedAfterUid == null;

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
              // translation уже накоплен до выбора оси — иначе лента прыгает.
              startY.value = scrollY.value + dy;
            } else if (startP.value > 0.02) {
              mode.value = MODE_PROGRESS;
            } else if (Math.abs(dx) > Math.abs(dy)) {
              mode.value = MODE_SCROLL_X;
              startX.value = scrollX.value + dx;
            } else if (dy > 12 && count.value > 0) {
              mode.value = MODE_PROGRESS;
              runOnJS(fireOpenChange)(true);
            } else {
              return;
            }
          }
          if (mode.value === MODE_PROGRESS) {
            const t = startP.value + dy / travel.value;
            progress.value = Math.min(1, Math.max(0, t));
          } else if (mode.value === MODE_SCROLL_X) {
            scrollX.value = Math.min(maxX.value, Math.max(0, startX.value - dx));
          } else {
            scrollY.value = Math.min(maxY.value, Math.max(0, startY.value - dy));
          }
        })
        .onEnd((e) => {
          if (mode.value === MODE_PROGRESS) {
            const v = e.velocityY;
            const open = v < -400 ? false : v > 400 ? true : progress.value > 0.5;
            progress.value = withSpring(open ? 1 : 0, {
              velocity: e.velocityY / Math.max(1, travel.value),
              ...OPEN_SPRING,
            });
            if (!open) {
              scrollY.value = withTiming(0, { duration: SCROLL_RESET_MS });
            }
            runOnJS(fireOpenChange)(open);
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
    [
      progress,
      scrollX,
      scrollY,
      mode,
      startP,
      startX,
      startY,
      travel,
      maxX,
      maxY,
      count,
      fireOpenChange,
    ],
  );

  const blockStyle = useAnimatedStyle(() => ({
    height: interpolate(
      progress.value,
      [0, 1],
      [REST_H, Math.max(maxH, REST_H + 1)],
      Extrapolation.CLAMP,
    ),
  }));

  const wrapStyle = useAnimatedStyle(() => ({
    // Лента прокручивается только в свёрнутом виде (множитель progress - 1),
    // сетка — только в развёрнутом (множитель progress): иначе на progress = 1
    // вертикальный сдвиг обнулялся и сетка «не скроллилась».
    transform: [
      { translateX: scrollX.value * (progress.value - 1) },
      { translateY: -scrollY.value * progress.value },
    ],
  }));

  const viewportStyle = useAnimatedStyle(() => ({
    top: interpolate(progress.value, [0, 1], [0, topBarH.value], Extrapolation.CLAMP),
    bottom: interpolate(progress.value, [0, 1], [0, footerClip.value], Extrapolation.CLAMP),
  }));

  const itemsShiftStyle = useAnimatedStyle(() => ({
    top: interpolate(progress.value, [0, 1], [0, -topBarH.value], Extrapolation.CLAMP),
  }));

  const footerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.55, 0.9], [0, 1], Extrapolation.CLAMP),
  }));

  const plusStyle = useAnimatedStyle(() => ({
    // В свёрнутом виде «+» едет вместе с лентой; в развёрнутом множитель 0 — кнопка на месте.
    transform: [{ translateX: scrollX.value * (progress.value - 1) }],
  }));

  const collapse = useCallback(() => {
    progress.value = withSpring(0, OPEN_SPRING);
    cancelAnimation(scrollY);
    cancelAnimation(scrollX);
    scrollY.value = withTiming(0, { duration: SCROLL_RESET_MS });
    fireOpenChange(false);
  }, [progress, scrollX, scrollY, fireOpenChange]);

  const titleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.45, 0.85], [0, 1], Extrapolation.CLAMP),
  }));

  // Фон появляется только при развороте; в свёрнутом виде галерея прозрачная.
  const bgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.12, 1], [0, 1, 1], Extrapolation.CLAMP),
  }));

  if (!visible) return null;

  return (
    <Animated.View style={[styles.block, { top: topInset }, blockStyle]}>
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
          <Animated.View style={[styles.viewport, viewportStyle]}>
          <Animated.View
            style={[
              styles.items,
              { height: Math.max(maxH, plan.contentBottom) },
              itemsShiftStyle,
              wrapStyle,
            ]}>
            {products.map((p, i) => {
              const target = plan.cells.get(p.uid);
              if (!target) return null;
              return (
                <FlyTile
                  key={p.uid}
                  index={i}
                  progress={progress}
                  cell={plan.cell}
                  target={target}
                  uri={uriFor(p.uid)}
                  lookIndex={lookSelected.indexOf(p.uid)}
                  active={p.uid === activeUid}
                  dimmed={dimOthers && !!activeUid && p.uid !== activeUid}
                  onOpen={() => onOpenProduct(p.uid)}
                  onToggle={() => onToggleLook(p.uid)}
                />
              );
            })}

            {expanded && embed && plan.embedPos ? (
              <View
                style={[
                  styles.embed,
                  {
                    left: plan.embedPos.x,
                    top: plan.embedPos.y,
                    width: plan.embedPos.w,
                  },
                ]}
                onLayout={(e) => {
                  const h = Math.ceil(e.nativeEvent.layout.height);
                  if (h > 0 && Math.abs(h - embedH) > 1) setEmbedH(h);
                }}>
                {embed}
              </View>
            ) : null}

            <Animated.View style={[styles.titles, titleStyle]} pointerEvents="none">
              {plan.titles.map((t) => (
                <View key={t.slot} style={[styles.titleRow, { top: t.y }]}>
                  <Text style={styles.titleText}>{t.label}</Text>
                  <Text style={styles.titleCount}>{t.count}</Text>
                </View>
              ))}
            </Animated.View>
          </Animated.View>
          </Animated.View>

          {/* «+» и форма добавления — вне скролла: всегда на месте кнопки в вьюпорте. */}
          <Animated.View style={[styles.plusWrap, { left: STRIP_X, top: STRIP_TOP }, plusStyle]}>
            {showAddEmbed ? (
              <View
                style={[styles.embed, styles.addEmbedPinned, { width: winW - STRIP_X - GRID_PAD }]}
                onLayout={(e) => {
                  const h = Math.ceil(e.nativeEvent.layout.height);
                  if (h > 0 && Math.abs(h - embedH) > 1) setEmbedH(h);
                }}>
                {embed}
              </View>
            ) : (
              <Pressable
                style={styles.plusTile}
                onPress={handleAddProduct}
                accessibilityRole="button"
                accessibilityLabel="Добавить товар">
                <Text style={styles.plusText}>+</Text>
              </Pressable>
            )}
          </Animated.View>

          <Animated.View
            style={[styles.footerWrap, { height: footerH }, footerStyle]}
            pointerEvents={expanded ? 'box-none' : 'none'}>
            <View style={styles.footerBar} pointerEvents="none" />
            <Pressable
              style={[styles.footerRow, { height: footerH, paddingBottom: footerPad }]}
              onPress={collapse}
              accessibilityRole="button"
              accessibilityLabel="Свернуть галерею товаров">
              <Text style={styles.footerTitle}>Товары · {products.length}</Text>
              <View style={styles.closeBtn}>
                <Ionicons name="chevron-up" size={24} color={primerkaColors.text} />
              </View>
            </Pressable>
          </Animated.View>
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

function FlyTile({
  index,
  progress,
  cell,
  target,
  uri,
  lookIndex,
  active,
  dimmed,
  onOpen,
  onToggle,
}: {
  index: number;
  progress: SharedValue<number>;
  cell: number;
  target: Cell;
  uri: string | null;
  lookIndex: number;
  active: boolean;
  dimmed: boolean;
  onOpen: () => void;
  onToggle: () => void;
}) {
  // Layout-бокс остаётся плиткой ленты (в том числе за правым краем).
  // Полёт — только transform, чтобы разворот не гонял layout каждый кадр.
  const stripX = STRIP_X + (index + 1) * PITCH;
  const s = Math.min(index * 0.008, 0.1);
  const e = Math.min(s + 0.7, 1);

  const flyStyle = useAnimatedStyle(() => {
    const t = interpolate(progress.value, [s, e], [0, 1], Extrapolation.CLAMP);
    const extra = ((cell - TILE) / 2) * t;
    return {
      transform: [
        { translateX: (target.x - stripX) * t + extra },
        { translateY: (target.y - STRIP_TOP) * t + extra },
        { scale: 1 + ((cell - TILE) / TILE) * t },
      ],
    };
  });

  const inLook = lookIndex >= 0;
  const badge = primerkaLayout.badgeSize;

  return (
    <Animated.View
      style={[
        styles.cell,
        { left: stripX, top: STRIP_TOP, width: TILE, height: TILE, opacity: dimmed ? 0.35 : 1 },
        flyStyle,
      ]}>
      <Pressable
        style={[styles.tile, active && styles.tileActive, inLook && !active && styles.tileInLook]}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel="Открыть товар">
        {uri ? (
          <Image source={{ uri }} style={styles.tileImg} contentFit="cover" />
        ) : (
          <Text style={styles.tileEmpty}>?</Text>
        )}
      </Pressable>
      <Pressable
        style={[
          styles.badge,
          {
            top: 5,
            right: 5,
            width: badge,
            height: badge,
            borderRadius: badge / 2,
          },
          inLook && styles.badgeOn,
        ]}
        hitSlop={6}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={inLook ? 'Убрать товар из лука' : 'Добавить товар в лук'}>
        <Text style={[styles.badgeText, inLook && styles.badgeTextOn]}>
          {inLook ? String(lookIndex + 1) : ''}
        </Text>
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
    overflow: 'hidden',
  },
  expandBg: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  fill: { flex: 1 },
  viewport: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  // Без overflow:hidden — иначе плитки с left > ширины экрана клипаются
  // в локальных координатах и при translateX «не появляются» при скролле.
  items: { position: 'absolute', left: 0, right: 0 },
  plusWrap: { position: 'absolute', zIndex: 20 },
  embed: {
    position: 'absolute',
    zIndex: 12,
    backgroundColor: 'transparent',
    borderRadius: primerkaLayout.radius,
    overflow: 'hidden',
  },
  addEmbedPinned: {
    position: 'relative',
    left: 0,
    top: 0,
    zIndex: 20,
  },
  plusTile: {
    width: TILE,
    height: TILE,
    borderRadius: primerkaLayout.radius,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  plusText: { fontSize: 32, color: '#52525b', fontWeight: '300' },
  cell: { position: 'absolute' },
  tile: {
    width: '100%',
    height: '100%',
    borderRadius: primerkaLayout.radius,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  tileActive: { opacity: 1 },
  tileInLook: { opacity: 0.95 },
  tileImg: { width: '100%', height: '100%' },
  tileEmpty: { fontSize: 20, color: '#52525b' },
  badge: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: primerkaColors.lookGreen,
    backgroundColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeOn: { backgroundColor: primerkaColors.lookGreen, borderColor: '#fff' },
  badgeText: { fontSize: 11, color: 'transparent', fontWeight: '700' },
  badgeTextOn: { color: '#fff' },
  titles: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  titleRow: {
    position: 'absolute',
    left: GRID_PAD + 2,
    right: GRID_PAD,
    height: SECTION_TITLE_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleText: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: primerkaColors.textSecondary,
  },
  titleCount: {
    fontFamily: primerkaFontFamily,
    fontSize: 11,
    color: primerkaColors.placeholder,
  },
  footerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  // Матовая полоса футера. Liquid glass здесь не применяем осознанно: библиотека
// снимает самый большой ImageView экрана и сэмплирует его по смещению вью, а футер
// лежит вне той картинки — смещение зажимается в крайние пиксели и полоса выходит
// плоской. Эффект даём кнопкам поверх кадра (см. glass-button.tsx).
  footerBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'transparent',
  },
  footerRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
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
});