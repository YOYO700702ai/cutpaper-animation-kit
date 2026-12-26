// 舞台：把切好的紙片做成有真厚度的紙卡，擺到場景裡，打光、拍下每一格
// 紙的紋路、柔和的影子、微縮鏡頭用 paper/ 裡的 papercraft（授權見 paper/LICENSE）；紙厚、關節、分鏡是這個工具包自己的
import * as THREE from 'three';
import { paperTextures, cloneMaterial, paperMaterial, paperLights, enableSoftShadows, fitShadow, PaperPost } from './paper/paperkit-3d.js';
export { THREE, cloneMaterial };

// ---------- 小工具 ----------
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const D2R = Math.PI / 180;                                              // 度 → 弧度
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, u) => a + (b - a) * u;                              // u＝0 是 a，u＝1 是 b
export const ease = u => { u = clamp(u); return u * u * u * (u * (u * 6 - 15) + 10); };   // 慢慢開始、慢慢停
export const out = u => 1 - (1 - clamp(u)) ** 3;                               // 一開始快，最後慢慢停
export const span = (t, a, b) => clamp((t - a) / (b - a));                     // a 秒到 b 秒之間，從 0 走到 1
export const step12 = t => Math.floor(t * 12 + 1e-4) / 12;                     // 一秒只換 12 個姿勢，像用手擺的停格動畫
export const pop = (t, k = 5, w = 8.5) => t <= 0 ? 0 : 1 - Math.exp(-k * t) * (Math.cos(w * t) + k / w * Math.sin(w * t));   // 立起來：衝過頭一點再彈回來
export const rnd = seed => {                                                   // 固定的亂數：同一個 seed 每次都一樣，重算才不會跳
  let a = seed * 2654435761 >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
};

export class Stage {
  // base：專案的根目錄。w、h：畫面大小（點）。light、lens：想微調光或鏡頭時才給
  constructor(base = '/', { w = 1920, h = 1080, fov = 28, shadow = 36, light = {}, lens = {} } = {}) {
    this.base = base;
    const r = this.r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(w, h); document.body.append(r.domElement);
    r.localClippingEnabled = true; r.shadowMap.enabled = true; r.shadowMap.type = THREE.BasicShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(fov, w / h, .5, 400);
    // 燈光：左上方一盞主燈，加上補光和天光。這組數字是實際做片調出來的
    this.lights = paperLights(this.scene, {
      key: '#fff3e2', keyIntensity: 2.95, keyDir: [-.75, 1.05, .75],
      fill: '#f3f3f8', fillIntensity: .82, fillDir: [.4, .35, 1],
      sky: '#e2f1ff', ground: '#d9cdbb', skyIntensity: .72,
      shadowExtent: shadow, mapSize: 4096, distance: 90, ...light });
    enableSoftShadows(this.lights.key, { softness: .2, maxPenumbra: .9, minPenumbra: .025 });
    // 鏡頭：遠近微微模糊，看起來像在拍小模型
    this.post = new PaperPost(r, this.scene, this.cam, {
      focusBand: .5, ramp: .5, maxBlur: 9, depthWeight: .95, grain: .012, vignette: .1, exposure: .98,
      tint: [.985, 1.0, 1.035], saturation: 1.02, contrast: 1.06, greenDesat: 0, shadowLift: .02,
      haze: '#d3eef6', hazeStart: 50, hazeEnd: 190, hazeAmount: .3,
      ao: 1.0, aoRadius: 1.1, aoBias: .06, aoTint: '#6b3f22', edgeLine: .12, ...lens });
    this.post.setSize(w, h);
    this.paper = paperTextures(r, { color: '#ffffff', seed: 5, unitsPerTile: 5 });   // 紙的纖維
    this.tex = {}; this.geo = {}; this.mats = {};
  }

  // 讀切好的紙片外框（cut.py 產生的）
  async load() {
    this.meta = await (await fetch(this.base + '片/meta.json')).json();
    this.ld = new THREE.TextureLoader();
  }

  // 先把要用的紙片圖載進來
  async need(...names) {
    await Promise.all(names.filter(n => !this.tex[n]).map(async n => {
      const t = await this.ld.loadAsync(this.base + `片/${n}.png`);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true;
      this.tex[n] = t;
    }));
  }

  // 載一張沒有切的圖（地面、牆面用）。rep＝要不要重複鋪滿
  async image(path, rep) {
    const t = await this.ld.loadAsync(this.base + path);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
    if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  // 素色紙
  flat(color, o = {}) {
    return paperMaterial({ color, map: null, normalMap: this.paper.normalMap, normalScale: .35, side: THREE.DoubleSide, ...o });
  }

  // 一片紙卡。h＝高（單位），或 s＝圖上 1 點是幾單位；pivot＝轉軸在圖上的比例（預設底邊中間）；th＝紙厚
  card(name, { h, s, pivot = [.5, 1], th = .14, edge = '#f3e4c6', tint = '#ffffff', shadow = true, z = 0 } = {}) {
    const m = this.meta[name];
    if (!m) throw Error('沒有紙片 ' + name + '，看一下 片/ 裡的編號對照圖');
    s ??= h / m.h;
    const W = m.w * s, H = m.h * s, key = [name, s.toFixed(5), pivot, th].join();
    let g = this.geo[key];
    if (!g) {
      const at = ([u, v]) => new THREE.Vector2((u - pivot[0]) * W, (pivot[1] - v) * H);
      const shapes = m.s.map(q => { const S = new THREE.Shape(q.o.map(at)); S.holes = q.h.map(k => new THREE.Path(k.map(at))); return S; });
      // 正面
      const front = new THREE.ShapeGeometry(shapes, 1), p = front.attributes.position, uv = front.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + pivot[0], 1 - (pivot[1] - p.getY(i) / H));
      front.translate(0, 0, th / 2);
      // 側邊：沿著外框一段一段圍起來，這就是紙的厚度
      const P = [], N = [];
      for (const q of m.s) for (const line of [q.o, ...q.h]) {
        const L = line.map(at);
        for (let i = 0; i < L.length; i++) {
          const a = L[i], b = L[(i + 1) % L.length], n = new THREE.Vector2(b.y - a.y, a.x - b.x).normalize(), t = th / 2;
          for (const [c, d] of [[a, t], [a, -t], [b, t], [b, t], [a, -t], [b, -t]]) { P.push(c.x, c.y, d); N.push(-n.x, -n.y, 0); }
        }
      }
      const side = new THREE.BufferGeometry();
      side.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      side.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      side.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2));
      // 背面
      const back = front.clone(); back.translate(0, 0, -th);
      g = this.geo[key] = { front, side, back };
    }
    const once = (k, make) => this.mats[k] ??= make();
    const mat = once('m' + name + tint, () => paperMaterial({ color: tint, map: this.tex[name], normalMap: this.paper.normalMap, normalScale: .3 }));
    const backM = once('back', () => this.flat('#d9c19a', { side: THREE.BackSide })), sideM = once('w' + edge, () => this.flat(edge));
    const G = new THREE.Group();
    for (const [ge, ma] of [[g.front, mat], [g.side, sideM], [g.back, backM]]) {
      const me = new THREE.Mesh(ge, ma); me.castShadow = shadow; me.receiveShadow = true; G.add(me);
    }
    G.position.z = z; G.userData = { W, H, mat };
    return G;
  }

  // 放到地上，會從平躺立起來。t0＝第幾秒開始立（預設早就立好了）；hide＝還沒立之前先藏起來，不然會看到它躺在地上
  // t1＝第幾秒倒下去、收起來（換到別的地方時用）
  stand(obj, x, z, { yaw = 0, t0 = -9, t1 = Infinity, y = 0, lift = 0, hide = false } = {}) {
    const o = new THREE.Group(), i = new THREE.Group(), n = this._n = (this._n || 0) + 1;
    o.position.set(x, y, z); o.rotation.y = yaw * D2R; i.add(obj); o.add(i); this.scene.add(o);
    (this.risers ??= []).push(t => {
      const p = t < t1 ? pop(t - t0) : 1 - ease((t - t1) / .4);
      i.rotation.x = -(1 - p) * Math.PI / 2;
      i.position.y = .02 + (1 - clamp(p)) * (.012 * (n % 40)) + lift;          // 躺著的時候一片疊一片，才不會互相穿過去
      o.visible = (!hide || t >= t0) && t < t1 + .4;
    });
    return o;
  }

  // 立體房子：正面用紙片，側牆、屋頂、背牆自動做，像立體書一樣整棟推起來
  // eave＝屋簷在幾成高；in_＝牆比屋頂往內縮幾成；roof、wall＝屋頂和牆的圖（用 image() 載）
  house(name, x, z, { h = 11, d = 7, yaw = 0, t0 = -9, eave = .5, in_ = .09, roof, wall, apex = 1, chim = true, hide = false, t1 = Infinity } = {}) {
    const c = this.card(name, { h, th: .24 }), W = c.userData.W, H = h, o = new THREE.Group(), g = new THREE.Group();
    const bw = W * (1 - 2 * in_), E = H * eave, A = H * apex - .15;
    c.position.z = d / 2 + .12; g.add(c);
    const quad = (a, b, c2, d2, mat, ru, rv) => {
      const ge = new THREE.BufferGeometry(), n = 6, P = [], U = [], I = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const u = i / n, v = j / n, q = a.clone().multiplyScalar((1 - u) * (1 - v)).addScaledVector(b, u * (1 - v)).addScaledVector(c2, u * v).addScaledVector(d2, (1 - u) * v);
        P.push(q.x, q.y, q.z); U.push(u * ru, v * rv);
      }
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i; I.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1); }
      ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      ge.setIndex(I); ge.computeVertexNormals();
      const m = new THREE.Mesh(ge, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m;
    };
    const paper = (t, color) => t?.isMaterial ? t : t ? this.flat('#fff', { map: t, side: THREE.DoubleSide }) : this.flat(color);
    const wm = paper(wall, '#f3d9b0'), rm = paper(roof, '#c9654f');
    const x1 = bw / 2, z1 = d / 2, z0 = -d / 2, ex = W / 2 - .12, slope = (A - E) / (W / 2), ey = E - .1, top = E + (W / 2 - x1) * slope;
    quad(V(x1, 0, z1), V(x1, 0, z0), V(x1, top, z0), V(x1, top, z1), wm, d / 9, 1);
    quad(V(-x1, 0, z0), V(-x1, 0, z1), V(-x1, top, z1), V(-x1, top, z0), wm, d / 9, 1);
    for (const s of [1, -1]) for (const k of [0, .14])
      quad(V(s * ex, ey - k, z1 - .02), V(s * ex, ey - k, z0 - .4), V(0, A - k, z0 - .4), V(0, A - k, z1 - .02), k ? this.flat('#f3e4c6') : rm, d / 6, 1.2);
    quad(V(-x1, 0, z0), V(x1, 0, z0), V(x1, E, z0), V(-x1, E, z0), wm, 1, 1);
    if (chim) {                                                                // 煙囪
      const bx = new THREE.Mesh(new THREE.BoxGeometry(.95, 2.6, .95), this.flat('#e9b48e')), cp = new THREE.Mesh(new THREE.BoxGeometry(1.25, .28, 1.25), this.flat('#fff0d4'));
      bx.position.set(W * .2, A - W * .2 * slope + .7, -d * .12); cp.position.copy(bx.position).setY(bx.position.y + 1.4);
      for (const m of [bx, cp]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    }
    o.position.set(x, 0, z); o.rotation.y = yaw * D2R; o.add(g); this.scene.add(o); g.matrixAutoUpdate = false;
    const n = this._n = (this._n || 0) + 1;
    (this.risers ??= []).push(t => {
      const p = t < t1 ? pop(t - t0, 4.6, 7.6) : 1 - ease((t - t1) / .4), a = p * Math.PI / 2, q = 1 - clamp(p); o.visible = (!hide || t >= t0) && t < t1 + .4;
      g.matrix.makeBasis(V(1, 0, 0), V(0, Math.sin(a) + .004 * q, -Math.cos(a)), V(0, .012 * q, 1)).setPosition(0, .03 + q * .012 * (n % 40) + q * d * .006, 0);
      g.matrixWorldNeedsUpdate = true;
    });
    o.userData = { W, front: d / 2 };
    return o;
  }

  // 拍一格。pos＝鏡頭在哪、at＝看哪裡、fov＝看多寬、focus＝哪裡最清楚（預設就是 at）
  draw(t, { pos, at, fov, focus }) {
    this.risers?.forEach(f => f(this.riseT ? this.riseT(t) : t));
    this.anims?.forEach(f => f(t));
    this.cam.position.copy(pos);
    if (fov) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
    this.cam.lookAt(at);
    this.post.focus.copy(focus ?? at);
    fitShadow(this.lights, V(at.x, 0, at.z - 4));
    this.post.render(t);
  }
}
