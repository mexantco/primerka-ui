import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { FrostedSurface } from '@/components/primerka/frosted-surface';
import { primerkaFontFamily } from '@/theme/primerka';

type Props = {
  visible: boolean;
};

/** Полноэкранное стекло на время примерки. Сосед BlurTargetLayer, как шит профиля. */
export function FullscreenLoader({
  visible,
  label = 'идет примерка',
  hint,
}: Props & { label?: string; hint?: string }) {
  const opacity = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      opacity.value = 0;
      opacity.value = withTiming(1, { duration: 500 });
      return;
    }
    opacity.value = withTiming(0, { duration: 180 }, (done) => {
      if (done) runOnJS(setMounted)(false);
    });
  }, [opacity, visible]);

  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (!mounted) return null;

  return (
    <Animated.View style={[styles.root, fade]} pointerEvents="auto">
      <FrostedSurface intensity={42} style={styles.fill}>
        <View style={styles.center}>
          <Text style={styles.label}>{label}</Text>
          {hint ? <Text style={styles.hint}>{hint}</Text> : null}
        </View>
      </FrostedSurface>
    </Animated.View>
  );
}

const font = { fontFamily: primerkaFontFamily };

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 80,
    elevation: 80,
  },
  fill: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  label: {
    fontFamily: primerkaFontFamily,
    fontSize: 18,
    fontWeight: '600',
    color: '#fafafa',
    textAlign: 'center',
  },
  hint: {
    marginTop: 10,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(250,250,250,0.66)',
    textAlign: 'center',
    ...font,
  },
});
