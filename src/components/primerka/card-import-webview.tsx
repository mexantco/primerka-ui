import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { dbg } from '@/lib/debug-log';
import type { WebviewMarketplace } from '@/lib/wb-url';

/** Карточка, разобранная на устройстве: серверу остаётся её сохранить. */
export type ImportedCard = {
  marketplace: WebviewMarketplace;
  url: string;
  title: string;
  brand: string | null;
  category: string | null;
  images: string[];
};

/** Один шаг разбора: уходит в консоль, на сервер и в текст ошибки. */
export type CardImportTrace = Record<string, unknown>;

type Props = {
  url: string;
  marketplace: WebviewMarketplace;
  /** Трасса отдаётся вместе с результатом: по ней видно путь до карточки. */
  onCard: (card: ImportedCard, trace: CardImportTrace[]) => void;
  /** reason — машинный код шага, на котором всё встало. */
  onError: (reason: string, trace: CardImportTrace[]) => void;
  onTrace?: (entry: CardImportTrace) => void;
  /** Челлендж обычно укладывается в пару секунд; дольше — считаем, что не вышло. */
  timeoutMs?: number;
};

/**
 * Достаёт карточку маркетплейса из страницы, загруженной настоящим браузером.
 *
 * Серверный HTTP-клиент до страницы не доходит: Lamoda отдаёт заглушку
 * ServicePipe, Ozon — кольцо редиректов `?__rr=`, и оба ставят проверочную куку
 * только исполнением JS. WebView челлендж проходит, после чего мы читаем из той
 * же страницы JSON-LD (@type: Product).
 *
 * Сам WebView не виден пользователю: он отрисован пикселем с нулевой
 * прозрачностью. Ставить `display: none` нельзя — тогда страница не грузится.
 *
 * Каждый шаг пишется в трассу: без неё с телефона не видно, где именно встало —
 * страница не открылась, открылась без разметки или разметка нашлась, но пустая.
 */
export function CardImportWebView({
  url,
  marketplace,
  onCard,
  onError,
  onTrace,
  timeoutMs = 20_000,
}: Props) {
  const web = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const settled = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trace = useRef<CardImportTrace[]>([]);
  const probes = useRef(0);
  const lastStatus = useRef<number | null>(null);
  const finalUrl = useRef<string>(url);
  const lastDiag = useRef<string>('');

  const log = useCallback(
    (entry: CardImportTrace) => {
      trace.current.push(entry);
      dbg(`card-import:${marketplace}`, entry);
      onTrace?.(entry);
    },
    [marketplace, onTrace],
  );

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
      if (result.ok) {
        log({ step: 'card', title: result.card.title.length, images: result.card.images.length });
        onCard(result.card, trace.current);
      } else {
        log({
          step: 'fail',
          reason: result.reason,
          probes: probes.current,
          lastStatus: lastStatus.current,
          lastUrl: finalUrl.current.slice(0, 160),
          lastDiag: lastDiag.current.slice(0, 300),
        });
        onError(result.reason, trace.current);
      }
    },
    [log, onCard, onError, stop],
  );

  useEffect(() => {
    log({ step: 'mount', marketplace, url: url.slice(0, 160), timeoutMs });
    deadline.current = setTimeout(() => finish({ ok: false, reason: 'timeout' }), timeoutMs);
    return () => {
      settled.current = true;
      stop();
    };
    // Один прогон на один импорт: смена url пересоздаёт компонент.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      let payload: {
        ok?: boolean;
        diag?: boolean;
        title?: string;
        brand?: string | null;
        category?: string | null;
        images?: string[];
        url?: string;
        ldjson?: number;
        product?: boolean;
        text?: string;
      };
      try {
        payload = JSON.parse(event.nativeEvent.data);
      } catch {
        log({ step: 'message-broken', raw: String(event.nativeEvent.data).slice(0, 120) });
        return;
      }

      // Диагностика: страница открылась, но карточки в ней может и не быть.
      if (payload?.diag) {
        const diag = JSON.stringify({
          title: (payload.title || '').slice(0, 60),
          ldjson: payload.ldjson ?? 0,
          product: !!payload.product,
          text: (payload.text || '').slice(0, 80),
        });
        if (diag !== lastDiag.current) {
          lastDiag.current = diag;
          log({ step: 'probe', probes: probes.current, ...JSON.parse(diag) });
        }
        return;
      }

      if (!payload?.ok) return; // страница ещё челлендж или карточка без JSON-LD — ждём
      const title = (payload.title || '').trim();
      const images = (payload.images || []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
      if (!title || !images.length) {
        log({ step: 'card-incomplete', hasTitle: !!title, images: images.length });
        return;
      }
      // Короткая ссылка раскрывается редиректом — сохраняем товарный адрес, а не /t/…
      const landed = (payload.url || '').trim();
      const cardUrl = /\/product\//i.test(landed) ? landed.split('?')[0] : url;
      finish({
        ok: true,
        card: {
          marketplace,
          url: cardUrl,
          title,
          brand: (payload.brand || '').trim() || null,
          category: (payload.category || '').trim() || null,
          images,
        },
      });
    },
    [finish, log, marketplace, url],
  );

  // Челлендж успевает перерисовать страницу, поэтому пробуем не один раз.
  // Ответ шлём всегда: без находки — диагностику, чтобы было видно, что на
  // странице на самом деле (заглушка, капча, пустой документ).
  const inject = `
    (function () {
      try {
        if (window.__primerkaCardSent) return;
        var nodes = document.querySelectorAll('script[type="application/ld+json"]');
        var diag = {
          diag: true,
          url: String(location.href).slice(0, 300),
          title: document.title || '',
          ldjson: nodes.length,
          product: false,
          text: ((document.body && document.body.innerText) || '').replace(/\\s+/g, ' ').slice(0, 160)
        };
        for (var i = 0; i < nodes.length; i++) {
          var data = null;
          try { data = JSON.parse(nodes[i].textContent || 'null'); } catch (e) { continue; }
          var items = Array.isArray(data) ? data : [data];
          for (var j = 0; j < items.length; j++) {
            var it = items[j];
            if (!it || it['@type'] !== 'Product') continue;
            diag.product = true;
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
              url: String(location.href),
              title: it.name || '',
              brand: brand,
              category: category,
              images: images
            }));
            return;
          }
        }
        window.ReactNativeWebView.postMessage(JSON.stringify(diag));
      } catch (e) {
        try {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            diag: true, title: 'probe-error', ldjson: -1, text: String(e).slice(0, 120)
          }));
        } catch (e2) {}
      }
    })(); true;`;

  const probe = useCallback(() => {
    if (settled.current) return;
    probes.current += 1;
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
        onLoadStart={() => log({ step: 'load-start' })}
        onLoadEnd={() => {
          log({ step: 'load-end', status: lastStatus.current });
          probe();
        }}
        onNavigationStateChange={(state) => {
          if (state?.url) finalUrl.current = state.url;
          if (!state?.loading) {
            log({ step: 'nav', url: String(state?.url || '').slice(0, 160), title: (state?.title || '').slice(0, 60) });
          }
        }}
        onHttpError={(event) => {
          const status = event?.nativeEvent?.statusCode ?? null;
          lastStatus.current = status;
          log({ step: 'http-error', status, description: String(event?.nativeEvent?.description || '').slice(0, 80) });
        }}
        onError={(event) => {
          log({ step: 'webview-error', description: String(event?.nativeEvent?.description || '').slice(0, 120) });
          finish({ ok: false, reason: 'network' });
        }}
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