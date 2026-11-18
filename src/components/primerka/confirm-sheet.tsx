import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FrostedSurface } from '@/components/primerka/frosted-surface';
import { primerkaFontFamily } from '@/theme/primerka';

/** Как у шита профиля: уезжает ниже края экрана, а не только на высоту контента. */
const SHEET_OFFSCREEN = 360;
const SHEET_EXTRA_DROP = 150;

export type ConfirmButton = {
  label: string;
  onPress?: () => void;
  tone?: 'primary' | 'secondary' | 'danger';
};

export type ConfirmOptions = {
  title: string;
  message?: string;
  buttons: ConfirmButton[];
};

const ConfirmContext = createContext<(options: ConfirmOptions) => void>(() => {});

type ConfirmSheetState = {
  options: ConfirmOptions | null;
  close: () => void;
};

const ConfirmSheetStateContext = createContext<ConfirmSheetState | null>(null);

export function useConfirm(): (options: ConfirmOptions) => void {
  return useContext(ConfirmContext);
}

/** Системный Alert не используем: вопрос и ошибка поднимаются нижним стеклом. */
export function ConfirmHost({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const ask = useCallback((next: ConfirmOptions) => setOptions(next), []);
  const close = useCallback(() => setOptions(null), []);
  return (
    <ConfirmContext.Provider value={ask}>
      <ConfirmSheetStateContext.Provider value={{ options, close }}>
        {children}
      </ConfirmSheetStateContext.Provider>
    </ConfirmContext.Provider>
  );
}

/**
 * Монтировать в разметке экрана (рядом с ProfileSheet), не в Modal:
 * на Android blur берёт кадр из BlurTargetLayer под шитом.
 */
export function ConfirmSheetMount() {
  const state = useContext(ConfirmSheetStateContext);
  if (!state) return null;
  return <ConfirmSheet options={state.options} onClose={state.close} />;
}

export function ConfirmSheet({ options, onClose }: { options: ConfirmOptions | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(false);
  const [current, setCurrent] = useState<ConfirmOptions | null>(null);

  useEffect(() => {
    if (options) {
      setCurrent(options);
      setMounted(true);
      progress.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.exp) });
      return;
    }
    progress.value = withTiming(0, { duration: 300, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) {
        runOnJS(setMounted)(false);
        runOnJS(setCurrent)(null);
      }
    });
  }, [options, progress]);

  useEffect(() => {
    if (!options || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, options]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * SHEET_OFFSCREEN + SHEET_EXTRA_DROP }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  if (!mounted || !current) return null;

  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 0);
  const bottomGap = { marginBottom: bottomInset + 12 };

  const press = (button: ConfirmButton) => {
    onClose();
    button.onPress?.();
  };

  return (
    <View style={styles.root} pointerEvents="box-none">
      <Reanimated.View style={[styles.backdropWrap, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть"
        />
      </Reanimated.View>
      <Reanimated.View style={[styles.sheetWrap, sheetStyle]}>
        <FrostedSurface
          borderRadius={24}
          intensity={42}
          style={[styles.sheet, bottomGap, { paddingBottom: 150 }]}>
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? <Text style={styles.message}>{current.message}</Text> : null}
          <View style={styles.buttons}>
            {current.buttons.map((button) => {
              const tone = button.tone ?? 'primary';
              return (
                <Pressable
                  key={button.label}
                  accessibilityRole="button"
                  onPress={() => press(button)}
                  style={({ pressed }) => [
                    styles.btn,
                    tone === 'secondary' && styles.btnSecondary,
                    tone === 'danger' && styles.btnDanger,
                    pressed && { opacity: 0.85 },
                  ]}>
                  <Text
                    style={[
                      styles.btnText,
                      tone === 'secondary' && styles.btnTextSecondary,
                      tone === 'danger' && styles.btnTextDanger,
                    ]}>
                    {button.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </FrostedSurface>
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 120, elevation: 32 },
  backdropWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheetWrap: { width: '100%' },
  sheet: {
    marginHorizontal: 0,
    borderRadius: 24,
    overflow: 'hidden',
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  title: {
    fontFamily: primerkaFontFamily,
    fontSize: 17,
    fontWeight: '700',
    color: '#fafafa',
  },
  message: {
    marginTop: 8,
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(250,250,250,0.78)',
  },
  buttons: { marginTop: 16, gap: 8 },
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#fafafa',
  },
  btnSecondary: {
    backgroundColor: 'transparent',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  btnDanger: { backgroundColor: 'rgba(185,28,28,0.85)' },
  btnText: { fontFamily: primerkaFontFamily, fontSize: 15, fontWeight: '600', color: '#0b0b0e' },
  btnTextSecondary: { color: '#fafafa' },
  btnTextDanger: { color: '#fafafa' },
});
