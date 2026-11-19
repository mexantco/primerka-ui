import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBackground } from '@/components/primerka/app-background';
import { showToast } from '@/components/primerka/toast';
import { primerkaColors, primerkaFontFamily } from '@/theme/primerka';

/**
 * Ссылки на сторы. Пока заглушки: приложение ещё не опубликовано, адреса
 * появятся после релиза — тогда и заменим.
 */
const PLAY_STORE_URL = '';
const RUSTORE_URL = '';

type Store = {
  key: 'play' | 'rustore';
  label: string;
  /** Иконка: глиф Ionicons или официальный логотип в чёрном варианте. */
  icon?: keyof typeof Ionicons.glyphMap;
  image?: number;
  url: string;
};

const STORES: Store[] = [
  { key: 'play', label: 'Google Play', icon: 'logo-google-playstore', url: PLAY_STORE_URL },
  {
    key: 'rustore',
    label: 'RuStore',
    image: require('@/assets/images/rustore-icon.png'),
    url: RUSTORE_URL,
  },
];

type Props = {
  /** Актуальная версия из админки — показываем, чтобы было понятно, до чего обновляться. */
  minVersion?: string | null;
};

/**
 * Экран вместо навигации, когда сборка старше версии в сторах.
 * Пустой фон, одна мысль и два стора — без возможности закрыть.
 */
export function UpdateRequiredScreen({ minVersion }: Props) {
  const openStore = (store: Store) => {
    if (!store.url) {
      showToast('Ссылка на магазин появится после публикации');
      return;
    }
    // Ссылки подключим позже: пока их нет, остаётся честное сообщение.
    showToast(`Открываем ${store.label}…`);
  };

  return (
    <View style={styles.root}>
      <AppBackground />
      <SafeAreaView style={styles.safe}>
        <View style={styles.content}>
          <Text style={styles.title}>Вышла новая версия приложения</Text>
          <Text style={styles.subtitle}>Перейдите для обновления в</Text>

          <View style={styles.stores}>
            {STORES.map((store) => (
              <Pressable
                key={store.key}
                accessibilityRole="button"
                accessibilityLabel={`Обновить в ${store.label}`}
                onPress={() => openStore(store)}
                style={({ pressed }) => [styles.store, pressed && styles.pressed]}>
                {store.image ? (
                  <Image
                    source={store.image}
                    style={styles.storeImage}
                    contentFit="contain"
                    accessibilityIgnoresInvertColors
                  />
                ) : store.icon ? (
                  <Ionicons name={store.icon} size={28} color={primerkaColors.text} />
                ) : null}
                <Text style={styles.storeLabel}>{store.label}</Text>
              </Pressable>
            ))}
          </View>

          {minVersion ? <Text style={styles.versionHint}>Версия {minVersion}</Text> : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  safe: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  content: { alignItems: 'center' },
  title: {
    fontFamily: primerkaFontFamily,
    fontSize: 22,
    fontWeight: '700',
    color: primerkaColors.text,
    textAlign: 'center',
    lineHeight: 30,
  },
  subtitle: {
    fontFamily: primerkaFontFamily,
    fontSize: 15,
    color: primerkaColors.textSecondary,
    marginTop: 10,
    textAlign: 'center',
  },
  stores: {
    flexDirection: 'row',
    gap: 14,
    marginTop: 28,
  },
  store: {
    width: 132,
    paddingVertical: 18,
    borderRadius: 18,
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(17,17,17,0.12)',
  },
  pressed: { opacity: 0.75 },
  storeImage: { width: 28, height: 28 },
  storeLabel: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: primerkaColors.text,
  },
  versionHint: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    color: primerkaColors.placeholder,
    marginTop: 22,
  },
});