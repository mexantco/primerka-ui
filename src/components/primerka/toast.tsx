import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { toastErrorText } from '@/lib/api-message';
import { primerkaColors, primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

const AUTO_DISMISS_MS = 5000;
const IN_MS = 280;
const OUT_MS = 220;
const easeIn = Easing.bezier(0.22, 0.9, 0.28, 1);
const easeOut = Easing.bezier(0.4, 0, 0.7, 0.2);

type ToastState = {
  token: number;
  message: string | null;
  show: (raw: unknown) => void;
  dismiss: () => void;
};

const useToastState = create<ToastState>((set, get) => ({
  token: 0,
  message: null,
  show: (raw) => {
    const text = toastErrorText(raw);
    if (!text) return;
    set({ message: text, token: get().token + 1 });
  },
  dismiss: () => set({ message: null }),
}));

/** Показать тост: только поле message из ошибки/ответа. */
export function showToast(raw: unknown) {
  useToastState.getState().show(raw);
}

export function ToastHost() {
  const message = useToastState((s) => s.message);
  const token = useToastState((s) => s.token);
  const dismiss = useToastState((s) => s.dismiss);
  const insets = useSafeAreaInsets();
  const shown = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progress = useSharedValue(0);

  if (message) shown.current = message;
  const visibleText = message ?? shown.current;

  const finishHide = () => {
    shown.current = null;
    dismiss();
  };

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const animateOut = () => {
    clearTimer();
    progress.value = withTiming(0, { duration: OUT_MS, easing: easeOut }, (finished) => {
      if (finished) runOnJS(finishHide)();
    });
  };

  useEffect(() => {
    if (!message) return;
    progress.value = withTiming(1, { duration: IN_MS, easing: easeIn });
    clearTimer();
    timerRef.current = setTimeout(animateOut, AUTO_DISMISS_MS);
    return clearTimer;
  }, [message, token]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * -16 }],
  }));

  if (!visibleText) return null;

  return (
    <View
      style={[styles.host, { top: insets.top + 8 }]}
      pointerEvents="box-none"
      accessibilityLiveRegion="polite">
      <Reanimated.View style={[styles.toast, style]}>
        <Text style={styles.text}>{visibleText}</Text>
        <Pressable
          onPress={animateOut}
          hitSlop={10}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Закрыть">
          <Ionicons name="close" size={20} color={primerkaColors.textSecondary} />
        </Pressable>
      </Reanimated.View>
    </View>
  );
}

const font = { fontFamily: primerkaFontFamily };

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 9999,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    maxWidth: 560,
    width: '100%',
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 10,
    backgroundColor: primerkaColors.surface,
    borderRadius: primerkaLayout.radius,
    borderWidth: 1,
    borderColor: primerkaColors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  text: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: primerkaColors.text,
    ...font,
  },
  close: {
    marginTop: 1,
  },
});
