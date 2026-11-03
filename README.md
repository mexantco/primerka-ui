# Primerka UI (Expo)

React Native + Expo Web клиент для [Primerka](../) demo API.

## Запуск

1. API: из корня репозитория ` .venv/bin/python api_app.py` → http://127.0.0.1:8765
2. UI:

```bash
cd primerka-ui
cp .env.example .env
npm run web
```

Переменная `EXPO_PUBLIC_API_URL` — прод: `https://primerka.justamoment.ru` (см. `.env.example`).

### Android: «Поделиться» из Wildberries

Нужен **dev/production build** (`expo run:android` или EAS), не Expo Go — подключён `expo-share-intent`.

1. В WB откройте товар → **Поделиться** → выберите **Примерка**.
2. Приложение подтянет ссылку и загрузит карточку через `/api/resolve`.

После смены `app.json` / плагинов:

```bash
npx expo prebuild --clean
npm run android
```

Статический `static/index.html` в корне репозитория пока остаётся fallback; основной фронт — этот пакет.
