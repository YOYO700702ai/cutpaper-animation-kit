// 分鏡：場景.js 只要寫「場景裡有什麼」和「第幾秒誰做什麼」，剩下的由這裡處理
import { THREE, Stage, V, D2R, clamp, lerp, ease, out, step12, rnd } from './stage.js';
import { Puppet, blinkAt } from './puppet.js';

// 光線：主燈色、亮度、補光色、亮度、天光色、亮度、天空色、遠方霧色、主燈方向
const SUN = [-.75, 1.05, .75], MOODS = {
  day: ['#fff3e2', 1, '#f3f3f8', 1, '#e2f1ff', 1, '#aee3f3', '#d3eef6', SUN],                       // 白天
  dawn: ['#ffe9c4', 1, '#f7f0f4', 1, '#fff0e0', 1, '#f8d9a8', '#fbe6cc', [.7, .9, .7]],             // 清晨，光從右邊來
  eve: ['#ffe3bd', .98, '#fff0dc', .96, '#ffe6cc', .92, '#2f4f96', '#7a7494', SUN],                 // 晚上的室內，暖燈
  night: ['#d7e0ff', .5, '#cbd6ff', .6, '#b6c8ff', .6, '#2b478c', '#4a64a8', [-.55, 1.1, .75]],     // 夜晚戶外
  candy: ['#fff3ea', 1, '#fdf1fa', 1, '#ffeaf6', 1, '#b9e4fa', '#ffe0f0', SUN],                     // 粉嫩的童話白天
};

class World {
  constructor(st, joints, voice) {
    this.st = st; this.joints = joints; this.voice = voice; this.actors = {}; this.props = []; this.t = 0;
    const L = st.lights; this.base = [L.key.intensity, L.fill.intensity, L.sky.intensity]; st.anims = [];
    this.skyM = st.flat('#aee3f3');
    const s = new THREE.Mesh(new THREE.PlaneGeometry(280, 260), this.skyM); s.position.set(0, 30, -92); st.scene.add(s); this.skyMesh = s;
  }

  // ---------- 搭景（寫在 build 裡） ----------
  // 地面。給顏色（'#f7c9cf'）或圖檔（'圖/candy.jpg'）；repeat＝圖要重複幾次，[1, 1] 就是整張鋪一次
  // t0＝第幾秒從後面滑進來，蓋在原本的地面上（中途換到別的地方時用）
  async ground(what, { repeat = [12, 10], w = 240, d = 200, t0 } = {}) {
    let mat;
    if (what.startsWith('#')) mat = this.st.flat(what);
    else { const t = await this.st.image(what, true); t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(...repeat); mat = this.st.flat('#ffffff', { map: t }); }
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; this.st.scene.add(g);
    if (t0 != null) { g.position.y = .02 * (this.floors = (this.floors ?? 0) + 1); this.st.anims.push(t => { g.visible = t >= t0; g.position.z = lerp(-175, 0, ease((t - t0) / .6)); }); }
    return g;
  }
  // 牆（桌面俯拍、素色背景用）。z＝在多後面
  wall(color, { z = 0, w = 60, h = 60 } = {}) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.st.flat(color)); g.position.set(0, 0, z); g.receiveShadow = true; this.st.scene.add(g); return g;
  }
  // 站在地上的布景。h＝多高、t0＝第幾秒站起來（不寫就是一開始就站好）、far＝遠山遠樹（不投影子）
  // hide＝站起來之前先藏著、t1＝第幾秒倒下收起來
  place(name, { x = 0, z = 0, y = 0, h = 5, yaw = 0, t0 = -9, t1, th = .3, far = false, hide = false } = {}) {
    const c = this.st.card(name, { h, th: far ? .5 : th }); if (far) noShadow(c);
    return this.st.stand(c, x, z, { yaw, t0, t1, hide, y: far ? y - .6 : y });
  }
  // 飄在天上的東西（雲）。drift＝左右飄多遠、t0＝第幾秒從上面降下來、t1＝第幾秒往上收走
  float(name, { x = 0, y = 20, z = -60, h = 6, drift = 2.5, speed = .06, t0 = -9, t1 = Infinity } = {}) {
    const g = new THREE.Group(), i = this.st.anims.length; g.add(noShadow(this.st.card(name, { h, th: .4 }))); g.position.set(x, y, z); this.st.scene.add(g);
    this.st.anims.push(t => { const up = 1 - out((t - t0) / .9) + ease((t - t1) / .6); g.visible = t >= t0 && up < 1; g.position.set(x + Math.sin(t * speed + i) * drift, y + 26 * up, z); }); return g;
  }
  // 紙偶。name＝關節.json 裡的名字、height＝多高
  puppet(name, height = 4) {
    const c = this.joints[name]; if (!c) throw Error(`關節.json 裡沒有「${name}」`);
    return this.actors[name] = new Puppet(this.st, { sheet: name, ...c }, height);
  }
  // 會移動的道具、一片式的角色。先做好藏著，要用的那一鏡再 put 出來。pivot 預設在正中間
  prop(name, { h = 2, pivot = [.5, .5], th = .14, shadow = true } = {}) {
    const g = new THREE.Group(), c = this.st.card(name, { h, pivot, th }); g.add(shadow ? c : noShadow(c)); g.visible = false; this.st.scene.add(g); this.props.push(g); return g;
  }

  // ---------- 演戲（寫在 shots 裡） ----------
  // 角色做動作。沒寫到的會自動有一點點呼吸、晃動和眨眼。所有可以寫的項目見 puppet.js 的 pose
  // face＝表情（puppet.js 的 FACES）；holdL、holdR＝手上拿的東西，例 { name: 'sweet_1', h: 1.9 }，見 puppet.js 的 hold；s＝放大幾倍；frontL、frontR＝true 時那隻手跑到身體前面（揮手、拿東西用），2＝跑到臉前面（摀嘴、遮眼睛）
  act(name, { s = 1, frontL, frontR, holdL, holdR, ...o } = {}) {
    const p = this.actors[name]; if (!p) throw Error(`還沒有做紙偶「${name}」，先在 build 裡寫 w.puppet('${name}')`);
    const k = name.length * 3 + name.charCodeAt(0) % 9, idle = i => Math.sin(step12(this.t) * 1.7 + i) * .5;
    p.root.visible = true;
    p.pose({ blink: blinkAt(this.t, k), head: idle(k) * (o.talk ? 7 : 3), breathe: idle(k + 1) * 2, aL: -5 + idle(k) * 3, aR: 5 + idle(k + 2) * 3, ...o });
    p.root.scale.setScalar(s); const front = v => v > 1 ? .36 : .16; if (frontL) p.aL.position.z = front(+frontL); if (frontR) p.aR.position.z = front(+frontR);
    if (holdL) p.hold('L', holdL); if (holdR) p.hold('R', holdR);
    return p;
  }
  // 把道具放出來。r＝歪幾度、f＝-1 左右翻面、s＝放大幾倍
  put(g, { x = 0, y = 0, z = 0, r = 0, f = 1, s = 1, yaw = 0 } = {}) {
    g.visible = true; g.position.set(x, y + .04, z); g.rotation.set(0, yaw * D2R, r * D2R); g.scale.set(f * s, s, s); return g;
  }
  // 旁白的嘴型（voice.py 做的）。lines＝這個角色講第幾句，例 w.mouth([1, 3])；不寫就是每一句都講
  mouth(lines) {
    const v = this.voice; if (!v) return 0;
    if (lines && !v.lines.some((l, i) => lines.includes(i + 1) && this.t >= l[0] && this.t < l[1])) return 0;
    return v.mouth[Math.floor(this.t * 12 + 1e-3)] ?? 0;
  }
  // 光線。mood('day')，或 mood('day', 'night', u) 從前面慢慢變成後面，u＝0～1
  mood(a = 'day', b = a, u = 0) {
    const A = MOODS[a], B = MOODS[b], L = this.st.lights, col = i => new THREE.Color(A[i]).lerp(new THREE.Color(B[i]), u), num = i => lerp(A[i], B[i], u);
    if (!A || !B) throw Error('沒有這種光線：' + (A ? b : a));
    ['key', 'fill', 'sky'].forEach((k, i) => { L[k].color.copy(col(i * 2)); L[k].intensity = this.base[i] * num(i * 2 + 1); });
    this.skyM.color.copy(col(6)); this.st.post.o.haze = '#' + col(7).getHexString(); this.st.post.apply();
    L.key.position.copy(L.key.target.position).add(V(...A[8]).lerp(V(...B[8]), u).normalize().multiplyScalar(90));
  }
  // 一閃一閃的小紙星星。x、y、z＝中間的位置，w、h＝散開多寬多高，n＝幾顆
  twinkle({ x = 0, y = 8, z = -30, w = 26, h = 15, n = 24, s = 1 } = {}) {
    this.gems ??= Array.from({ length: 60 }, () => {
      const g = new THREE.Group(), q = new THREE.Shape([[0, .5], [.12, .12], [.5, 0], [.12, -.12], [0, -.5], [-.12, -.12], [-.5, 0], [-.12, .12]].map(p => new THREE.Vector2(...p)));
      g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(q, { depth: .06, bevelEnabled: false }), this.st.flat('#ffdc62'))); g.visible = false; this.st.scene.add(g); this.props.push(g); return g; });
    for (let i = 0; i < Math.min(n, 60); i++) {
      const r = rnd(i + 40), u = r(), v = r(), ph = r() * 6, k = Math.sin(this.t * 2.6 + ph);
      if (k > 0) this.put(this.gems[i], { x: x + (u - .5) * w, y: y + v * h, z, s: Math.max(.01, k * s), r: (ph + this.t * .4) / D2R });
    }
  }
  // 下雪：白色小紙片，圓的和六瓣的。n＝幾片（最多 260）、speed＝落得多快、s＝放大幾倍
  // front＝角色站在 z 多少，雪只飄在他後面；再前面的那幾片只飄在畫面兩邊，不會擋到臉
  snow({ n = 180, speed = 1, s = 1, front = 1.2 } = {}) {
    if (!this.flakes) {
      const dot = new THREE.Shape().absarc(0, 0, .26, 0, Math.PI * 2), star = new THREE.Shape(Array.from({ length: 48 }, (_, i) => {
        const a = i / 24 * Math.PI, r = .33 + .17 * Math.cos(a * 6); return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r); }));
      const geo = [star, dot, dot, dot].map(q => new THREE.ExtrudeGeometry(q, { depth: .05, bevelEnabled: false, curveSegments: 10 })), white = this.st.flat('#ffffff');
      this.flakes = Array.from({ length: 260 }, (_, i) => { const g = new THREE.Group(); g.add(new THREE.Mesh(geo[i % 4], white)); g.visible = false; this.st.scene.add(g); this.props.push(g); return g; });
    }
    const wideK = Math.max(1, this.st.cam.aspect * 1.7);                         // 橫式要散得更開
    for (let i = 0; i < Math.min(n, 260); i++) {
      const r = rnd(i + 300), near = i % 18 === 0, z = near ? front + lerp(1.5, 4.5, r()) : lerp(-30, front - .6, r()), q = r(), fy = r(), v = lerp(1.6, 2.8, r()) * speed, a = r() * 6, size = lerp(.45, .8, r());
      const u = clamp((5 - z) / 35), H = lerp(14, 34, u), wide = lerp(12, 34, u) * wideK, fx = near ? (i % 36 ? 1 : -1) * lerp(.3, .5, q) : q - .5;   // 越遠散得越開、越高
      this.put(this.flakes[i], { x: fx * wide + Math.sin(this.t * .9 + a) * .5, y: H - ((fy * H + this.t * v) % H), z, r: Math.sin(this.t * .7 + a) * 50, yaw: Math.sin(this.t * 1.1 + a) * 30, s: size * s * (near ? .6 : z < -12 ? 1.35 : 1) });
    }
  }
  // 鏡頭。pos＝站在哪、at＝看哪裡、fov＝看多寬；寫了 pos2、at2 就會在這一鏡裡慢慢移過去
  cam({ pos = [0, 3, 24], at = [0, 2, 0], pos2 = pos, at2 = at, fov = 30, focus } = {}) {
    return u => { const e = ease(u) * .75 + u * .25, mix = (a, b) => V(...a.map((v, i) => lerp(v, b[i], e))); return { pos: mix(pos, pos2), at: mix(at, at2), fov, focus: focus && V(...focus) }; };
  }

  // 每一格開始前全部收起來，這一鏡有寫到的才會出現
  reset(t) {
    this.t = t; this.mood('day'); for (const g of this.props) g.visible = false;
    for (const p of Object.values(this.actors)) { p.root.visible = false; [p.aL.position.z, p.aR.position.z] = p.armZ; for (const g of Object.values(p.held)) g.visible = false; }
  }
}
const noShadow = g => { g.traverse(k => { if (k.isMesh) k.castShadow = k.receiveShadow = false; }); return g; };

// size：[寬, 高]，直式 [1080, 1920]、橫式 [1920, 1080]
// build：搭景。shots：分鏡，一鏡寫成 [這一鏡到第幾秒, t => { 這一刻誰在做什麼 }, 鏡頭]
// labels：試拍用，每一秒的名字
export function makeFilm({ size = [1920, 1080], build, shots, labels, stage = {} }) {
  return async base => {
    const json = async (f, need) => { const r = await fetch(base + f); if (r.ok) return r.json(); if (need) throw Error('找不到 ' + f); return null; };
    const st = new Stage(base, { w: size[0], h: size[1], ...stage }); await st.load();
    const w = new World(st, await json('程式/關節.json') ?? {}, await json('聲音/嘴型.json'));
    await st.need(...Object.keys(st.meta)); await build(w);
    const list = typeof shots === 'function' ? shots(w) : shots;
    const at = t => {
      const k = list.findIndex(s => t < s[0]), i = k < 0 ? list.length - 1 : k, a = i ? list[i - 1][0] : 0, [b, play, cam] = list[i], u = clamp((t - a) / (b - a));
      w.reset(t); play(t, u); return cam(u);
    };
    window.film = { size, labels: typeof labels === 'function' ? labels(w) : labels, seconds: list.at(-1)[0], shots: list.map((s, i) => [i ? list[i - 1][0] : 0, s[0]]) };
    window.grab = (t, q) => { st.draw(t, at(t)); return st.r.domElement.toDataURL('image/jpeg', q).split(',')[1]; };
    // 不畫圖，只回答這一刻誰在畫面上、什麼表情、頭有多大（跟畫面短邊比）、臉有沒有被畫面邊切到。render.py board 用它找出沒寫好的地方
    window.look = t => {
      const { pos, at: to, fov } = at(t), c = st.cam; c.position.copy(pos); c.fov = fov; c.updateProjectionMatrix(); c.lookAt(to); c.updateMatrixWorld();
      return Object.entries(w.actors).filter(([, p]) => p.root.visible).map(([name, p]) => {
        p.root.updateWorldMatrix(true, true); const [a, b] = [0, p.headH].map(y => p.head.localToWorld(V(0, y, 0)).project(c)), F = p.facePts.map(v => p.head.localToWorld(v.clone()).project(c));
        return { name, face: p.now, can: p.can.length, head: Math.abs(b.y - a.y) / 2 * size[1] / Math.min(...size), at: [p.root.position.x, p.root.position.z], cut: F.some(v => Math.abs(v.x) > 1 || Math.abs(v.y) > 1), seen: Math.abs(a.x + b.x) < 2 && Math.abs(a.y + b.y) < 2 };
      });
    };
    window.ready = true;
  };
}
