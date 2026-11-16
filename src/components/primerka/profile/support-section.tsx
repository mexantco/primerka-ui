import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { createSupport, getSupportThread, listSupport, replySupport } from '@/lib/api';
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
  /** Сколько обращений с непрочитанным ответом — точка на плитке профиля. */
  onUnreadChange?: (count: number) => void;
};

/**
 * Поддержка: список обращений, новое обращение и переписка.
 * Секция внутри шита профиля — без своего стекла.
 */
export function SupportSection({ onUnreadChange }: Props) {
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
    void load();
  }, [load]);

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

  return (
    <View style={styles.wrap}>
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
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {thread ? (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.thread}>
          {thread.messages.map((m, i) => (
            <View
              key={`${m.created_at ?? ''}-${i}`}
              style={[styles.bubble, m.author === 'admin' ? styles.bubbleAdmin : styles.bubbleUser]}>
              <Text style={styles.bubbleAuthor}>{m.author === 'admin' ? 'Поддержка' : 'Вы'}</Text>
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
                <Text
                  style={[styles.rowStatus, { color: STATUS_COLOR[item.status] ?? '#fafafa' }]}>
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
}

const styles = StyleSheet.create({
  wrap: { height: 380 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    marginBottom: 4,
  },
  backText: { fontFamily: primerkaFontFamily, fontSize: 14, color: '#fafafa' },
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
  rowTopic: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: '#fafafa',
  },
  rowStatus: { fontFamily: primerkaFontFamily, fontSize: 12 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#86efac',
    marginLeft: 'auto',
  },
  rowText: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.7)' },
  thread: { gap: 10, paddingVertical: 12 },
  bubble: { borderRadius: 14, padding: 11, maxWidth: '92%' },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: 'rgba(255,255,255,0.14)' },
  bubbleAdmin: { alignSelf: 'flex-start', backgroundColor: 'rgba(37,99,235,0.35)' },
  bubbleAuthor: {
    fontFamily: primerkaFontFamily,
    fontSize: 11,
    color: 'rgba(250,250,250,0.6)',
    marginBottom: 3,
  },
  bubbleText: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: '#fafafa',
    lineHeight: 18,
  },
  hint: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.6)' },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topic: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  topicOn: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderColor: 'rgba(255,255,255,0.5)',
  },
  topicText: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.75)',
  },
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
  newBtnText: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    fontWeight: '600',
    color: '#0b0b0e',
  },
  empty: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    color: 'rgba(250,250,250,0.5)',
    textAlign: 'center',
    marginTop: 20,
  },
  error: { fontFamily: primerkaFontFamily, fontSize: 12, color: '#fca5a5', marginTop: 6 },
});
