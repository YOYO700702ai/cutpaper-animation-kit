# -*- coding: utf-8 -*-
"""算畫面：用 Chrome 打開場景，把時間停在每一格，存一張圖，再往前走一格。每秒 24 格。
在專案資料夾裡執行：
  python render.py still 1 2.5 4            抽這幾秒看，存在 成品/抽格/，_一覽.jpg 是拼在一起的
  python render.py film                     整支算成 成品/畫面.mp4（還沒有聲音）
  python render.py film --from 3 --to 6     只重算第 3～6 秒，存成 成品/畫面_3-6.mp4
其他：--scene 場景（用哪個場景檔）、--jobs 3（同時算幾段）、--project 路徑"""
import argparse, base64, functools, http.server, io, subprocess, sys, threading, time
from pathlib import Path
from urllib.parse import quote, unquote
if not sys.stdout.isatty(): sys.stdout.reconfigure(encoding="utf-8", errors="replace")

KIT = Path(__file__).resolve().parents[1]
FPS = 24


BLOCKED = {1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080}      # Chrome 不肯連的埠

class Files(http.server.SimpleHTTPRequestHandler):
    """/_kit/ 開頭的給工具包的檔案，其他的給專案的檔案"""
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".json": "application/json"}

    def translate_path(self, path):
        clean = unquote(path.split("?")[0])
        if clean.startswith("/_kit/"):
            self.directory, path = str(KIT), clean[5:]
        else:
            self.directory, path = str(self.project), clean
        return super().translate_path(quote(path))

    def log_message(self, *a): pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class Shooter:
    """開好場景，要第幾秒就給第幾秒的圖"""
    def __init__(self, project, scene):
        from playwright.sync_api import sync_playwright
        handler = type("H", (Files,), {"project": project})
        http.server.ThreadingHTTPServer.request_queue_size = 128
        while True:                                                                # 系統隨便給的連線埠，剛好是 Chrome 禁用的就換一個
            self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
            if self.server.server_address[1] not in BLOCKED: break
            self.server.server_close()
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        gpu = {"win32": ["--use-angle=d3d11"], "darwin": ["--use-angle=metal"]}.get(sys.platform, [])
        self.pw = sync_playwright().start()
        self.browser = self.pw.chromium.launch(channel="chrome", headless=True, args=["--enable-gpu", "--ignore-gpu-blocklist", *gpu])
        self.page, self.bad = self.browser.new_page(), []
        self.page.on("pageerror", lambda e: self.bad.append(str(e)))
        self.page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and print("Chrome 說：", m.text[:300], flush=True))
        self.page.on("response", lambda r: r.status >= 400 and not unquote(r.url).endswith(("嘴型.json", "favicon.ico")) and self.bad.append("找不到檔案 " + unquote(r.url).split("/", 3)[3]))
        self.page.goto(f"http://127.0.0.1:{self.server.server_address[1]}/_kit/engine/index.html?scene={quote(scene)}")
        for _ in range(1200):
            if self.bad or self.page.evaluate("window.ready===true"): break
            time.sleep(.1)
        else: self.bad.append("等了兩分鐘場景還沒好")
        if self.bad: self.close(); sys.exit("場景有錯：" + self.bad[0])
        self.film = self.page.evaluate("window.film")

    def shot(self, t, quality=.97):
        try: return base64.b64decode(self.page.evaluate("([t,q])=>grab(t,q)", [t, quality]))
        except Exception as e: self.close(); sys.exit(f"第 {t:.2f} 秒畫不出來：{str(e)[:400]}")

    def close(self):
        self.browser.close(); self.pw.stop(); self.server.shutdown()


def still(a, project):
    from PIL import Image, ImageDraw, ImageFont
    s, out = Shooter(project, a.scene), project / "成品/抽格"
    out.mkdir(parents=True, exist_ok=True); L = []
    for t in a.times or [round(s.film["seconds"] * (i + .5) / 6, 2) for i in range(6)]:
        data = s.shot(t, .92); (out / f"{t:06.2f}.jpg").write_bytes(data); L.append((t, Image.open(io.BytesIO(data)).convert("RGB")))
    s.close()
    w, h = L[0][1].size; W = 400 if h > w else 640; H = round(h * W / w); n = min(len(L), 5 if h > w else 3)
    sheet = Image.new("RGB", (W * n, H * -(-len(L) // n)), "white"); d = ImageDraw.Draw(sheet); f = ImageFont.truetype(str(KIT / "font/jf-openhuninn-2.1.ttf"), 26)
    for i, (t, im) in enumerate(L):
        x, y = i % n * W, i // n * H; sheet.paste(im.resize((W, H), Image.LANCZOS), (x, y)); d.text((x + 10, y + 8), f"{t:g} 秒", font=f, fill="white", stroke_width=3, stroke_fill="#333")
    sheet.save(out / "_一覽.jpg", quality=88); print("看這張：", out / "_一覽.jpg")


def part(project, scene, dst, n0, n1):
    s = Shooter(project, scene)
    ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", str(FPS), "-i", "-", "-vf", "scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p", "-c:v", "libx264", "-crf", "15", "-preset", "medium", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-r", str(FPS), str(dst)], stdin=subprocess.PIPE)
    for i in range(n0, n1): ff.stdin.write(s.shot(i / FPS))
    ff.stdin.close(); ff.wait(); s.close()
    if ff.returncode: sys.exit("FFmpeg 接影片失敗")


def film(a, project):
    t0 = time.time(); out = project / "成品"; out.mkdir(exist_ok=True)
    s = Shooter(project, a.scene); end = a.to or s.film["seconds"]; s.close()
    n0, n1 = round(a.start * FPS), round(end * FPS); whole = a.start == 0 and not a.to
    dst = Path(a.out).resolve() if a.out else out / ("畫面.mp4" if whole else f"畫面_{a.start:g}-{end:g}.mp4")
    k = max(1, min(a.jobs, (n1 - n0) // 24)); cut = [n0 + round(i * (n1 - n0) / k) for i in range(k + 1)]; F = [dst.with_name(f"_段{i}.mp4") for i in range(k)]
    P = [subprocess.Popen([sys.executable, "-X", "utf8", __file__, "part", str(cut[i]), str(cut[i + 1]), "--scene", a.scene, "--project", str(project), "--out", str(F[i])]) for i in range(k)]
    if any([p.wait() for p in P]): [f.unlink(missing_ok=True) for f in F]; sys.exit("有一段沒算成功，看上面的訊息")
    lst = dst.with_name("_段.txt"); lst.write_text("".join(f"file '{f.name}'\n" for f in F), "utf-8")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", "-movflags", "+faststart", str(dst)], check=True)
    for f in [*F, lst]: f.unlink()
    print(f"算好了：{dst}（{n1 - n0} 格，{(n1 - n0) / FPS:.1f} 秒的影片，花了 {time.time() - t0:.0f} 秒）")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("mode", choices=["still", "film", "part"]); p.add_argument("times", nargs="*", type=float)
    p.add_argument("--from", type=float, default=0, dest="start"); p.add_argument("--to", type=float)
    p.add_argument("--scene", default="場景"); p.add_argument("--jobs", type=int, default=3); p.add_argument("--out"); p.add_argument("--project", default=".")
    a = p.parse_args(); root = Path(a.project).resolve()
    if not (root / f"程式/{a.scene}.js").exists(): sys.exit(f"這裡不是剪紙動畫的專案資料夾，找不到 程式/{a.scene}.js：{root}")
    if a.mode == "still": still(a, root)
    elif a.mode == "part": part(root, a.scene, Path(a.out), int(a.times[0]), int(a.times[1]))
    else: film(a, root)
