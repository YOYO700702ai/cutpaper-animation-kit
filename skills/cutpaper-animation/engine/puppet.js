// 紙偶：把頭、身體、手、腿、嘴巴、眼皮用關節接起來
// 關節位置寫在 程式/關節.json，每個數字怎麼量見 references/joints.md
import { THREE, D2R, clamp, rnd } from './stage.js';

// 表情。brow＝眉毛轉幾度（正的是八字眉，負的是生氣）、up＝眉毛抬多高（身高的幾成）、mouth＝不講話時的嘴、eye＝眼睛
export const FACES = {
  開心: {},
  大笑: { brow: 2, up: .02, mouth: 'open', eye: 'shut' },
  驚喜: { brow: 2, up: .05, mouth: 'half', eye: 'big' },
  嚇到: { brow: 9, up: .06, mouth: 'wow', eye: 'big' },
  擔心: { brow: 13, up: .035, mouth: 'sad' },
  難過: { brow: 17, up: .02, mouth: 'sad' },
  生氣: { brow: -17, up: -.02, mouth: 'sad' },
  想: { brow: -6, up: .025 },
  勇敢: { brow: -11, up: -.005 },
  壞笑: { brow: -15, up: 0 },
};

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
    this.armZ = [armZ('L'), armZ('R')]; this.held = {};
    // 頭，還有黏在頭上的嘴巴、眼皮
    this.head = this.face = sub(n + '_' + c.head, c.neck, c.neckB, .2, { s: s * hk });
    const hp = (u, v) => [(u - c.neck[0]) * headM.w * s * hk, (c.neck[1] - v) * headM.h * s * hk];
    // 五官分不開的角色（側臉的狼、鳥）：每種表情畫一整顆頭，用到時整顆換掉。寫成 ["9", "10"] 就是閉嘴、張嘴各一顆
    this.plain = this.head.userData.k; this.faces = Object.fromEntries(Object.entries(c.faces ?? {}).map(([k, v]) => [k, [v].flat().map(nm => {
      const f = n + '_' + nm; if (!m[f]) throw Error(`關節.json 的「${n}」找不到表情 ${k} 的紙片 ${f}`);
      const g = put(f, { s: s * hk * headM.w / m[f].w, pivot: c.neck }, 0, 0, 0, this.head); g.visible = false; return g;
    })]));
    this.mouth = (c.mouth ?? []).map(([nm, k]) => put(n + '_' + nm, { s: s * k * hk, pivot: [.5, .3], th: .03 }, ...hp(...c.mouthAt), .062, this.head));
    // 表情用的零件：難過嘴、驚訝嘴、左右眉毛、睜大的眼睛
    this.extra = {}; for (const k of ['sad', 'wow']) if (c[k]) this.extra[k] = put(n + '_' + c[k][0], { s: s * c[k][1] * hk, pivot: [.5, .3], th: .03 }, ...hp(c.mouthAt[0], c.mouthAt[1] + (c[k][2] ?? 0)), .064, this.head);
    this.brow = (c.brow ?? []).map(([nm, k, at]) => { const g = put(n + '_' + nm, { s: s * k * hk, pivot: [.5, .5], th: .03 }, ...hp(...at), .08, this.head); g.userData.y0 = g.position.y; return g; });
    this.big = new THREE.Group(); this.head.add(this.big); this.H = H; this.headH = headM.h * s * hk * c.neck[1];
    (c.big ?? []).forEach(([nm, k], i) => put(n + '_' + nm, { s: s * k * hk, pivot: [.5, .5], th: .03 }, ...hp(...c.eyes[i]), .068, this.big));
    this.can = [...new Set([...(c.brow || c.sad || c.wow || c.big ? Object.keys(FACES) : []), ...Object.keys(this.faces)])];      // 這個角色做得出來的表情
    if (c.hair) put(n + '_' + c.hair, { s: s * hk, pivot: c.hairP ?? [.5, .3] }, ...hp(...(c.hairAt ?? [.5, .4])), -.42, this.head);      // 後面的長頭髮：跟著頭動，放在身體後面
    this.lid = new THREE.Group(); this.head.add(this.lid); this.lids = [];
    // 臉的範圍：眼睛再往外一點、嘴巴下面一點。檢查臉有沒有跑出畫面用
    const E = c.eyes ?? [[.35, .5], [.65, .5]], L = Math.min(...E.map(e => e[0])) - .1, R = Math.max(...E.map(e => e[0])) + .1, T = Math.min(...E.map(e => e[1])) - .08, Bm = (c.mouthAt?.[1] ?? .75) + .06;
    this.facePts = [[L, T], [R, T], [L, Bm], [R, Bm]].map(q => new THREE.Vector3(...hp(...q), 0));
    if (c.eyes) {
      for (const [ex, ey] of c.eyes) {                                         // 用膚色蓋住原本張開的眼睛
        const e = new THREE.Mesh(new THREE.CircleGeometry(1, 28), st.flat(c.skin)), [x, y] = hp(ex, ey);
        e.scale.set(c.eyeR[0] * headM.w * s * hk, c.eyeR[1] * headM.h * s * hk, 1); e.position.set(x, y, .05); e.receiveShadow = true; this.lid.add(e);
      }
      const last = c.eyes.at(-1), [cx, cy] = hp((c.eyes[0][0] + last[0]) / 2, (c.eyes[0][1] + last[1]) / 2 + .01);
      if (Array.isArray(c.shut)) c.shut.map(([nm, k], i) => put(n + '_' + nm, { pivot: [.5, .5], th: .03, s: s * k * hk }, ...hp(...c.eyes[i]), .075, this.lid)).forEach(g => this.lids.push(g));      // 閉眼左右各一片
      else if (c.shut) put(n + '_' + c.shut, { pivot: [.5, .5], th: .03, s: s * c.shutK * hk }, cx, cy, .075, this.lid).rotation.z = (c.tilt || 0) * D2R;
    }
    st.scene.add(this.root);
  }

  // 把一片東西黏在某個關節上（例：帽子黏在 head、劍黏在 aR）
  prop(name, o, parent, x, y, z, rot = 0) {
    const k = this.st.card(name, { th: .08, ...o }), g = new THREE.Group();
    g.add(k); g.position.set(x, y, z); g.rotation.z = rot * D2R; parent.add(g); return g;
  }

  // 手上拿東西。side＝'L' 或 'R'；name＝哪一片、h＝多高、r＝歪幾度（正的往左）、pivot＝握在這片的哪裡（預設最下面的中間）
  // 手怎麼舉，東西都是直的；寫 follow: true 就跟著手一起轉（劍、釣竿）。front: true 是放在手的前面
  hold(side, { name, h = 2, r = 0, pivot = [.5, .95], follow = false, front = false, th = .08 }) {
    const arm = this['a' + side], nm = this.c['arm' + side]; if (!nm) throw Error(`「${this.c.sheet}」沒有${side === 'L' ? '左' : '右'}手，不能拿東西`);
    const m = this.st.meta[this.c.sheet + '_' + nm], [su, sv] = this.c['sh' + side], key = [side, name, h, ...pivot].join();
    let g = this.held[key];
    if (!g) {                                                                  // 手掌＝離肩膀最遠的那一段的中間
      const P = m.s.flatMap(q => q.o).map(([u, v]) => [(u - su) * m.w, (sv - v) * m.h]), far = Math.max(...P.map(p => Math.hypot(...p))), Q = P.filter(p => Math.hypot(...p) > far * .82), mid = i => (Math.min(...Q.map(p => p[i])) + Math.max(...Q.map(p => p[i]))) / 2 * this.s;
      g = this.held[key] = new THREE.Group(); g.add(this.st.card(name, { h, pivot, th })); g.position.set(mid(0), mid(1), 0); arm.add(g);
    }
    g.visible = true; g.position.z = front ? .09 : -.09; g.rotation.z = r * D2R - (follow ? 0 : arm.rotation.z + this.torso.rotation.z + this.b.rotation.z); return g;
  }

  // 擺姿勢。角度的單位是度，正的往逆時針（往畫面左邊倒），負的往右
  // talk：嘴型 0 閉、1 半開、2 張開。walk：走路走到哪（每 1＝左右各一步），amp＝腳跨多大，hop＝走路時跳多高
  // face：表情，見上面的 FACES。從一個表情變到另一個寫 ['擔心', '大笑', u]，中間會自己眨一下眼
  // tip：整個人往後倒幾度，90 是躺平
  pose({ x = 0, z = 0, y = 0, yaw = 0, tip = 0, face = null, talk = 0, blink = 0, head = 0, nod = 0, lean = 0, aL = 0, aR = 0, walk = null, amp = 16, hop = .1, faceL = false, breathe = 0 } = {}) {
    const w = walk == null ? 0 : Math.sin(walk * Math.PI * 2);
    this.root.position.set(x, y + .04 + Math.sin(tip * D2R) * .32, z);           // 躺下時墊高一點，後面的手腳才不會陷進地板
    this.root.rotation.set(-tip * D2R, yaw * D2R, 0, 'YXZ');
    this.b.position.y = walk == null ? 0 : Math.abs(w) * hop; this.b.rotation.z = (lean + w * 2) * D2R;
    this.torso.rotation.z = breathe * .5 * D2R;
    if (this.legs) { this.legs[0].rotation.z = w * amp * D2R; this.legs[1].rotation.z = -w * amp * D2R; }
    this.aL.rotation.z = (aL + w * amp * .5) * D2R; this.aR.rotation.z = (aR + w * amp * .5) * D2R;
    this.head.rotation.z = (head - w * 1.5) * D2R;
    this.head.userData.y0 ??= this.head.position.y; this.head.position.y = this.head.userData.y0 + nod;
    this.head.scale.x = faceL ? -1 : 1;                                        // 頭轉向另一邊
    this.look(face, talk, blink);
  }

  look(face, talk, blink) {
    const [a, b, u0] = Array.isArray(face) ? face : [face, face, 1], u = Math.round(clamp(u0) * 4) / 4, now = (u < .5 ? a : b) ?? '開心', get = k => FACES[k ?? '開心'] ?? {};
    for (const k of [a, b]) if (k && k !== '開心' && !this.can.includes(k)) throw Error(`「${this.c.sheet}」做不出「${k}」。` + (this.can.length ? `可以用的表情：${this.can.join('、')}` : '還沒有眉毛、大眼睛、難過和驚訝的嘴這些紙片，照 references/art.md 補畫'));
    this.now = now; const heads = this.faces[now], F = get(now); if (a !== b && u > 0 && u < .75) blink = 1;
    this.plain.visible = !heads; for (const L of Object.values(this.faces)) L.forEach((g, i) => { g.visible = L === heads && i === Math.min(talk, L.length - 1); });
    // 嘴：講話時照嘴型動；難過的時候不會咧嘴笑，改用驚訝嘴縮小、放大
    const E = this.extra, M = this.mouth; let m = M[talk]; for (const g of [...M, ...Object.values(E)]) { g.visible = false; g.scale.setScalar(1); }
    if (!talk) m = { sad: E.sad, wow: E.wow ?? M[2], half: M[1], open: M[2] }[F.mouth] ?? M[0];
    else if (F.mouth === 'sad' && E.wow) (m = E.wow).scale.setScalar(talk === 1 ? .74 : 1);
    else if (F.mouth === 'wow' && talk === 2 && E.wow) m = E.wow;
    if (m) m.visible = !heads;
    const mix = k => (get(a)[k] ?? 0) * (1 - u) + (get(b)[k] ?? 0) * u;
    this.brow.forEach((g, i) => { g.visible = !heads; g.rotation.z = (i ? -1 : 1) * mix('brow') * D2R; g.position.y = g.userData.y0 + mix('up') * this.H * (this.c.browK ?? 1); });
    const shut = (F.eye === 'shut' && !(a !== b && u < .5)) || (!!blink && F.eye !== 'big') || (a !== b && u > 0 && u < .75);
    const smile = F.mouth !== 'sad' && F.mouth !== 'wow'; for (const g of this.lids) g.rotation.z = smile ? 0 : Math.PI;      // 閉眼是往上拱的笑眼；難過、害怕時倒過來，才不會像在笑
    this.lid.visible = shut && !heads; this.big.visible = F.eye === 'big' && !shut && !heads;
  }
}

// 大約 3 秒眨一次眼，每個角色錯開。seed 給不同的數字就會不同步
export const blinkAt = (t, seed) => {
  const k = Math.floor(t / 3.1 + seed * .37), r = rnd(k * 97 + seed * 13 + 5)(), u = (t / 3.1 + seed * .37 - k) * 3.1;
  return u > r * 2.4 + .2 && u < r * 2.4 + .36;
};
