"""Build a teaching demo (GIF + MP4) from step screenshots.

Usage: python3 build_video.py steps.json out_basename
steps.json: [{"img": path, "hold": seconds, "box": [x0,y0,x1,y1] or null,
              "click": [x,y] or null, "cap": "Arabic caption"}]
"""
import json, sys, subprocess, os
from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
steps = json.load(open(sys.argv[1]))
out = sys.argv[2]
os.makedirs(out + "_frames", exist_ok=True)
font = ImageFont.truetype(FONT, 26)
badge_font = ImageFont.truetype(FONT, 22)
ORANGE = (240, 120, 20)

frames = []

def render_intro(c):
    W, H = 1536, 703
    im = Image.new("RGB", (W, H), (16, 42, 67))
    d = ImageDraw.Draw(im)
    # accent band
    d.rectangle([0, 0, W, 10], fill=ORANGE)
    def rtl(text, y, size, color="white", right=1440):
        f = ImageFont.truetype(FONT, size)
        tw = d.textlength(text, font=f, direction="rtl", language="ar")
        d.text((right - tw, y), text, font=f, fill=color, direction="rtl", language="ar")
        return tw
    def center(text, y, size, color="white"):
        f = ImageFont.truetype(FONT, size)
        tw = d.textlength(text, font=f, direction="rtl", language="ar")
        d.text(((W - tw) / 2, y), text, font=f, fill=color, direction="rtl", language="ar")
    center(c["skill"], 50, 26, (255, 196, 140))
    center(c["title"], 95, 46)
    center(c["tool"], 165, 26, (170, 200, 230))
    d.rounded_rectangle([96, 225, W - 96, 640], radius=22, fill=(24, 58, 92))
    rtl("لماذا تهمّ هذه المهارة في التعليم؟", 248, 34, (255, 196, 140))
    y = 315
    for b in c["why"]:
        d.ellipse([1452, y + 12, 1466, y + 26], fill=ORANGE)
        rtl(b, y, 28)
        y += 68
    return im

for i, s in enumerate(steps, 1):
    if s.get("intro"):
        im = render_intro(s["intro"])
        p = f"{out}_frames/{i:03d}.png"
        im.save(p)
        frames.append((p, s["hold"]))
        continue
    im = Image.open(s["img"]).convert("RGB").resize((1536, 639))
    W, H = im.size
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    if s.get("box"):
        x0, y0, x1, y1 = s["box"]
        # dim everything outside the box
        d.rectangle([0, 0, W, H], fill=(0, 0, 0, 70))
        d.rectangle([x0, y0, x1, y1], fill=(0, 0, 0, 0))
    im = Image.alpha_composite(im.convert("RGBA"), ov)
    if s.get("box"):
        # punch the box back to full brightness
        orig = Image.open(s["img"]).convert("RGBA").resize((1536, 639))
        x0, y0, x1, y1 = s["box"]
        im.paste(orig.crop((x0, y0, x1, y1)), (x0, y0))
    d = ImageDraw.Draw(im)
    if s.get("box"):
        d.rounded_rectangle(s["box"], radius=10, outline=ORANGE, width=4)
    if s.get("click"):
        cx, cy = s["click"]
        for r, a in ((26, 255), (16, 255)):
            d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ORANGE + (a,), width=4)
    # caption bar
    cap = s.get("cap", "")
    bar_h = 64
    canvas = Image.new("RGBA", (W, H + bar_h), (20, 24, 32, 255))
    canvas.paste(im, (0, 0))
    im = canvas
    d = ImageDraw.Draw(im)
    H = H + bar_h
    if cap:
        tw = d.textlength(cap, font=font, direction="rtl", language="ar")
        d.text(((W - tw) / 2, H - bar_h + 15), cap, font=font, fill="white",
               direction="rtl", language="ar")
    # opening link bar: shows where to open the tool
    if s.get("url"):
        bw, bh = 760, 58
        bx, by = 300 + (W - 300 - bw) // 2, 110
        d.rounded_rectangle([bx + 4, by + 4, bx + bw + 4, by + bh + 4], radius=29, fill=(0, 0, 0, 60))
        d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=29, fill="white", outline=ORANGE, width=4)
        uf = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 30)
        lock = "\U0001F512"
        url = s["url"]
        tw = d.textlength(url, font=uf)
        d.text((bx + (bw - tw) / 2, by + 11), url, font=uf, fill=(25, 60, 140))
        lab = "افتح الأداة من الرابط"
        lf = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
        lw = d.textlength(lab, font=lf, direction="rtl", language="ar")
        d.rounded_rectangle([bx + (bw - lw) / 2 - 14, by - 40, bx + (bw + lw) / 2 + 14, by - 6], radius=8, fill=ORANGE)
        d.text((bx + (bw - lw) / 2, by - 37), lab, font=lf, fill="white", direction="rtl", language="ar")
    # step badge (top-left corner of content area)
    d.rounded_rectangle([W - 80, 8, W - 12, 44], radius=8, fill=ORANGE)
    t = str(i)
    d.text((W - 46 - d.textlength(t, font=badge_font) / 2, 13), t,
           font=badge_font, fill="white")
    p = f"{out}_frames/{i:03d}.png"
    im.convert("RGB").save(p)
    frames.append((p, s["hold"]))

# MP4 via concat demuxer
with open(out + "_list.txt", "w") as f:
    for p, h in frames:
        f.write(f"file '{os.path.abspath(p)}'\nduration {h}\n")
    f.write(f"file '{os.path.abspath(frames[-1][0])}'\n")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0",
                "-i", out + "_list.txt", "-vf", "fps=10,format=yuv420p,scale=1536:704",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out + ".mp4"],
               check=True)
# GIF with per-frame durations
imgs = [Image.open(p).convert("RGB") for p, _ in frames]
pal = [im.quantize(colors=256, method=Image.Quantize.MEDIANCUT) for im in imgs]
pal[0].save(out + ".gif", save_all=True, append_images=pal[1:],
            duration=[int(h * 1000) for _, h in frames], loop=0)
print("ok", out)
