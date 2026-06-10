#!/bin/sh
# Container ishga tushganda yt-dlp ni avtomatik yangilaymiz.
# Bu Instagram/YouTube extractor o'zgarishlariga moslashish uchun muhim.
# Yangilanish muvaffaqiyatsiz bo'lsa (internet yo'q va h.k.) — eski versiya bilan davom etamiz.

echo "🔄 yt-dlp yangilanmoqda..."
if yt-dlp -U 2>&1; then
  echo "✅ yt-dlp yangilandi: $(yt-dlp --version)"
else
  echo "⚠️  yt-dlp yangilanmadi, mavjud versiya bilan davom etyapmiz: $(yt-dlp --version)"
fi

exec "$@"
