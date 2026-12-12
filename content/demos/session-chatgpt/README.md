# جلسة ChatGPT: العروض العملية

- `raw/`: اللقطات الخام (1536×639، ولقطات khanmigo ‏800×450؛ المقاس يُقرأ من كل صورة) وملفات الخطوات `…__steps.json` (صيغة `build_video.py`: المربع [x0,y0,x1,y1]).
- `blur.json`: مناطق التمويه لكل لقطة (أسماء المحادثات والمشاريع، واسم الحساب وصورته).
- `audio/`: تعليق كل مقطع بصوت المنصة (ElevenLabs، الصوت `EUojVLG1QfxaqqH4ce6s`، النموذج `eleven_v4`)، والنص المنطوق في `…__say.json`.

البناء: `node content/tools/render-demo.mjs content/demos/session-chatgpt skill-15__chatgpt-teacher`
ثم: `bash content/tools/make-lite-media.sh web/public/media/skill-15/lesson-chatgpt-teacher-demo.mp4`

| الفيديو | اللقطات | التعليق |
|---|---|---|
| skill-15__chatgpt-teacher | ✓ (13 و14 لقطة واحدة) | ✓ منشور |
| skill-03__image-prompts | ✓ (09 مكررة من 08) | ✓ منشور |
| skill-15__projects-gpts | ناقصة (تُرفع إلى raw/ عبر GitHub) | لم يبدأ |
| skill-15__khanmigo | ✓ (10، مقاس 800×450، واجهة عربية) | ✓ على الفرع وGitHub Pages (بانتظار نشر Firebase) |

**النطق:** «لماذا تهمّ» تُكتب في نص التوليد بالتشكيل «تَهِمّ» حتى تُنطق صحيحة، ويبقى النص المعروض دون تشكيل.
