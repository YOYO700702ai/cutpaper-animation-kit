# -*- coding: utf-8 -*-
"""聽旁白：找出每一句在第幾秒，順便照音量做出紙偶的嘴型。
  python voice.py                     讀 聲音/旁白（wav、mp3、m4a、flac 都可以）
  python voice.py --start 3.8         影片第 3.8 秒才開始講，前面先搭景。秒數和嘴型都會往後移，mix.py 也會照著晚放
  python voice.py 聲音/我的錄音.mp3 --gap 0.35     停多久算下一句，斷錯了就調這個
寫出 聲音/嘴型.json：lines＝每一句的起訖秒數，mouth＝每秒 12 個嘴型（0 閉、1 半開、2 張開）"""
import argparse, json, subprocess, sys
from pathlib import Path
import numpy as np
if not sys.stdout.isatty(): sys.stdout.reconfigure(encoding="utf-8", errors="replace")

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("file", nargs="?"); p.add_argument("--start", type=float, default=0); p.add_argument("--gap", type=float, default=.3); p.add_argument("--project", default="."); a = p.parse_args()
root = Path(a.project).resolve(); f = root / a.file if a.file else next((q for e in ("wav", "mp3", "m4a", "flac") if (q := root / f"聲音/旁白.{e}").exists()), root / "聲音/旁白.wav")
if not f.exists(): sys.exit(f"找不到旁白：{f}")
SR = 16000; x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout, np.float32)
hop = SR // 100; n = len(x) // hop; e = np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1)); e = np.convolve(e, np.ones(5) / 5, "same")
on = e > max(.004, np.percentile(e, 95) * .06); idx = np.flatnonzero(on); L = []
for i in idx:                                                    # 中間停不到 gap 秒的，算同一句
    if L and i - L[-1][1] <= a.gap * 100: L[-1][1] = i
    else: L.append([i, i])
L = [[round(max(0, s / 100 - .03), 2), round(q / 100 + .06, 2)] for s, q in L if q - s > 12]
M = [0] * (int(len(x) / SR * 12) + 1)
for s, q in L:
    k0, k1 = int(s * 12), min(len(M), int(q * 12) + 1); r = np.array([np.sqrt((x[int(k / 12 * SR):int((k + 1) / 12 * SR)] ** 2).mean() + 1e-12) for k in range(k0, k1)]); top = np.percentile(r, 92) + 1e-9
    v = [0 if w < .13 * top else 1 if w < .58 * top else 2 for w in r]
    for i in range(1, len(v) - 1):                               # 不要一直張著，也不要只閃一格閉嘴
        if v[i - 1] == v[i] == v[i + 1] == 2: v[i] = 1
        if v[i] == 0 and v[i - 1] == 2 and v[i + 1]: v[i] = 1
    M[k0:k1] = v; M[k1 - 1] = 0
k = round(a.start * 12); a.start = k / 12; L = [[round(s + a.start, 2), round(q + a.start, 2)] for s, q in L]; M = [0] * k + M      # 對齊 1/12 秒，嘴型和聲音才不會差半格
(root / "聲音").mkdir(exist_ok=True); (root / "聲音/嘴型.json").write_text(json.dumps(dict(file=f.relative_to(root).as_posix() if f.is_relative_to(root) else str(f), start=a.start, lines=L, mouth=M), ensure_ascii=False), "utf-8")
for i, (s, q) in enumerate(L, 1): print(f"第 {i} 句：{s:.2f}～{q:.2f} 秒")
print(f"旁白到第 {a.start + len(x) / SR:.2f} 秒結束，影片要比這個長一點。句數不對就調 --gap")
