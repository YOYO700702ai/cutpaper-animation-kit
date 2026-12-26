# -*- coding: utf-8 -*-
"""疊上剪紙字卡和字幕：有紙邊、有影子、會彈出來。內容寫在 程式/字卡.json：
  {"字卡": [{"字": "糖果王國", "起": 0.4, "訖": 2.6, "高": 0.13, "大小": 110, "底": "黃", "歪": -1}],
   "字幕": [{"字": "胡桃鉗走進來了", "起": 1.2, "訖": 2.8}]}
高＝在畫面的幾成高（0 最上面、1 最下面）；左右＝0 最左邊、1 最右邊，不寫就是中間；底＝白、黃、紅、藍、綠，或 #顏色；歪＝斜幾度
字幕不用寫位置，擋到臉再加「高」，例 "高": 0.2
  python titles.py                    成品/畫面.mp4 → 成品/畫面_有字.mp4
  python titles.py --still 1 2.5      先抽幾格看字的位置，存在 成品/抽格/字_*.jpg"""
import argparse, functools, json, math, subprocess, sys
from multiprocessing import Pool
from pathlib import Path
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont
if not sys.stdout.isatty(): sys.stdout.reconfigure(encoding="utf-8", errors="replace")

FONT = str(Path(__file__).resolve().parents[1] / "font/jf-openhuninn-2.1.ttf")
COLOR = {"白": "#fff6e3", "黃": "#ffd84d", "紅": "#e4745c", "藍": "#b8d0e0", "綠": "#b5d5c2"}
INK, EDGE, Z = "#4f3a2d", np.array([248, 240, 222], np.float32), 2               # 字的顏色、紙邊的顏色、先畫兩倍大再縮，邊才會細
ease = lambda u: (u := min(1, max(0, u))) * u * (3 - 2 * u)
pop = lambda u: 1 + 2.2 * ((u := min(1, max(0, u))) - 1) ** 3 + 1.2 * (u - 1) ** 2    # 衝過頭一點點再回來
font = functools.lru_cache(None)(lambda n: ImageFont.truetype(FONT, n))
move = lambda x, y: np.array([[1, 0, x], [0, 1, y], [0, 0, 1]], np.float64)
def turn(d): c, s = math.cos(math.radians(d)), math.sin(math.radians(d)); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


@functools.lru_cache(None)
def strip(text, size, bg, limit):
    """一張字卡：圓角色紙＋紙邊。回傳（貼圖, 影子）"""
    lines = text.split("\n"); f = font(size * Z); w = max(f.getlength(s) for s in lines) / Z
    if w + size * .84 > limit: return strip(text, int(size * limit / (w + size * .84) * .98), bg, limit)     # 太長就自動縮小
    W, H = round(w + size * .84), round(size * (1.24 * len(lines) + .28)); im = Image.new("RGBA", (W * Z, H * Z)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, W * Z - 1, H * Z - 1), size * .3 * Z, fill=COLOR.get(bg, bg)); ink = "#fffdf8" if bg == "紅" else INK
    for i, s in enumerate(lines): d.text((W * Z / 2, (H / 2 + (i - (len(lines) - 1) / 2) * size * 1.24) * Z), s, font=f, fill=ink, anchor="mm", stroke_width=round(size * Z * .012), stroke_fill=ink)
    a = np.array(im).astype(np.float32); al = a[..., 3:] / 255; pm = np.concatenate([a[..., :3] * al, al * 255], 2); r = 3 * Z
    pm = cv2.copyMakeBorder(pm, 20, 20, 20, 20, cv2.BORDER_CONSTANT)
    ring = cv2.GaussianBlur(cv2.dilate(pm[..., 3], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2)), (0, 0), .8)[..., None] / 255
    pm = np.concatenate([pm[..., :3] + EDGE * ring * (1 - pm[..., 3:] / 255), np.maximum(pm[..., 3:], ring * 255)], 2)
    return np.clip(pm, 0, 255).astype(np.uint8), cv2.GaussianBlur(np.clip(pm[..., 3], 0, 255).astype(np.uint8), (0, 0), 4)


def put(im, card, x, y, s=1, tilt=0, off=(4, 9), dark=.34):
    """先印影子再貼紙"""
    tex, sh = card; h, w = tex.shape[:2]; M = move(x, y) @ turn(tilt) @ np.diag([s / Z, s / Z, 1]) @ move(-w / 2, -h / 2)
    for t, A in ((sh, move(*off) @ M), (tex, M)):
        c = A @ np.array([[0, w, w, 0], [0, 0, h, h], [1, 1, 1, 1]]); x0, y0 = max(0, int(c[0].min()) - 1), max(0, int(c[1].min()) - 1); x1, y1 = min(im.shape[1], int(c[0].max()) + 2), min(im.shape[0], int(c[1].max()) + 2)
        if x1 <= x0 or y1 <= y0: continue
        q = cv2.warpAffine(t, (move(-x0, -y0) @ A)[:2], (x1 - x0, y1 - y0), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR).astype(np.float32); R = np.s_[y0:y1, x0:x1]
        im[R] = im[R] * (1 - q[..., None] / 255 * dark * np.array([.86, .92, 1.0])) if q.ndim == 2 else im[R] * (1 - q[..., 3:] / 255) + q[..., :3]


def draw(job):
    raw, t, W, H, D = job; im = np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(np.float32); k = min(W, H) / 1080
    for c in D.get("字卡", []):
        a, b = c["起"], c["訖"]
        if not a <= t <= b + .16: continue
        u = pop((t - a) / .34); s = (.55 + .45 * u) * (1 - ease((t - b) / .16) if t > b else 1)
        if s > .03: put(im, strip(c["字"], round(c.get("大小", 100) * k), c.get("底", "白"), W * .94), W * c.get("左右", .5), H * c.get("高", .13), s, c.get("歪", 0) + (1 - min(1, u)) * -5)
    for c in D.get("字幕", []):
        if c["起"] <= t < c["訖"]: put(im, strip(c["字"], round((62 if H > W else 50) * k), "白", W * .92), W / 2, H * c.get("高", .72 if H > W else .9) + (1 - min(1, (t - c["起"]) / .1)) * 10, 1, 0, (3, 5), .3)
    return np.clip(im, 0, 255).astype(np.uint8).tobytes()


def probe(f):
    s = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "json", str(f)], capture_output=True, check=True).stdout)["streams"][0]
    a, b = map(int, s["r_frame_rate"].split("/")); return s["width"], s["height"], a / b


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("src", nargs="?", default="成品/畫面.mp4"); p.add_argument("--out"); p.add_argument("--still", nargs="+", type=float); p.add_argument("--project", default="."); a = p.parse_args()
    root = Path(a.project).resolve(); src = root / a.src; f = root / "程式/字卡.json"
    if not src.exists(): sys.exit(f"找不到 {src}，先用 render.py film 算畫面")
    if not f.exists(): sys.exit("還沒有 程式/字卡.json")
    D = json.loads(f.read_text("utf-8")); W, H, fps = probe(src); size = W * H * 3
    if a.still:
        (root / "成品/抽格").mkdir(parents=True, exist_ok=True)
        for t in a.still:
            raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", str(src), "-frames:v", "1", "-vf", "scale=in_color_matrix=bt709:in_range=tv:flags=bicubic+accurate_rnd+full_chroma_int", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
            if len(raw) < size: sys.exit(f"影片沒有第 {t} 秒")
            g = root / f"成品/抽格/字_{t:06.2f}.jpg"; Image.frombytes("RGB", (W, H), draw((raw, t, W, H, D))).save(g, quality=92); print("看這張：", g)
        sys.exit()
    dst = root / (a.out or src.with_name(src.stem + "_有字.mp4")); R = subprocess.Popen(["ffmpeg", "-v", "error", "-i", str(src), "-vf", "scale=in_color_matrix=bt709:in_range=tv:flags=bicubic+accurate_rnd+full_chroma_int", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    E = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", str(dst)], stdin=subprocess.PIPE)
    def frames():
        i = 0
        while len(raw := R.stdout.read(size)) == size: yield raw, i / fps, W, H, D; i += 1
    n = 0
    with Pool(4) as pool:                                                        # 一次拿一小批，才不會把整支影片塞進記憶體
        g = frames()
        while batch := [x for _, x in zip(range(24), g)]:
            for x in pool.map(draw, batch): E.stdin.write(x); n += 1
    E.stdin.close(); E.wait(); print(f"好了：{dst}（{n} 格）")
