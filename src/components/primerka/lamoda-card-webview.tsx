import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

/** Карточка, разобранная на устройстве: серверу остаётся её сохранить. */
export type ImportedCard = {
  marketplace: 'lamoda';
  url: string;
  title: string;
  brand: string | null;
  category: string | null;
  images: string[];
};

type Props = {
  url: string;
  onCard: (card: ImportedCard) => void;
  onError: (reason: string) => void;
  /** Челлендж ServicePipe обычно укладывается в пару секунд; дольше — считаем, что не вышло. */
  timeoutMs?: number;
};

/**
 * Достаёт карточку Lamoda из страницы, загруженной настоящим браузером.
 *
 * Серверный HTTP-клиент до страницы не доходит: Lamoda отдаёт заглушку
 * ServicePipe и ставит проверочную куку только исполнением JS. WebView челлендж
 * проходит, после чего мы читаем из той же страницы JSON-LD (@type: Product).
 *
 * Сам WebView не виден пользователю: он отрисован пикселем с нулевой
 * прозрачностью. Ставить `display: none` нельзя — тогда страница не грузится.
 */
export function LamodaCardWebView({ url, onCard, onError, timeoutMs = 20_000 }: Props) {
  const web = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const settled = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    if (deadline.current) clearTimeout(deadline.current);
    timer.current = null;
    deadline.current = null;
  }, []);

  const finish = useCallback(
    (result: { ok: true; card: ImportedCard } | { ok: false; reason: string }) => {
      if (settled.current) return;
      settled.current = true;
      stop();
      if (result.ok) onCard(result.card);
      else onError(result.reason);
    },
    [onCard, onError, stop],
  );

  useEffect(() => {
    deadline.current = setTimeout(() => finish({ ok: false, reason: 'timeout' }), timeoutMs);
    return () => {
      settled.current = true;
      stop();
    };
  }, [finish, stop, timeoutMs]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      let payload: { ok?: boolean; title?: string; brand?: string | null; category?: string | null; images?: string[]; reason?: string };
      try {
        payload = JSON.parse(event.nativeEvent.data);
      } catch {
        return;
      }
      if (!payload?.ok) return; // страница ещё челлендж или карточка без JSON-LD — ждём
      const title = (payload.title || '').trim();
      const images = (payload.images || []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
      if (!title || !images.length) return;
      finish({
        ok: true,
        card: {
          marketplace: 'lamoda',
          url,
          title,
          brand: (payload.brand || '').trim() || null,
          category: (payload.category || '').trim() || null,
          images,
        },
      });
    },
    [finish, url],
  );

  // Челлендж успевает перерисовать страницу, поэтому пробуем не один раз.
  const inject = `
    (function () {
      try {
        if (window.__primerkaCardSent) return;
        var nodes = document.querySelectorAll('script[type="application/ld+json"]');
        for (var i = 0; i < nodes.length; i++) {
          var data = null;
          try { data = JSON.parse(nodes[i].textContent || 'null'); } catch (e) { continue; }
          var items = Array.isArray(data) ? data : [data];
          for (var j = 0; j < items.length; j++) {
            var it = items[j];
            if (!it || it['@type'] !== 'Product') continue;
            var brandRaw = it.brand;
            var brand = brandRaw && (brandRaw.name || brandRaw) || null;
            var raw = it.image ? (Array.isArray(it.image) ? it.image : [it.image]) : [];
            var images = [];
            for (var k = 0; k < raw.length && images.length < 12; k++) {
              var u = raw[k];
              if (typeof u !== 'string' || !u) continue;
              try { u = new URL(u, location.origin).href; } catch (e) {}
              if (/^https?:\\/\\//i.test(u)) images.push(u);
            }
            var category = it.category || null;
            if (category && typeof category === 'object') category = category.name || null;
            window.__primerkaCardSent = true;
            window.ReactNativeWebView.postMessage(JSON.stringify({
              ok: true,
              title: it.name || '',
              brand: brand,
              category: category,
              images: images
            }));
            return;
          }
        }
      } catch (e) {}
    })(); true;`;

  const probe = useCallback(() => {
    if (settled.current) return;
    web.current?.injectJavaScript(inject);
  }, [inject]);

  return (
    <View style={styles.hidden} pointerEvents="none">
      <WebView
        ref={(ref) => {
          web.current = ref as unknown as { injectJavaScript: (js: string) => void } | null;
          if (!timer.current && ref) {
            timer.current = setInterval(() => probe(), 1400);
          }
        }}
        source={{ uri: url }}
        onMessage={handleMessage}
        injectedJavaScript={inject}
        onLoadEnd={() => probe()}
        onError={() => finish({ ok: false, reason: 'network' })}
        onHttpError={() => finish({ ok: false, reason: 'http' })}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled
        sharedCookiesEnabled
        originWhitelist={['*']}
        style={styles.web}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', left: -2, top: -2, width: 1, height: 1, opacity: 0 },
  web: { width: 1, height: 1 },
});
