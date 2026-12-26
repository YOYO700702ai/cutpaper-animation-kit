# -*- coding: utf-8 -*-
"""切紙片：把一整張圖切成一片一片，順便記下每片的外框（後面靠外框做出紙的厚度）。
在專案資料夾裡執行：
  python cut.py              圖/ 裡所有背景透明的圖都切
  python cut.py nut tree     只切 圖/nut.png、圖/tree.png
  python cut.py nut --key    背景不是透明的（洋紅、綠色這種單一顏色）先去背再切
切好的放在 片/，先打開 片/_編號_nut.jpg 看有沒有切錯。
個別圖要調的寫在 程式/切法.json，例 {"nut": {"min": 300, "merge": [[8, 9]]}}，說明見 references/joints.md"""
import argparse, json, sys
from pathlib import Path
import cv2, numpy as np
from PIL import Image
if not sys.stdout.isatty(): sys.stdout.reconfigure(encoding="utf-8", errors="replace")

RED, FONT = (220, 30, 30), cv2.FONT_HERSHEY_SIMPLEX


def key_out(rgb):
    """單一顏色的背景去掉。背景色看四個邊；邊緣的顏色改用紙片裡面最近的顏色，才不會留一圈底色"""
    a = rgb.astype(np.float32)
    bg = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)]), 0)
    dist = np.linalg.norm(a - bg, axis=2)
    alpha = np.clip((dist - 28) / 60, 0, 1)
    return np.dstack([a, cv2.GaussianBlur(alpha, (0, 0), .6) * (alpha > .02) * 255])


def fill_edge(rgb, solid):
    """邊緣的顏色往外推，免得紙片邊露出黑邊或底色"""
    _, lab = cv2.distanceTransformWithLabels((1 - solid).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    y, x = np.where(solid > 0); lut = np.zeros((lab.max() + 1, 3), np.float32); lut[lab[y, x]] = rgb[y, x]
    return np.where(solid[..., None] > 0, rgb, lut[lab])


def outline(ct, W, H):
    """外框修平滑一點，存成 0～1 的比例"""
    p, k = ct[:, 0].astype(np.float32), 5
    if len(p) > 40: p = np.stack([np.convolve(np.r_[p[-k:, d], p[:, d], p[:k, d]], np.ones(2 * k + 1) / (2 * k + 1), "valid") for d in (0, 1)], 1)
    p = cv2.approxPolyDP(p.reshape(-1, 1, 2).astype(np.float32), .7, True)[:, 0]
    return [[round(float(x) / W, 5), round(float(y) / H, 5)] for x, y in p]


def save(folder, name, q, A, x0, y0, pad, big):
    """存一片，回傳它的大小、在原圖的位置、外框"""
    solid = (A > .9).astype(np.uint8)
    if solid.sum() > 4000: solid = cv2.erode(solid, np.ones((3, 3)))
    if not solid.any(): solid = (A > .4).astype(np.uint8)
    rgb = cv2.resize(fill_edge(q[..., :3], solid), None, fx=big, fy=big, interpolation=cv2.INTER_LANCZOS4)
    rgb = np.clip(rgb + .5 * (rgb - cv2.GaussianBlur(rgb, (0, 0), 1.5)), 0, 255)
    A2 = cv2.GaussianBlur(cv2.resize(A.astype(np.float32), None, fx=big, fy=big, interpolation=cv2.INTER_CUBIC), (0, 0), 1.4)
    H, W = rgb.shape[:2]; cs, tree = cv2.findContours((A2 > .5).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE); shapes = []
    for k, ct in enumerate(cs):
        if tree[0][k][3] >= 0 or cv2.contourArea(ct) < 60: continue
        holes = [outline(cs[j], W, H) for j in range(len(cs)) if tree[0][j][3] == k and cv2.contourArea(cs[j]) > 60]
        shapes.append(dict(o=outline(ct, W, H), h=[h for h in holes if len(h) > 2]))
    Image.fromarray(rgb.astype(np.uint8)).save(folder / f"{name}.png", compress_level=4)
    return dict(w=q.shape[1], h=q.shape[0], x=int(x0 - pad), y=int(y0 - pad), s=shapes)


def cut(src, folder, cfg, key):
    name, im = src.stem, Image.open(src)
    img = np.array(im.convert("RGBA")).astype(np.float32)
    if (img[..., 3] < 250).mean() < .05:
        if not key: print(f"跳過 {src.name}：背景不是透明的。單一顏色的背景加 --key 就能去背；整張鋪滿的底圖不用切"); return None
        img = key_out(img[..., :3])
    al = img[..., 3]; big = cfg.get("big", 2 if max(img.shape) < 2600 else 1)
    count, lab, box, mid = cv2.connectedComponentsWithStats((al > 60).astype(np.uint8)); small = cfg.get("min", 300)
    pieces = [i for i in range(1, count) if box[i, 4] > small]
    if not pieces: print(f"{src.name} 沒有找到紙片"); return None
    own = {i: [i] for i in pieces}
    for s in (i for i in range(1, count) if 40 < box[i, 4] <= small):           # 旁邊的小碎片，跟著最近的那一片
        d = lambda i: max(0, box[i, 0] - mid[s][0], mid[s][0] - box[i, 0] - box[i, 2]) + max(0, box[i, 1] - mid[s][1], mid[s][1] - box[i, 1] - box[i, 3])
        near = min(pieces, key=d)
        if d(near) < 40: own[near].append(s)
    rows = []                                                                    # 編號：由上往下一排一排，每排由左到右
    for i in sorted(pieces, key=lambda i: box[i, 1] + box[i, 3] / 2):
        c = box[i, 1] + box[i, 3] / 2
        if rows and c < max(box[k, 1] + box[k, 3] for k in rows[-1]): rows[-1].append(i)
        else: rows.append([i])
    pieces = [i for r in rows for i in sorted(r, key=lambda i: mid[i][0])]
    for group in cfg.get("merge", []):                                           # 合成同一片（例：兩隻閉著的眼睛）
        a, *rest = [pieces[k - 1] for k in group]
        for b in rest: own[a] += own.pop(b)
    pieces = [i for i in pieces if i in own]
    view = (img[..., :3] * al[..., None] / 255 + 205 * (1 - al[..., None] / 255)).astype(np.uint8).copy(); res, pad = {}, 4
    for n, i in enumerate(pieces, 1):
        mask = np.isin(lab, own[i]); ys, xs = np.where(mask); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        q = np.pad(img[y0:y1, x0:x1], ((pad, pad), (pad, pad), (0, 0))); A = q[..., 3] / 255 * np.pad(mask[y0:y1, x0:x1], pad)
        res[f"{name}_{n}"] = save(folder, f"{name}_{n}", q, A, x0, y0, pad, big)
        leg = cfg.get("legs", {}).get(str(n))
        if leg:                                                                  # 身體切成上半身和左右腿；腿的上緣多留一段，藏在衣服後面
            h, w = A.shape; Y, X = np.mgrid[:h, :w]; Y, X = Y / h, X / w
            for t, part in (("u", Y < leg["cut"]), ("L", (Y > leg["top"]) & (X < leg["x"])), ("R", (Y > leg["top"]) & (X >= leg["x"]))):
                A3 = A * part
                if t != "u": A3 = A3 * ((Y > leg["cut"]) | (abs(X - leg["l" if t == "L" else "r"]) < leg["w"]))
                res[f"{name}_{n}{t}"] = save(folder, f"{name}_{n}{t}", q, A3, x0, y0, pad, big)
        cv2.rectangle(view, (int(x0), int(y0)), (int(x1), int(y1)), RED, 3)
        cx, cy = max(28, int(x0)), max(28, int(y0)); cv2.circle(view, (cx, cy), 26, RED, -1)
        (tw, th), _ = cv2.getTextSize(str(n), FONT, 1.1, 3); cv2.putText(view, str(n), (cx - tw // 2, cy + th // 2), FONT, 1.1, (255, 255, 255), 3)
    Image.fromarray(view).save(folder / f"_編號_{name}.jpg", quality=90)
    print(f"{name}：切成 {len(pieces)} 片" + ("，身體另外分出左右腿" if cfg.get("legs") else "")); return res


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("names", nargs="*"); p.add_argument("--key", action="store_true"); p.add_argument("--project", default=".")
    a = p.parse_args(); root = Path(a.project).resolve(); art, out = root / "圖", root / "片"
    if not art.is_dir(): sys.exit(f"這裡沒有「圖」資料夾：{root}")
    out.mkdir(exist_ok=True); f = root / "程式/切法.json"; cfg = json.loads(f.read_text("utf-8")) if f.exists() else {}
    files = [art / f"{n.removesuffix('.png')}.png" for n in a.names] or sorted(art.glob("*.png")); mf = out / "meta.json"
    meta = json.loads(mf.read_text("utf-8")) if mf.exists() else {}
    for src in files:
        if not src.exists(): sys.exit(f"找不到 {src}")
        r = cut(src, out, cfg.get(src.stem, {}), a.key)
        if r is None: continue
        for k in [k for k in meta if k.rsplit("_", 1)[0] == src.stem]:           # 重切時，舊的先清掉
            del meta[k]
            if k not in r: (out / f"{k}.png").unlink(missing_ok=True)
        meta.update(r)
    mf.write_text(json.dumps(meta, ensure_ascii=False), "utf-8"); print("打開 片/_編號_*.jpg 看：一個紅框裡只能有一片")
