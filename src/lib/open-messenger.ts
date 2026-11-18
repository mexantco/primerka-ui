import * as Linking from 'expo-linking';

import type { AuthChannel } from '@/lib/api';

/** На iOS надёжнее tg://, чем https://t.me/ (нужен LSApplicationQueriesSchemes). */
export async function openMessengerDeepLink(httpsUrl: string, channel: AuthChannel): Promise<void> {
  if (channel === 'telegram') {
    try {
      const u = new URL(httpsUrl);
      const bot = u.pathname.replace(/^\//, '');
      const start = u.searchParams.get('start') ?? '';
      if (bot) {
        const tg = `tg://resolve?domain=${bot}${start ? `&start=${encodeURIComponent(start)}` : ''}`;
        const can = await Linking.canOpenURL(tg);
        if (can) {
          await Linking.openURL(tg);
          return;
        }
      }
    } catch {
      /* откроем https */
    }
  }
  await Linking.openURL(httpsUrl);
}