import { Image } from 'expo-image';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

const slideEase = Easing.bezier(0.22, 0.82, 0.2, 1);
const SLIDE_MS = 280;

function buildLoopedStrip(keys: string[]): string[] {
  if (keys.length < 2) return keys;
  return [keys[keys.length - 1], ...keys, keys[0]];
}

function stripIndexForFocus(keys: string[], focusKey: string): number {
  const i = keys.indexOf(focusKey);
  if (i < 0) return keys.length >= 2 ? 1 : 0;
  return keys.length >= 2 ? i + 1 : i;
}

export function useLookStripPager({
  keys,
  focusKey,
  width,
  onCommitKey,
}: {
  keys: string[];
  focusKey: string;
  width: number;
  onCommitKey: (key: string) => void;
}) {
  const x = useSharedValue(0);
  const index = useSharedValue(0);
  const widthSV = useSharedValue(width);
  const countSV = useSharedValue(keys.length);
  const loopedSV = useSharedValue(keys.length >= 2 ? 1 : 0);
  const busy = useSharedValue(false);

  const keysRef = useRef(keys);
  keysRef.current = keys;
  const onCommitKeyRef = useRef(onCommitKey);
  onCommitKeyRef.current = onCommitKey;
  const skipFocusSync = useRef(false);
  const focusSyncReady = useRef(false);
  const widthRef = useRef(0);

  const stripKeys = useMemo(() => buildLoopedStrip(keys), [keys]);
  const looped = keys.length >= 2;

  const commitIndex = useCallback((si: number) => {
    skipFocusSync.current = true;
    const key = keysRef.current[si - 1];
    if (key) onCommitKeyRef.current(key);
  }, []);

  useLayoutEffect(() => {
    widthSV.value = width;
    countSV.value = keys.length;
    loopedSV.value = keys.length >= 2 ? 1 : 0;
    if (width <= 0 || !keys.length || busy.value) return;
    const si = stripIndexForFocus(keys, focusKey);
    if (skipFocusSync.current) {
      skipFocusSync.current = false;
      index.value = si;
      x.value = -si * width;
      widthRef.current = width;
      focusSyncReady.current = true;
      return;
    }
    const widthChanged = widthRef.current !== width;
    widthRef.current = width;
    if (!focusSyncReady.current || widthChanged) {
      index.value = si;
      x.value = -si * width;
      focusSyncReady.current = true;
      return;
    }
    if (index.value === si) return;
    index.value = si;
    busy.value = true;
    x.value = withTiming(-si * width, { duration: SLIDE_MS, easing: slideEase }, () => {
      busy.value = false;
    });
  }, [busy, countSV, focusKey, index, keys, loopedSV, width, widthSV, x]);

  const onPan = useCallback((dx: number) => {
    'worklet';
    if (busy.value || loopedSV.value === 0 || widthSV.value <= 0) return;
    x.value = -index.value * widthSV.value + dx;
  }, [busy, index, loopedSV, widthSV, x]);

  const onPanEnd = useCallback((dx: number, dy: number) => {
    'worklet';
    if (busy.value || loopedSV.value === 0 || widthSV.value <= 0) return;
    const w = widthSV.value;
    const n = countSV.value;
    let delta = 0;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > Math.max(72, w * 0.18)) {
      delta = dx < 0 ? 1 : -1;
    }
    let next = index.value + delta;
    busy.value = true;
    x.value = withTiming(-next * w, { duration: SLIDE_MS, easing: slideEase }, (finished) => {
      if (!finished) {
        busy.value = false;
        return;
      }
      if (next === 0) {
        next = n;
        x.value = -next * w;
      } else if (next === n + 1) {
        next = 1;
        x.value = -next * w;
      }
      index.value = next;
      busy.value = false;
      if (delta !== 0) runOnJS(commitIndex)(next);
    });
  }, [busy, commitIndex, countSV, index, loopedSV, widthSV, x]);

  const focusIndex = stripIndexForFocus(keys, focusKey);
  return { drag: x, stripKeys, looped, onPan, onPanEnd, focusIndex };
}

/** Три кадра: предыдущий лук · оригинал · следующий лук (без пересборки ленты). */
export function useOrigNeighborPager({
  keys,
  width,
  active,
  onCommitKey,
}: {
  keys: string[];
  width: number;
  /** Пейджер виден (фокус сцены на '__original__') — центрируем оригинал при активации. */
  active: boolean;
  onCommitKey: (key: string) => void;
}) {
  const x = useSharedValue(0);
  const index = useSharedValue(1);
  const widthSV = useSharedValue(width);
  const loopedSV = useSharedValue(keys.length >= 2 ? 1 : 0);
  const busy = useSharedValue(false);

  const keysRef = useRef(keys);
  keysRef.current = keys;
  const onCommitKeyRef = useRef(onCommitKey);
  onCommitKeyRef.current = onCommitKey;
  const syncReady = useRef(false);
  const widthRef = useRef(0);

  const stripKeys = useMemo(() => {
    if (keys.length < 2) return ['__original__'];
    const n = keys.length;
    return [keys[n - 1], '__original__', keys[0]];
  }, [keys]);
  const looped = keys.length >= 2;

  const commitOrig = useCallback((si: number) => {
    const list = keysRef.current;
    if (si === 0 && list.length) onCommitKeyRef.current(list[list.length - 1]);
    if (si === 2 && list.length) onCommitKeyRef.current(list[0]);
  }, []);

  useLayoutEffect(() => {
    widthSV.value = width;
    loopedSV.value = keys.length >= 2 ? 1 : 0;
    if (!active || busy.value || width <= 0) return;
    const si = looped ? 1 : 0;
    const widthChanged = widthRef.current !== width;
    widthRef.current = width;
    if (!syncReady.current || widthChanged) {
      index.value = si;
      x.value = -si * width;
      syncReady.current = true;
      return;
    }
    if (index.value === si) return;
    index.value = si;
    busy.value = true;
    x.value = withTiming(-si * width, { duration: SLIDE_MS, easing: slideEase }, () => {
      busy.value = false;
    });
  }, [active, busy, index, keys.length, looped, loopedSV, width, widthSV, x]);

  const onPan = useCallback((dx: number) => {
    'worklet';
    if (busy.value || loopedSV.value === 0 || widthSV.value <= 0) return;
    x.value = -index.value * widthSV.value + dx;
  }, [busy, index, loopedSV, widthSV, x]);

  const onPanEnd = useCallback((dx: number, dy: number) => {
    'worklet';
    if (busy.value || loopedSV.value === 0 || widthSV.value <= 0) return;
    const w = widthSV.value;
    let delta = 0;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > Math.max(72, w * 0.18)) {
      delta = dx < 0 ? 1 : -1;
    }
    const next = index.value + delta;
    if (next < 0 || next > 2) delta = 0;
    const dest = index.value + delta;
    busy.value = true;
    x.value = withTiming(-dest * w, { duration: SLIDE_MS, easing: slideEase }, (finished) => {
      if (!finished) {
        busy.value = false;
        return;
      }
      index.value = dest;
      busy.value = false;
      if (delta !== 0) runOnJS(commitOrig)(dest);
    });
  }, [busy, commitOrig, index, loopedSV, widthSV, x]);

  return { drag: x, stripKeys, looped, onPan, onPanEnd, focusIndex: looped ? 1 : 0 };
}

/** Индексы ленты, которые видны при свайпе на один кадр, плюс петлевые копии. */
function mountedStripIndices(count: number, focusIndex: number): number[] {
  if (count <= 4) return Array.from({ length: count }, (_, i) => i);
  const set = new Set<number>();
  for (let delta = -1; delta <= 1; delta += 1) {
    const i = focusIndex + delta;
    if (i >= 0 && i < count) set.add(i);
  }
  // Петля: 0 — копия последнего реального кадра, последний — копия первого.
  if (set.has(0)) set.add(count - 2);
  if (set.has(count - 1)) set.add(1);
  return [...set];
}

export const LookStripRow = memo(function LookStripRow({
  stripKeys,
  focusIndex,
  width,
  height,
  drag,
  uriForKey,
  style,
}: {
  stripKeys: string[];
  focusIndex: number;
  width: number;
  height: number;
  drag: SharedValue<number>;
  uriForKey: (key: string) => string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: drag.value }],
  }));
  const mounted = useMemo(
    () => mountedStripIndices(stripKeys.length, focusIndex),
    [stripKeys.length, focusIndex],
  );

  useEffect(() => {
    for (const i of mounted) {
      const key = stripKeys[i];
      if (!key || key === '__original__') continue;
      const uri = uriForKey(key);
      if (uri && /^https?:\/\//i.test(uri)) void Image.prefetch(uri);
    }
  }, [mounted, stripKeys, uriForKey]);

  return (
    <Animated.View
      style={[
        {
          width: Math.max(stripKeys.length, 1) * width,
          height,
        },
        rowStyle,
        style,
      ]}>
      {mounted.map((i) => {
        const key = stripKeys[i];
        const uri = key ? uriForKey(key) : null;
        if (!uri) {
          return <Animated.View key={`${key}#${i}`} style={{ position: 'absolute', left: i * width, width, height }} />;
        }
        return (
          <Animated.View
            key={`${key}#${i}`}
            style={{ position: 'absolute', left: i * width, width, height }}>
            <Image
              recyclingKey={`${key}#${i}`}
              source={{ uri }}
              style={{ width: '100%', height: '100%' }}
              contentFit="contain"
            />
            {/* Выбранный лук обводим тонкой акцентной рамкой: по ней видно,
                какой кадр сейчас на сцене. */}
            {i === focusIndex ? (
              <Animated.View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  right: 0,
                  bottom: 0,
                  borderWidth: 1,
                  borderColor: '#c4b5fd',
                  borderRadius: 6,
                  pointerEvents: 'none',
                }}
              />
            ) : null}
          </Animated.View>
        );
      })}
    </Animated.View>
  );
});
