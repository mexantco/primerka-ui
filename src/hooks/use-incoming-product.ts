import * as Linking from 'expo-linking';
import { useShareIntentContext } from 'expo-share-intent';
import { useCallback, useEffect, useRef } from 'react';

import { useConfirm } from '@/components/primerka/confirm-sheet';
import { toastErrorText } from '@/lib/api-message';
import { extractProductUrl } from '@/lib/product-url';
import { usePrimerkaStore } from '@/store/primerka-store';

/** Обработка «Поделиться» и открытия ссылок на товар (Wildberries, Lamoda). */
export function useIncomingProduct() {
  const { hasShareIntent, shareIntent, resetShareIntent, error } = useShareIntentContext();
  const resolveNewProduct = usePrimerkaStore((s) => s.resolveNewProduct);
  const hydrated = usePrimerkaStore((s) => s.hydrated);
  const confirm = useConfirm();
  const busy = useRef(false);
  const lastUrl = useRef<string | null>(null);

  const handleUrl = useCallback(
    async (raw: string | null | undefined, fromShare = false) => {
      const url = extractProductUrl(raw);
      if (!url) {
        if (fromShare && raw?.trim()) {
          confirm({
            title: 'Не та ссылка',
            message:
              'Принимаем ссылки на товары Wildberries (catalog/...) и Lamoda (/p/...), ' +
              'а не на подборку. Ozon пока не поддерживаем — там фото вещи можно загрузить вручную.',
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
    [confirm, resolveNewProduct],
  );

  useEffect(() => {
    if (error) {
      confirm({ title: 'Поделиться', message: toastErrorText(error), buttons: [{ label: 'Понятно' }] });
    }
  }, [confirm, error]);

  useEffect(() => {
    if (!hydrated || !hasShareIntent) return;
    const payload = shareIntent?.webUrl || shareIntent?.text || '';
    void (async () => {
      await handleUrl(payload, true);
      resetShareIntent();
    })();
  }, [hydrated, hasShareIntent, shareIntent, handleUrl, resetShareIntent]);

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