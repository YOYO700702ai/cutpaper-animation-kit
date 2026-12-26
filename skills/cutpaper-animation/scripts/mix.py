# -*- coding: utf-8 -*-
"""合聲音：旁白＋配樂＋紙的聲音，跟畫面接成一支影片。有人講話的時候，配樂自動變小聲。
  python mix.py                       用 成品/畫面_有字.mp4（沒有就用 畫面.mp4）→ 成品/成品.mp4
聲音/ 裡有什麼就加什麼，缺哪個都沒關係：
  旁白.wav（或 mp3）、配樂.mp3（或 wav）。旁白從第幾秒開始，照 voice.py --start 給的
  音效.json：[[0.3, "紙"], [2.0, "腳步"]]，第幾秒放什麼。有 紙、剪刀、圖釘、快門、腳步、風；第三個數字可以調大小聲，例 [0.3, "紙", 1.5]"""
import argparse, json, re, subprocess, sys
from pathlib import Path
import numpy as np
if not sys.stdout.isatty(): sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SR = 48000; rng = np.random.default_rng(7)
def load(p, ch): return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-f", "f32le", "-ac", str(ch), "-ar", str(SR), "-"], capture_output=True, check=True).stdout, np.float32).astype(float).reshape(-1, ch).squeeze()
def band(x, lo, hi): X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); return np.fft.irfft(X / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4), len(x))      # 只留某一段高低音
noise = lambda s: rng.normal(0, 1, int(s * SR)); clock = lambda s: np.arange(int(s * SR)) / SR; norm = lambda x: x / np.abs(x).max(); loud = lambda x: np.sqrt((x ** 2).mean() + 1e-12)
# ---------- 用程式做的紙聲，不用另外找音效 ----------
def paper(s=.32): q = clock(s); return norm(band(noise(s), 900, 6500) * np.sin(np.pi * np.minimum(1, q / s)) ** 2 * (1 + .5 * np.interp(q, np.linspace(0, s, 14), rng.normal(0, 1, 14))))
def snip(): q = clock(.2); a = band(noise(.2), 2500, 9000) * np.exp(-((q - .05) / .035) ** 2) * .5; k = q - .1; return norm(a + np.where(k > 0, (band(noise(.2), 1800, 8000) + .5 * np.sin(2 * np.pi * 3150 * q)) * np.exp(-np.maximum(k, 0) / .016), 0))
def tock(f=520): q = clock(.18); return norm(np.sin(2 * np.pi * f * q) * np.exp(-q / .028) + .6 * band(noise(.18), 700, 4000) * np.exp(-q / .008))
def shutter(): q = clock(.16); g = lambda c, w: band(noise(.16), 1200, 7000) * np.exp(-np.maximum(q - c, 0) / w) * (q >= c); return norm(g(.004, .009) + .8 * g(.07, .014))
def wind(s=1.3): q = clock(s); return norm((band(noise(s), 160, 700) + .55 * band(noise(s), 500, 2200) * np.sin(np.pi * q / s) ** 3) * np.minimum(1, q / .18) * np.clip((s - q) / .7, 0, 1) ** 1.4)
SOUND = {"風": (wind, .26), "紙": (paper, .15), "剪刀": (snip, .17), "圖釘": (tock, .22), "快門": (shutter, .2), "腳步": (lambda: tock(210), .1)}

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("video", nargs="?"); p.add_argument("--out", default="成品/成品.mp4"); p.add_argument("--project", default="."); a = p.parse_args(); root = Path(a.project).resolve(); S = root / "聲音"
video = root / a.video if a.video else next((f for f in (root / "成品/畫面_有字.mp4", root / "成品/畫面.mp4") if f.exists()), None)
if not video or not video.exists(): sys.exit("還沒有畫面，先用 render.py film 算")
sec = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)], capture_output=True, check=True).stdout); N = round(sec * SR)
find = lambda n: next((f for e in ("wav", "mp3", "m4a", "flac") if (f := S / f"{n}.{e}").exists()), None); fit = lambda x: np.pad(x[:N], [(0, max(0, N - len(x)))] + [(0, 0)] * (x.ndim - 1))
lip = S / "嘴型.json"; lip = json.loads(lip.read_text("utf-8")) if lip.exists() else {}
voice = root / lip["file"] if lip.get("file") and (root / lip["file"]).exists() else find("旁白"); bgm, fx, used = find("配樂"), S / "音效.json", []
v, m, s = np.zeros(N), np.zeros((N, 2)), np.zeros(N + SR)
if voice:
    x = np.r_[np.zeros(round(lip.get("start", 0) * SR)), load(voice, 1)]; used.append("旁白"); v = fit(x)
    if len(x) > N + SR * .2: print(f"注意：旁白到第 {len(x) / SR:.1f} 秒，比畫面 {sec:.1f} 秒長，後面會被切掉。把分鏡加長")
if fx.exists():
    for t, k, *g in json.loads(fx.read_text("utf-8")):
        if k not in SOUND: sys.exit(f"音效沒有「{k}」，有的是：{'、'.join(SOUND)}")
        make, vol = SOUND[k]; x = make() * vol * (g[0] if g else 1); j = max(0, int(t * SR))
        if j < N: s[j:j + len(x)] += x[:len(s) - j]
    used.append("音效")
s = s[:N]; ref = .1
if voice:
    h = int(.02 * SR); e = np.sqrt(np.convolve(v ** 2, np.ones(h) / h, "same")); on = e > max(.002, np.percentile(e, 95) * .08); q = np.flatnonzero(np.diff(np.r_[0, on, 0].astype(int)))
    for i, j in zip(q[1::2], q[2::2]):
        if j - i < .5 * SR: on[i:j] = True                                       # 句子中間的小停頓，配樂不要忽大忽小
    ref = loud(v[on]); s *= ref / .1
if bgm:
    m = load(bgm, 2); used.append("配樂"); m = np.tile(m, (-(-N // len(m)), 1))[:N]; m *= ref / loud(m.mean(1)); fade = np.ones(N); k = min(N, int(1.2 * SR)); fade[-k:] = np.linspace(1, 0, k) ** 1.5
    if voice:
        w = int(.16 * SR); g = np.clip(np.convolve(np.pad(on.astype(float), w, mode="edge"), np.hanning(w) / np.hanning(w).sum(), "same")[w:-w] * 1.3, 0, 1)
        f = np.fft.rfftfreq(N, 1 / SR); dip = np.fft.irfft(np.fft.rfft(m, axis=0) * (1 - .38 * np.exp(-np.log2(np.maximum(f, 1) / 2200) ** 2))[:, None], N, axis=0)
        m = (m * (1 - g[:, None]) + dip * g[:, None]) * (10 ** (-4.6 / 20) + (10 ** (-13 / 20) - 10 ** (-4.6 / 20)) * g)[:, None]        # 講話時小 13 分貝，並讓出咬字的那段音
    m *= fade[:, None]
if not used: sys.exit("聲音/ 裡沒有旁白、配樂或音效.json，沒有東西可以合")
mix = m + (v + s)[:, None]; wav = S / "_混音.wav"
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "pcm_f32le", str(wav)], input=(mix * .7).astype(np.float32).tobytes(), check=True)
def lufs(f, af="anull"): r = re.findall(r"I:\s+(-?[\d.]+) LUFS", subprocess.run(["ffmpeg", "-hide_banner", "-i", str(f), "-af", af + ",ebur128", "-f", "null", "-"], capture_output=True).stderr.decode("utf-8", "replace")); return float(r[-1]) if r else -70
lim = "alimiter=limit=0.86:attack=3:release=60:level=false"; g = 0
goal = -14 if voice or bgm else -20                                            # -14 LUFS 跟網路影片一樣大聲；只有音效的話小一點，不然每一下都很刺耳
for _ in range(2): g = min(g + goal - lufs(wav, f"volume={g:.2f}dB,{lim}"), 24)
out = root / a.out; out.parent.mkdir(exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-i", str(wav), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", f"volume={g:.2f}dB,{lim}", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)], check=True); wav.unlink()
print(f"好了：{out}（{sec:.1f} 秒，有{'、'.join(used)}）")
if voice and bgm: print(f"講話時人聲比配樂大 {20 * np.log10(loud(v[on]) / loud(m.mean(1)[on])):.0f} 分貝，10 以上就聽得清楚")
