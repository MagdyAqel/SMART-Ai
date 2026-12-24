#!/usr/bin/env python3
"""يمحو مؤشر الفأرة الحقيقي من اللقطات القديمة، لأن أداتي الرسم ترسمان مؤشراً واحداً يتحرك إلى موضع النقر.
(وجود المؤشرين معاً جعل النقر يبدو في غير مكانه: ملاحظة صاحب المشروع، 24 ديسمبر 2026.)

المدخل: content/demos/<جلسة>/cursor.json     { "<img>": [[x, y, w, h], ...] }  مواضع المؤشر في اللقطة الخام
        content/<مهارة>/raw/shots/cursor.json  بالصيغة نفسها
الناتج: clean/<img> بجانب الملف (لا يُحفظ في المستودع، ويُعاد توليده بهذا الأمر)، واللقطة الخام تبقى كما هي.
الاستخدام: python3 content/tools/hide-cursor.py        (يحتاج opencv-python-headless)
"""
import glob
import json
import os

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SHAPE = cv2.imread(os.path.join(HERE, "cursor-shape.png"), 0)  # أبيض مكان السهم


def clean(im, boxes):
    H, W = im.shape[:2]
    mask = np.zeros((H, W), np.uint8)
    for x, y, w, h in boxes:
        if y + h > H:  # رأس مؤشر مقصوص عند الحافة السفلى: نمدّ الصف الذي فوقه إلى أسفل
            y0 = max(1, y - 6)
            x1 = min(W, x + w + 14)
            im[y0:H, max(0, x - 4):x1] = im[y0 - 1:y0, max(0, x - 4):x1]
            continue
        p = max(2, round(w * 0.18))
        s = cv2.copyMakeBorder(cv2.resize(SHAPE, (w, h)), p, p, p, p, cv2.BORDER_CONSTANT, value=0)
        s = cv2.dilate(((s > 90) * 255).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * p + 1, 2 * p + 1)))
        ax, ay = max(0, x - p), max(0, y - p)
        part = s[ay - (y - p):, ax - (x - p):][: H - ay, : W - ax]
        mask[ay:ay + part.shape[0], ax:ax + part.shape[1]] |= part
    return cv2.inpaint(im, mask, 3, cv2.INPAINT_TELEA) if mask.any() else im


for f in sorted(glob.glob(os.path.join(ROOT, "demos", "session-*", "cursor.json")) + glob.glob(os.path.join(ROOT, "*", "raw", "shots", "cursor.json"))):
    d = os.path.dirname(f)
    src = os.path.join(d, "raw") if "session-" in d else d
    os.makedirs(os.path.join(d, "clean"), exist_ok=True)
    m = json.load(open(f, encoding="utf-8"))
    for img, boxes in m.items():
        cv2.imwrite(os.path.join(d, "clean", img), clean(cv2.imread(os.path.join(src, img)), boxes), [cv2.IMWRITE_JPEG_QUALITY, 95])
    print(os.path.relpath(d, ROOT), len(m))
