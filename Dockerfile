FROM node:20-slim

# yt-dlp uchun Python, ffmpeg va sertifikatlarni o'rnatamiz
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    ffmpeg \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/*

# yt-dlp ni o'rnatamiz (eng so'nggi statik build)
RUN curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY bot.js ./

# Entrypoint — har safar container ishga tushganda yt-dlp ni yangilaydi
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# Yuklab olingan fayllar va Instagram cookies uchun papkalar
RUN mkdir -p /downloads /app/cookies
ENV DOWNLOAD_DIR=/downloads

ENTRYPOINT ["/entrypoint.sh"]
CMD ["node", "bot.js"]
