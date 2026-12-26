/* 能舞台。キャラクター選択の背景。
   使い方: const stage = NohStage({ THREE })  → 場面に add するだけの Group
   人物は原点に立つ。客席は +z の側。単位は m で、人物が大きく見えるよう、実物より小さめに詰めてある
   絵は2枚だけ（木目と、鏡板の絵）。明るさのむらは、頂点の色に前もって掛けておくので、灯りの数は増えない */
(function (root) {
  'use strict';
  root.NohStage = function ({ THREE }) {
    let seed = 11; const rnd = (a, b) => { seed = seed * 48271 % 2147483647; return a + (b - a) * seed / 2147483647; };      // いつ開いても同じ舞台になる
    const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const X = 2.1, FRONT = 0.55, EDGE = 0.78, BACK = -3.4, WALL = -4.9, TOP = 2.45;      // 柱の左右・前の柱・床の前のふち・後ろの柱・鏡板・下の梁の高さ
    const HINOKI = 0xc27c40, FLOOR = 0xbd7f45, DARK = 0x5a3a22, BARK = 0x2b1d14, CREAM = 0xb39a72, STONE = 0x8d867a;

    // 場所ごとの明るさ。灯りは舞台の上だけに当たり、天井裏・橋掛かりの奥・床下は暗い
    const glow = p => (1 - 0.42 * step(2.5, 3.9, p.y)) * (1 - 0.45 * step(X + 0.1, X + 0.5, Math.abs(p.x))) * (1 - 0.6 * step(X + 0.4, X + 3.6, Math.abs(p.x))) * (p.y < -0.1 ? 0.5 : 1) * (1 - 0.18 * step(-2, WALL, p.z)) * (0.8 + 0.28 * (1 - step(0.4, 3.2, Math.hypot(p.x, p.z + 0.4))));
    /* 形を1つにまとめる入れもの。色は頂点に、木目はいちばん長い向きに沿わせる */
    const cube = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), tuft = new THREE.IcosahedronGeometry(1, 1), turnM = new THREE.Matrix4(), euler = new THREE.Euler(), I = turnM.clone().elements;
    function heap() {
      const P = [], N = [], T = [], K = [], q = { x: 0, y: 0, z: 0 }, c = new THREE.Color();
      // 千を超える数を置くので、形のひな型から直に数を書き写す
      function lay(g, sx, sy, sz, a, color, at, rot, bright) {
        const p = g.attributes.position.array, n = g.attributes.normal.array, e = rot ? turnM.makeRotationFromEuler(euler.set(...rot)).elements : I, u0 = rnd(0, 1), v0 = rnd(0, 1); c.set(color);
        for (let i = 0; i < p.length; i += 3) {
          const x = p[i] * sx, y = p[i + 1] * sy, z = p[i + 2] * sz, u = a ? a === 1 ? y : z : x; q.x = e[0] * x + e[4] * y + e[8] * z + at[0]; q.y = e[1] * x + e[5] * y + e[9] * z + at[1]; q.z = e[2] * x + e[6] * y + e[10] * z + at[2]; const k = glow(q) * bright;
          P.push(q.x, q.y, q.z); K.push(c.r * k, c.g * k, c.b * k); T.push(u / 1.6 + u0, (x + y + z - u) / 0.55 + v0); const f = n[i], h = n[i + 1], j = n[i + 2]; N.push(e[0] * f + e[4] * h + e[8] * j, e[1] * f + e[5] * h + e[9] * j, e[2] * f + e[6] * h + e[10] * j);
        }
      }
      const box = (w, h, d, color, at, rot, bright = 1) => lay(cube, w, h, d, w >= h && w >= d ? 0 : h >= d ? 1 : 2, color, at, rot, bright), leaf = (r, color, at, rot, bright = 1) => lay(tuft, r, r * 0.55, r, 0, color, at, rot, bright);
      function add(g, color, at, rot, bright = 1) { g = g.index ? g.toNonIndexed() : g; g.computeBoundingBox(); const s = g.boundingBox.getSize(V(0, 0, 0)).toArray(); lay(g, 1, 1, 1, s.indexOf(Math.max(...s)), color, at, rot, bright); }
      const mesh = (mat, cast) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); const o = new THREE.Mesh(g, mat); o.castShadow = !!cast; o.receiveShadow = true; return o; };
      return { add, box, leaf, mesh };
    }
    const floor = heap(), posts = heap(), rest = heap();      // 床はつやがある。柱だけが影を落とす（梁や屋根まで落とすと、人物が影に入る）

    /* ---------- 床 ---------- */
    const plank = (h, w, d, x, z, tone = FLOOR) => h.box(w, 0.05, d, tone, [x, -0.025, z], null, rnd(0.9, 1.06));
    for (let i = 0, n = 19, w = 2 * X / n; i < n; i++) plank(floor, w - 0.006, EDGE - BACK, -X + (i + 0.5) * w, (EDGE + BACK) / 2);      // 本舞台は縦に張る
    for (let i = 0, n = 7, w = (BACK - WALL) / n; i < n; i++) plank(floor, 2 * X, w - 0.006, 0, BACK - (i + 0.5) * w);      // 奥（後座）は横に張る
    for (let i = 0; i < 5; i++) plank(floor, 0.214, EDGE - 0.3 - BACK, X + 0.14 + i * 0.22, (EDGE - 0.3 + BACK) / 2);      // 右の地謡座
    rest.box(2 * X + 0.24, 0.13, 0.1, HINOKI, [0, -0.07, EDGE + 0.05]); for (const s of [-1, 1]) rest.box(0.1, 0.13, EDGE - BACK, HINOKI, [s * (X + 0.06), -0.071, (EDGE + BACK) / 2]);
    for (let i = 0; i < 18; i++) rest.box(0.238, 0.7, 0.03, HINOKI, [-X + (i + 0.5) * 0.234, -0.48, EDGE - 0.06], null, rnd(0.85, 1.05)); for (let i = 0; i < 17; i++) rest.box(0.03, 0.7, 0.238, HINOKI, [-X - 0.02, -0.48, EDGE - 0.18 - i * 0.242], null, rnd(0.85, 1.05));
    rest.box(30, 0.02, 24, 0x17110d, [0, -0.86, -4]); rest.box(9, 0.02, 9, STONE, [-X - 4.6, -0.845, -0.5], null, 0.75); rest.box(2 * X + 3, 0.02, 1.3, STONE, [0, -0.845, EDGE + 0.8], null, 0.8);      // 白洲

    /* ---------- 柱と梁 ---------- */
    const post = (x, z, h = TOP + 0.1, w = 0.16) => posts.box(w, h, w, HINOKI, [x, h / 2, z], null, rnd(0.95, 1.05));
    for (const x of [-X, X]) { post(x, FRONT); post(x, BACK); post(x, WALL + 0.02, TOP + 0.1, 0.12); }
    const UP = 2.86, beamX = (y, z, h, over = 0.36, d = 0.13) => { rest.box(2 * X + over * 2, h, d, HINOKI, [0, y + h / 2, z]); for (const s of [-1, 1]) rest.box(0.012, h * 0.82, d * 0.8, 0xe9e3d6, [s * (X + over + 0.004), y + h / 2, z]); };      // 梁の切り口は白く塗る
    for (const z of [FRONT, BACK]) { beamX(TOP, z, 0.2); beamX(UP, z, 0.13, 0.5, 0.15); }
    for (const x of [-X, X]) { rest.box(0.13, 0.2, FRONT - WALL + 0.36, HINOKI, [x, TOP + 0.08, (FRONT + WALL) / 2 + 0.18]); rest.box(0.15, 0.13, FRONT - WALL + 0.5, HINOKI, [x, UP + 0.05, (FRONT + WALL) / 2 + 0.25]); rest.box(0.13, 0.17, 0.012, 0xe9e3d6, [x, TOP + 0.08, FRONT + 0.366]); }
    for (const x of [-X, X]) for (const z of [FRONT, BACK]) { rest.box(0.3, 0.08, 0.3, HINOKI, [x, TOP + 0.26, z]); rest.box(0.42, 0.07, 0.2, HINOKI, [x, TOP + 0.34, z], null, 0.95); }      // 柱の上の組み物
    // 蟇股（かえるまた）。梁と梁の間の、蛙の脚の形をした飾り
    const frog = (() => { const s = new THREE.Shape(); s.moveTo(-0.34, 0); s.bezierCurveTo(-0.26, 0.02, -0.2, 0.2, -0.08, 0.21); s.lineTo(0.08, 0.21); s.bezierCurveTo(0.2, 0.2, 0.26, 0.02, 0.34, 0); s.lineTo(0.22, 0); s.bezierCurveTo(0.17, 0.05, 0.13, 0.13, 0, 0.13); s.bezierCurveTo(-0.13, 0.13, -0.17, 0.05, -0.22, 0); return () => new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false, curveSegments: 8 }); })();
    for (const z of [FRONT, BACK]) rest.add(frog(), HINOKI, [0, TOP + 0.2, z - 0.035], null, 1.1);

    /* ---------- 屋根。棟は前後に通り、正面に反りのある破風（はふ）が見える ---------- */
    const EAVE = 2.92, RISE = 0.94, LOW = UP + 0.09, z0 = FRONT + 0.52, z1 = WALL - 0.25, roofY = x => { const t = Math.abs(x) / EAVE; return LOW + RISE * (1 - (0.5 * t + 0.5 * (1 - (1 - t) ** 2.1))); };
    const SEG = 7, xs = Array.from({ length: SEG + 1 }, (_, i) => i / SEG * EAVE);
    const along = (h, y, d, z, color, bright, w = 0) => { for (const s of [-1, 1]) for (let i = 0; i < SEG; i++) { const a = xs[i], b = xs[i + 1], ya = roofY(a), yb = roofY(b), L = Math.hypot(b - a, yb - ya); rest.box(L + 0.012 + w, h, d, color, [s * (a + b) / 2, (ya + yb) / 2 + y, z], [0, 0, s * Math.atan2(yb - ya, b - a)], bright); } };      // 屋根の反りに沿わせた細い材
    along(0.03, 0.045, z0 - z1, (z0 + z1) / 2, 0xb07c48, 0.62);      // 天井板
    for (let z = z0 - 0.1; z > z1; z -= 0.235) along(0.06, 0, 0.055, z, HINOKI, 0.95);      // 垂木
    for (const x of [0, 0.75, 1.5]) for (const s of x ? [-1, 1] : [1]) rest.box(0.1, 0.12, z0 - z1 - 0.1, HINOKI, [s * x, roofY(x) - 0.08, (z0 + z1) / 2], null, 0.9);      // 棟木と母屋
    along(0.22, 0.12, 0.22, z0 + 0.02, BARK, 1.6, 0.04); along(0.09, 0.265, 0.3, z0 - 0.02, BARK, 1.15, 0.05); along(0.17, -0.03, 0.06, z0 + 0.09, 0xa8713f, 1.25, 0.01);      // 桧皮の小口と、破風板
    for (const s of [-1, 1]) rest.box(0.1, 0.2, z0 - z1, BARK, [s * (EAVE + 0.02), LOW + 0.1, (z0 + z1) / 2], null, 1.5);
    const gable = new THREE.Shape(); gable.moveTo(-1.95, UP + 0.1); for (let i = 0; i <= 24; i++) { const x = -1.95 + i / 24 * 3.9; gable.lineTo(x, Math.max(UP + 0.1, roofY(x) + 0.02)); } gable.lineTo(1.95, UP + 0.1);
    for (const z of [FRONT - 0.04, BACK - 0.04, WALL]) rest.add(new THREE.ShapeGeometry(gable), 0xb0733a, [0, 0, z], null, 0.95); rest.box(2 * X + 0.4, UP + 0.12 - TOP, 0.05, 0xb0733a, [0, (UP + 0.12 + TOP) / 2, WALL], null, 0.75); rest.box(2 * X, 0.1, 0.09, HINOKI, [0, TOP + 0.06, WALL + 0.06]);
    rest.box(0.15, RISE - 0.22, 0.1, HINOKI, [0, UP + 0.1 + (RISE - 0.22) / 2, FRONT + 0.02]); rest.box(2.3, 0.1, 0.1, HINOKI, [0, UP + 0.47, FRONT + 0.03]); for (const s of [-1, 1]) rest.box(0.1, 0.36, 0.08, HINOKI, [s * 0.78, UP + 0.28, FRONT + 0.02]);
    // 懸魚（げぎょ）。破風の合わせ目に下がる飾り
    const fish = (() => { const s = new THREE.Shape(); s.moveTo(0, -0.34); s.bezierCurveTo(0.05, -0.27, 0.13, -0.27, 0.16, -0.19); s.bezierCurveTo(0.27, -0.21, 0.27, -0.05, 0.16, -0.06); s.lineTo(0.12, 0.05); s.lineTo(-0.12, 0.05); s.lineTo(-0.16, -0.06); s.bezierCurveTo(-0.27, -0.05, -0.27, -0.21, -0.16, -0.19); s.bezierCurveTo(-0.13, -0.27, -0.05, -0.27, 0, -0.34); return k => new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 8 }).scale(k, k, 1); })();
    rest.add(fish(0.95), 0x8c5c34, [0, roofY(0) - 0.07, z0 + 0.12], null, 1.5); for (const s of [-1, 1]) rest.add(fish(0.6), 0x8c5c34, [s * 1.72, roofY(1.72) - 0.08, z0 + 0.12], [0, 0, s * -0.32], 1.3);
    rest.add(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 6), 0xe2c68a, [0, roofY(0) - 0.12, z0 + 0.19], [Math.PI / 2, 0, 0], 1.5);

    /* ---------- 橋掛かり（左奥へのびる渡り廊下）と、手前の若松 ---------- */
    const turn = 0.3, L = 4.4, O = V(-X - 0.05, 0, (BACK + WALL) / 2 - 0.02), on = (l, y, w) => [O.x - Math.cos(turn) * l - Math.sin(turn) * w, y, O.z - Math.sin(turn) * l + Math.cos(turn) * w], R = [0, -turn, 0];      // l: 舞台からの距離  w: 手前が +
    for (let i = 0; i < 6; i++) floor.box(L, 0.05, 0.205, FLOOR, on(L / 2, -0.025, -0.53 + i * 0.212), R, rnd(0.85, 1)); rest.box(L, 0.13, 0.07, HINOKI, on(L / 2, -0.09, 0.66), R); rest.box(L, 0.6, 0.03, DARK, on(L / 2, -0.45, 0.6), R, 0.9);
    for (let i = 0; i < 4; i++) { const l = 0.15 + i * 1.38; rest.box(0.1, 2.3, 0.1, HINOKI, on(l, 1.15, 0.62), R); rest.box(0.09, 2.3, 0.09, HINOKI, on(l, 1.15, -0.64), R); }
    rest.box(L, 2.1, 0.03, CREAM, on(L / 2, 1.05, -0.7), R, 1.05); for (const y of [0.05, 0.92, 2.04]) rest.box(L, 0.08, 0.05, HINOKI, on(L / 2, y, -0.67), R); rest.box(L + 0.2, 0.13, 0.12, HINOKI, on(L / 2, 2.2, 0.62), R); rest.box(L + 0.3, 0.1, 2.1, BARK, on(L / 2, 2.4, 0.05), R, 1.3); for (let l = 0.2; l < L; l += 0.24) rest.box(0.05, 0.05, 1.9, HINOKI, on(l, 2.32, 0.05), R, 0.8);
    const rail = (at, len, rot, h = 0.52) => { for (const y of [h, h * 0.62, 0.1]) rest.box(len, 0.045, 0.045, HINOKI, at(len / 2, y), rot, 1.05); for (let i = 0, n = Math.round(len / 0.55); i <= n; i++) rest.box(0.05, h - 0.02, 0.05, HINOKI, at(i / n * len, h / 2), rot); };      // 高欄（低い手すり）
    rail((l, y) => on(l, y, 0.62), L, R); rail((l, y) => [X + 1.2, y, EDGE - 0.36 - l], EDGE - 0.36 - BACK, [0, Math.PI / 2, 0]); rail((l, y) => [X + 0.1 + l, y, BACK - 0.1], 1.1, null);
    for (let i = 0; i < 5; i++) rest.box(0.21, 1.95, 0.02, [0x3f2358, 0xe8e2d4, 0xb23024, 0xd9a93c, 0x2f7a55][i], on(L - 0.02, 1.0, -0.42 + i * 0.212), [0, Math.PI / 2 - turn, 0], 1.7);      // 五色の揚幕
    function sapling(x, z, h) {      // 若松。段になった枝先に、針の葉が上向きに開く
      rest.add(new THREE.CylinderGeometry(0.018, 0.04, h, 6), 0x6a4a30, [x, -0.84 + h / 2, z], null, 1.2);
      for (let t = 0; t < 5; t++) { const y = -0.84 + h * (0.34 + t * 0.155), r = 0.46 * (1 - t * 0.19), n = 7 - t; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + t * 1.3 + rnd(-0.2, 0.2), rr = r * rnd(0.8, 1.1); rest.add(new THREE.CylinderGeometry(0.012, 0.016, rr, 4).translate(0, rr / 2, 0), 0x5b4128, [x, y, z], [0, a, -1.25], 1.2); for (const [q, s] of [[1, 1], [0.6, 0.8]]) rest.leaf(0.115 * s, rnd(0, 1) < 0.5 ? 0x2f6a43 : 0x3b7a4b, [x + Math.cos(a) * rr * q, y + rr * q * 0.32 + 0.04, z - Math.sin(a) * rr * q], [0, a, 0], rnd(0.9, 1.4)); } }
      rest.add(new THREE.ConeGeometry(0.09, 0.26, 7), 0x3b7a4b, [x, -0.84 + h + 0.04, z], null, 1.5);
    }
    for (const [l, w, h] of [[0.75, 1.15, 1.75], [2.15, 1.2, 1.55], [3.5, 1.25, 1.4]]) { const p = on(l, 0, w); sapling(p[0], p[2], h); }
    // 右奥の壁
    rest.box(4, 2.1, 0.03, CREAM, [X + 2.1, 1.05, WALL + 0.1], null, 1.0); for (const y of [0.05, 0.92, 2.04]) rest.box(4, 0.08, 0.05, HINOKI, [X + 2.1, y, WALL + 0.13]); for (let i = 1; i < 4; i++) rest.box(0.09, 2.1, 0.07, HINOKI, [X + i * 1.15, 1.05, WALL + 0.14]); rest.box(4.4, 0.1, 1.4, BARK, [X + 2.3, 2.3, WALL + 0.5], null, 1.2);

    /* ---------- 鏡板の老松と、横の壁の竹 ---------- */
    // 画面に見える大きさに合わせて、描く数字の半分の大きさの絵にする。willReadFrequently は「すぐ描く」の印。付けないと、絵ができるまで、ほかの準備がまとめて待たされる
    function paint(W, H, k, draw) { const c = document.createElement('canvas'); c.width = W * k; c.height = H * k; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k); draw(g, W, H); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
    const PW = 1640, art = paint(2048, 1024, 0.5, (g, W, H) => {
      const boards = (x, w, n) => { for (let i = 0; i < n; i++) { const v = rnd(-9, 9), y = i * H / n; g.fillStyle = `rgb(${208 + v},${144 + v},${82 + v})`; g.fillRect(x, y, w, H / n + 1); g.lineWidth = 1; for (let k = 0; k < 12; k++) { const yy = y + rnd(3, H / n - 3); g.strokeStyle = `rgba(126,78,38,${rnd(0.08, 0.24)})`; g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + w * 0.3, yy + rnd(-7, 7), x + w * 0.7, yy + rnd(-7, 7), x + w, yy + rnd(-4, 4)); g.stroke(); } g.fillStyle = 'rgba(70,38,16,.5)'; g.fillRect(x, y, w, 2.5); } };
      boards(0, PW, 9); boards(PW, W - PW, 9);
      const at = (x, y) => [x * PW, y * H];
      // 幹と枝。中心線と太さから、両側のふちを作る
      function limb(pts, w0, w1) {
        const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => V(...at(x, y), 0))), n = 46, l = [], r = []; for (let i = 0; i <= n; i++) { const t = i / n, p = c.getPoint(t), d = c.getTangent(t), w = mix(w0, w1, t ** 0.8) * (1 + 0.13 * Math.sin(i * 1.9) + rnd(-0.07, 0.07)); l.push([p.x - d.y * w, p.y + d.x * w]); r.unshift([p.x + d.y * w, p.y - d.x * w]); }
        g.beginPath(); [...l, ...r].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.lineWidth = 7; g.strokeStyle = '#2a1e18'; g.stroke(); g.fillStyle = '#6b5444'; g.fill(); g.save(); g.clip();
        for (let i = 0; i < n * 5; i++) { const p = c.getPoint(rnd(0, 1)), w = w0, x = p.x + rnd(-w, w), y = p.y + rnd(-w, w), s = rnd(5, 13) * (0.5 + w0 / 90); g.strokeStyle = i % 3 ? 'rgba(38,26,20,.65)' : 'rgba(186,168,140,.6)'; g.lineWidth = rnd(1.5, 3.5); g.beginPath(); g.arc(x, y, s, rnd(0, 6), rnd(6.5, 9)); g.stroke(); } g.restore();
      }
      limb([[0.44, 1.02], [0.475, 0.86], [0.43, 0.7], [0.505, 0.55], [0.455, 0.4], [0.53, 0.27], [0.5, 0.16]], 74, 17); limb([[0.45, 0.67], [0.36, 0.585], [0.25, 0.62], [0.13, 0.56]], 33, 9); limb([[0.5, 0.55], [0.61, 0.5], [0.73, 0.55], [0.87, 0.49]], 33, 9); limb([[0.46, 0.41], [0.37, 0.345], [0.27, 0.37], [0.2, 0.34]], 22, 7); limb([[0.53, 0.29], [0.62, 0.255], [0.71, 0.285], [0.79, 0.27]], 20, 7);
      // 葉のかたまり。雲のように丸い山が並び、針の葉が扇の形に開く
      function clump(cx, cy, rx, ry) {
        const [x, y] = at(cx, cy), a = rx * PW, b = ry * H, bumps = Array.from({ length: 7 }, (_, i) => { const t = Math.PI * (1 + i / 6); return [x + Math.cos(t) * a * 0.8, y + Math.sin(t) * b * 0.62, b * (0.42 + 0.2 * Math.sin(i / 6 * Math.PI)) * rnd(0.92, 1.1)]; });
        const blob = grow => { g.beginPath(); g.ellipse(x, y, a + grow, b * 0.5 + grow, 0, 0, 7); g.fill(); for (const [p, q, r] of bumps) { g.beginPath(); g.arc(p, q, r + grow, 0, 7); g.fill(); } };
        g.fillStyle = '#123a30'; blob(6); g.fillStyle = '#226652'; blob(0); for (const [p, q, r] of bumps) { const l = g.createRadialGradient(p, q - r * 0.35, r * 0.1, p, q, r); l.addColorStop(0, '#5fa987'); l.addColorStop(0.75, '#2f7a62'); l.addColorStop(1, 'rgba(34,102,82,0)'); g.fillStyle = l; g.beginPath(); g.arc(p, q, r, 0, 7); g.fill(); }
        g.lineWidth = 2; for (let j = 0; j < 2; j++) for (let i = 0; i < 9; i++) { const p = x + (i / 8 - 0.5) * a * 1.75 * (1 - j * 0.12) + rnd(-5, 5), k = (p - x) / a, q = y + b * (j ? 0.34 : -0.04) - (1 - k * k) * b * 0.42, s = b * rnd(0.34, 0.46); g.strokeStyle = j ? 'rgba(150,205,170,.55)' : 'rgba(190,228,196,.62)'; g.beginPath(); for (let f = -4; f <= 4; f++) { const w = -Math.PI / 2 + f * 0.27; g.moveTo(p, q); g.lineTo(p + Math.cos(w) * s, q + Math.sin(w) * s); } g.stroke(); }
      }
      for (const c of [[0.2, 0.7, 0.085, 0.06], [0.33, 0.68, 0.06, 0.045], [0.8, 0.66, 0.085, 0.06], [0.66, 0.63, 0.065, 0.045], [0.1, 0.555, 0.09, 0.075], [0.235, 0.555, 0.095, 0.08], [0.35, 0.53, 0.07, 0.06], [0.63, 0.45, 0.085, 0.07], [0.76, 0.485, 0.095, 0.08], [0.9, 0.455, 0.085, 0.075], [0.19, 0.31, 0.09, 0.075], [0.3, 0.31, 0.095, 0.08], [0.4, 0.27, 0.075, 0.06], [0.62, 0.215, 0.085, 0.07], [0.73, 0.235, 0.09, 0.075], [0.83, 0.275, 0.07, 0.055], [0.42, 0.14, 0.085, 0.065], [0.57, 0.12, 0.095, 0.07], [0.5, 0.095, 0.1, 0.075]]) clump(...c);
      // 竹
      const bw = W - PW, leaf = (x, y, s, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.45, -s * 0.16, s, 0); g.quadraticCurveTo(s * 0.45, s * 0.16, 0, 0); g.fill(); g.restore(); };
      for (const [u, top, w, lean] of [[0.3, 0.1, 17, 0.03], [0.52, 0.2, 14, -0.02], [0.74, 0.06, 18, -0.035]]) {
        const x = y => PW + bw * (u + lean * (1 - y / H)), n = 9; for (let i = 0; i < n; i++) { const a = mix(H, top * H, i / n), b = mix(H, top * H, (i + 1) / n), l = g.createLinearGradient(x(a) - w / 2, 0, x(a) + w / 2, 0); l.addColorStop(0, '#2c5a34'); l.addColorStop(0.4, '#7fae5c'); l.addColorStop(1, '#335f36'); g.fillStyle = l; g.beginPath(); g.moveTo(x(a) - w / 2, a - 3); g.lineTo(x(a) + w / 2, a - 3); g.lineTo(x(b) + w / 2, b + 3); g.lineTo(x(b) - w / 2, b + 3); g.fill(); g.fillStyle = '#23472a'; g.fillRect(x(a) - w * 0.62, a - 4, w * 1.24, 5);
          if (i > 2) for (const s of [-1, 1]) { const px = x(a) + s * rnd(24, 52), py = a - rnd(12, 40); g.strokeStyle = '#3c6b3c'; g.lineWidth = 3; g.beginPath(); g.moveTo(x(a), a); g.quadraticCurveTo(x(a) + s * 14, a - 26, px, py); g.stroke(); for (let k = 0; k < 5; k++) { g.fillStyle = k % 2 ? '#4d8a4b' : '#2f6b3d'; leaf(px, py, rnd(38, 62), (s > 0 ? 0 : Math.PI) + s * (-0.5 + k * 0.42)); } } }
      }
      const dim = (x, w) => { const l = g.createLinearGradient(0, 0, 0, H); l.addColorStop(0, 'rgba(30,14,4,.5)'); l.addColorStop(0.3, 'rgba(30,14,4,.12)'); l.addColorStop(1, 'rgba(30,14,4,.1)'); g.fillStyle = l; g.fillRect(x, 0, w, H); }; dim(0, W);      // 上のほうは、梁の陰になる
    }); art.wrapS = art.wrapT = THREE.ClampToEdgeWrapping;
    const panel = (w, u0, u1, at, ry) => { const g = new THREE.PlaneGeometry(w, TOP + 0.04), t = g.attributes.uv; for (let i = 0; i < 4; i++) t.setX(i, mix(u0, u1, t.getX(i))); const o = new THREE.Mesh(g, wall); o.position.set(...at); o.rotation.y = ry; o.receiveShadow = true; return o; };
    const wall = new THREE.MeshStandardMaterial({ map: art, roughness: 0.8 }), split = PW / 2048;

    // 木目。白に近い色で描き、木の色は頂点から掛ける
    const grain = paint(512, 256, 1, (g, W, H) => { g.fillStyle = '#f3efe9'; g.fillRect(0, 0, W, H); for (let i = 0; i < 90; i++) { const y = rnd(0, H), a = rnd(2, 9), k = Math.floor(rnd(1, 3)); g.strokeStyle = `rgba(120,78,44,${rnd(0.04, 0.17)})`; g.lineWidth = rnd(0.6, 2); g.beginPath(); for (let x = 0; x <= W; x += 16) g.lineTo(x, y + Math.sin(x / W * 6.2832 * k + i) * a); g.stroke(); } });
    const wood = new THREE.MeshStandardMaterial({ map: grain, vertexColors: true, roughness: 0.72 }), gloss = new THREE.MeshStandardMaterial({ map: grain, vertexColors: true, roughness: 0.34 });
    const stage = new THREE.Group(); stage.add(floor.mesh(gloss), posts.mesh(wood, true), rest.mesh(wood), panel(2 * X, 0, split, [0, TOP / 2 + 0.02, WALL + 0.03], 0), panel(BACK - WALL, split, 1, [X - 0.03, TOP / 2 + 0.02, (BACK + WALL) / 2], -Math.PI / 2));
    return stage;
  };
})(window);
