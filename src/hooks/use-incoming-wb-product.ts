import * as Linking from 'expo-linking';
import { useShareIntentContext } from 'expo-share-intent';
import { useCallback, useEffect, useRef } from 'react';

import { useConfirm } from '@/components/primerka/confirm-sheet';
import { toastErrorText } from '@/lib/api-message';
import { extractProductUrl, extractWildberriesProductUrl, webviewMarketplaceFor } from '@/lib/wb-url';
import { usePrimerkaStore } from '@/store/primerka-store';

/** Обработка «Поделиться» из маркетплейсов и открытия ссылок catalog/*. */
type SharedHandlers = {
  /** Из галереи пришла картинка: экран сам спросит, товар это или фото человека. */
  onSharedImage?: (uri: string) => void;
  /** Ссылка Lamoda или Ozon: её разбирает скрытый WebView на экране, а не сервер. */
  onSharedCardLink?: (url: string) => void;
};

export function useIncomingWbProduct({ onSharedImage, onSharedCardLink }: SharedHandlers = {}) {
  const { hasShareIntent, shareIntent, resetShareIntent, error } = useShareIntentContext();
  const resolveNewProduct = usePrimerkaStore((s) => s.resolveNewProduct);
  const hydrated = usePrimerkaStore((s) => s.hydrated);
  const confirm = useConfirm();
  const busy = useRef(false);
  const lastUrl = useRef<string | null>(null);

  const handleUrl = useCallback(
    async (raw: string | null | undefined, fromShare = false) => {
      // Lamoda и Ozon отдают страницу только браузеру: их разбирает экран, до
      // сервера карточка не доходит. Решение общее для шеринга и deep link.
      if (onSharedCardLink && webviewMarketplaceFor(raw)) {
        onSharedCardLink(extractProductUrl(raw) ?? (raw ?? '').trim());
        return true;
      }
      const url = extractWildberriesProductUrl(raw);
      if (!url) {
        if (fromShare && raw?.trim()) {
          confirm({
            title: 'Не та ссылка',
            message: 'Из «Поделиться» принимаем товары Wildberries, Lamoda и Ozon.',
            buttons: [{ label: 'Понятно' }],
          });
        }
        return false;
      }
      if (url === lastUrl.current) return true;
      if (busy.current) return true;
      busy.current = true;
      lastUrl.current = url;
      try {
        await resolveNewProduct(url);
        return true;
      } catch (e) {
        confirm({
          title: 'Товар',
          message: toastErrorText(e),
          buttons: [{ label: 'Понятно' }],
        });
        return false;
      } finally {
        busy.current = false;
      }
    },
    [confirm, onSharedCardLink, resolveNewProduct],
  );

  useEffect(() => {
    if (error) {
      confirm({ title: 'Поделиться', message: toastErrorText(error), buttons: [{ label: 'Понятно' }] });
    }
  }, [confirm, error]);

  useEffect(() => {
    if (!hydrated || !hasShareIntent) return;
    // Сначала картинка: из галереи можно поделиться фото, а не ссылкой.
    const files = (shareIntent?.files ?? []) as { path?: string; uri?: string; mimeType?: string }[];
    const image = files.find((f) => {
      const src = f.path || f.uri || '';
      return (f.mimeType ?? '').startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(src);
    });
    const imageUri = image?.path || image?.uri || '';
    if (imageUri && onSharedImage) {
      onSharedImage(imageUri);
      resetShareIntent();
      return;
    }
    const payload = shareIntent?.webUrl || shareIntent?.text || '';
    void (async () => {
      const ok = await handleUrl(payload, true);
      resetShareIntent();
      if (!ok && !extractWildberriesProductUrl(payload) && payload.trim()) {
        /* alert already shown */
      }
    })();
  }, [hydrated, hasShareIntent, shareIntent, handleUrl, resetShareIntent, onSharedImage]);

  useEffect(() => {
    if (!hydrated) return;
    const onUrl = ({ url }: { url: string }) => {
      void handleUrl(url, false);
    };
    void Linking.getInitialURL().then((u) => handleUrl(u, false));
    const sub = Linking.addEventListener('url', onUrl);
    return () => sub.remove();
  }, [hydrated, handleUrl]);
}