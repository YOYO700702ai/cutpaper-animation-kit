// 試關節：把 關節.json 裡的每個角色各擺五個姿勢，看有沒有接歪。不用改這個檔
//   python render.py still 0 1 2 3 4 --scene 試關節
import { makeFilm } from 'kit';

const POSES = [
  { aL: -4, aR: 4, head: 0, talk: 0 },                             // 0 站好
  { aL: -110, aR: 110, head: 0, talk: 2, frontL: true, frontR: true },   // 1 兩手舉高、張嘴：看肩膀有沒有脫開
  { aL: -20, aR: 20, head: 16, talk: 1 },                          // 2 歪頭：看脖子有沒有露出縫
  { aL: 0, aR: 0, head: 0, walk: .75, amp: 24, talk: 0 },          // 3 走路：看腿上面有沒有缺一塊
  { aL: -4, aR: 4, head: 0, talk: 0, blink: 1 },                   // 4 閉眼：看眼皮有沒有對準
];

export default makeFilm({
  size: [1080, 1080],
  async build(w) { w.names = Object.keys(w.joints); w.names.forEach(n => w.puppet(n, 5)); await w.ground('#e9dcc3'); },
  shots: w => {
    const far = 13 + Math.max(0, w.names.length - 1) * 4.6;
    return [[5, t => {
      w.mood('day');
      w.names.forEach((n, i) => w.act(n, { x: (i - (w.names.length - 1) / 2) * 5, breathe: 0, blink: 0, ...POSES[Math.floor(t)] }));
    }, w.cam({ pos: [0, 3, far], at: [0, 2.5, 0], fov: 32 })]];
  },
});
