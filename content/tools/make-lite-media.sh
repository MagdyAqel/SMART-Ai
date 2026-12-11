#!/usr/bin/env bash
# نسخ خفيفة من فيديوهات المنصة لضعف الإنترنت (طلب من طلبة غزة، ديسمبر 2026):
#   <اسم>.lite.mp4  : 480p بنحو 250 كيلوبت/ث (أصغر بنحو ٨ مرات من الأصل)، والعروض العملية ‎-demo‎ بـ 720p
#   <اسم>.audio.mp3 : صوت فقط 32 كيلوبت/ث (أصغر بنحو ٣٠ مرة)
# يتخطى ما أُنتج سابقاً وكان أحدث من الأصل. الاستخدام: bash content/tools/make-lite-media.sh [ملفات...]
set -euo pipefail
cd "$(dirname "$0")/../.."
files=("$@")
[ ${#files[@]} -eq 0 ] && mapfile -t files < <(git ls-files 'web/public/media/*.mp4' | grep -vE '\.lite\.mp4$')
for f in "${files[@]}"; do
  base="${f%.mp4}"
  # العروض العملية (لقطات شاشة بنصوص صغيرة): 720p بنحو 450 كيلوبت/ث لتبقى مقروءة
  if [[ "$f" == *-demo.mp4 ]]; then h=720; rate=450k; buf=900k; else h=480; rate=260k; buf=520k; fi
  if [ ! "$base.lite.mp4" -nt "$f" ]; then
    ffmpeg -nostdin -v error -y -i "$f" -vf "scale=-2:$h" -c:v libx264 -preset slow -crf 30 -maxrate $rate -bufsize $buf \
      -profile:v main -r 24 -g 96 -c:a aac -ac 1 -b:a 40k -movflags +faststart "$base.lite.tmp.mp4" && mv "$base.lite.tmp.mp4" "$base.lite.mp4"
  fi
  if [ ! "$base.audio.mp3" -nt "$f" ]; then
    ffmpeg -nostdin -v error -y -i "$f" -vn -ac 1 -ar 22050 -c:a libmp3lame -b:a 32k "$base.audio.tmp.mp3" && mv "$base.audio.tmp.mp3" "$base.audio.mp3"
  fi
  echo "✓ $f"
done
