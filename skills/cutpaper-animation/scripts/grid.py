# -*- coding: utf-8 -*-
"""畫格線，用來量關節在哪裡：每片紙的左上角是 0, 0，右下角是 1, 1。
  python grid.py nut_1 nut_2 nut_3      畫在 片/_格線.jpg"""
import argparse, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import json
if not sys.stdout.isatty(): sys.stdout.reconfigure(encoding="utf-8", errors="replace")

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("names", nargs="+"); p.add_argument("--project", default="."); a = p.parse_args(); D = Path(a.project).resolve() / "片"
meta = json.loads((D / "meta.json").read_text("utf-8")); F = ImageFont.truetype(str(Path(__file__).resolve().parents[1] / "font/jf-openhuninn-2.1.ttf"), 22); T = []
for n in a.names:
    if n not in meta: sys.exit(f"沒有紙片 {n}，有的是：{'、'.join(meta)}")
    im = Image.open(D / f"{n}.png").convert("RGB"); m = Image.new("L", im.size); d = ImageDraw.Draw(m); W, H = im.size
    for s in meta[n]["s"]:
        d.polygon([(x * W, y * H) for x, y in s["o"]], fill=255)
        for h in s["h"]: d.polygon([(x * W, y * H) for x, y in h], fill=0)
    k = min(620 / W, 760 / H); w, h = round(W * k), round(H * k); c = Image.new("RGB", (w + 90, h + 80), "white"); c.paste((214, 222, 230), (56, 40, 56 + w, 40 + h)); c.paste(im.resize((w, h)), (56, 40), m.resize((w, h))); g = ImageDraw.Draw(c)
    for i in range(11):
        x, y = 56 + w * i / 10, 40 + h * i / 10; col = (200, 40, 40) if i % 5 == 0 else (60, 90, 130)
        g.line((x, 40, x, 40 + h), fill=col, width=2 if i % 5 == 0 else 1); g.line((56, y, 56 + w, y), fill=col, width=2 if i % 5 == 0 else 1)
        if w > 260 or i % 2 == 0: g.text((x, 26), f".{i}" if 0 < i < 10 else str(i // 10), font=F, fill=col, anchor="mm")
        if h > 260 or i % 2 == 0: g.text((32, y), f".{i}" if 0 < i < 10 else str(i // 10), font=F, fill=col, anchor="mm")
    g.text((56 + w / 2, h + 60), n, font=F, fill="black", anchor="mm"); T.append(c)
S = Image.new("RGB", (sum(t.width for t in T), max(t.height for t in T)), "white"); x = 0
for t in T: S.paste(t, (x, 0)); x += t.width
S.save(D / "_格線.jpg", quality=92); print("看這張：", D / "_格線.jpg")
