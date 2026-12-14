# Маршруты Ярославля — Планировщик транспорта

Современный PWA-приложение для поиска маршрутов на автобусах, троллейбусах и трамваях Ярославля.

🌐 **Демо:** [yaroslavl-transit.vercel.app](https://yaroslavl-transit.vercel.app) (после деплоя)

## ✨ Особенности

- **Полнофункциональный PWA** — устанавливается на главный экран телефона
- **Офлайн-режим** — кэширует карту и данные маршрутов
- **Умный поиск** — адреса, остановки, улицы с подсказками
- **3 вида транспорта** — автобус, троллейбус, трамвай (включаются/выключаются)
- **RAPTOR-алгоритм** — находит оптимальные маршруты с пересадками
- **Красивый UI** — тёмная/светлая тема, падающий снег, плавные анимации
- **Доступность** — клавиатурная навигация, ARIA, prefers-reduced-motion

## 🚀 Быстрый старт

```bash
# Клонировать и установить
git clone <your-repo>
cd yaroslavl-transit
npm install

# Сгенерировать иконки PWA
npm run generate:icons
# или: node scripts/generate-icons.mjs

# Разработка
npm run dev

# Продакшн-сборка
npm run build
npm run preview
```

## 📦 Деплой (выберите один способ)

### Способ 1: Vercel (рекомендуется, 2 минуты)

1. Залейте код в GitHub
2. Зайдите на [vercel.com](https://vercel.com) → **Add New Project** → Import Git Repository
3. Нажмите **Deploy** — настройки подхватятся из `vercel.json`
4. Готово! Ваш сайт на `https://your-project.vercel.app`

> Для автодеплоя при пуше в main: добавьте в Vercel Settings → Environment Variables:
> - `VERCEL_TOKEN` (создайте в [vercel.com/account/tokens](https://vercel.com/account/tokens))
> - `VERCEL_ORG_ID` и `VERCEL_PROJECT_ID` (возьмите из `.vercel/project.json` после первого деплоя)

### Способ 2: Netlify

1. [app.netlify.com](https://app.netlify.com) → **Add new site** → **Import from Git**
2. Build command: `npm run build` | Publish directory: `dist`
3. Настройки из `netlify.toml` применятся автоматически

### Способ 3: GitHub Pages

```bash
npm run build
# Залейте содержимое dist/ в ветку gh-pages или через настройки репозитория
```

### Способ 4: Любой статический хостинг

Сборка в `dist/` — это просто статические файлы (HTML/CSS/JS). Работает на:
- Cloudflare Pages
- Firebase Hosting
- Surge.sh
- AWS S3 + CloudFront
- Любом веб-сервере (nginx, Apache, Caddy)

## 🛠 Технологии

| Слой | Инструмент |
|------|------------|
| Бандлер | Vite 5 |
| Карта | Leaflet 1.9 + OSM tiles |
| Данные | Overpass API (OSM), Nominatim |
| Алгоритм | RAPTOR (public transport routing) |
| PWA | vite-plugin-pwa (Workbox) |
| Стиль | Vanilla CSS + CSS Variables |
| Язык | ES Modules (нет TypeScript, нужен только браузер) |

## 📁 Структура проекта

```
yaroslavl-transit/
├── index.html              # Точка входа
├── package.json
├── vite.config.js          # Vite + PWA конфиг
├── vercel.json             # Vercel деплой
├── netlify.toml            # Netlify деплой
├── public/
│   ├── favicon.svg
│   └── icons/              # PWA иконки (генерятся скриптом)
├── scripts/
│   └── generate-icons.mjs  # Генерация иконок через canvas
├── src/
│   ├── main.js             # Главный модуль
│   ├── map.js              # Leaflet + отрисовка маршрутов
│   ├── transport.js        # Overpass загрузка + граф остановок
│   ├── geocoder.js         # Nominatim + локальный поиск остановок
│   ├── router.js           # RAPTOR алгоритм
│   ├── snow.js             # Canvas снег
│   ├── pwa.js              # Install prompt
│   └── styles/main.css     # Все стили
└── .github/workflows/      # CI/CD
```

## ⚙️ Переменные окружения (опционально)

Создайте `.env.local` для разработки:

```env
# Переопределить эндпоинты (если нужно)
VITE_OVERPASS_ENDPOINTS=https://overpass-api.de/api/interpreter,https://overpass.kumi.systems/api/interpreter
VITE_NOMINATIM_BASE=https://nominatim.openstreetmap.org
```

## 🎨 Кастомизация темы

Основные цвета в `src/styles/main.css` (CSS-переменные):

```css
:root {
  --accent: #0d5c75;      /* Основной бренд */
  --danger: #c8402f;      /* Акцент "Куда" */
  --success: #2e8f55;     /* Автобус */
  --warning: #d68910;     /* Предупреждения */
}
```

Тёмная тема переключается автоматически по `prefers-color-scheme`.

## 📱 PWA: установка на телефон

- **Android/Chrome/Edge:** меню → «Установить приложение» / «Добавить на главный экран»
- **iOS/Safari:** «Поделиться» → «На экран Домой»
- **Автопромпт:** появится баннер после 2-х посещений

## ⚠️ Важные замечания

1. **HTTPS обязателен** для PWA, геолокации и Service Worker. На `localhost` работает, на `file://` — нет.
2. **Nominatim/Overpass** имеют rate limits (1 запрос/сек). В продакшене рассмотрите прокси или свой инстанс.
3. **Расписаний в OSM нет** — время в пути и ожидание считаются по условным интервалам.
4. **Карта** загружается с `tile.openstreetmap.org` — для высокой нагрузки используйте свой тайловый сервер.

## 📄 Лицензия

MIT — используйте свободно. Данные © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

---

**Сделано с ❤️ для Ярославля**