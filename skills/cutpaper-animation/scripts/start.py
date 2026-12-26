# -*- coding: utf-8 -*-
"""檢查電腦、開專案資料夾。
  python start.py --check             看少裝什麼
  python start.py 剪紙動畫             開一個專案：分鏡.md、圖、片、程式、聲音、成品
  python start.py 剪紙動畫 --example   開專案，並放進胡桃鉗的範例"""
import argparse, importlib.util, shutil, subprocess, sys
from pathlib import Path
if not sys.stdout.isatty(): sys.stdout.reconfigure(encoding="utf-8", errors="replace")

KIT = Path(__file__).resolve().parents[1]
STARTER = """// 場景：build 是搭景，shots 照 分鏡.md 一鏡一鏡寫。能用的東西見工具包的 references/scene.md
import { makeFilm, lerp, ease, span, step12 } from 'kit';

export default makeFilm({
  size: [1080, 1920],                          // 直式。橫式改成 [1920, 1080]
  async build(w) {
    await w.ground('#f3d9b0');
    // w.place('house_1', { x: 0, z: -8, h: 9, t0: .3 });
    // w.puppet('nut', 4);
  },
  shots: w => [
    [4, (t, u) => { w.mood('day'); }, w.cam({ pos: [0, 3, 24], at: [0, 2, 0], fov: 40 })],
  ],
});
"""


BOARD = """# 分鏡稿：片名（橫式或直式，幾秒，幾幕）

**這支片子在演什麼**：
**方位**：誰在左邊、誰在右邊、往哪邊走

| 幕 | 秒數 | 拍多近 | 開始 → 中間 → 結束 | 臉 | 為什麼要這一鏡 | 字 |
|---|---|---|---|---|---|---|
| 1 | 0～2 |  |  |  |  |  |

**要畫的紙片**
-
"""


def check():
    ok = True
    def say(good, name, fix):
        nonlocal ok; ok &= good; print(("有　" if good else "缺　") + name + ("" if good else "　→　" + fix))
    say(sys.version_info >= (3, 10), f"Python {sys.version.split()[0]}", "要 3.10 以上")
    need = {"numpy": "numpy", "cv2": "opencv-python", "PIL": "pillow", "playwright": "playwright"}; miss = [v for k, v in need.items() if not importlib.util.find_spec(k)]
    say(not miss, "Python 套件", f"{Path(sys.executable).name} -m pip install {' '.join(miss)}")
    say(bool(shutil.which("ffmpeg") and shutil.which("ffprobe")), "FFmpeg", {"win32": "winget install --id Gyan.FFmpeg -e，裝好要重開終端機", "darwin": "brew install ffmpeg"}.get(sys.platform, "用系統的套件管理員裝 ffmpeg"))
    if "playwright" not in miss:
        try:
            from playwright.sync_api import sync_playwright
            with sync_playwright() as p: b = p.chromium.launch(channel="chrome", headless=True); v = b.version; b.close()
            say(True, f"Chrome {v}", "")
        except Exception: say(False, "Chrome", "到 google.com/chrome 下載安裝")
    print("都齊了，可以開始" if ok else "先把缺的裝好"); return ok


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument("folder", nargs="?"); p.add_argument("--check", action="store_true"); p.add_argument("--example", action="store_true"); a = p.parse_args()
    if a.check or not a.folder: sys.exit(0 if check() else 1)
    root = Path(a.folder).resolve()
    for d in ("圖", "片", "程式", "聲音", "成品"): (root / d).mkdir(parents=True, exist_ok=True)
    if a.example:
        for f in (KIT / "example").rglob("*"):
            if f.is_file():
                to = root / f.relative_to(KIT / "example")
                if to.exists(): print("已經有了，不覆蓋：", to.relative_to(root)); continue
                to.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(f, to)
    else:
        if not (root / "分鏡.md").exists(): (root / "分鏡.md").write_text(BOARD, "utf-8")
        for n, s in (("場景.js", STARTER), ("關節.json", "{}\n"), ("切法.json", "{}\n")):
            if not (root / "程式" / n).exists(): (root / "程式" / n).write_text(s, "utf-8")
        for n in ("試關節.js", "試表情.js"):
            if not (root / "程式" / n).exists(): shutil.copy2(KIT / "example/程式" / n, root / "程式" / n)
    print("專案開好了：", root)
