const TelegramBot = require('node-telegram-bot-api');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

// ---------- Konfiguratsiya ----------
const TOKEN = process.env.BOT_TOKEN;
if (!TOKEN) {
  console.error('XATO: BOT_TOKEN .env faylida ko\'rsatilmagan!');
  process.exit(1);
}

// Ruxsat etilgan foydalanuvchilar (vergul bilan ajratilgan ID lar).
// Bo'sh bo'lsa — hamma uchun ochiq.
const ALLOWED = (process.env.ALLOWED_USERS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// Telegram bot orqali yuborish limiti odatda 50 MB (oddiy bot uchun).
const MAX_SIZE_MB = parseInt(process.env.MAX_SIZE_MB || '50', 10);

const DOWNLOAD_DIR = process.env.DOWNLOAD_DIR || path.join(os.tmpdir(), 'tg-dl');
if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

// Instagram cookies — ixtiyoriy, lekin tavsiya etiladi
// (Instagram autentifikatsiyasiz ko'p so'rovlarni bloklaydi)
const INSTAGRAM_COOKIES = process.env.INSTAGRAM_COOKIES || '/app/cookies/instagram.txt';
const SOCKET_TIMEOUT = process.env.SOCKET_TIMEOUT || '30';
const DOWNLOAD_RETRIES = process.env.DOWNLOAD_RETRIES || '3';

const bot = new TelegramBot(TOKEN, { polling: true });

// Foydalanuvchi linklarini vaqtincha saqlash (tugma bosilganda kerak bo'ladi)
const pending = new Map(); // key: `${chatId}` -> { url, msgId }

// ---------- Yordamchi funksiyalar ----------
function isAllowed(userId) {
  if (ALLOWED.length === 0) return true;
  return ALLOWED.includes(String(userId));
}

function detectPlatform(url) {
  if (/youtube\.com|youtu\.be|youtube-nocookie\.com/i.test(url)) return 'youtube';
  if (/instagram\.com|instagr\.am/i.test(url)) return 'instagram';
  return null;
}

function extractUrl(text) {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s]+/i);
  return match ? match[0] : null;
}

// yt-dlp ni ishga tushirish (Promise)
function runYtDlp(args, onProgress) {
  return new Promise((resolve, reject) => {
    const proc = spawn('yt-dlp', args);
    let stderr = '';
    proc.stdout.on('data', (d) => {
      const line = d.toString();
      if (onProgress) {
        const m = line.match(/\[download\]\s+([\d.]+)%/);
        if (m) onProgress(parseFloat(m[1]));
      }
    });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr || `yt-dlp ${code} kodi bilan tugadi`));
    });
    proc.on('error', reject);
  });
}

// Eng so'nggi yuklab olingan faylni topish
function findDownloadedFile(prefix) {
  const files = fs.readdirSync(DOWNLOAD_DIR)
    .filter((f) => f.startsWith(prefix))
    .map((f) => ({ f, t: fs.statSync(path.join(DOWNLOAD_DIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return files.length ? path.join(DOWNLOAD_DIR, files[0].f) : null;
}

function cleanup(prefix) {
  try {
    fs.readdirSync(DOWNLOAD_DIR)
      .filter((f) => f.startsWith(prefix))
      .forEach((f) => fs.unlinkSync(path.join(DOWNLOAD_DIR, f)));
  } catch (e) { /* ignore */ }
}

// Platformaga xos qo'shimcha argumentlar
function getPlatformArgs(url) {
  const extra = [];
  if (detectPlatform(url) === 'instagram') {
    // Instagram'ning mobil app_id sessiyani osonroq olishga yordam beradi
    extra.push('--extractor-args', 'instagram:app_id=936619743392459');
    extra.push(
      '--user-agent',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    );
    // Cookies fayli mavjud bo'lsa — autentifikatsiya bilan yuklab olamiz
    if (fs.existsSync(INSTAGRAM_COOKIES)) {
      extra.push('--cookies', INSTAGRAM_COOKIES);
    }
  }
  return extra;
}

// Asosiy yuklab olish va yuborish jarayoni
async function downloadAndSend(chatId, url, formatChoice, statusMsgId) {
  const prefix = `${chatId}_${Date.now()}`;
  const outTemplate = path.join(DOWNLOAD_DIR, `${prefix}.%(ext)s`);

  let formatArgs;
  let isAudio = false;

  switch (formatChoice) {
    case 'audio':
      isAudio = true;
      formatArgs = ['-x', '--audio-format', 'mp3', '--audio-quality', '0'];
      break;
    case '480':
      formatArgs = ['-f', 'bestvideo[height<=480]+bestaudio/best[height<=480]', '--merge-output-format', 'mp4'];
      break;
    case '720':
      formatArgs = ['-f', 'bestvideo[height<=720]+bestaudio/best[height<=720]', '--merge-output-format', 'mp4'];
      break;
    case '1080':
      formatArgs = ['-f', 'bestvideo[height<=1080]+bestaudio/best[height<=1080]', '--merge-output-format', 'mp4'];
      break;
    default: // 'best'
      formatArgs = ['-f', 'bestvideo+bestaudio/best', '--merge-output-format', 'mp4'];
  }

  const args = [
    ...formatArgs,
    ...getPlatformArgs(url),
    '--socket-timeout', SOCKET_TIMEOUT,
    '--retries', DOWNLOAD_RETRIES,
    '-o', outTemplate,
    '--no-playlist',
    '--restrict-filenames',
    url,
  ];

  let lastPct = -1;
  const editStatus = (text) => {
    bot.editMessageText(text, { chat_id: chatId, message_id: statusMsgId }).catch(() => {});
  };

  try {
    editStatus('⏳ Yuklab olinmoqda...');
    await runYtDlp(args, (pct) => {
      const rounded = Math.floor(pct / 10) * 10;
      if (rounded !== lastPct) {
        lastPct = rounded;
        editStatus(`⏳ Yuklab olinmoqda... ${rounded}%`);
      }
    });

    const file = findDownloadedFile(prefix);
    if (!file) throw new Error('Yuklab olingan fayl topilmadi');

    const sizeMB = fs.statSync(file).size / (1024 * 1024);
    if (sizeMB > MAX_SIZE_MB) {
      editStatus(
        `⚠️ Fayl hajmi ${sizeMB.toFixed(1)} MB — Telegram limiti (${MAX_SIZE_MB} MB) dan katta.\n` +
        `Pastroq sifat tanlab ko'ring (masalan 480p) yoki audio.`
      );
      cleanup(prefix);
      return;
    }

    editStatus('📤 Yuborilmoqda...');
    if (isAudio) {
      await bot.sendAudio(chatId, file);
    } else {
      await bot.sendVideo(chatId, file);
    }
    bot.deleteMessage(chatId, statusMsgId).catch(() => {});
  } catch (err) {
    console.error('Yuklab olishda xato:', err.message);
    editStatus(`❌ Xatolik: ${err.message.split('\n')[0].slice(0, 200)}`);
  } finally {
    cleanup(prefix);
  }
}

// ---------- Bot hodisalari ----------
bot.onText(/\/start/, (msg) => {
  if (!isAllowed(msg.from.id)) {
    return bot.sendMessage(msg.chat.id, '⛔ Sizga ruxsat berilmagan.');
  }
  bot.sendMessage(
    msg.chat.id,
    '👋 Salom! Menga YouTube yoki Instagram video havolasini yuboring.\n\n' +
    '• YouTube — sifat tanlash tugmalari chiqadi\n' +
    '• Instagram — darrov eng yuqori sifatda yuklanadi\n\n' +
    `Sizning ID: ${msg.from.id}`
  );
});

bot.on('message', async (msg) => {
  if (msg.text && msg.text.startsWith('/')) return; // buyruqlar alohida

  const chatId = msg.chat.id;
  if (!isAllowed(msg.from.id)) {
    return bot.sendMessage(chatId, '⛔ Sizga ruxsat berilmagan.');
  }

  const url = extractUrl(msg.text);
  if (!url) return; // havola yo'q — e'tibor bermaymiz

  const platform = detectPlatform(url);
  if (!platform) {
    return bot.sendMessage(chatId, '⚠️ Faqat YouTube va Instagram havolalari qo\'llab-quvvatlanadi.');
  }

  if (platform === 'instagram') {
    const status = await bot.sendMessage(chatId, '⏳ Boshlanmoqda...');
    return downloadAndSend(chatId, url, 'best', status.message_id);
  }

  // YouTube — sifat tugmalarini ko'rsatamiz
  pending.set(String(chatId), { url });
  bot.sendMessage(chatId, '🎬 Qaysi formatda yuklab beraman?', {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '1080p', callback_data: 'fmt:1080' },
          { text: '720p', callback_data: 'fmt:720' },
          { text: '480p', callback_data: 'fmt:480' },
        ],
        [
          { text: '🔊 Audio (MP3)', callback_data: 'fmt:audio' },
          { text: '⭐ Eng yaxshi', callback_data: 'fmt:best' },
        ],
      ],
    },
  });
});

bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  if (!isAllowed(query.from.id)) {
    return bot.answerCallbackQuery(query.id, { text: 'Ruxsat yo\'q' });
  }

  const data = query.data || '';
  if (!data.startsWith('fmt:')) return;
  const choice = data.split(':')[1];

  const item = pending.get(String(chatId));
  if (!item) {
    return bot.answerCallbackQuery(query.id, { text: 'Havola eskirgan, qaytadan yuboring.' });
  }
  pending.delete(String(chatId));

  bot.answerCallbackQuery(query.id);
  bot.editMessageReplyMarkup({ inline_keyboard: [] }, {
    chat_id: chatId, message_id: query.message.message_id,
  }).catch(() => {});

  const status = await bot.sendMessage(chatId, '⏳ Boshlanmoqda...');
  downloadAndSend(chatId, item.url, choice, status.message_id);
});

bot.on('polling_error', (e) => console.error('Polling xatosi:', e.message));

console.log('✅ Bot ishga tushdi.');
if (fs.existsSync(INSTAGRAM_COOKIES)) {
  console.log(`🍪 Instagram cookies topildi: ${INSTAGRAM_COOKIES}`);
} else {
  console.log(`⚠️  Instagram cookies topilmadi (${INSTAGRAM_COOKIES}). Ko'p videolar yuklanmasligi mumkin.`);
}
