# Telegram Video Downloader Bot

YouTube va Instagram videolarini yuklab beruvchi Telegram bot. Docker'da ishlaydi.

## Imkoniyatlari
- **YouTube** — sifat tugmalari (1080p / 720p / 480p / Audio MP3 / Eng yaxshi)
- **Instagram** — darrov eng yuqori sifatda
- Kirishni cheklash (ruxsat etilgan ID lar ro'yxati)
- Hajm limiti tekshiruvi (Telegram 50 MB cheklovi)

## 1. Botni yaratish
1. Telegramda [@BotFather](https://t.me/BotFather) ga yozing
2. `/newbot` buyrug'ini yuboring, nom va username bering
3. Berilgan **tokenni** nusxalang

## 2. Sozlash
```bash
cp .env.example .env
```
`.env` faylini ochib `BOT_TOKEN` ga tokeningizni yozing.

(Ixtiyoriy) Faqat o'zingiz foydalanishi uchun: botga `/start` yozib o'z ID'ingizni bilib oling, keyin `.env` dagi `ALLOWED_USERS` ga yozing.

### Barcha sozlamalar (`.env`)

| O'zgaruvchi | Standart | Izoh |
|---|---|---|
| `BOT_TOKEN` | — | **Majburiy.** BotFather'dan olingan token. |
| `ALLOWED_USERS` | *(bo'sh)* | Ruxsat etilgan Telegram ID lar, vergul bilan. Bo'sh = hamma foydalanadi. |
| `MAX_SIZE_MB` | `50` | Yuboriladigan fayl hajmi limiti. Oddiy bot API 50 MB dan oshira olmaydi. |
| `INSTAGRAM_COOKIES` | `/app/cookies/instagram.txt` | Instagram cookies fayli yo'li (container ichida). |
| `SOCKET_TIMEOUT` | `30` | yt-dlp tarmoq timeout (soniya). |
| `DOWNLOAD_RETRIES` | `3` | yt-dlp qayta urinishlar soni. |

## 3. Ishga tushirish (Docker)
```bash
docker compose up -d --build
```

Bot doimo ishlaydi va **kompyuter qayta yoqilganda avtomatik ishga tushadi** (`restart: always` tufayli — Docker Desktop/daemon ham startupda yoqilishi kerak).

## Foydali buyruqlar
```bash
docker compose logs -f       # loglarni ko'rish
docker compose restart       # qayta ishga tushirish
docker compose down          # to'xtatish
docker compose up -d --build # kod o'zgargandan keyin qayta build
```

## Instagram cookies (TAVSIYA ETILADI)

Instagram 2024-yildan boshlab autentifikatsiyasiz so'rovlarni qattiq cheklaydi. Cookies'siz ko'p videolar SSL timeout yoki "CSRF token" xatosi bilan ishlamasligi mumkin.

### Cookies'ni qanday olish (2 daqiqa)

1. **Brauzeringizda Instagram'ga kiring** (Chrome / Firefox / Brave)
2. **Get cookies.txt LOCALLY** extensionni o'rnating:
   - [Chrome Web Store](https://chromewebstore.google.com/detail/get-cookiestxt-locally/cclelndahbckbenkjhflpdbgdldlbecc)
   - [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/get-cookies-txt-locally/)
3. `instagram.com` sahifasida ekstension iconini bosing → **Export** → `instagram.com_cookies.txt` yuklanadi
4. Faylni `./cookies/instagram.txt` deb nomlab loyiha papkasiga joylang
5. Botni qayta ishga tushiring: `docker compose restart`

Loglarda `🍪 Instagram cookies topildi` ko'rinsa — tayyor.

> **Xavfsizlik**: cookies fayli sizning Instagram sessiyangizni o'z ichiga oladi. `.gitignore` ga qo'shing va hech kim bilan baham ko'rmang!

## Eslatma
- Telegram bot API oddiy holatda **50 MB** gacha fayl yuboradi. Katta videolar uchun pastroq sifat (480p) yoki audio tanlang.
- yt-dlp container har ishga tushganda **avtomatik yangilanadi** (`entrypoint.sh` orqali). YouTube/Instagram extractor o'zgarishlariga qo'lda intervention'siz moslashadi.
- Cookies vaqti-vaqti bilan eskirishi mumkin (Instagram'dan logout qilsangiz). Ishlamay qolsa — yangidan eksport qiling.

## Texnologiyalar
Node.js 20 · [node-telegram-bot-api](https://github.com/yagop/node-telegram-bot-api) · [yt-dlp](https://github.com/yt-dlp/yt-dlp) · ffmpeg · Docker

## Tuzilma
```
tg-downloader-bot/
├── bot.js               # Bot logikasi: havola → format tanlash → yuklash → yuborish
├── entrypoint.sh        # Har startda yt-dlp ni yangilaydi
├── Dockerfile
├── docker-compose.yml
├── .env.example         # Sozlamalar namunasi (nusxalab .env qiling)
└── cookies/             # Instagram cookies shu yerga (git'ga tushmaydi)
```
