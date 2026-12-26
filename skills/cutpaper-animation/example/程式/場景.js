// 範例：糖果王國站起來 → 胡桃鉗走進來 → 近看他打招呼 → 天忽然黑了 → 抬頭看到星星。照 分鏡.md 寫的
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

  // ---------- 照分鏡一鏡一鏡寫：[到第幾秒, 這一刻誰在做什麼, 鏡頭] ----------
  shots(w) {
    const wave = t => 104 + Math.sin(step12(t) * 12) * 18;                       // 舉手揮
    const talk = t => [1, 2, 1, 0][Math.floor(step12(t) * 5) % 4];               // 沒有旁白時，嘴巴隨便動。有旁白就改用 w.mouth()
    const hop = (t, a, b) => Math.sin(Math.PI * span(step12(t), a, b));          // a～b 秒跳一下
    return [
      // 第一鏡：布景一片一片站起來
      [2, t => { w.mood('candy'); }, w.cam({ pos: [0, 5, 31], at: [0, 3.4, -6], pos2: [0, 4, 28], at2: [0, 2.8, -5], fov: 42 })],

      // 第二鏡：全景，走進來，停下來
      [3.8, t => {
        w.mood('candy');
        const go = span(t, 2, 3.6);
        w.act('nut', { x: lerp(-7.5, 0, go), z: 1.6, walk: go < 1 ? t * 2.3 : null, amp: 24 });       // 腳跟著動
      }, w.cam({ pos: [0, 3, 25], at: [0, 1.7, 0], pos2: [0, 2.6, 22], at2: [0, 1.5, 0], fov: 40 })],

      // 第三鏡：近景。臉先變（驚喜），身體再動（跳一下），最後大笑揮手
      [6, t => {
        w.mood('candy');
        const up = span(step12(t), 4.5, 4.75);
        w.act('nut', {
          x: 0, z: 1.6, y: hop(t, 4.1, 4.4) * .35,
          face: t < 4.5 ? ['開心', '驚喜', span(t, 3.95, 4.15)] : ['驚喜', '大笑', span(t, 4.5, 4.75)],
          aR: lerp(6, wave(t), up), frontR: true, head: Math.sin(step12(t) * 6) * 5 * up,
        });
      }, w.cam({ pos: [.3, 3.9, 10.6], at: [.3, 3.2, 0], pos2: [.3, 3.9, 9.6], at2: [.3, 3.4, 0], fov: 34 })],

      // 第四鏡：全景，天忽然黑了，他往後縮、左看右看
      [7.6, t => {
        const n = ease(span(t, 6.15, 6.6)), s = span(step12(t), 6.4, 6.6);
        w.mood('candy', 'night', n);
        w.act('nut', {
          x: lerp(0, -.5, s), z: 1.6, y: hop(t, 6.4, 6.65) * .4, lean: 6 * s,
          face: ['開心', '嚇到', span(t, 6.35, 6.55)], faceL: t > 6.95 && t < 7.3,
          aL: lerp(-5, -112, s), aR: lerp(5, 112, s), frontL: true, frontR: true,
        });
      }, w.cam({ pos: [0, 2.8, 19], at: [0, 2, 0], pos2: [0, 2.7, 17.5], at2: [0, 2.1, 0], fov: 38 })],

      // 第五鏡：近景，鏡頭放低往上看。月亮升起來，他從擔心變成大笑
      [10, t => {
        const n = ease(span(t, 8, 8.8)), ok = span(step12(t), 8.7, 8.95);
        w.mood('night');
        w.act('nut', {
          x: 0, z: 1.6, y: hop(t, 8.95, 9.2) * .3, lean: lerp(4, 0, ok), head: lerp(6, 10, span(step12(t), 8.1, 8.3)) - 10 * ok,
          face: ['擔心', '大笑', span(t, 8.7, 8.95)],
          aL: lerp(-22, -5, ok), aR: lerp(22, wave(t), ok), frontR: true,
        });
        w.put(w.moon, { x: 7.6, y: lerp(6, 21, out(span(t, 7.9, 9))), z: -52, r: 8 });
        w.twinkle({ x: 0, y: 13, z: -30, w: 26, h: 16, n: 34, s: 1.2 * n });
      }, w.cam({ pos: [0, 2.5, 10.8], at: [0, 3.9, 0], pos2: [0, 2.5, 11.4], at2: [0, 4.1, 0], fov: 38 })],
    ];
  },
});
