import { Image } from 'expo-image';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

const slideEase = Easing.bezier(0.22, 0.82, 0.2, 1);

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
  const drag = useRef(new Animated.Value(0)).current;
  const busy = useRef(false);
  const skipFocusSync = useRef(false);
  const stripIndexRef = useRef(0);
  const keysRef = useRef(keys);
  keysRef.current = keys;

  const stripKeys = useMemo(() => buildLoopedStrip(keys), [keys]);
  const looped = keys.length >= 2;

  const snapTo = useCallback(
    (stripIndex: number, animated: boolean) => {
      stripIndexRef.current = stripIndex;
      const to = -stripIndex * width;
      if (!animated) {
        drag.setValue(to);
        return;
      }
      busy.current = true;
      Animated.timing(drag, {
        toValue: to,
        duration: 420,
        easing: slideEase,
        useNativeDriver: true,
      }).start(() => {
        busy.current = false;
      });
    },
    [drag, width],
  );

  const focusSyncReady = useRef(false);
  useLayoutEffect(() => {
    if (busy.current || width <= 0 || !keys.length) return;
    if (skipFocusSync.current) {
      skipFocusSync.current = false;
      return;
    }
    const si = stripIndexForFocus(keys, focusKey);
    if (si === stripIndexRef.current && focusSyncReady.current) return;
    if (!focusSyncReady.current) {
      stripIndexRef.current = si;
      drag.setValue(-si * width);
      focusSyncReady.current = true;
      return;
    }
    // Выбор лука из ленты / галереи — доскролл сцены анимированно.
    snapTo(si, true);
  }, [drag, focusKey, keys, snapTo, width]);

  const onPan = useCallback(
    (dx: number) => {
      if (busy.current || !looped || width <= 0) return;
      drag.setValue(-stripIndexRef.current * width + dx);
    },
    [drag, looped, width],
  );

  const settle = useCallback(
    (delta: number) => {
      if (busy.current || !looped || width <= 0) return;
      const list = keysRef.current;
      if (list.length < 2) return;

      if (delta === 0) {
        snapTo(stripIndexRef.current, true);
        return;
      }

      busy.current = true;
      let nextStrip = stripIndexRef.current + delta;
      const to = -nextStrip * width;
      Animated.timing(drag, {
        toValue: to,
        duration: 420,
        easing: slideEase,
        useNativeDriver: true,
      }).start(() => {
        if (nextStrip === 0) {
          nextStrip = list.length;
          drag.setValue(-nextStrip * width);
        } else if (nextStrip === list.length + 1) {
          nextStrip = 1;
          drag.setValue(-nextStrip * width);
        }
        stripIndexRef.current = nextStrip;
        busy.current = false;
        const realIndex = nextStrip - 1;
        const key = list[realIndex];
        if (delta !== 0 && key) {
          skipFocusSync.current = true;
          onCommitKey(key);
        }
      });
    },
    [drag, looped, onCommitKey, snapTo, width],
  );

  const onPanEnd = useCallback(
    (dx: number, dy: number) => {
      if (busy.current || !looped) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        settle(0);
        return;
      }
      const passed = Math.abs(dx) > Math.max(72, width * 0.18);
      settle(passed ? (dx < 0 ? 1 : -1) : 0);
    },
    [looped, settle, width],
  );

  return { drag, stripKeys, looped, onPan, onPanEnd, busy };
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
  const drag = useRef(new Animated.Value(0)).current;
  const busy = useRef(false);
  const stripIndexRef = useRef(1);
  const keysRef = useRef(keys);
  keysRef.current = keys;

  const stripKeys = useMemo(() => {
    if (keys.length < 2) return ['__original__'];
    const n = keys.length;
    return [keys[n - 1], '__original__', keys[0]];
  }, [keys]);
  const looped = keys.length >= 2;

  const origSyncReady = useRef(false);
  useLayoutEffect(() => {
    if (!active || busy.current || width <= 0) return;
    const si = looped ? 1 : 0;
    if (!origSyncReady.current) {
      stripIndexRef.current = si;
      drag.setValue(-si * width);
      origSyncReady.current = true;
      return;
    }
    if (si === stripIndexRef.current) return;
    stripIndexRef.current = si;
    busy.current = true;
    Animated.timing(drag, {
      toValue: -si * width,
      duration: 420,
      easing: slideEase,
      useNativeDriver: true,
    }).start(() => {
      busy.current = false;
    });
  }, [active, drag, looped, width]);

  const onPan = useCallback(
    (dx: number) => {
      if (busy.current || !looped || width <= 0) return;
      drag.setValue(-stripIndexRef.current * width + dx);
    },
    [drag, looped, width],
  );

  const settle = useCallback(
    (delta: number) => {
      if (busy.current || !looped || width <= 0) return;
      const list = keysRef.current;
      if (delta === 0) {
        busy.current = true;
        Animated.timing(drag, {
          toValue: -stripIndexRef.current * width,
          duration: 420,
          easing: slideEase,
          useNativeDriver: true,
        }).start(() => {
          busy.current = false;
        });
        return;
      }
      const nextStrip = stripIndexRef.current + delta;
      if (nextStrip < 0 || nextStrip > 2) {
        settle(0);
        return;
      }
      busy.current = true;
      Animated.timing(drag, {
        toValue: -nextStrip * width,
        duration: 420,
        easing: slideEase,
        useNativeDriver: true,
      }).start(() => {
        stripIndexRef.current = nextStrip;
        busy.current = false;
        if (nextStrip === 0) onCommitKey(list[list.length - 1]);
        if (nextStrip === 2) onCommitKey(list[0]);
      });
    },
    [drag, looped, onCommitKey, width],
  );

  const onPanEnd = useCallback(
    (dx: number, dy: number) => {
      if (busy.current || !looped) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        settle(0);
        return;
      }
      const passed = Math.abs(dx) > Math.max(72, width * 0.18);
      settle(passed ? (dx < 0 ? 1 : -1) : 0);
    },
    [looped, settle, width],
  );

  return { drag, stripKeys, looped, onPan, onPanEnd };
}

export function LookStripRow({
  stripKeys,
  width,
  height,
  drag,
  uriForKey,
  style,
}: {
  stripKeys: string[];
  width: number;
  height: number;
  drag: Animated.Value;
  uriForKey: (key: string) => string | null;
  style?: StyleProp<ViewStyle>;
}) {
  useEffect(() => {
    for (const key of stripKeys) {
      if (key === '__original__') continue;
      const uri = uriForKey(key);
      if (uri) void Image.prefetch(uri);
    }
  }, [stripKeys, uriForKey]);

  return (
    <Animated.View
      style={[
        {
          flexDirection: 'row',
          width: Math.max(stripKeys.length, 1) * width,
          height,
          transform: [{ translateX: drag }],
        },
        style,
      ]}>
      {stripKeys.map((key, i) => {
        const uri = uriForKey(key);
        if (!uri) {
          return <Animated.View key={`${key}#${i}`} style={{ width, height }} />;
        }
        return (
          <Image
            key={`${key}#${i}`}
            recyclingKey={key}
            source={{ uri }}
            style={{ width, height }}
            contentFit="contain"
          />
        );
      })}
    </Animated.View>
  );
}
