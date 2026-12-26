# 剪紙動畫工具包

讓 Codex 幫你做剪紙動畫：畫紙片、剪下來、接關節、排動作、接成影片。不用 AI 影片模型，角色和動作都可以一直改。

![範例：糖果王國站起來，胡桃鉗走進來揮手，天黑了](demo.jpg)

## 安裝

把這句貼給 Codex：

> 幫我裝這個技能，之後做剪紙動畫都用它：https://github.com/YOYO700702ai/cutpaper-animation-kit

裝好沒反應，把 Codex 關掉重開。Claude Code 也可以用。

電腦裡要有 Chrome。Python、FFmpeg 沒有的話，請 Codex 幫你裝。

## 先跑一次範例

> 用剪紙動畫技能開一個「剪紙動畫」資料夾，放進胡桃鉗範例，算成影片給我看

能看到上面那支影片，就代表都裝好了。

## 做自己的

> 用剪紙動畫技能，幫我做一隻會揮手的小狐狸，直式，8 秒

它會一步一步做，每一步把圖給你看。看到不對的直接說：「左肩再往裡面一點」「走慢一點」「改成晚上」。

## 裡面有什麼

| 檔案 | 做什麼 |
|---|---|
| `SKILL.md`、`references/` | 給 Codex 看的做法 |
| `scripts/start.py` | 檢查電腦、開專案資料夾 |
| `scripts/cut.py` | 把一張圖切成一片一片 |
| `scripts/grid.py` | 畫格線，量關節在哪裡 |
| `scripts/voice.py` | 找出旁白每一句在第幾秒，做嘴型 |
| `scripts/render.py` | 一格一格算成影片 |
| `scripts/titles.py` | 疊剪紙字卡和字幕 |
| `scripts/mix.py` | 合旁白、配樂、紙的聲音 |
| `engine/` | 紙片、紙偶、燈光、鏡頭的程式 |
| `example/` | 胡桃鉗範例 |

## 授權

這份工具包用 MIT 授權，可以免費使用、修改。裡面用到的開源工具各有自己的授權檔，分享時請一起留著：

- `engine/paper/`：紙的紋路、影子、鏡頭，來自 papercraft（MIT）
- `engine/three/`：three.js（MIT）
- `font/`：jf open 粉圓（SIL OFL 1.1）
