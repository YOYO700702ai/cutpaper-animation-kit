// 試表情：每個角色做得出來的表情，一個拍一張，看五官有沒有貼歪。不用改這個檔
//   python render.py still --scene 試表情
import { makeFilm } from 'kit';

const who = w => Object.keys(w.actors).filter(n => w.actors[n].can.length), list = w => [...new Set(who(w).flatMap(n => w.actors[n].can)), '講話'];

export default makeFilm({
  size: [1080, 1080],
  labels: list,
  async build(w) { Object.keys(w.joints).forEach(n => w.puppet(n, 5)); await w.ground('#e9dcc3'); },
  shots: w => {
    const L = list(w), N = who(w); if (!N.length) throw Error('還沒有角色有表情的紙片，照 references/art.md 補畫，再寫進 關節.json');
    return [[L.length, t => {
      w.mood('day'); const f = L[Math.floor(t)];
      N.forEach((n, i) => w.act(n, { x: (i - (N.length - 1) / 2) * 4.6, head: 0, breathe: 0, blink: 0, face: w.actors[n].can.includes(f) ? f : null, talk: f === '講話' ? 2 : 0 }));
    }, w.cam({ pos: [0, 3.9, 4 + N.length * 4.6], at: [0, 3.7, 0], fov: 32 })]];
  },
});
