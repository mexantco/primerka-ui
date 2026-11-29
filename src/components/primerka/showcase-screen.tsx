import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useMemo, useState, type MutableRefObject } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast } from '@/components/primerka/toast';
import {
  fetchShowcase,
  fetchShowcaseLook,
  toggleShowcaseLike,
} from '@/lib/api';
import { resolveMediaUrl } from '@/lib/api';
import type { ShowcaseCard, ShowcaseProduct } from '@/lib/types';
import { primerkaFontFamily } from '@/theme/primerka';

type Sort = 'feed' | 'popular';

type Frame =
  | { kind: 'grid'; authorId?: string; authorLabel?: string }
  | { kind: 'detail'; id: string };

type Props = {
  onClose: () => void;
  /**
   * Системная «назад» доходит до нас через родительский Modal (onRequestClose):
   * слушатели BackHandler под открытым Modal на Android не вызываются. Отдаём
   * родителю свой шаг назад, иначе кнопка закрывала бы всю выставку, а не кадр.
   */
  backRef?: MutableRefObject<(() => void) | null>;
};

export function ShowcaseScreen({ onClose, backRef }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [stack, setStack] = useState<Frame[]>([{ kind: 'grid' }]);
  const [sort, setSort] = useState<Sort>('feed');
  const frame = stack[stack.length - 1];

  const back = useCallback(() => {
    if (stack.length > 1) setStack((s) => s.slice(0, -1));
    else onClose();
  }, [onClose, stack.length]);

  useEffect(() => {
    if (!backRef) return;
    backRef.current = back;
    return () => {
      backRef.current = null;
    };
  }, [back, backRef]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {frame.kind === 'grid' ? (
        <ShowcaseGrid
          sort={sort}
          authorId={frame.authorId}
          title={frame.authorId ? frame.authorLabel || 'Луки автора' : 'Выставка'}
          width={width}
          bottomInset={insets.bottom}
          onSort={setSort}
          onBack={back}
          onOpen={(id) => setStack((s) => [...s, { kind: 'detail', id }])}
        />
      ) : (
        <ShowcaseDetail
          id={frame.id}
          bottomInset={insets.bottom}
          onBack={back}
          onAuthor={(authorId, authorLabel) =>
            setStack((s) => [...s, { kind: 'grid', authorId, authorLabel }])
          }
        />
      )}
    </View>
  );
}

function ShowcaseGrid({
  sort,
  authorId,
  title,
  width,
  bottomInset,
  onSort,
  onBack,
  onOpen,
}: {
  sort: Sort;
  authorId?: string;
  title: string;
  width: number;
  bottomInset: number;
  onSort: (sort: Sort) => void;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const [items, setItems] = useState<ShowcaseCard[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const colW = Math.floor((width - 16 - 8) / 2);

  const load = useCallback(
    async (next: string | null) => {
      if (next) setMore(true);
      else setLoading(true);
      try {
        const page = await fetchShowcase({ sort, authorId, cursor: next });
        setItems((prev) => (next ? [...prev, ...page.items] : page.items));
        setCursor(page.next_cursor ?? null);
      } catch (e) {
        showToast(e);
      } finally {
        setLoading(false);
        setMore(false);
      }
    },
    [authorId, sort],
  );

  useEffect(() => {
    setItems([]);
    setCursor(null);
    void load(null);
  }, [load]);

  const columns = useMemo(() => packColumns(items, colW), [items, colW]);

  return (
    <View style={styles.fill}>
      <View style={styles.bar}>
        <Pressable onPress={onBack} accessibilityLabel="Назад" style={styles.iconHit}>
          <Ionicons name="chevron-back" size={22} color="#fafafa" />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.iconHit} />
      </View>
      <View style={styles.chips}>
        <Chip label="В ленте" active={sort === 'feed'} onPress={() => onSort('feed')} />
        <Chip label="Популярные" active={sort === 'popular'} onPress={() => onSort('popular')} />
      </View>
      {loading ? (
        <ActivityIndicator color="#fafafa" style={{ marginTop: 32 }} />
      ) : items.length === 0 ? (
        <Text style={styles.empty}>Пока нет публичных луков</Text>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.masonry, { paddingBottom: bottomInset + 24 }]}
          onScroll={(e) => {
            const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
            const nearEnd = layoutMeasurement.height + contentOffset.y > contentSize.height - 240;
            if (nearEnd && cursor && !more) void load(cursor);
          }}
          scrollEventThrottle={200}>
          {columns.map((col, index) => (
            <View key={index} style={{ width: colW, gap: 8 }}>
              {col.map((item) => (
                <LookTile key={item.id} item={item} width={colW} onPress={() => onOpen(item.id)} />
              ))}
            </View>
          ))}
          {more ? <ActivityIndicator color="#fafafa" style={styles.more} /> : null}
        </ScrollView>
      )}
    </View>
  );
}

function LookTile({ item, width, onPress }: { item: ShowcaseCard; width: number; onPress: () => void }) {
  const ratio = item.width > 0 && item.height > 0 ? item.height / item.width : 1.35;
  const uri = resolveMediaUrl(item.image_url);
  return (
    <Pressable onPress={onPress} style={{ width }}>
      {uri ? (
        <Image source={{ uri }} style={{ width, height: Math.round(width * ratio), borderRadius: 14 }} />
      ) : (
        <View style={[styles.ph, { width, height: Math.round(width * ratio) }]} />
      )}
      <View style={styles.tileMeta}>
        <Ionicons name={item.liked ? 'heart' : 'heart-outline'} size={13} color="#fafafa" />
        <Text style={styles.tileCount}>{item.like_count}</Text>
      </View>
    </Pressable>
  );
}

function ShowcaseDetail({
  id,
  bottomInset,
  onBack,
  onAuthor,
}: {
  id: string;
  bottomInset: number;
  onBack: () => void;
  onAuthor: (authorId: string, authorLabel: string) => void;
}) {
  const [look, setLook] = useState<ShowcaseCard | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchShowcaseLook(id)
      .then((row) => {
        if (alive) setLook(row);
      })
      .catch((e) => showToast(e));
    return () => {
      alive = false;
    };
  }, [id]);

  const like = async () => {
    if (!look || busy) return;
    setBusy(true);
    try {
      const next = await toggleShowcaseLike(look.id);
      setLook({ ...look, liked: next.liked, like_count: next.like_count });
    } catch (e) {
      showToast(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.fill}>
      <View style={styles.bar}>
        <Pressable onPress={onBack} accessibilityLabel="Назад" style={styles.iconHit}>
          <Ionicons name="chevron-back" size={22} color="#fafafa" />
        </Pressable>
        <Text style={styles.title}>Лук</Text>
        <View style={styles.iconHit} />
      </View>
      {!look ? (
        <ActivityIndicator color="#fafafa" style={{ marginTop: 32 }} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: bottomInset + 24, gap: 14 }}>
          {resolveMediaUrl(look.image_url) ? (
            <Image
              source={{ uri: resolveMediaUrl(look.image_url)! }}
              style={styles.hero}
              resizeMode="contain"
            />
          ) : null}
          <View style={styles.detailRow}>
            <Pressable onPress={() => void like()} style={styles.likeBtn} accessibilityLabel="Лайк">
              <Ionicons name={look.liked ? 'heart' : 'heart-outline'} size={20} color="#fafafa" />
              <Text style={styles.likeText}>{look.like_count}</Text>
            </Pressable>
            <Pressable onPress={() => onAuthor(look.author_id, look.author_label)}>
              <Text style={styles.author}>Луки автора · {look.author_label}</Text>
            </Pressable>
          </View>
          <Text style={styles.section}>Вещи в луке</Text>
          {(look.products ?? []).length === 0 ? (
            <Text style={styles.empty}>Товары не сохранились</Text>
          ) : (
            (look.products ?? []).map((product) => (
              <ProductRow key={product.product_id} product={product} />
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

function ProductRow({ product }: { product: ShowcaseProduct }) {
  const uri = resolveMediaUrl(product.image_url);
  // Снимок вещи хранит ссылку картинки, а она может умереть: товар снят с продажи,
  // CDN маркетплейса удалил файл, или у автора была картинка-строка base64. Тогда
  // показываем силуэт вместо пустой серой клетки — так видно, что картинки нет.
  const [failed, setFailed] = useState(false);
  const open = () => {
    if (!product.url) return;
    Linking.openURL(product.url).catch(() => showToast('Не удалось открыть ссылку'));
  };
  return (
    <Pressable onPress={open} disabled={!product.url} style={styles.product}>
      {uri && !failed ? (
        <Image source={{ uri }} style={styles.productImg} onError={() => setFailed(true)} />
      ) : (
        <View style={[styles.productImg, styles.productImgEmpty]}>
          <Ionicons name="shirt-outline" size={20} color="rgba(250,250,250,0.45)" />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.productTitle} numberOfLines={2}>
          {product.title}
        </Text>
        {product.url ? <Text style={styles.productLink}>Открыть товар</Text> : null}
      </View>
    </Pressable>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipOn]}>
      <Text style={[styles.chipText, active && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function packColumns(items: ShowcaseCard[], colW: number): ShowcaseCard[][] {
  const heights = [0, 0];
  const cols: ShowcaseCard[][] = [[], []];
  for (const item of items) {
    const ratio = item.width > 0 && item.height > 0 ? item.height / item.width : 1.35;
    const index = heights[0] <= heights[1] ? 0 : 1;
    cols[index].push(item);
    heights[index] += colW * ratio + 28;
  }
  return cols;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0b0e' },
  fill: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 44 },
  iconHit: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: {
    flex: 1,
    textAlign: 'center',
    fontFamily: primerkaFontFamily,
    fontSize: 16,
    fontWeight: '600',
    color: '#fafafa',
  },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  chipOn: { backgroundColor: '#fafafa' },
  chipText: { fontFamily: primerkaFontFamily, fontSize: 13, color: '#fafafa' },
  chipTextOn: { color: '#0b0b0e', fontWeight: '600' },
  masonry: { flexDirection: 'row', gap: 8, paddingHorizontal: 8 },
  more: { position: 'absolute', bottom: 8, alignSelf: 'center' },
  empty: {
    fontFamily: primerkaFontFamily,
    fontSize: 14,
    color: 'rgba(250,250,250,0.55)',
    textAlign: 'center',
    marginTop: 28,
    paddingHorizontal: 24,
  },
  tileMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 4,
    paddingHorizontal: 2,
  },
  tileCount: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.8)' },
  ph: { borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.06)' },
  hero: { width: '100%', height: 460, backgroundColor: '#111' },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 12,
  },
  likeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  likeText: { fontFamily: primerkaFontFamily, fontSize: 16, color: '#fafafa', fontWeight: '600' },
  author: { fontFamily: primerkaFontFamily, fontSize: 14, color: '#fafafa', textDecorationLine: 'underline' },
  section: {
    fontFamily: primerkaFontFamily,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: 'rgba(250,250,250,0.55)',
    paddingHorizontal: 16,
  },
  product: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 16,
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  productImg: { width: 64, height: 80, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)' },
  productImgEmpty: { alignItems: 'center', justifyContent: 'center' },
  productTitle: { fontFamily: primerkaFontFamily, fontSize: 14, color: '#fafafa' },
  productLink: { fontFamily: primerkaFontFamily, fontSize: 12, color: 'rgba(250,250,250,0.6)', marginTop: 4 },
});
