import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { FlashList } from '@shopify/flash-list';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type ScrollView } from 'react-native';
import { Gesture, GestureDetector, ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';

import { APP_BACKGROUND_SOURCE } from '@/components/primerka/app-background';
import { slotLabelRu } from '@/lib/garment';
import type { Product } from '@/lib/types';
import { primerkaColors, primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

const OPEN_SPRING = { stiffness: 340, damping: 34, mass: 0.72 } as const;

export const PRODUCTS_GRID_COLUMNS = 3;

const TILE = primerkaLayout.stripSize;
const TILE_GAP = 6;
const STRIP_X = 13;
const STRIP_TOP = 7;

export const PRODUCTS_STRIP_H = TILE;
const REST_H = STRIP_TOP + TILE;

const GRID_PAD = 10;
const GRID_GAP = 8;
const SECTION_TITLE_H = 26;
const FOOTER_H = 52;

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

type GridHeader = { type: 'header'; key: string; label: string; count: number };
type GridCells = { type: 'cells'; key: string; products: Product[] };
type GridEmbed = { type: 'embed'; key: string };
type GridItem = GridHeader | GridCells | GridEmbed;

type Props = {
  products: Product[];
  lookSelected: string[];
  activeUid: string | null;
  dimOthers?: boolean;
  /** Все плитки приглушены (режим добавления товара). */
  dimAll?: boolean;
  slotOf: (uid: string) => string;
  uriFor: (uid: string) => string | null;
  maxH: number;
  topInset: number;
  bottomPad: number;
  onOpenProduct: (uid: string) => void;
  onToggleLook: (uid: string) => void;
  onAddProduct: () => void;
  /** Пружина доехала до конца — можно монтировать сетку. */
  onOpenChange: (open: boolean) => void;
  progress: SharedValue<number>;
  conceal: SharedValue<number>;
  expanded: boolean;
  /** Открыт блок добавления товара: тогда пустая галерея объясняет, как добавить. */
  addMode?: boolean;
  embed?: ReactNode;
  embedAfterUid?: string | null;
};

// Пустая галерея говорит разное: обычно это приглашение добавить товар, а в режиме
// добавления — подсказка, что товар приедет сам из приложения маркетплейса.
const EMPTY_TEXT = 'Тут будут ваши товары. Добавьте первый товар.';
const EMPTY_TEXT_ADDING =
  'Вы можете поделиться товаром из приложений WB, OZON, LAMODA с этим приложением. Товар добавится сам.';

/**
 * Свёрнуто — горизонтальный FlashList с выбранной картинкой.
 * Свайп вниз растит пустую шторку. На середине её полной высоты она
 * сама доезжает до конца, и только тогда монтируется сетка по категориям.
 */
export const ProductsExpandBlock = memo(function ProductsExpandBlock({
  products,
  lookSelected,
  activeUid,
  dimOthers = false,
  dimAll = false,
  slotOf,
  uriFor,
  maxH,
  topInset,
  bottomPad,
  onOpenProduct,
  onToggleLook,
  onAddProduct: _onAddProduct,
  onOpenChange,
  progress,
  conceal,
  expanded,
  addMode = false,
  embed,
  embedAfterUid,
}: Props) {
  const { width: winW } = useWindowDimensions();
  const stripRef = useRef<ScrollView>(null);
  const openChangeRef = useRef(onOpenChange);
  openChangeRef.current = onOpenChange;
  const fireOpenChange = useRef((open: boolean) => {
    openChangeRef.current(open);
  }).current;

  const travel = useSharedValue(1);
  const threshold = useSharedValue(0.5);
  const snapping = useSharedValue(0);
  const openSV = useSharedValue(expanded ? 1 : 0);
  const startP = useSharedValue(0);

  const footerPad = Math.max(12, bottomPad);
  const footerH = FOOTER_H + footerPad;

  useEffect(() => {
    openSV.value = expanded ? 1 : 0;
  }, [expanded, openSV]);

  useEffect(() => {
    const span = Math.max(1, maxH - REST_H);
    travel.value = span;
    threshold.value = Math.min(0.92, Math.max(0.2, (maxH * 0.5 - REST_H) / span));
  }, [maxH, travel, threshold]);

  /** В свёрнутой полосе товары выбранного лука — в начале, в порядке lookSelected. */
  const stripProducts = useMemo(() => {
    if (lookSelected.length === 0) return products;
    const selected = new Set(lookSelected);
    const front: Product[] = [];
    for (const uid of lookSelected) {
      const product = products.find((p) => p.uid === uid);
      if (product) front.push(product);
    }
    const rest = products.filter((p) => !selected.has(p.uid));
    return [...front, ...rest];
  }, [lookSelected, products]);

  const lookKey = lookSelected.join('+');
  const prevLookKey = useRef(lookKey);
  useLayoutEffect(() => {
    const prev = prevLookKey.current;
    prevLookKey.current = lookKey;
    if (prev === lookKey || expanded) return;
    stripRef.current?.scrollTo({ x: 0, y: 0, animated: true });
  }, [expanded, lookKey]);

  const cell = useMemo(() => {
    return Math.max(
      64,
      Math.floor((winW - GRID_PAD * 2 - GRID_GAP * (PRODUCTS_GRID_COLUMNS - 1)) / PRODUCTS_GRID_COLUMNS),
    );
  }, [winW]);

  const gridData = useMemo(() => {
    const bySlot = new Map<string, Product[]>();
    for (const product of products) {
      const slot = slotOf(product.uid) || 'other';
      const list = bySlot.get(slot);
      if (list) list.push(product);
      else bySlot.set(slot, [product]);
    }
    const rank = (slot: string) => {
      const i = CATEGORY_ORDER.indexOf(slot);
      return i < 0 ? CATEGORY_ORDER.length : i;
    };
    const ordered = [...bySlot.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
    const rows: GridItem[] = [];
    for (const [slot, list] of ordered) {
      rows.push({
        type: 'header',
        key: `h-${slot}`,
        label: slotLabelRu(slot),
        count: list.length,
      });
      for (let i = 0; i < list.length; i += PRODUCTS_GRID_COLUMNS) {
        const chunk = list.slice(i, i + PRODUCTS_GRID_COLUMNS);
        rows.push({ type: 'cells', key: `c-${slot}-${i}`, products: chunk });
        if (embed && embedAfterUid && chunk.some((product) => product.uid === embedAfterUid)) {
          rows.push({ type: 'embed', key: `e-${embedAfterUid}` });
        }
      }
    }
    return rows;
  }, [embed, embedAfterUid, products, slotOf]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-9999, 12])
        .failOffsetX([-16, 16])
        .onStart(() => {
          if (openSV.value === 1) return;
          cancelAnimation(progress);
          snapping.value = 0;
          startP.value = progress.value;
        })
        .onUpdate((e) => {
          if (openSV.value === 1 || snapping.value === 1) return;
          const t = startP.value + e.translationY / travel.value;
          if (t >= threshold.value) {
            snapping.value = 1;
            progress.value = withSpring(1, OPEN_SPRING, (finished) => {
              snapping.value = 0;
              if (finished) {
                openSV.value = 1;
                runOnJS(fireOpenChange)(true);
              }
            });
            return;
          }
          progress.value = Math.max(0, t);
        })
        .onEnd(() => {
          if (openSV.value === 1 || snapping.value === 1) return;
          progress.value = withSpring(0, OPEN_SPRING);
        }),
    [fireOpenChange, openSV, progress, snapping, startP, threshold, travel],
  );

  const collapse = useCallback(() => {
    openSV.value = 0;
    cancelAnimation(progress);
    progress.value = withSpring(0, OPEN_SPRING);
    fireOpenChange(false);
  }, [fireOpenChange, openSV, progress]);

  const blockStyle = useAnimatedStyle(() => {
    const hidden = conceal.value > 0.12;
    return {
      height: interpolate(progress.value, [0, 1], [REST_H, Math.max(maxH, REST_H + 1)], Extrapolation.CLAMP),
      opacity: hidden ? 0 : 1,
      display: hidden ? 'none' : 'flex',
    };
  });

  const bgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.12, 1], [0, 1, 1], Extrapolation.CLAMP),
  }));

  const renderGridItem = useCallback(
    ({ item }: { item: GridItem }) => {
      if (item.type === 'header') {
        return (
          <View style={styles.titleRow}>
            <Text style={styles.titleText}>{item.label}</Text>
            <Text style={styles.titleCount}>{item.count}</Text>
          </View>
        );
      }
      if (item.type === 'embed') {
        return <View style={styles.embedInList}>{embed}</View>;
      }
      return (
        <View style={[styles.cellsRow, { gap: GRID_GAP }]}>
          {item.products.map((product) => (
            <ProductTile
              key={product.uid}
              size={cell}
              uri={uriFor(product.uid)}
              lookIndex={lookSelected.indexOf(product.uid)}
              active={product.uid === activeUid}
              dimmed={dimAll || (!!dimOthers && !!activeUid && product.uid !== activeUid)}
              onOpen={() => onOpenProduct(product.uid)}
              onToggle={() => onToggleLook(product.uid)}
            />
          ))}
        </View>
      );
    },
    [activeUid, cell, dimAll, dimOthers, embed, lookSelected, onOpenProduct, onToggleLook, uriFor],
  );

  const showAddEmbed = expanded && !!embed && embedAfterUid == null;

  return (
    <Animated.View style={[styles.block, { top: topInset }, blockStyle]}>
      <Animated.View pointerEvents="none" style={[styles.expandBg, { width: winW, height: maxH }, bgStyle]}>
        <Image source={APP_BACKGROUND_SOURCE} style={{ width: winW, height: maxH }} contentFit="fill" />
      </Animated.View>

      {expanded ? (
        <View style={[styles.fill, { paddingBottom: footerH }]}>
          {showAddEmbed ? <View style={styles.addEmbedPinned}>{embed}</View> : null}
          <FlashList
            data={gridData}
            renderItem={renderGridItem}
            keyExtractor={(item) => item.key}
            getItemType={(item) => item.type}
            style={styles.fill}
            contentContainerStyle={styles.gridContent}
            ListEmptyComponent={
              <View style={styles.gridEmpty}>
                <Text style={styles.emptyText}>
                  {addMode ? EMPTY_TEXT_ADDING : EMPTY_TEXT}
                </Text>
              </View>
            }
          />
          <View style={[styles.footerWrap, { height: footerH }]}>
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
          </View>
        </View>
      ) : (
        <GestureDetector gesture={pan}>
          <View style={[styles.fill, styles.stripRow]}>
            {products.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>
                  {addMode ? EMPTY_TEXT_ADDING : EMPTY_TEXT}
                </Text>
              </View>
            ) : (
            <GestureScrollView
              ref={stripRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.stripFlash}
              contentContainerStyle={styles.stripContent}>
              {stripProducts.map((item, index) => (
                <View key={item.uid} style={index > 0 ? styles.stripGapBefore : null}>
                  <ProductTile
                    size={TILE}
                    uri={uriFor(item.uid)}
                    lookIndex={lookSelected.indexOf(item.uid)}
                    active={item.uid === activeUid}
                    dimmed={dimAll || (!!dimOthers && !!activeUid && item.uid !== activeUid)}
                    onOpen={() => onOpenProduct(item.uid)}
                    onToggle={() => onToggleLook(item.uid)}
                  />
                </View>
              ))}
            </GestureScrollView>
            )}
          </View>
        </GestureDetector>
      )}
    </Animated.View>
  );
});

const ProductTile = memo(function ProductTile({
  size,
  uri,
  lookIndex,
  active,
  dimmed,
  onOpen,
  onToggle,
}: {
  size: number;
  uri: string | null;
  lookIndex: number;
  active: boolean;
  dimmed: boolean;
  onOpen: () => void;
  onToggle: () => void;
}) {
  const inLook = lookIndex >= 0;
  const badge = primerkaLayout.badgeSize;
  return (
    <View style={{ width: size, height: size, opacity: dimmed ? 0.35 : 1 }}>
      <Pressable
        style={[styles.tile, active && styles.tileActive, inLook && !active && styles.tileInLook]}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel="Открыть товар">
        {uri ? (
          <Image source={{ uri }} style={styles.tileImg} recyclingKey={uri} contentFit="cover" />
        ) : (
          <Text style={styles.tileEmpty}>?</Text>
        )}
      </Pressable>
      <Pressable
        style={[
          styles.badge,
          { top: 5, right: 5, width: badge, height: badge, borderRadius: badge / 2 },
          inLook && styles.badgeOn,
        ]}
        hitSlop={6}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={inLook ? 'Убрать товар из лука' : 'Добавить товар в лук'}>
        <Text style={[styles.badgeText, inLook && styles.badgeTextOn]}>{inLook ? String(lookIndex + 1) : ''}</Text>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  emptyText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    color: 'rgba(17,17,17,0.72)',
    fontFamily: primerkaFontFamily,
  },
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
  stripRow: {
    height: REST_H,
    paddingTop: STRIP_TOP,
  },
  stripContent: {
    paddingLeft: STRIP_X,
    paddingRight: STRIP_X,
    alignItems: 'center',
  },
  stripGapBefore: { marginLeft: TILE_GAP },
  stripFlash: {
    flexGrow: 0,
    height: TILE,
  },
  tile: {
    width: '100%',
    height: '100%',
    borderRadius: primerkaLayout.radius,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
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
  gridContent: {
    paddingBottom: 12,
  },
  // Пустая сетка: текст держим у верха, под закреплённым блоком добавления.
  gridEmpty: {
    paddingTop: 20,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  titleRow: {
    height: SECTION_TITLE_H,
    marginTop: 8,
    paddingHorizontal: GRID_PAD,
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
  cellsRow: {
    flexDirection: 'row',
    paddingHorizontal: GRID_PAD,
    marginBottom: GRID_GAP,
  },
  embedInList: {
    marginHorizontal: GRID_PAD,
    marginBottom: GRID_GAP,
    borderRadius: primerkaLayout.radius,
    overflow: 'hidden',
  },
  addEmbedPinned: {
    marginHorizontal: GRID_PAD,
    marginTop: STRIP_TOP,
    borderRadius: primerkaLayout.radius,
    overflow: 'hidden',
  },
  footerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  footerRow: {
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
