import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBackground } from '@/components/primerka/app-background';
import { showToast } from '@/components/primerka/toast';
import { authComplete, authStart, type AuthChannel, type AuthSession } from '@/lib/api';
import { formatRuPhoneInput, normalizeRuPhone } from '@/lib/phone';
import { readPendingReferral, writePendingReferral } from '@/lib/storage';
import { primerkaColors, primerkaFontFamily, primerkaLayout } from '@/theme/primerka';

const font = { fontFamily: primerkaFontFamily };

export function AuthScreen({ onSignedIn }: { onSignedIn: (session: AuthSession) => void }) {
  const [phone, setPhone] = useState('+7');
  const [inviteCode, setInviteCode] = useState('');

  // Код мог приехать из магазина (referrer) или из буфера обмена — подставляем сами.
  useEffect(() => {
    let alive = true;
    void readPendingReferral().then((code) => {
      if (alive && code) setInviteCode(code);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [busy, setBusy] = useState<AuthChannel | null>(null);
  const normalized = normalizeRuPhone(phone);

  const signIn = async (channel: AuthChannel) => {
    if (!normalized || busy) return;
    setBusy(channel);
    try {
      const started = await authStart(normalized);
      const session = await authComplete(started.request_id, channel, inviteCode);
      if (session.referral?.applied) {
        showToast(`Код принят: +${session.referral.bonus_credits} кредитов к бесплатным примеркам`);
        void writePendingReferral(null);
      }
      onSignedIn(session);
    } catch (error) {
      showToast(error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.root}>
      <AppBackground />
      <SafeAreaView style={styles.safe}>
        <View style={styles.card}>
          <Text style={styles.title}>Вход</Text>
          <Text style={styles.subtitle}>Введите номер телефона. Подтверждение — через Telegram или MAX.</Text>
          <TextInput
            value={phone}
            onChangeText={(value) => setPhone(formatRuPhoneInput(value))}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            placeholder="+7"
            placeholderTextColor={primerkaColors.placeholder}
            style={styles.input}
            editable={!busy}
          />
          <TextInput
            value={inviteCode}
            onChangeText={(value) => setInviteCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={8}
            placeholder="Код друга (если есть)"
            placeholderTextColor={primerkaColors.placeholder}
            style={styles.input}
            editable={!busy}
          />
          {normalized ? (
            <View style={styles.messengers}>
              <Text style={styles.hint}>Подтвердить номер</Text>
              <View style={styles.row}>
                <Pressable
                  style={styles.messenger}
                  disabled={!!busy}
                  onPress={() => signIn('telegram')}
                  accessibilityRole="button"
                  accessibilityLabel="Войти через Telegram">
                  {busy === 'telegram' ? (
                    <ActivityIndicator color="#2AABEE" />
                  ) : (
                    <Ionicons name="paper-plane" size={28} color="#2AABEE" />
                  )}
                  <Text style={styles.messengerLabel}>Telegram</Text>
                </Pressable>
                <Pressable
                  style={styles.messenger}
                  disabled={!!busy}
                  onPress={() => signIn('max')}
                  accessibilityRole="button"
                  accessibilityLabel="Войти через MAX">
                  {busy === 'max' ? (
                    <ActivityIndicator color={primerkaColors.text} />
                  ) : (
                    <View style={styles.maxMark}>
                      <Text style={styles.maxMarkText}>M</Text>
                    </View>
                  )}
                  <Text style={styles.messengerLabel}>MAX</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#ffffff',
    borderRadius: primerkaLayout.radius,
    paddingHorizontal: 18,
    paddingVertical: 22,
    gap: 10,
  },
  title: { fontSize: 24, fontWeight: '600', color: primerkaColors.text, ...font },
  subtitle: { fontSize: 15, lineHeight: 21, color: primerkaColors.textMuted, ...font },
  input: {
    marginTop: 8,
    height: 52,
    borderRadius: primerkaLayout.fieldRadius,
    backgroundColor: '#f4f4f5',
    paddingHorizontal: 14,
    fontSize: 20,
    color: primerkaColors.text,
    ...font,
  },
  messengers: { marginTop: 8, gap: 10 },
  hint: { fontSize: 14, color: primerkaColors.textSecondary, ...font },
  row: { flexDirection: 'row', gap: 12 },
  messenger: {
    flex: 1,
    minHeight: 92,
    borderRadius: primerkaLayout.radius,
    backgroundColor: '#f4f4f5',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  messengerLabel: { fontSize: 14, color: primerkaColors.text, ...font },
  maxMark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  maxMarkText: { color: '#ffffff', fontSize: 16, fontWeight: '700', ...font },
});
