/* 武器の形。外部の3D素材や写真は使わず、すべて計算で作る。
   使い方: const W = Weapons(THREE, Models(THREE));  W.katana() など
   握る所が原点、+y が先。刃や引き金のある側は、刀と銃が +z、鍬と鎌が -z。単位は m */
(function (root) {
  'use strict';
  root.Weapons = function (THREE, M) {
    const { canvasTex, std, urushi, add, gold } = M.kit, G = {}, geo = (k, f) => G[k] || (G[k] = f());
    const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
    const F32 = (a, n) => new THREE.Float32BufferAttribute(a, n);

    /* ---------- 形の道具 ---------- */
    // 断面（角の丸い四角〜楕円）を y-z 面の道すじに沿って伸ばす。点は [y, z, z方向の半分, x方向の半分, 角ばり]
    function sweep(st, o = {}) {
      const seg = o.seg || 24, sub = o.sub || 1, R = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), g0 = k => st[clamp(k, 0, st.length - 1)];
      for (let i = 0; i < st.length - 1; i++) for (let s = 0; s < sub; s++) R.push([0, 1, 2, 3, 4].map(q => cr(g0(i - 1)[q] ?? 2, g0(i)[q] ?? 2, g0(i + 1)[q] ?? 2, g0(i + 2)[q] ?? 2, s / sub))); R.push(st[st.length - 1].concat(2).slice(0, 5));
      const P = [], U = [], I = [], Wn = seg + 1; let len = 0;
      R.forEach((r, j) => { const a = R[Math.max(0, j - 1)], b = R[Math.min(R.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ty = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l; if (j) len += Math.hypot(r[0] - R[j - 1][0], r[1] - R[j - 1][1]);
        for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), e = 2 / (r[4] || 2), k = o.disp ? o.disp(t, r[0]) : 0, n = Math.sign(c) * Math.pow(Math.abs(c), e) * (r[2] + k), x = Math.sign(s) * Math.pow(Math.abs(s), e) * (r[3] + k); P.push(x, r[0] - tz * n, r[1] + ty * n); U.push(i / seg, o.uv ? o.uv(r[0], len) : len); } });
      for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * Wn + i; I.push(a, a + 1, a + Wn, a + 1, a + Wn + 1, a + Wn); }
      if (!o.open) for (const j of [0, R.length - 1]) { const c = P.length / 3, b = j * Wn; for (let i = 0; i <= seg; i++) { P.push(P[(b + i) * 3], P[(b + i) * 3 + 1], P[(b + i) * 3 + 2]); U.push(0.5, 0); } P.push(0, R[j][0], R[j][1]); U.push(0.5, 0.01); for (let i = 0; i < seg; i++) j ? I.push(c + i, c + i + 1, c + Wn) : I.push(c + i + 1, c + i, c + Wn); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', F32(P, 3)); g.setAttribute('uv', F32(U, 2)); g.setIndex(I); g.computeVertexNormals();
      const n = g.attributes.normal; for (let j = 0; j < R.length; j++) { const a = j * Wn, b = a + seg, v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
      return g;
    }
    // 稜線のある刃物。横に並ぶ点のあいだを別々の面にするので、鎬や刃先の線がくっきり出る
    function facets(rows, from, to, uv) {
      const P = [], U = [], I = [];
      for (let k = from; k < to; k++) { const b = P.length / 3; rows.forEach((r, j) => { for (const q of [k, k + 1]) { P.push(...r[q]); U.push(...uv(q, j / (rows.length - 1), k)); } }); for (let j = 0; j < rows.length - 1; j++) { const a = b + j * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', F32(P, 3)); g.setAttribute('uv', F32(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
    }
    // 角は立てたまま、なだらかな所だけ滑らかに見せる
    function crease(g, deg = 35) {
      if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, n = p.count, F = [], map = new Map(), a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), key = i => `${Math.round(p.getX(i) * 2e5)},${Math.round(p.getY(i) * 2e5)},${Math.round(p.getZ(i) * 2e5)}`, N = new Float32Array(n * 3), lim = Math.cos(deg * Math.PI / 180);
      for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); const f = b.clone().cross(c), w = f.length(); f.normalize(); f.w = w; for (let q = 0; q < 3; q++) { F.push(f); const k = key(i + q); if (!map.has(k)) map.set(k, []); map.get(k).push(f); } }
      for (let i = 0; i < n; i++) { a.set(0, 0, 0); for (const f of map.get(key(i))) if (f.dot(F[i]) > lim) a.addScaledVector(f, f.w); a.normalize(); N.set([a.x, a.y, a.z], i * 3); }
      g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g;
    }
    // y-z 面の輪郭を x 方向に厚くした板。pts は [y, z]
    function plate(pts, w, bevel = 0.001, holes, smooth = true) {
      const s = new THREE.Shape(); if (smooth) { const c = new THREE.CatmullRomCurve3(pts.map(p => V(p[0], p[1], 0)), true, 'catmullrom', 0.25).getPoints(pts.length * 5); c.forEach((p, i) => i ? s.lineTo(p.x, p.y) : s.moveTo(p.x, p.y)); } else pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 3 }); g.translate(0, 0, -(w - bevel * 2) / 2);
      const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const Y = p.getX(i), Z = p.getY(i), X = p.getZ(i); p.setXYZ(i, X, Y, Z); u.setXY(i, Y, Z + X * 0.6); } return crease(g);
    }
    const tube = (pts, r, seg = 30, rs = 8, closed = false) => { const c = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), closed), g = new THREE.TubeGeometry(c, seg, 1, rs, closed), p = g.attributes.position, q = V(0, 0, 0); for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, q); const R = typeof r === 'function' ? r(i / seg) : r; for (let k = 0; k <= rs; k++) { const j = i * (rs + 1) + k; p.setXYZ(j, q.x + (p.getX(j) - q.x) * R, q.y + (p.getY(j) - q.y) * R, q.z + (p.getZ(j) - q.z) * R); } } return g; };
    const cyl = (r0, r1, h, seg = 24) => new THREE.CylinderGeometry(r1, r0, h, seg), box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
    function merge(list) { const P = [], N = [], U = [], I = []; for (const g of list) { const b = P.length / 3; for (const [d, a] of [[P, 'position'], [N, 'normal'], [U, 'uv']]) for (const v of g.attributes[a].array) d.push(v); if (g.index) for (const i of g.index.array) I.push(b + i); else for (let i = 0; i < g.attributes.position.count; i++) I.push(b + i); } const g = new THREE.BufferGeometry(); g.setAttribute('position', F32(P, 3)); g.setAttribute('normal', F32(N, 3)); g.setAttribute('uv', F32(U, 2)); g.setIndex(I); return g; }
    const ring = (R, r, y, z = 0, k = 1) => { const g = new THREE.TorusGeometry(R, r, 7, 28); g.rotateX(Math.PI / 2); g.scale(1, 1, k); g.translate(0, y, z); return g; };

    /* ---------- 表面の道具。木目や錆は絵として描き、凹凸にも使う ---------- */
    function wood(base, dark, light, o = {}) {      // 木目は u（長手）方向に流れる
      const draw = bump => (x, w, h) => { x.fillStyle = bump ? '#808080' : base; x.fillRect(0, 0, w, h); const wave = rnd(0, 6);
        for (let i = 0; i < (o.lines || 170); i++) { const y0 = Math.random() * h, amp = rnd(2, 9), f = rnd(0.6, 1.5), d = Math.random() < 0.62; x.globalAlpha = rnd(0.05, o.contrast || 0.3); x.strokeStyle = bump ? (d ? '#303030' : '#c0c0c0') : d ? dark : light; x.lineWidth = rnd(0.6, 3.2); x.beginPath(); for (let q = 0; q <= w; q += 16) x.lineTo(q, y0 + amp * Math.sin(q / w * 6.283 * Math.round(f) + wave + y0 * 0.02) + 3 * Math.sin(q / w * 6.283 * 5 + y0 * 0.1)); x.stroke(); }
        if (o.figure) for (let i = 0; i < 90; i++) { x.globalAlpha = 0.07; x.fillStyle = i % 2 ? light : dark; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h, rnd(5, 16), rnd(20, 80), rnd(-0.35, 0.35), 0, 7); x.fill(); }
        for (let i = 0; i < (o.pits || 60); i++) { x.globalAlpha = rnd(0.15, 0.5); x.fillStyle = bump ? '#202020' : dark; x.fillRect(Math.random() * w, Math.random() * h, rnd(4, 26), rnd(0.7, 1.8)); } x.globalAlpha = 1; };
      const rep = o.rep || [1, 1], swap = t => { if (o.along) { t.center.set(0, 0); t.rotation = Math.PI / 2; } return t; };
      return { map: swap(canvasTex(1024, 256, draw(false), ...rep)), bumpMap: swap(canvasTex(1024, 256, draw(true), ...rep, false)), bumpScale: o.bump || 0.6 };
    }
    function metal(base, spots, o = {}) {      // 錆や打ち傷
      const S = []; for (let i = 0; i < (o.n || 700); i++) S.push([Math.random(), Math.random(), Math.pow(Math.random(), 3) * (o.size || 16) + 1, spots[i % spots.length], rnd(0.08, o.alpha || 0.4)]);
      const draw = b => (x, w, h) => { x.fillStyle = b ? '#909090' : base; x.fillRect(0, 0, w, h); for (const [u, v, r, c, a] of S) for (const dx of [0, -w, w]) { x.globalAlpha = a; x.fillStyle = b ? '#383838' : c; x.beginPath(); x.ellipse(u * w + dx, v * h, r, r * 0.7, u * 6, 0, 7); x.fill(); } if (o.scratch) for (let i = 0; i < o.scratch; i++) { x.globalAlpha = rnd(0.05, 0.3); x.strokeStyle = b ? '#fff' : '#fff'; x.lineWidth = rnd(0.5, 1.3); const p = Math.random() * w, q = Math.random() * h, a = rnd(-0.3, 0.3) + (o.dir || 0), l = rnd(20, 120); x.beginPath(); x.moveTo(p, q); x.lineTo(p + Math.cos(a) * l, q + Math.sin(a) * l); x.stroke(); } x.globalAlpha = 1; };
      const rep = o.rep || [1, 1]; return { map: canvasTex(512, 512, draw(false), ...rep), bumpMap: canvasTex(512, 512, draw(true), ...rep, false), bumpScale: o.bump || 0.8 };
    }
    // 籐や糸を巻いた面。v は長さ（m）、pitch は1本の太さ
    const wound = (c0, c1, pitch) => { const d = b => (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, b ? '#000' : c1); g.addColorStop(0.5, b ? '#fff' : c0); g.addColorStop(1, b ? '#000' : c1); x.fillStyle = g; x.fillRect(0, 0, w, h); }; return { map: canvasTex(8, 32, d(false), 1, 1 / pitch), bumpMap: canvasTex(8, 32, d(true), 1, 1 / pitch, false), bumpScale: 1.2 }; };
    const mats = {}, mat = (k, f) => mats[k] || (mats[k] = f());

    /* ---------- 刀: 反りの深い刀身、刃文、巴紋のはばき、白い鮫皮に黒の菱巻き ---------- */
    const hamon = () => mat('hamon', () => { const H = []; let q = 0; for (let i = 0; i < 1024; i++) { q = q * 0.93 + rnd(-0.012, 0.012); H.push(0.63 + 0.035 * Math.sin(i * 0.05) + 0.022 * Math.sin(i * 0.131 + 1) + q); }
      const d = kind => (x, w, h) => { for (let y = 0; y < h; y++) { const e = H[y] * w, g = x.createLinearGradient(0, 0, w, 0), c = kind ? ['#333', '#3a3a3a', '#8a8a8a', '#707070'] : ['#aab4bd', '#b7c1ca', '#f7fbfd', '#e3eaee']; g.addColorStop(0, c[0]); g.addColorStop(clamp(e / w - 0.07, 0, 1), c[1]); g.addColorStop(clamp(e / w + 0.015, 0, 1), c[2]); g.addColorStop(1, c[3]); x.fillStyle = g; x.fillRect(0, y, w, 1); } if (!kind) for (let i = 0; i < 500; i++) { x.globalAlpha = 0.05; x.fillStyle = i % 2 ? '#5d6871' : '#fff'; x.fillRect(Math.random() * w * 0.55, Math.random() * h, 1.5, rnd(10, 60)); } x.globalAlpha = 1; };
      return new THREE.MeshStandardMaterial({ map: canvasTex(128, 1024, d(0)), roughnessMap: canvasTex(128, 1024, d(1), 1, 1, false), roughness: 1, metalness: 0.88, color: new THREE.Color(1.4, 1.4, 1.42) }); });
    const CELLS = 15, T0 = -0.232, T1 = 0.014, cell = y => (y - T0) / (T1 - T0) * CELLS;
    function katana() {
      const g = new THREE.Group();
      const rows = geo('kRows', () => { const R = [], n = 84; for (let i = 0; i <= n; i++) { const t = i / n, c = -0.047 * Math.pow(t, 1.75), w = 0.0315 * (1 - 0.27 * t), k = Math.max(0, (t - 0.955) / 0.045), sp = c - w / 2, ed = lerp(c + w / 2, sp + 0.0006, 1 - Math.sqrt(Math.max(0, 1 - k * k))), rd = Math.min(lerp(sp + w * 0.33, sp, Math.pow(k, 1.6)), ed), th = 0.0037 * (1 - 0.36 * t) * (1 - k * k * 0.95), mu = Math.min(sp + 0.0013 * (1 - k), rd), y = t * 0.78 + 0.035;
        R.push([[0, y, ed], [th, y, rd], [th * 0.82, y, mu], [0, y, sp - 0.0005], [-th * 0.82, y, mu], [-th, y, rd], [0, y, ed]]); } return R; });
      add(g, geo('kJi1', () => facets(rows, 0, 1, (q, v) => [q ? 0 : 1, v])), hamon()); add(g, geo('kJi2', () => facets(rows, 5, 6, (q, v) => [q === 5 ? 0 : 1, v])), hamon());
      add(g, geo('kShinogi', () => facets(rows, 1, 5, (q, v) => [q / 6, v])), mat('shinogi', () => std(0xb4bec8, { metalness: 0.95, roughness: 0.17 })));
      const cu = mat('habaki', () => std(0xc98d3f, { metalness: 0.88, roughness: 0.3 }));
      add(g, geo('kHabaki', () => sweep([[0.028, 0, 0.0168, 0.0053, 7], [0.0285, 0, 0.0172, 0.0056, 7], [0.0575, -0.0002, 0.0166, 0.0049, 7], [0.058, -0.0002, 0.0162, 0.0046, 7]], { seg: 32 })), cu);
      const mon = mat('tomoe', () => std(0xffffff, { metalness: 0.75, roughness: 0.38, map: canvasTex(128, 128, (x, w) => { x.fillStyle = '#d99c4a'; x.fillRect(0, 0, w, w); x.strokeStyle = '#e9b765'; x.lineWidth = 5; x.strokeRect(5, 5, w - 10, w - 10); x.translate(64, 64); x.fillStyle = '#1c120a'; x.beginPath(); x.arc(0, 0, 50, 0, 7); x.fill(); x.strokeStyle = '#d99c4a'; x.fillStyle = '#d99c4a'; x.lineCap = 'round'; for (let i = 0; i < 3; i++) { x.save(); x.rotate(i * 2.094); x.beginPath(); x.arc(0, -22, 12, 0, 7); x.fill(); x.lineWidth = 9; x.beginPath(); x.arc(0, 0, 32, -1.45, 0.1); x.stroke(); x.lineWidth = 4; x.beginPath(); x.arc(0, 0, 36, 0, 0.55); x.stroke(); x.restore(); } }) }));
      for (const s of [-1, 1]) { const p = add(g, geo('kMon', () => new THREE.PlaneGeometry(0.0235, 0.0235)), mon, s * 0.0056, 0.0425, 0); p.rotation.y = s * Math.PI / 2; }
      const black = mat('kIron', () => std(0x17130f, { metalness: 0.55, roughness: 0.5, ...metal('#ffffff', ['#6b6058', '#a59a8c'], { bump: 0.5, n: 300, alpha: 0.25 }) }));
      add(g, geo('kTsuba', () => { const pr = [[0.006, -0.0026], [0.034, -0.0024], [0.0372, -0.0031], [0.039, -0.0026], [0.0396, 0], [0.039, 0.0026], [0.0372, 0.0031], [0.034, 0.0024], [0.006, 0.0026]]; const q = new THREE.LatheGeometry(pr.map(p => new THREE.Vector2(...p)), 72), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), k = 1 - 0.03 * Math.cos(a * 4 + Math.PI) ; p.setX(i, p.getX(i) * k * 0.96); p.setZ(i, p.getZ(i) * k); } q.computeVertexNormals(); return q; }), black, 0, 0.0245, 0);
      add(g, geo('kSeppa', () => merge([sweep([[0.0205, 0, 0.021, 0.0148, 2.2], [0.0217, 0, 0.021, 0.0148, 2.2]], { seg: 32 }), sweep([[0.0273, 0, 0.0205, 0.0105, 2.4], [0.0285, 0, 0.0205, 0.0105, 2.4]], { seg: 32 })])), gold);
      // 柄: 菱の所だけくぼませ、鮫皮をのぞかせる
      const tile = b => (x, w, h) => { x.fillStyle = b ? '#c8c8c8' : '#14110f'; x.fillRect(0, 0, w, h); for (let i = -h; i < w + h; i += 5) for (const s of [1, -1]) { x.globalAlpha = b ? 0.5 : 0.55; x.strokeStyle = b ? '#777' : '#2f2925'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(i, s > 0 ? 0 : h); x.lineTo(i + h * 0.9, s > 0 ? h : 0); x.stroke(); } x.globalAlpha = 1; x.save(); x.beginPath(); x.moveTo(w * 0.5, h * 0.15); x.lineTo(w * 0.72, h * 0.5); x.lineTo(w * 0.5, h * 0.85); x.lineTo(w * 0.28, h * 0.5); x.closePath(); x.fillStyle = b ? '#404040' : '#ece8dc'; x.fill(); x.clip(); for (let i = 0; i < 240; i++) { const p = Math.random() * w, q = Math.random() * h, r = rnd(1.5, 3.6); x.fillStyle = b ? '#8a8a8a' : i % 3 ? '#fffdf4' : '#cfc8b6'; x.beginPath(); x.arc(p, q, r, 0, 7); x.fill(); } x.restore(); };
      const ito = mat('ito', () => std(0xffffff, { map: canvasTex(256, 128, tile(false), 2, 1), bumpMap: canvasTex(256, 128, tile(true), 2, 1, false), bumpScale: 1.5, roughness: 0.82 }));
      add(g, geo('kTsuka', () => { const n = CELLS * 8, st = []; for (let i = 0; i <= n; i++) { const t = i / n, y = lerp(T0, T1, t); st.push([y, -0.004 * Math.pow(1 - t, 2), 0.0172 + 0.0012 * Math.pow(2 * t - 1, 2), 0.0127 + 0.0008 * Math.pow(2 * t - 1, 2), 2.3]); }
        return sweep(st, { seg: 56, uv: y => cell(y), disp: (a, y) => { const f = cell(y) % 1, d = Math.abs(f - 0.5) / 0.38 + Math.abs(Math.cos(a)) / 0.64; return d < 1 ? -0.0017 * Math.min(1, (1 - d) * 5) : 0.0005 * Math.min(1, (d - 1) * 2); } }); }), ito);
      const cap = mat('kCap', () => urushi(0x14100e, { roughness: 0.5 })); add(g, geo('kKashira', () => sweep([[-0.2475, -0.0042, 0.011, 0.0075, 2.3], [-0.246, -0.0042, 0.0148, 0.0105, 2.3], [-0.241, -0.0042, 0.018, 0.0133, 2.3], [-0.231, -0.004, 0.0191, 0.0141, 2.3]], { seg: 40, sub: 4 })), cap); add(g, geo('kFuchi', () => sweep([[0.0115, 0, 0.0189, 0.0139, 2.3], [0.0125, 0, 0.0193, 0.0143, 2.3], [0.0205, 0, 0.0197, 0.0146, 2.3]], { seg: 40 })), cap);
      for (const s of [-1, 1]) add(g, geo('kMenuki', () => { const q = new THREE.SphereGeometry(1, 16, 10); q.scale(0.0022, 0.0125, 0.0045); return q; }), gold, s * 0.0118, lerp(T0, T1, (s > 0 ? 9.5 : 6.5) / CELLS), -0.001);
      return g;
    }

    /* ---------- 槍: 漆の柄、籐巻き、黒い口金、鎬の立った両刃 ---------- */
    function spear() {
      const g = new THREE.Group(), dark = mat('yShaft', () => new THREE.MeshPhysicalMaterial({ ...wood('#4a2416', '#1f0d07', '#6f3a22', { along: true, rep: [1, 1], bump: 0.25 }), roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 }));
      add(g, geo('yShaft', () => sweep([[-1.12, 0, 0.0145, 0.0145], [-0.4, 0, 0.0142, 0.0142], [1.0, 0, 0.0132, 0.0132]], { seg: 20, sub: 6 })), dark);
      add(g, geo('yIshi', () => { const q = new THREE.LatheGeometry([[0.001, -1.215], [0.006, -1.205], [0.0135, -1.16], [0.0165, -1.12], [0.0165, -1.075], [0.0148, -1.07]].map(p => new THREE.Vector2(...p)), 24); return q; }), mat('yIron', () => std(0x3c3836, { metalness: 0.8, roughness: 0.42, ...metal('#fff', ['#5a4a3c', '#aaa'], { bump: 0.5 }) })));
      add(g, geo('yWrap', () => sweep([[0.965, 0, 0.0146, 0.0146], [1.36, 0, 0.0146, 0.0146]], { seg: 28, sub: 2, open: true })), mat('yWrap', () => std(0xffffff, { ...wound('#c98f56', '#8a5730', 0.0014), roughness: 0.55 })));
      add(g, geo('yRings', () => { const L = []; for (let i = 0; i < 11; i++) L.push(ring(0.0154, 0.0024, 0.962 + i * 0.0046)); for (let i = 0; i < 13; i++) L.push(ring(0.0152, 0.0019, 1.034 + i * 0.0262)); L.push(ring(0.0152, 0.0021, 1.356)); return merge(L); }), mat('yRing', () => std(0xc89060, { roughness: 0.45 })));
      add(g, geo('yKuchi', () => new THREE.LatheGeometry([[0.0148, 1.358], [0.0158, 1.363], [0.0156, 1.372], [0.0118, 1.398], [0.0105, 1.4], [0.001, 1.4]].map(p => new THREE.Vector2(...p)), 28)), mat('yBlack', () => urushi(0x120e0d)));
      const rows = geo('yRows', () => { const R = [], n = 60; for (let i = 0; i <= n; i++) { const t = i / n, y = 1.392 + t * 0.29, up = clamp(t / 0.1, 0, 1), tip = Math.max(0, (t - 0.72) / 0.28), w = (t < 0.1 ? lerp(0.0088, 0.0192, Math.pow(up, 1.2)) : lerp(0.0192, 0.0156, (t - 0.1) / 0.62)) * Math.pow(1 - tip * tip * 0.999, 0.85), th = lerp(0.0086, 0.006, t) * Math.sqrt(1 - tip * tip * 0.998), e = 0.0007 * (1 - tip); R.push([[0, y, w], [th, y, 0], [0, y, -w], [-th, y, 0], [0, y, w]].map(p => p)); void e; } return R; });
      add(g, geo('yBlade', () => facets(rows, 0, 4, (q, v) => [q % 2, v])), mat('yBlade', () => std(0xffffff, { map: canvasTex(128, 512, (x, w, h) => { const l = x.createLinearGradient(0, 0, w, 0); l.addColorStop(0, '#f6fafc'); l.addColorStop(0.16, '#dfe6ea'); l.addColorStop(0.22, '#b4bfc8'); l.addColorStop(1, '#a5b0ba'); x.fillStyle = l; x.fillRect(0, 0, w, h); for (let i = 0; i < 400; i++) { x.globalAlpha = 0.09; x.fillStyle = i % 2 ? '#fff' : '#5c676f'; x.fillRect(Math.random() * w, Math.random() * h, rnd(0.8, 2), rnd(20, 110)); } x.globalAlpha = 1; }), metalness: 0.88, roughness: 0.24, color: new THREE.Color(1.3, 1.3, 1.32) })));
      return g;
    }

    /* ---------- 火縄銃: 寸法は参考画像の側面から読み取った（1目盛 = 1.805mm） ---------- */
    function gun() {
      const g = new THREE.Group(), K = 0.001805, p = (x, y) => [(x - 225) * K, (y - 119) * K], q = (x, y) => p(60 + x / 3.243, 75 + y / 3.243), Y = x => (x - 225) * K, Z = y => (y - 119) * K, side = -0.0205;      // q は拡大図の座標
      const stock = mat('gWood', () => new THREE.MeshPhysicalMaterial({ ...wood('#7d4a2b', '#371a0e', '#a9703f', { rep: [1.1, 6], figure: true, lines: 230, contrast: 0.34, bump: 0.35 }), roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.35 }));
      add(g, geo('gStock', () => plate([[69, 153.6], [106, 138], [152, 123.6], [199, 111.5], [245, 103.4], [291, 100.5], [332, 100.5], [333, 104], [500, 103.4], [768, 101], [768, 109], [752, 118], [744, 121.5], [600, 123.6], [430, 126.4], [322, 129], [276, 130.5], [220, 135.4], [183, 147.6], [152, 161.5], [126, 181], [112, 186.4], [97, 186.4], [88, 180.5], [77, 173]].map(e => p(...e)), 0.041, 0.0075, null, false)), stock);
      const iron = mat('gIron', () => std(0xffffff, { ...metal('#4a3d35', ['#2a211c', '#6d5141', '#7a6a5c'], { rep: [3, 1], bump: 0.7 }), metalness: 0.72, roughness: 0.46 })), brass = mat('gBrass', () => std(0xffffff, { ...metal('#463d31', ['#28221b', '#665840', '#2c2e28'], { bump: 0.7, rep: [14, 14] }), metalness: 0.7, roughness: 0.42 })), hole = mat('gHole', () => std(0x0a0706, { roughness: 0.9 })), by = Z(101.5);
      // 八角の銃身と、開いた銃口
      add(g, geo('gBarrel', () => { const c = new THREE.CylinderGeometry(0.0112, 0.0135, Y(772) - Y(322), 8, 1).toNonIndexed(); c.rotateY(Math.PI / 8); c.computeVertexNormals(); return c; }), iron, 0, (Y(772) + Y(322)) / 2, by);
      add(g, geo('gMuzzle', () => new THREE.LatheGeometry([[0.0112, 0], [0.0125, 0.001], [0.0128, 0.005], [0.0116, 0.008], [0.0114, 0.014], [0.0126, 0.022], [0.0168, 0.032], [0.0172, 0.0365], [0.0162, 0.039], [0.0085, 0.039], [0.0078, 0.037], [0.0078, 0.01]].map(e => new THREE.Vector2(...e)), 40)), iron, 0, Y(770), by); add(g, geo('gBore', () => cyl(0.0078, 0.0078, 0.002)), hole, 0, Y(770) + 0.02, by);
      add(g, geo('gSights', () => merge([box(0.013, 0.026, 0.0035).translate(0, Y(417), by - 0.0145), box(0.0042, 0.012, 0.012).translate(-0.0045, Y(414), by - 0.0195), box(0.0042, 0.012, 0.012).translate(0.0045, Y(414), by - 0.0195), box(0.0045, 0.013, 0.011).translate(0, Y(776), by - 0.016)])), iron);
      add(g, geo('gBands', () => merge([box(0.0025, 0.05, 0.0045).translate(-0.0212, Y(380), Z(106)), sweep([[Y(741), Z(112.6), 0.0195, 0.0212, 5], [Y(747), Z(112.2), 0.0195, 0.0212, 5]], { seg: 32 })])), brass);
      add(g, geo('gRod', () => cyl(0.0042, 0.0042, 0.05, 14)), mat('gRod', () => std(0x5a2f18, { roughness: 0.5 })), 0, Y(757), Z(114.8));
      // 銃床の象嵌: 細長い唐金の板に、金の葉
      add(g, geo('gInlay', () => plate([q(286, 246), q(330, 212), q(430, 176), q(560, 146), q(690, 124), q(760, 122), q(960, 126), q(966, 150), q(820, 160), q(700, 166), q(600, 184), q(470, 216), q(360, 252), q(300, 262)], 0.0028, 0.0007).translate(side - 0.0004, 0, 0)), brass);
      add(g, geo('gLeaves', () => { const L = [], leaf = (x, y, r, s) => { const e = q(x, y), k = new THREE.SphereGeometry(1, 10, 6); k.scale(0.0006, 0.0062 * s, 0.0019 * s); k.rotateX(r); k.translate(side - 0.0019, e[0], e[1]); L.push(k); }; [[330, 236], [385, 214], [440, 197], [495, 180], [550, 168]].forEach(([x, y], i) => { leaf(x, y, 0.5, 0.8); leaf(x + 12, y - 9, 1.5, 0.7); leaf(x + 14, y + 7, -0.5, 0.75); leaf(x - 11, y + 5, 2.2, 0.6); }); return merge(L); }), mat('gLeaf', () => std(0xa08a55, { metalness: 0.75, roughness: 0.4 })));
      // からくり: 火ばさみ、台、外ばね、火皿と火ぶた
      const X = side - 0.0065;
      add(g, geo('gSerp', () => tube([[748, 136], [764, 116], [776, 96], [800, 72], [838, 52], [880, 42], [918, 43], [942, 56], [952, 76], [957, 92]].map(e => [X, ...q(...e)]), t => 0.0031 + 0.0016 * Math.sin(t * Math.PI) + (t > 0.93 ? 0.0012 : 0), 60, 12)), brass);
      add(g, geo('gLock', () => merge([plate([q(764, 134), q(776, 100), q(800, 80), q(826, 80), q(830, 134)], 0.008, 0.001, null, false).translate(side - 0.003, 0, 0), box(0.006, 0.05, 0.0035).translate(side - 0.003, q(905, 0)[0], q(0, 88)[1]), box(0.008, 0.008, 0.0125).translate(X, q(957, 0)[0], q(0, 98)[1]), cyl(0.0042, 0.0042, 0.008, 20).rotateZ(Math.PI / 2).translate(side - 0.005, ...q(748, 136)), cyl(0.0026, 0.0026, 0.01, 16).rotateZ(Math.PI / 2).translate(side - 0.005, ...q(816, 118))])), brass);
      add(g, geo('gSpring', () => tube([[640, 164], [720, 160], [830, 154], [915, 150], [940, 145], [944, 137], [936, 130], [900, 129], [800, 133], [716, 134], [680, 126]].map(e => [side - 0.0045, ...q(...e)]), t => 0.0022 - 0.0008 * Math.abs(t - 0.5), 70, 8)), brass);
      add(g, geo('gPan', () => merge([box(0.012, 0.03, 0.0085).translate(side - 0.0035, q(1018, 0)[0], q(0, 104)[1]), box(0.015, 0.0225, 0.0032).translate(side - 0.005, q(1040, 0)[0], q(0, 92)[1]), box(0.0045, 0.012, 0.013).translate(side - 0.0105, q(1078, 0)[0], q(0, 102)[1]), cyl(0.0036, 0.0036, 0.014, 16).rotateZ(Math.PI / 2).translate(side - 0.004, ...q(1104, 102)), box(0.0045, 0.018, 0.006).translate(side - 0.002, q(990, 0)[0], q(0, 112)[1])])), brass);
      add(g, geo('gTrig', () => merge([tube([[0, ...q(806, 160)], [0, ...q(812, 178)], [0, ...q(828, 186)]], t => 0.0026 - 0.0006 * t, 12, 8), sweep([[q(392, 0)[0], q(0, 244)[1], 0.0045, 0.0045], [q(436, 0)[0], q(0, 232)[1], 0.0045, 0.0045]], { seg: 14 }), cyl(0.0062, 0.0056, 0.009, 22).rotateZ(Math.PI / 2).translate(0, ...q(416, 262)), box(0.004, 0.0085, 0.013).translate(0, ...q(414, 249))])), brass);
      add(g, geo('gPegR', () => { const L = []; for (const e of [q(605, 103), q(375, 185), q(1085, 129), p(461, 113), p(595, 112), p(672, 111)]) { const k = new THREE.TorusGeometry(0.0034, 0.0009, 8, 20); k.rotateY(Math.PI / 2); k.translate(side + 0.0001, ...e); L.push(k, k.clone().translate(-2 * side, 0, 0)); } return merge(L); }), brass); add(g, geo('gPeg', () => { const L = []; for (const e of [q(605, 103), q(375, 185), q(1085, 129), p(461, 113), p(595, 112), p(672, 111)]) L.push(cyl(0.0031, 0.0031, 0.0412, 16).rotateZ(Math.PI / 2).translate(0, ...e)); return merge(L); }), hole);
      return g;
    }

    /* ---------- 長弓: 黒漆に赤茶の籐。握りは下から3分の1。弦は +z 側 ---------- */
    const BOWP = [[-0.745, 0.128], [-0.7, 0.119], [-0.6, 0.072], [-0.45, 0.02], [-0.25, -0.004], [0, 0], [0.3, -0.018], [0.65, -0.03], [0.95, -0.01], [1.17, 0.035], [1.33, 0.088], [1.42, 0.112], [1.47, 0.116]];
    const bowPath = () => geo('bowD', () => { const c = new THREE.CatmullRomCurve3(BOWP.map(e => V(0, ...e))), D = []; for (let i = 0; i <= 220; i++) { const t = i / 220, v = c.getPointAt(t), k = Math.pow(Math.abs(2 * t - 0.92), 3); D.push([v.y, v.z, 0.0098 * (1 - 0.32 * k), 0.0135 * (1 - 0.28 * k), 3.2]); } return D; });
    function bow() {
      const g = new THREE.Group(), D = bowPath(), at = (a, b, inf) => { const i = Math.round(a * 220), j = Math.max(i + 1, Math.round(b * 220)); return sweep(D.slice(i, j + 1).map(r => [r[0], r[1], r[2] + inf, r[3] + inf, 3]), { seg: 20 }); };
      add(g, geo('bBody', () => sweep(D, { seg: 20 })), mat('bBlack', () => urushi(0x15110f, { roughness: 0.32 })));
      add(g, geo('bTo', () => merge([[0.022, 0.085], [0.14, 0.158], [0.205, 0.222], [0.248, 0.265], [0.418, 0.436], [0.47, 0.486], [0.57, 0.59], [0.645, 0.662], [0.72, 0.738], [0.8, 0.82], [0.872, 0.975]].map(e => at(...e, 0.0012)))), mat('bTo', () => std(0xffffff, { ...wound('#8c3f2b', '#4a1c13', 0.0022), roughness: 0.5 })));
      add(g, geo('bGrip', () => at(0.298, 0.362, 0.0024)), mat('bGrip', () => std(0xffffff, { ...wound('#6b2a1f', '#35110c', 0.008), roughness: 0.75 })));
      add(g, geo('bThin', () => merge([[0.292, 0.298], [0.362, 0.368], [0.1, 0.106], [0.85, 0.856]].map(e => at(...e, 0.0018)))), mat('bThin', () => std(0xb98a4a, { roughness: 0.5 })));
      const a = D[3], b = D[216], hemp = mat('bString', () => std(0xe2d3ae, { roughness: 0.8 })); g.userData.string = add(g, geo('bString', () => tube([[0, a[0], a[1] + 0.009], [0, 0.1, (a[1] + b[1]) / 2 + 0.013], [0, b[0], b[1] + 0.009]], 0.0014, 12, 7)), hemp); g.userData.ends = [[0, a[0], a[1] + 0.009], [0, b[0], b[1] + 0.009]]; g.userData.hemp = hemp; add(g, geo('bLoops', () => merge([ring(0.0118, 0.0021, a[0], a[1], 0.86), ring(0.0112, 0.0021, b[0], b[1], 0.86)])), mat('bLoop', () => std(0xb8412f, { roughness: 0.8 }))); add(g, geo('bNock', () => cyl(0.0024, 0.0024, 0.09, 10)), mat('bLoop'), 0, 0.02, (a[1] + b[1]) / 2 + 0.0125);
      return g;
    }
    // 矢: 赤漆の柄、縞の鷹の羽、赤と金の巻き、黒い巻きの先に鉄の矢じり。原点は矢筈に近い所
    const edge = m => { m.map.wrapS = m.map.wrapT = THREE.ClampToEdgeWrapping; m.map.needsUpdate = true; return m; };      // 羽の縁に反対側の色がにじまないように
    function arrow() {
      const g = new THREE.Group(), cy = (k, r0, r1, a, b, m) => add(g, geo(k, () => cyl(r0, r1, b - a, 14)), m, 0, (a + b) / 2, 0), red = mat('aRed', () => std(0xb23a2a, { roughness: 0.5 }));
      cy('aShaft', 0.0042, 0.004, -0.12, 0.8, mat('aShaft', () => new THREE.MeshPhysicalMaterial({ color: 0xa8461d, roughness: 0.34, clearcoat: 0.5 }))); cy('aNock', 0.0052, 0.0046, -0.155, -0.12, red); add(g, geo('aSlot', () => box(0.0022, 0.009, 0.012)), mat('aSlot', () => std(0x2a0d08)), 0, -0.152, 0);
      cy('aW1', 0.005, 0.005, -0.118, -0.104, red); cy('aW2', 0.005, 0.005, 0.078, 0.1, red); cy('aGold', 0.0048, 0.0047, 0.1, 0.172, mat('aGold', () => std(0xd2a53f, { metalness: 0.55, roughness: 0.38 }))); cy('aBlk', 0.005, 0.0049, 0.748, 0.8, mat('aBlk', () => std(0xffffff, { ...wound('#241f1d', '#050404', 0.0012), roughness: 0.6 })));
      add(g, geo('aTip', () => { const q = new THREE.LatheGeometry([[0.0047, 0], [0.0036, 0.008], [0.004, 0.014], [0.0056, 0.022], [0.0042, 0.038], [0.0003, 0.06]].map(e => new THREE.Vector2(...e)), 8).toNonIndexed(); q.computeVertexNormals(); return q; }), mat('aTip', () => std(0x4b4a4a, { metalness: 0.85, roughness: 0.36 })), 0, 0.8, 0);
      const fm = mat('aFeather', () => edge(std(0xffffff, { side: THREE.DoubleSide, roughness: 0.9, alphaTest: 0.5, map: canvasTex(1024, 128, (x, w, h) => { x.clearRect(0, 0, w, h); x.save(); x.beginPath(); x.moveTo(6, h); x.lineTo(0, 60); let u = 0; for (const [a, d] of [[150, 26], [330, 10], [420, 40], [640, 8], [720, 34], [930, 16]]) { x.lineTo(a, 14 + u * 3); x.lineTo(a + 26, 14 + d); u++; } x.lineTo(w - 60, 34); x.lineTo(w, h); x.closePath(); x.clip(); x.fillStyle = '#e9dfcc'; x.fillRect(0, 0, w, h);
        for (let i = -1; i < 7; i++) { const c = i * 165; x.fillStyle = '#5b4537'; x.beginPath(); x.moveTo(c, h); x.lineTo(c + 105, h); x.lineTo(c + 175, 0); x.lineTo(c + 70, 0); x.fill(); } for (let i = 0; i < 420; i++) { const c = Math.random() * w; x.globalAlpha = rnd(0.08, 0.35); x.strokeStyle = i % 2 ? '#fff' : '#2a1c14'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(c, h); x.lineTo(c + 72, 0); x.stroke(); } x.restore(); x.globalAlpha = 1; }) })));
      for (let i = 0; i < 3; i++) { const f = add(g, geo('aVane', () => { const q = new THREE.PlaneGeometry(0.18, 0.024, 12, 3), p = q.attributes.position; for (let k = 0; k < p.count; k++) { const Y0 = p.getX(k), H = p.getY(k) + 0.012; p.setXYZ(k, 0.0022 * Math.sin(H * 90), -Y0 - 0.012, H + 0.0036); } q.computeVertexNormals(); return q; }), fm); f.rotation.y = i * 2.094; }
      add(g, geo('aQuill', () => merge([0, 1, 2].map(i => box(0.0013, 0.186, 0.0016).translate(0, -0.012, 0.0046).rotateY(i * 2.094)))), mat('aQuill', () => std(0xe8dcc0, { roughness: 0.6 }))); return g;
    }

    /* ---------- 扇子: 白い紙、竹の骨。+z が表 ---------- */
    function fan() {
      const g = new THREE.Group(), n = 19, SP = 2.03, R0 = 0.112, R1 = 0.272, leaf = new THREE.Group(); leaf.position.y = -0.028; g.add(leaf);
      const bam = mat('fBam', () => std(0xffffff, { ...wood('#dfc48c', '#b6925a', '#f1dfb4', { along: true, lines: 90, contrast: 0.35, bump: 0.3 }), roughness: 0.5 }));
      add(leaf, geo('fPaper', () => { const P = [], U = [], m = n * 2; for (let i = 0; i < m; i++) { const c = (j, r) => { const a = (j / m - 0.5) * SP, d = (j % 2 ? 0.0075 : -0.0045) * r / R1; return [Math.sin(a) * r, Math.cos(a) * r * (j % 2 ? 1 : 0.992), d]; }; for (let k = 0; k < 4; k++) { const r0 = lerp(R0, R1, k / 4), r1 = lerp(R0, R1, (k + 1) / 4), A = c(i, r0), B = c(i + 1, r0), C = c(i, r1), D = c(i + 1, r1); P.push(...A, ...B, ...C, ...B, ...D, ...C); U.push(i / m, k / 4, (i + 1) / m, k / 4, i / m, (k + 1) / 4, (i + 1) / m, k / 4, (i + 1) / m, (k + 1) / 4, i / m, (k + 1) / 4); } } const q = new THREE.BufferGeometry(); q.setAttribute('position', F32(P, 3)); q.setAttribute('uv', F32(U, 2)); q.computeVertexNormals(); return q; }),
        mat('fPaper', () => std(0xffffff, { side: THREE.DoubleSide, roughness: 0.92, map: canvasTex(512, 256, (x, w, h) => { x.fillStyle = '#fbfaf6'; x.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { x.globalAlpha = 0.09; x.strokeStyle = i % 2 ? '#c9bfa8' : '#fff'; x.beginPath(); const a = Math.random() * w, b = Math.random() * h; x.moveTo(a, b); x.quadraticCurveTo(a + rnd(-14, 14), b + rnd(-14, 14), a + rnd(-26, 26), b + rnd(-26, 26)); x.stroke(); } x.globalAlpha = 1; }), emissive: 0xffffff, emissiveIntensity: 0.05 })));
      const slat = (w0, w1, len, th, foot) => { const s = new THREE.Shape(); s.moveTo(-foot, -0.032); s.quadraticCurveTo(0, -0.0375, foot, -0.032); s.lineTo(w0 * 0.75, 0.002); s.lineTo(w0, 0.04); s.lineTo(w1, len); s.lineTo(-w1, len); s.lineTo(-w0, 0.04); s.lineTo(-w0 * 0.75, 0.002); s.closePath(); const q = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelSize: 0.0003, bevelThickness: 0.0003, bevelSegments: 1, curveSegments: 6 }); const p = q.attributes.position, u = q.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * 12, p.getY(i) * 2); return q; };
      for (let i = 1; i < n; i++) { const a = (i / n - 0.5) * SP, b = add(leaf, geo('fRib', () => slat(0.0027, 0.0023, 0.25, 0.0006, 0.0052)), bam, 0, 0, -0.0098 + i * 0.0002); b.rotation.z = -a; }
      for (const s of [-1, 1]) { const b = add(leaf, geo('fGuard', () => slat(0.0058, 0.0098, 0.276, 0.0026, 0.0064)), bam, 0, 0, s > 0 ? 0.0026 : -0.0126); b.rotation.z = -s * SP / 2; }
      add(leaf, geo('fPin', () => { const q = cyl(0.0024, 0.0024, 0.0195, 16); q.rotateX(Math.PI / 2); q.translate(0, 0, -0.0035); return q; }), mat('fPin', () => std(0xe9e4d6, { metalness: 0.4, roughness: 0.3 }))); return g;
    }

    /* ---------- 鍬: 端の広がった木の柄に、鉄の平たい刃。刃は手前へ深く折れる ---------- */
    function hoe() {
      const g = new THREE.Group(), ash = mat('hWood', () => std(0xffffff, { ...wood('#b98f58', '#7a5530', '#dab985', { along: true, rep: [1, 1], lines: 150, contrast: 0.4, bump: 0.9 }), roughness: 0.78 }));
      add(g, geo('hShaft', () => sweep([[-0.345, 0.014, 0.0285, 0.0225, 2.6], [-0.335, 0.0125, 0.0288, 0.0228, 2.6], [-0.27, 0.005, 0.0225, 0.0185, 2.4], [-0.16, -0.001, 0.0172, 0.0155], [0, 0, 0.0158, 0.0146], [0.3, 0.003, 0.0162, 0.0148], [0.58, 0, 0.0178, 0.0162], [0.75, 0, 0.0195, 0.0185, 3.2], [0.782, 0, 0.0195, 0.0185, 3.2]], { seg: 24, sub: 5 })), ash);
      add(g, geo('hEnd', () => sweep([[-0.3462, 0.0141, 0.0265, 0.0206, 2.6], [-0.345, 0.014, 0.0283, 0.0223, 2.6]], { seg: 24 })), mat('hEnd', () => std(0xd9bd8b, { roughness: 0.9 })));
      const steel = mat('hSteel', () => std(0xffffff, { ...metal('#c3c7ca', ['#8c8f90', '#e6eaec', '#8a7763'], { scratch: 260, dir: 1.57, bump: 0.35, alpha: 0.22, rep: [3, 3] }), metalness: 0.75, roughness: 0.4, side: THREE.DoubleSide })), worn = mat('hWorn', () => std(0xffffff, { ...metal('#6a625c', ['#3c332d', '#8b7a6c', '#a9a49c'], { scratch: 200, dir: 1.57, rep: [4, 4] }), metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide }));
      const head = new THREE.Group(); head.position.set(0, 0.752, -0.012); head.rotation.x = -(Math.PI - 1.2); g.add(head);      // 柄と刃のあいだは約69度
      const sheet = (a, b, th0, th1, w0, w1) => { const st = []; for (let i = 0; i <= 14; i++) { const t = i / 14, y = lerp(a, b, t); st.push([y, 0.55 * y * y, lerp(th0, th1, t), lerp(w0, w1, t), 9]); } return sweep(st, { seg: 28 }); };
      const uvFlat = q => { const p = q.attributes.position, u = q.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * 4, p.getY(i) * 4); return q; };
      add(head, geo('hBlade', () => uvFlat(sheet(-0.012, 0.262, 0.0033, 0.0024, 0.063, 0.071))), steel); add(head, geo('hEdge', () => uvFlat(sheet(0.246, 0.315, 0.0019, 0.0004, 0.0685, 0.069))), worn);
      add(g, geo('hEye', () => merge([sweep([[0.722, 0, 0.0215, 0.0205, 3.4], [0.724, 0, 0.0225, 0.0215, 3.4], [0.772, 0, 0.0225, 0.0215, 3.4], [0.774, 0, 0.0215, 0.0205, 3.4]], { seg: 32 })])), worn);
      return g;
    }

    /* ---------- 鎌: 三日月の刃に、のこぎりの目 ---------- */
    function sickle() {
      const g = new THREE.Group(), s = 0.00106, B = 0.1, pt = ([x, y]) => [(236 - y) * s + B, -(339 - x) * s], C = a => new THREE.CatmullRomCurve3(a.map(e => { const [y, z] = pt(e); return V(0, y, z); }));
      const out = C([[352, 240], [351, 192], [327, 149], [287, 113], [237, 89], [187, 79], [130, 77]]), inn = C([[326, 240], [319, 206], [301, 176], [271, 148], [236, 122], [190, 98], [130, 77]]);
      add(g, geo('sBlade', () => { const R = [], n = 440; for (let i = 0; i <= n; i++) { const t = i / n, a = out.getPointAt(t), b = inn.getPointAt(t), T = inn.getTangentAt(t), saw = t > 0.1 && t < 0.86 ? ((i % 5) / 4) * 0.0014 : 0, d = b.clone().sub(a), w = d.length() || 1e-6; d.divideScalar(w); b.addScaledVector(d, -saw); b.addScaledVector(T, 0); const th = 0.0016 * Math.min(1, w / 0.008) + 0.0001, m = a.clone().lerp(b, 0.62), e = 0.0002; R.push([[e, b.y, b.z], [th, m.y, m.z], [th, a.y, a.z], [-th, a.y, a.z], [-th, m.y, m.z], [-e, b.y, b.z], [e, b.y, b.z]]); }
        const q = facets(R, 0, 6, () => [0, 0]), p = q.attributes.position, u = q.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getZ(i) * 5, p.getY(i) * 5); return q; }), mat('sRust', () => std(0xffffff, { ...metal('#4a413b', ['#2a221e', '#5e4839', '#857b73', '#38302c', '#928a82'], { n: 1500, size: 13, bump: 1.1, alpha: 0.5, scratch: 60 }), metalness: 0.62, roughness: 0.55, side: THREE.DoubleSide })));
      add(g, geo('sTang', () => sweep([[B - 0.022, 0.0005, 0.0085, 0.0028, 5], [B + 0.004, 0.0002, 0.0125, 0.0018, 5]], { seg: 20, sub: 3 })), mat('sRust'));
      add(g, geo('sHandle', () => sweep([[-0.142, 0.012, 0.0152, 0.0145], [-0.14, 0.012, 0.0163, 0.0155], [-0.08, 0.006, 0.0155, 0.0148], [0, 0, 0.0142, 0.0136], [0.06, -0.001, 0.0133, 0.0128], [0.083, -0.001, 0.0126, 0.0121]], { seg: 28, sub: 6 })), mat('sWood', () => new THREE.MeshPhysicalMaterial({ ...wood('#754a30', '#33190e', '#9c6d49', { along: true, lines: 200, contrast: 0.45, bump: 0.7 }), roughness: 0.55, clearcoat: 0.2 })));
      add(g, geo('sEnd', () => sweep([[-0.1428, 0.0121, 0.0138, 0.0131], [-0.1418, 0.012, 0.015, 0.0143]], { seg: 28 })), mat('sEnd', () => std(0xb9a58c, { roughness: 0.95 })));
      add(g, geo('sFer', () => merge([ring(0.0132, 0.0022, 0.0815, -0.001, 1.04), ring(0.013, 0.0022, 0.0775, -0.001, 1.04), sweep([[0.076, -0.001, 0.0143, 0.0138], [0.0835, -0.001, 0.0139, 0.0134]], { seg: 28 })])), mat('sFer', () => std(0x4a4140, { metalness: 0.75, roughness: 0.42 })));
      add(g, geo('sPeg', () => cyl(0.0022, 0.0022, 0.0285, 12).rotateZ(Math.PI / 2)), mat('sFer'), 0, 0.055, -0.001); return g;
    }
    return { katana, spear, gun, bow, arrow, fan, hoe, sickle };
  };
})(window);
