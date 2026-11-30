import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { LegalDocModal, type LegalDoc } from '@/components/primerka/legal-doc-modal';
import { manualOtaCheck } from '@/hooks/use-ota-updates';
import { currentAppVersion } from '@/lib/app-version';
import { LEGAL_OGRNIP, LEGAL_OWNER } from '@/lib/legal';
import { primerkaFontFamily } from '@/theme/primerka';

/**
 * «О приложении»: версия сборки, проверка обновлений и реквизиты владельца.
 *
 * Раньше плитка в меню профиля ничего не открывала, а обновления и реквизиты
 * лежали в «Настройках» — рядом с выбором модели, к которому не относятся.
 */
export function AboutSection() {
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null);

  return (
    <View style={styles.wrap}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.section}>Версия</Text>
        <Text style={styles.version}>{currentAppVersion()}</Text>
        <Text style={styles.hint}>
          Приложение обновляется само при запуске; кнопка ниже проверяет обновление вручную.
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Проверить обновления"
          onPress={() => void manualOtaCheck()}
          style={({ pressed }) => [styles.updateBtn, pressed && styles.pressed]}>
          <Ionicons name="cloud-download-outline" size={16} color="#fafafa" />
          <Text style={styles.updateText}>Проверить обновления</Text>
        </Pressable>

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
            style={({ pressed }) => [styles.docBtn, pressed && styles.pressed]}>
            <Ionicons name="document-text-outline" size={16} color="rgba(250,250,250,0.75)" />
            <Text style={styles.docText}>Пользовательское соглашение</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Политика конфиденциальности"
            onPress={() => setLegalDoc('privacy')}
            style={({ pressed }) => [styles.docBtn, pressed && styles.pressed]}>
            <Ionicons name="shield-checkmark-outline" size={16} color="rgba(250,250,250,0.75)" />
            <Text style={styles.docText}>Политика конфиденциальности</Text>
          </Pressable>
        </View>
      </ScrollView>

      <LegalDocModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 420 },
  scroll: { flex: 1 },
  content: { gap: 6, paddingVertical: 8, alignItems: 'stretch' },
  section: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '700',
    color: 'rgba(250,250,250,0.92)',
    marginTop: 4,
  },
  sectionSpaced: { marginTop: 18 },
  version: {
    fontFamily: primerkaFontFamily,
    fontSize: 22,
    fontWeight: '700',
    color: '#fafafa',
  },
  hint: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(250,250,250,0.55)',
  },
  pressed: { opacity: 0.75 },
  updateBtn: {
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
  updateText: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#fafafa',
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
});