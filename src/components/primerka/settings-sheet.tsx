import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getGlassCapabilities, LiquidGlassView } from 'react-native-liquid-glassmorphism';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { primerkaFontFamily } from '@/theme/primerka';
import { usePrimerkaStore } from '@/store/primerka-store';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Вернуться в профиль — настройки открываются из него. */
  onBack?: () => void;
  /** Сброс локальных данных аккаунта (товары и фото на телефоне). */
  onResetData?: () => void;
};

/**
 * Настройки: выбор основной и альтернативной модели примерки.
 *
 * Основная — то, что генерирует «Примерить». Альтернативная — запасной путь
 * кнопкой «Попробовать через …», когда основная не вернула кадр (по умолчанию
 * Seedream). Выбор живёт на устройстве без скоупа аккаунта.
 *
 * Шит не размонтируется при закрытии (только pointerEvents и анимация),
 * иначе setMounted в эффекте ругается линтером и даёт каскадный рендер.
 */
export function SettingsSheet({ visible, onClose, onBack, onResetData }: Props) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);

  const catalog = usePrimerkaStore((s) => s.tryonModelCatalog);
  const primary = usePrimerkaStore((s) => s.tryonPrimaryModel);
  const alt = usePrimerkaStore((s) => s.tryonAltModel);
  const setTryonModels = usePrimerkaStore((s) => s.setTryonModels);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    progress.value = withTiming(visible ? 1 : 0, {
      duration: visible ? 700 : 300,
      easing: visible ? Easing.out(Easing.exp) : Easing.in(Easing.cubic),
    });
  }, [visible, progress]);

  // Шит выше 420 px: без opacity закрытая «верхушка» торчит снизу,
  // а pointerEvents="none" делает её мёртвой для тапов.
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * 560 }],
    opacity: progress.value,
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  const { tier } = getGlassCapabilities();
  const glass = tier !== 'none';

  const pick = async (kind: 'primary' | 'alt', id: string) => {
    if (saving) return;
    if (kind === 'primary' && id === primary) return;
    if (kind === 'alt' && id === alt) return;
    setSaving(true);
    try {
      const nextPrimary = kind === 'primary' ? id : primary;
      const nextAlt = kind === 'alt' ? id : alt;
      await setTryonModels(nextPrimary, nextAlt);
    } finally {
      setSaving(false);
    }
  };

  const renderList = (kind: 'primary' | 'alt', selected: string) => (
    <View style={styles.list}>
      {catalog.map((m) => {
        const active = m.id === selected;
        return (
          <Pressable
            key={m.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            accessibilityLabel={m.label}
            disabled={saving}
            onPress={() => void pick(kind, m.id)}
            style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.optionPressed]}>
            <View style={styles.optionText}>
              <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{m.label}</Text>
              {m.id === primary || m.id === alt ? (
                <Text style={styles.optionRole}>
                  {m.id === primary && m.id === alt
                    ? 'основная и альтернативная'
                    : m.id === primary
                      ? 'основная'
                      : 'альтернативная'}
                </Text>
              ) : null}
            </View>
            <Ionicons
              name={active ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={active ? '#86efac' : 'rgba(250,250,250,0.45)'}
            />
          </Pressable>
        );
      })}
    </View>
  );

  const body = (
    <View style={styles.body}>
      <View style={styles.header}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Назад в профиль"
            onPress={onBack}
            style={styles.backBtn}>
            <Ionicons name="chevron-back" size={20} color="#fafafa" />
            <Text style={styles.backText}>Профиль</Text>
          </Pressable>
        ) : (
          <Text style={styles.title}>Настройки</Text>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose} style={styles.closeBtn}>
          <Ionicons name="close" size={20} color="rgba(250,250,250,0.8)" />
        </Pressable>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.section}>Основная модель</Text>
        <Text style={styles.hint}>Генерирует «Примерить» и «Попробовать ещё раз».</Text>
        {renderList('primary', primary)}

        <Text style={[styles.section, styles.sectionSpaced]}>Альтернативная модель</Text>
        <Text style={styles.hint}>
          Кнопка «Попробовать через …» после неудачи. По умолчанию Seedream.
        </Text>
        {renderList('alt', alt)}

        {onResetData ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Сбросить данные на устройстве"
            onPress={onResetData}
            style={({ pressed }) => [styles.dangerBtn, pressed && styles.optionPressed]}>
            <Ionicons name="trash-outline" size={16} color="#fca5a5" />
            <Text style={styles.dangerText}>Сбросить данные на устройстве</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {saving ? <ActivityIndicator color="#fafafa" style={styles.saving} /> : null}
    </View>
  );

  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 0);
  const bottomGap = { marginBottom: bottomInset + 12 };

  return (
    <View
      style={styles.root}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
      <Reanimated.View style={[styles.backdropWrap, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть настройки"
        />
      </Reanimated.View>
      <Reanimated.View style={[styles.sheetWrap, sheetStyle]}>
        {glass ? (
          <LiquidGlassView
            borderRadius={24}
            variant="clear"
            blurRadius={20}
            edgeReflectionStrength={1}
            tintColor="rgba(100,100,100,0.2)"
            thickness={1}
            saturation={1.1}
            magnification={1.05}
            ior={1.8}
            rim={false}
            style={[styles.sheet, bottomGap]}>
            {body}
          </LiquidGlassView>
        ) : (
          <View style={[styles.sheet, styles.sheetFallback, bottomGap]}>{body}</View>
        )}
      </Reanimated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 46, elevation: 46 },
  backdropWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheetWrap: { width: '100%' },
  sheet: {
    borderRadius: 24,
    overflow: 'hidden',
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  sheetFallback: {
    backgroundColor: 'rgba(24,24,27,0.88)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  body: { height: 460 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: primerkaFontFamily, fontSize: 16, fontWeight: '700', color: '#fafafa' },
  closeBtn: { padding: 6 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { fontFamily: primerkaFontFamily, fontSize: 14, color: '#fafafa' },
  scroll: { flex: 1 },
  content: { gap: 8, paddingVertical: 12, alignItems: 'stretch' },
  section: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '700',
    color: 'rgba(250,250,250,0.92)',
    marginTop: 4,
  },
  sectionSpaced: { marginTop: 18 },
  hint: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(250,250,250,0.55)',
    marginBottom: 4,
  },
  list: { gap: 6 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  optionActive: {
    borderColor: 'rgba(134,239,172,0.55)',
    backgroundColor: 'rgba(134,239,172,0.08)',
  },
  optionPressed: { opacity: 0.75 },
  optionText: { flex: 1, gap: 2 },
  optionLabel: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(250,250,250,0.9)',
  },
  optionLabelActive: { color: '#fafafa' },
  optionRole: { fontFamily: primerkaFontFamily, fontSize: 11, color: 'rgba(250,250,250,0.45)' },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(252,165,165,0.35)',
  },
  dangerText: { fontFamily: primerkaFontFamily, fontSize: 13, fontWeight: '600', color: '#fca5a5' },
  saving: { position: 'absolute', right: 12, top: 48 },
});
