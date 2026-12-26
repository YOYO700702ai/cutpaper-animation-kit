// 紙偶：把頭、身體、手、腿、嘴巴、眼皮用關節接起來
// 關節位置寫在 程式/關節.json，每個數字怎麼量見 references/joints.md
import { THREE, D2R, rnd } from './stage.js';

export class Puppet {
  // st＝舞台、c＝關節.json 裡這個角色的設定、H＝整個人多高（單位）
  constructor(st, c, H) {
    const m = st.meta, n = c.sheet, U = n + '_' + c.body, hk = c.headK ?? 1, headM = m[n + '_' + c.head], mb = m[U];
    if (!mb || !headM) throw Error(`關節.json 的「${n}」找不到身體或頭的紙片，對一下編號`);
    const s = this.s = H / (mb.h * (1 - c.neckB[1]) + headM.h * hk * c.neck[1]);
    this.st = st; this.c = c; this.root = new THREE.Group(); this.b = new THREE.Group(); this.root.add(this.b);
    const P = (u, v) => [(u - .5) * mb.w * s, (1 - v) * mb.h * s];             // 身體圖上的比例 → 場景裡的位置
    const put = (nm, o, x, y, z, par = this.b) => {
      const k = st.card(nm, { s, th: .09, ...o }), g = new THREE.Group();
      g.add(k); g.position.set(x, y, z); par.add(g); g.userData.k = k; return g;
    };
    // 身體。有切腿的話（切法.json 的 legs），上半身和左右腿分開
    if (m[U + 'u'] && c.hipL && c.hipR) {
      this.legs = [['L', c.hipL], ['R', c.hipR]].map(([k, hip]) => { const [x, y] = P(...hip); return put(U + k, { pivot: hip }, x, y, k === 'L' ? -.1 : -.2); });          // 兩條腿差一張紙的厚度，交叉時才不會疊在一起閃
      this.torso = put(U + 'u', { pivot: [.5, c.hipL[1]] }, 0, P(0, c.hipL[1])[1], 0);
    } else this.torso = put(U, { pivot: [.5, 1] }, 0, 0, 0);
    const ty = this.torso.position.y;
    const sub = (nm, pv, [bu, bv], z, o = {}) => { const [x, y] = P(bu, bv); return put(nm, { pivot: pv, ...o }, x, y - ty, z, this.torso); };
    // 手：armBack 寫到的那隻放在身體後面。沒有手的角色就放一個空的，後面的程式才不用分兩種寫
    const none = () => { const g = new THREE.Group(); this.torso.add(g); return g; }, armZ = k => c.armBack?.includes(k) ? -.09 : .11;
    this.aL = c.armL ? sub(n + '_' + c.armL, c.shL, c.shLb, armZ('L')) : none();
    this.aR = c.armR ? sub(n + '_' + c.armR, c.shR, c.shRb, armZ('R')) : none();
    this.armZ = [armZ('L'), armZ('R')];
    // 頭，還有黏在頭上的嘴巴、眼皮
    this.head = this.face = sub(n + '_' + c.head, c.neck, c.neckB, .2, { s: s * hk });
    const hp = (u, v) => [(u - c.neck[0]) * headM.w * s * hk, (c.neck[1] - v) * headM.h * s * hk];
    this.mouth = (c.mouth ?? []).map(([nm, k]) => put(n + '_' + nm, { s: s * k * hk, pivot: [.5, .3], th: .03 }, ...hp(...c.mouthAt), .062, this.head));
    if (c.hair) put(n + '_' + c.hair, { s: s * hk, pivot: c.hairP ?? [.5, .3] }, ...hp(...(c.hairAt ?? [.5, .4])), -.42, this.head);      // 後面的長頭髮：跟著頭動，放在身體後面
    this.lid = new THREE.Group(); this.head.add(this.lid);
    if (c.eyes) {
      for (const [ex, ey] of c.eyes) {                                         // 用膚色蓋住原本張開的眼睛
        const e = new THREE.Mesh(new THREE.CircleGeometry(1, 28), st.flat(c.skin)), [x, y] = hp(ex, ey);
        e.scale.set(c.eyeR[0] * headM.w * s * hk, c.eyeR[1] * headM.h * s * hk, 1); e.position.set(x, y, .05); e.receiveShadow = true; this.lid.add(e);
      }
      const last = c.eyes.at(-1), [cx, cy] = hp((c.eyes[0][0] + last[0]) / 2, (c.eyes[0][1] + last[1]) / 2 + .01);
      if (c.shut) put(n + '_' + c.shut, { pivot: [.5, .5], th: .03, s: s * c.shutK * hk }, cx, cy, .075, this.lid).rotation.z = (c.tilt || 0) * D2R;
    }
    st.scene.add(this.root);
  }

  // 把一片東西黏在某個關節上（例：帽子黏在 head、劍黏在 aR）
  prop(name, o, parent, x, y, z, rot = 0) {
    const k = this.st.card(name, { th: .08, ...o }), g = new THREE.Group();
    g.add(k); g.position.set(x, y, z); g.rotation.z = rot * D2R; parent.add(g); return g;
  }

  // 擺姿勢。角度的單位是度，正的往逆時針
  // talk：嘴型 0 閉、1 半開、2 張開。walk：走路走到哪（每 1＝左右各一步），amp＝腳跨多大，hop＝走路時跳多高
  pose({ x = 0, z = 0, y = 0, yaw = 0, talk = 0, blink = 0, head = 0, nod = 0, lean = 0, aL = 0, aR = 0, walk = null, amp = 16, hop = .1, faceL = false, breathe = 0 } = {}) {
    const w = walk == null ? 0 : Math.sin(walk * Math.PI * 2);
    this.root.position.set(x, y + .04, z); this.root.rotation.y = yaw * D2R;
    this.b.position.y = walk == null ? 0 : Math.abs(w) * hop; this.b.rotation.z = (lean + w * 2) * D2R;
    this.torso.rotation.z = breathe * .5 * D2R;
    if (this.legs) { this.legs[0].rotation.z = w * amp * D2R; this.legs[1].rotation.z = -w * amp * D2R; }
    this.aL.rotation.z = (aL + w * amp * .5) * D2R; this.aR.rotation.z = (aR + w * amp * .5) * D2R;
    this.head.rotation.z = (head - w * 1.5) * D2R;
    this.head.userData.y0 ??= this.head.position.y; this.head.position.y = this.head.userData.y0 + nod;
    this.head.scale.x = faceL ? -1 : 1;                                        // 頭轉向另一邊
    this.mouth.forEach((m, i) => m.visible = i === talk);
    this.lid.visible = !!blink;
  }
}

// 大約 3 秒眨一次眼，每個角色錯開。seed 給不同的數字就會不同步
export const blinkAt = (t, seed) => {
  const k = Math.floor(t / 3.1 + seed * .37), r = rnd(k * 97 + seed * 13 + 5)(), u = (t / 3.1 + seed * .37 - k) * 3.1;
  return u > r * 2.4 + .2 && u < r * 2.4 + .36;
};
