---
name: cutpaper-animation
description: "做剪紙動畫、紙雕風格動畫、紙偶影片：先畫紙片，切成一片一片，接上關節，排動作，再一格一格算成影片。不用 AI 影片模型，角色和場景可以一直改。使用者說「剪紙動畫」「紙雕動畫」「紙偶」「紙片會動」「像剪紙那樣的影片」「立體書那種動畫」「讓紙片站起來」「幫紙偶接關節」，或想把一張角色圖變成會走路、揮手、講話的紙偶，就用這個技能，即使沒說「技能」兩個字。直式、橫式都可以。"
---

# 剪紙動畫

用 three.js 把紙片做成有厚度、有影子的紙偶，再用 Chrome 一格一格拍下來。程式都放好了，先用現成的，不要重寫。

下面的 `KIT` 是這個 SKILL.md 所在的資料夾。指令都在**專案資料夾**裡執行（就是有「圖、片、程式、聲音、成品」的那一層）。

## 跟使用者怎麼配合

使用者多半不會寫程式。指令由你跑，**每做完一步就把圖拿給他看**，用白話說這一步做了什麼、要看哪裡，他說好再往下。他只想看成品的話，就自己檢查完再交。

一次只改他說的那個地方。改動作先抽幾格給他看，不要每次都算整支。

## 開始

```
python KIT/scripts/start.py --check               看少裝什麼，缺的幫他裝好
python KIT/scripts/start.py 剪紙動畫               開專案資料夾
python KIT/scripts/start.py 剪紙動畫 --example     開專案，放進胡桃鉗範例
```

第一次用，或不確定能不能跑，先開範例算一次。範例會動，後面有問題就是素材或場景的事。

## 1 畫紙片

會動的地方都要分開畫，畫成一整個人手就抬不起來。照 [references/art.md](references/art.md) 的規格畫，存成 `圖/<名字>.png`，背景透明。名字用英文，例 `nut`。

畫完先自己看：片數對不對、有沒有兩片黏在一起、頭上是不是多畫了嘴巴。不對就重畫那一張，不要用程式硬修。

## 2 剪下來

```
python KIT/scripts/cut.py            全部切
python KIT/scripts/cut.py nut        只切這張
python KIT/scripts/cut.py nut --key  背景是單一顏色、不是透明的
```

打開 `片/_編號_<名字>.jpg` 看，一個紅框只能有一片。紙片的名字是 `<圖名>_<編號>`，例 `nut_1`。

- 兩片在同一框：畫的時候黏住了，回第 1 步重畫
- 小片不見了：在 `程式/切法.json` 把 `min` 調小
- 兩隻閉著的眼睛要算同一片、腿要從身體切開：也寫在 `切法.json`，寫法見 [references/joints.md](references/joints.md)

## 3 接關節

```
python KIT/scripts/grid.py nut_1 nut_2 nut_3 nut_4       畫格線，看關節在哪裡
python KIT/scripts/render.py still 0 1 2 3 4 --scene 試關節    五個姿勢各拍一張
```

照格線把位置寫進 `程式/關節.json`，每個項目的意思見 [references/joints.md](references/joints.md)。再看 `成品/抽格/_一覽.jpg`：手舉高時肩膀有沒有脫開、歪頭時脖子有沒有縫、走路時腿上面有沒有缺一塊、眼皮有沒有對準。

沒有手腳的角色（魚、雲、球）不用接關節，用 `w.prop` 整片動就好。

## 4 排動作

場景寫在 `程式/場景.js`：`build` 是搭景，`shots` 是分鏡。能用的東西和座標怎麼算，見 [references/scene.md](references/scene.md)；照著 `KIT/example/程式/場景.js` 改最快。

```
python KIT/scripts/render.py still 1 2.5 4     抽這幾秒看
```

有旁白的話**先聽旁白再排動作**，不然對不上：

```
python KIT/scripts/voice.py                    列出旁白每一句在第幾秒，順便做好嘴型
python KIT/scripts/voice.py --start 3.8        影片第 3.8 秒才開始講，前面留給搭景、走進來
```

它只知道第幾秒有人講話，不知道講什麼。先跟使用者要旁白稿，對照句子排動作，字幕也照稿子打。

看圖時檢查：腳有沒有踩在地上、臉有沒有被手或布景擋住、手有沒有超出畫面、有沒有超過 1 秒整個畫面不動。

## 5 接成影片

```
python KIT/scripts/render.py film              整支算成 成品/畫面.mp4
python KIT/scripts/render.py film --from 3 --to 6    只重算這一段來看
python KIT/scripts/titles.py                   疊字卡和字幕（程式/字卡.json），→ 畫面_有字.mp4
python KIT/scripts/mix.py                      合旁白、配樂、紙聲，→ 成品.mp4
```

- 不要字就跳過 `titles.py`；沒有任何聲音就跳過 `mix.py`，`畫面.mp4` 就是成品
- 旁白和配樂要使用者自己準備，放進「聲音」資料夾，檔名「旁白」「配樂」。沒有的話問他要自己錄還是先不放，不要自己去網路抓音樂
- 字卡、字幕、音效的寫法，看 `titles.py` 和 `mix.py` 最上面的說明
- 直式影片下面大約四分之一會被播放器的按鈕蓋住，臉和字不要放那裡

交片前從成品抽幾格看，並確認長度和聲音都在。

## 會用到別人的東西

紙的紋路、影子、鏡頭（`engine/paper/`）是開源的 papercraft，立體畫面（`engine/three/`）是 three.js，字型（`font/`）是 jf open 粉圓。授權檔都在各自的資料夾裡，複製或分享時要一起留著。
