import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { LEGAL_PRIVACY, LEGAL_TERMS } from '@/lib/legal';

export type LegalDoc = 'terms' | 'privacy';

type Props = {
  /** Какой документ открыт; null — закрыто. */
  doc: LegalDoc | null;
  onClose: () => void;
};

/**
 * Соглашение и политика одним окном поверх любого экрана.
 *
 * Раньше текст жил внутри экрана входа, и после логина документы становились
 * недоступны — хотя реквизиты и правила возврата теперь висят в настройках.
 */
export function LegalDocModal({ doc, onClose }: Props) {
  return (
    <Modal
      visible={doc !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          accessibilityRole="button"
          accessibilityLabel="Закрыть документ"
          onPress={onClose}
        />
        <View style={styles.panel}>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody}>
            <Text style={styles.body}>{doc === 'privacy' ? LEGAL_PRIVACY : LEGAL_TERMS}</Text>
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
            <Text style={styles.closeText}>Закрыть</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'center', paddingHorizontal: 18 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: {
    maxHeight: '82%',
    borderRadius: 18,
    paddingTop: 18,
    paddingBottom: 12,
    backgroundColor: 'rgba(24,24,27,0.97)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  scroll: { paddingHorizontal: 18 },
  scrollBody: { paddingBottom: 14 },
  body: { color: 'rgba(250,250,250,0.86)', fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.85 },
  close: {
    marginTop: 6,
    marginHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  closeText: { color: '#fafafa', fontSize: 15, fontWeight: '600' },
});