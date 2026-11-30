import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { LegalDocModal, type LegalDoc } from '@/components/primerka/legal-doc-modal';
import { manualOtaCheck } from '@/hooks/use-ota-updates';
import { LEGAL_OGRNIP, LEGAL_OWNER } from '@/lib/legal';
import { usePrimerkaStore } from '@/store/primerka-store';
import { primerkaFontFamily } from '@/theme/primerka';

type Props = {
  /** Сброс локальных данных аккаунта (товары и фото на телефоне). */
  onResetData?: () => void;
};

/**
 * Настройки: основная и альтернативная модель примерки.
 * Секция внутри шита профиля — без своего стекла.
 */
export function SettingsSection({ onResetData }: Props) {
  const catalog = usePrimerkaStore((s) => s.tryonModelCatalog);
  const primary = usePrimerkaStore((s) => s.tryonPrimaryModel);
  const alt = usePrimerkaStore((s) => s.tryonAltModel);
  const setTryonModels = usePrimerkaStore((s) => s.setTryonModels);
  const [saving, setSaving] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null);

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
            style={({ pressed }) => [
              styles.option,
              active && styles.optionActive,
              pressed && styles.optionPressed,
            ]}>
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

  return (
    <View style={styles.wrap}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.section}>Основная модель</Text>
        <Text style={styles.hint}>Генерирует «Примерить» и «Попробовать ещё раз».</Text>
        {renderList('primary', primary)}

        <Text style={[styles.section, styles.sectionSpaced]}>Альтернативная модель</Text>
        <Text style={styles.hint}>
          Кнопка «Попробовать через …» после неудачи. По умолчанию Seedream.
        </Text>
        {renderList('alt', alt)}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Проверить обновления"
          onPress={() => void manualOtaCheck()}
          style={({ pressed }) => [styles.updateBtn, pressed && styles.optionPressed]}>
          <Ionicons name="cloud-download-outline" size={16} color="#fafafa" />
          <Text style={styles.updateText}>Проверить обновления</Text>
        </Pressable>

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

        <Text style={[styles.section, styles.sectionSpaced]}>Юридическая информация</Text>
        <View style={styles.legal}>
          <Text style={styles.legalLine}>{LEGAL_OWNER}</Text>
          <Text style={styles.legalLine}>ОГРНИП: {LEGAL_OGRNIP}</Text>
          <Text style={styles.legalHint}>
            Приложение принимает оплату за кредиты на примерку. Вопросы по списаниям и возвратам —
            в разделе «Поддержка».
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Пользовательское соглашение"
            onPress={() => setLegalDoc('terms')}
            style={({ pressed }) => [styles.docBtn, pressed && styles.optionPressed]}>
            <Ionicons name="document-text-outline" size={16} color="rgba(250,250,250,0.75)" />
            <Text style={styles.docText}>Пользовательское соглашение</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Политика конфиденциальности"
            onPress={() => setLegalDoc('privacy')}
            style={({ pressed }) => [styles.docBtn, pressed && styles.optionPressed]}>
            <Ionicons name="shield-checkmark-outline" size={16} color="rgba(250,250,250,0.75)" />
            <Text style={styles.docText}>Политика конфиденциальности</Text>
          </Pressable>
        </View>
      </ScrollView>

      <LegalDocModal doc={legalDoc} onClose={() => setLegalDoc(null)} />

      {saving ? <ActivityIndicator color="#fafafa" style={styles.saving} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 420 },
  scroll: { flex: 1 },
  content: { gap: 8, paddingVertical: 8, alignItems: 'stretch' },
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
  optionRole: {
    fontFamily: primerkaFontFamily,
    fontSize: 11,
    color: 'rgba(250,250,250,0.45)',
  },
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
  updateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  updateText: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#fafafa',
  },
  dangerText: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#fca5a5',
  },
  legal: {
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  legalLine: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(250,250,250,0.85)',
  },
  legalHint: {
    marginTop: 6,
    fontFamily: primerkaFontFamily,
    fontSize: 11,
    lineHeight: 15,
    color: 'rgba(250,250,250,0.5)',
  },
  docBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  docText: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#fafafa',
  },
  saving: { position: 'absolute', right: 12, top: 12 },
});
