import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { getGlassCapabilities, LiquidGlassView } from 'react-native-liquid-glassmorphism';
import Reanimated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  createSupport,
  getSupportThread,
  listSupport,
  replySupport,
} from '@/lib/api';
import { describeError } from '@/lib/errors';
import type { SupportRequest, SupportThread, SupportTopic } from '@/lib/types';
import { primerkaFontFamily } from '@/theme/primerka';

const TOPIC_LABEL: Record<SupportTopic, string> = {
  payment: 'Оплата',
  generation: 'Генерация',
  account: 'Аккаунт',
  other: 'Другое',
};

const STATUS_LABEL: Record<string, string> = {
  new: 'Отправлено',
  in_progress: 'В работе',
  answered: 'Есть ответ',
  closed: 'Закрыто',
};

const STATUS_COLOR: Record<string, string> = {
  new: 'rgba(250,250,250,0.6)',
  in_progress: '#fcd34d',
  answered: '#86efac',
  closed: 'rgba(250,250,250,0.4)',
};

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Вернуться в профиль — поддержка открывается из него. */
  onBack?: () => void;
  /** Сколько обращений с непрочитанным ответом — экран покажет точку в профиле. */
  onUnreadChange?: (count: number) => void;
};

/**
 * Поддержка: список своих обращений, новое обращение и переписка.
 * Стекло и скелет — как у шитов баланса и профиля: один слой над кадром.
 */
export function SupportSheet({ visible, onClose, onBack, onUnreadChange }: Props) {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);

  const [items, setItems] = useState<SupportRequest[]>([]);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [composing, setComposing] = useState(false);
  const [topic, setTopic] = useState<SupportTopic>('other');
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listSupport();
      setItems(data.items);
      onUnreadChange?.(data.unread);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  const openThread = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      try {
        setThread(await getSupportThread(id));
        setComposing(false);
        void load();
      } catch (e) {
        setError(describeError(e));
      } finally {
        setLoading(false);
      }
    },
    [load],
  );

  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.exp) });
      void load();
      return;
    }
    progress.value = withTiming(0, { duration: 300, easing: Easing.in(Easing.cubic) }, (done) => {
      if (done) runOnJS(setMounted)(false);
    });
  }, [visible, progress, load]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (thread) {
        setThread(null);
        return true;
      }
      if (composing) {
        setComposing(false);
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose, onBack, thread, composing]);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * 360 }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  if (!mounted) return null;

  const { tier } = getGlassCapabilities();
  const glass = tier !== 'none';

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      const next = thread ? await replySupport(thread.id, text) : await createSupport(topic, text);
      setThread('messages' in next ? next : null);
      setDraft('');
      setComposing(false);
      const data = await listSupport();
      setItems(data.items);
      onUnreadChange?.(data.unread);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSending(false);
    }
  };

  const header = (
    <View style={styles.header}>
      {thread || composing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Назад"
          onPress={() => {
            setThread(null);
            setComposing(false);
            setError(null);
          }}
          style={styles.backBtn}>
          <Ionicons name="chevron-back" size={20} color="#fafafa" />
          <Text style={styles.backText}>Назад</Text>
        </Pressable>
      ) : onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Назад в профиль"
          onPress={onBack}
          style={styles.backBtn}>
          <Ionicons name="chevron-back" size={20} color="#fafafa" />
          <Text style={styles.backText}>Профиль</Text>
        </Pressable>
      ) : (
        <Text style={styles.title}>Поддержка</Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Закрыть"
        onPress={onClose}
        style={styles.closeBtn}>
        <Ionicons name="close" size={20} color="rgba(250,250,250,0.8)" />
      </Pressable>
    </View>
  );

  const body = (
    <View style={styles.body}>
      {header}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {thread ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.thread}>
          {thread.messages.map((m, i) => (
            <View
              key={`${m.created_at ?? ''}-${i}`}
              style={[styles.bubble, m.author === 'admin' ? styles.bubbleAdmin : styles.bubbleUser]}>
              <Text style={styles.bubbleAuthor}>
                {m.author === 'admin' ? 'Поддержка' : 'Вы'}
              </Text>
              <Text style={styles.bubbleText}>{m.body}</Text>
            </View>
          ))}
        </ScrollView>
      ) : composing ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
          <Text style={styles.hint}>Тема</Text>
          <View style={styles.topics}>
            {(Object.keys(TOPIC_LABEL) as SupportTopic[]).map((key) => (
              <Pressable
                key={key}
                onPress={() => setTopic(key)}
                style={[styles.topic, topic === key && styles.topicOn]}>
                <Text style={[styles.topicText, topic === key && styles.topicTextOn]}>
                  {TOPIC_LABEL[key]}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>Что случилось</Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            placeholder="Опишите ситуацию — ответ придёт сюда же"
            placeholderTextColor="rgba(250,250,250,0.35)"
            style={styles.input}
          />
        </ScrollView>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
          {loading && !items.length ? (
            <ActivityIndicator color="#fafafa" style={{ marginTop: 24 }} />
          ) : null}
          {!loading && !items.length ? (
            <Text style={styles.empty}>Обращений пока не было</Text>
          ) : null}
          {items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => void openThread(item.id)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
              <View style={styles.rowTop}>
                <Text style={styles.rowTopic}>{TOPIC_LABEL[item.topic] ?? item.topic}</Text>
                <Text style={[styles.rowStatus, { color: STATUS_COLOR[item.status] ?? '#fafafa' }]}>
                  {STATUS_LABEL[item.status] ?? item.status}
                </Text>
                {item.unread ? <View style={styles.dot} /> : null}
              </View>
              <Text numberOfLines={2} style={styles.rowText}>
                {item.answer || item.message}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {thread || composing ? (
        <View style={styles.composer}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={thread ? 'Сообщение…' : 'Опишите ситуацию…'}
            placeholderTextColor="rgba(250,250,250,0.35)"
            style={[styles.input, styles.composerInput]}
            multiline
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Отправить"
            onPress={() => void send()}
            style={({ pressed }) => [styles.sendBtn, pressed && { opacity: 0.8 }]}>
            {sending ? (
              <ActivityIndicator color="#0b0b0e" size="small" />
            ) : (
              <Ionicons name="arrow-up" size={18} color="#0b0b0e" />
            )}
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setComposing(true);
            setDraft('');
          }}
          style={({ pressed }) => [styles.newBtn, pressed && { opacity: 0.85 }]}>
          <Ionicons name="add" size={18} color="#0b0b0e" />
          <Text style={styles.newBtnText}>Новое обращение</Text>
        </Pressable>
      )}
    </View>
  );

  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 0);
  const bottomGap = { marginBottom: bottomInset + 12 };

  return (
    <View style={styles.root}>
      <Reanimated.View style={[styles.backdropWrap, backdropStyle]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Закрыть поддержку"
        />
      </Reanimated.View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Reanimated.View style={[styles.sheetWrap, sheetStyle]}>
          {glass ? (
            <LiquidGlassView
              borderRadius={24}
              variant="clear"
              blurRadius={8}
              edgeReflectionStrength={1}
              interactive
              tintColor="rgba(100,100,100,0.2)"
              refraction
              thickness={0.5}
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
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 44, elevation: 44 },
  backdropWrap: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheetWrap: { width: '100%' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  sheetFallback: {
    backgroundColor: 'rgba(24,24,27,0.9)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  body: { height: 420 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: primerkaFontFamily, fontSize: 16, fontWeight: '700', color: '#fafafa' },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { fontFamily: primerkaFontFamily, fontSize: 14, color: '#fafafa' },
  closeBtn: { padding: 6 },
  scroll: { flex: 1 },
  list: { gap: 10, paddingVertical: 12 },
  row: {
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  rowTopic: { fontFamily: primerkaFontFamily, fontSize: 13, fontWeight: '600', color: '#fafafa' },
  rowStatus: { fontFamily: primerkaFontFamily, fontSize: 12 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#86efac', marginLeft: 'auto' },
  rowText: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.7)' },
  thread: { gap: 10, paddingVertical: 12 },
  bubble: { borderRadius: 14, padding: 11, maxWidth: '92%' },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: 'rgba(255,255,255,0.14)' },
  bubbleAdmin: { alignSelf: 'flex-start', backgroundColor: 'rgba(37,99,235,0.35)' },
  bubbleAuthor: { fontFamily: primerkaFontFamily, fontSize: 11, color: 'rgba(250,250,250,0.6)', marginBottom: 3 },
  bubbleText: { fontFamily: primerkaFontFamily, fontSize: 13, color: '#fafafa', lineHeight: 18 },
  hint: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.6)' },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topic: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  topicOn: { backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.5)' },
  topicText: { fontFamily: primerkaFontFamily, fontSize: 13, color: 'rgba(250,250,250,0.75)' },
  topicTextOn: { color: '#fafafa', fontWeight: '600' },
  input: {
    minHeight: 76,
    borderRadius: 12,
    padding: 11,
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: '#fafafa',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
    textAlignVertical: 'top',
  },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 10 },
  composerInput: { flex: 1, minHeight: 44, maxHeight: 110 },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fafafa',
    alignItems: 'center',
    justifyContent: 'center',
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#fafafa',
  },
  newBtnText: { fontFamily: primerkaFontFamily, fontSize: 14, fontWeight: '600', color: '#0b0b0e' },
  empty: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.5)',
    textAlign: 'center',
    marginTop: 20,
  },
  error: { fontFamily: primerkaFontFamily, fontSize: 12, color: '#fca5a5', marginTop: 6 },
});