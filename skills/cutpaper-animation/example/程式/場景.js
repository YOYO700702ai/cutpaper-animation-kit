// 範例：糖果王國站起來 → 胡桃鉗走進來揮揮手 → 天黑了
import { makeFilm, lerp, clamp, ease, out, span, step12 } from 'kit';

export default makeFilm({
  size: [1080, 1920],

  // ---------- 搭景：t0 是第幾秒從地上站起來，後面的先、前面的後 ----------
  async build(w) {
    await w.ground('圖/candy.jpg');
    for (const [x, z, h] of [[-26, -74, 17], [28, -76, 18], [2, -66, 13]]) w.place('hill_3', { x, z, h, far: true });
    for (const [x, z, h] of [[-22, -44, 9], [24, -46, 9], [2, -40, 7]]) w.place('hill_4', { x, z, h, far: true });
    w.float('sky_1', { x: -15, y: 25, z: -64, h: 7 }); w.float('sky_2', { x: 14, y: 31, z: -68, h: 8 });
    w.place('castle_1', { x: 0, z: -24, h: 15.5, t0: .15, th: .8 });
    for (const [n, x, z, h, t0] of [
      ['sweet_1', -9.6, -11, 8.6, .4], ['sweet_3', 9.8, -11.5, 8.4, .5],          // 後排：大棒棒糖、棉花糖樹
      ['sweet_2', -6.2, -4.6, 6, .7], ['sweet_1', 6.6, -5, 6.4, .8],              // 中排
      ['sweet_5', -4.9, -1.4, 2.8, 1], ['sweet_8', 5.2, -1.6, 2.5, 1.05], ['sweet_6', -4.6, 3.2, 1.4, 1.2],   // 前排小東西
    ]) w.place(n, { x, z, h, t0 });
    w.puppet('nut', 4.8);
    w.moon = w.prop('sky_4', { h: 7, th: .4, shadow: false });
  },

  // ---------- 分鏡：[到第幾秒, 這一刻誰在做什麼, 鏡頭] ----------
  shots(w) {
    const wave = t => 104 + Math.sin(step12(t) * 12) * 18;                       // 舉手揮
    const talk = t => [1, 2, 1, 0][Math.floor(step12(t) * 5) % 4];               // 沒有旁白時，嘴巴隨便動。有旁白就改用 w.mouth()
    return [
      // 第一鏡：布景一片一片站起來
      [2, t => { w.mood('candy'); }, w.cam({ pos: [0, 5, 31], at: [0, 3.4, -6], pos2: [0, 4, 28], at2: [0, 2.8, -5], fov: 42 })],

      // 第二鏡：走進來，停下來揮手
      [5, t => {
        w.mood('candy');
        const go = span(t, 2, 3.7), stop = clamp((t - 3.7) / .2);
        w.act('nut', {
          x: lerp(-7.5, 0, go), z: 1.6,
          walk: go < 1 ? t * 2.3 : null, amp: 24,                                // 腳跟著動
          aR: lerp(6, wave(t), stop), frontR: stop > .1,
          talk: stop > .3 ? talk(t) : 0,
        });
      }, w.cam({ pos: [0, 3, 25], at: [0, 1.7, 0], pos2: [0, 2.6, 22], at2: [0, 1.5, 0], fov: 40 })],

      // 第三鏡：變成晚上，月亮升起來
      [8.5, t => {
        const n = ease(span(t, 5, 6));
        w.mood('candy', 'night', n);
        w.act('nut', { x: 0, z: 1.6, aR: 104 + Math.sin(step12(t) * 6) * 10, frontR: true, y: n > .4 ? Math.abs(Math.sin(step12(t) * 6)) * .16 : 0, talk: 1 });
        w.put(w.moon, { x: 9, y: lerp(10, 22, out(span(t, 5, 6.2))), z: -52, r: 8 });
        w.twinkle({ x: 0, y: 9, z: -30, w: 26, h: 16, n: 30, s: 1.1 * n });
      }, w.cam({ pos: [0, 2.6, 22], at: [0, 1.5, 0], pos2: [0, 3, 24], at2: [0, 1.9, 0], fov: 40 })],
    ];
  },
});
