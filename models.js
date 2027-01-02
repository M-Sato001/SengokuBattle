/* 人物の形。外部の3D素材は使わず、すべて計算で作る。
   頭・手・足は「距離の式」で彫った滑らかな曲面（計算は shapes.js）、服と鎧は輪切りをつないだ面。
   使い方: const M = Models(THREE);  前は -z、単位は m */
(function (root) {
  'use strict';
  root.Models = function (THREE) {
    const { FACES, MORPHS } = root.Shapes, { step } = root.Shapes.math, col = h => new THREE.Color(h);
    // 彫った形（shapes.js）を、画面に出せる形にする
    function carved(name) {
      const s = root.Shapes.get(name), g = new THREE.BufferGeometry(), at = a => new THREE.BufferAttribute(a, 3); g.setAttribute('position', at(s.position)); g.setAttribute('normal', at(s.normal)); g.setAttribute('color', at(s.color)); g.setIndex(new THREE.BufferAttribute(s.position.length / 3 > 65535 ? s.index : Uint16Array.from(s.index), 1));
      if (s.uv) g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2)); if (s.morphs.length) { g.morphAttributes.position = s.morphs.map(at); g.morphTargetsRelative = true; } return g;
    }

    /* ---------- 服と鎧 ---------- */
    function loft(rings, o = {}) {      // rings: [y, 横半径, 奥行半径, 奥行のずれ]
      const seg = o.seg || 28, sub = o.sub || 5, R = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      for (let i = 0; i < rings.length - 1; i++) for (let s = 0; s < sub; s++) { const g = k => rings[Math.max(0, Math.min(rings.length - 1, k))]; R.push([0, 1, 2, 3].map(q => cr(g(i - 1)[q] || 0, g(i)[q] || 0, g(i + 1)[q] || 0, g(i + 2)[q] || 0, s / sub))); }
      R.push(rings[rings.length - 1]); const P = [], U = [], I = [], W = seg + 1;
      R.forEach(([y, rx, rz, cz], j) => { for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, e = o.fold ? o.fold(a, j / (R.length - 1)) : 0; P.push(Math.sin(a) * (rx + e), y, (cz || 0) + Math.cos(a) * (rz + e)); U.push(i / seg, j / (R.length - 1)); } });
      for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * W + i; I.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
      for (const j of o.open ? [] : [0, R.length - 1]) { const c = P.length / 3; P.push(0, R[j][0], R[j][3] || 0); U.push(0.5, 0.5); for (let i = 0; i < seg; i++) j ? I.push(j * W + i, j * W + i + 1, c) : I.push(i + 1, i, c); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
      const n = g.attributes.normal; for (let j = 0; j < R.length; j++) { const a = j * W, b = a + seg, v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
      return g;
    }
    // 横長の小札板を縦に重ねた、反りのある板（袖、草摺、しころ）
    function lames(w, h, radius, rows, flare = 0) {
      const g = new THREE.PlaneGeometry(1, 1, 14, rows * 4), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = 0.5 - p.getY(i), f = v * rows, s = Math.min(rows - 1, Math.floor(f + 1e-6)), k = f - s, a = u * (w * (1 + flare * v)) / radius, r = radius + 0.012 * k + flare * h * 0.5 * v; p.setXYZ(i, Math.sin(a) * r, -v * h, Math.cos(a) * r - radius); }
      g.computeVertexNormals(); return g;
    }
    function canvasTex(w, h, draw, rx = 1, ry = 1, color = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; }
    const shade = (hex, k) => '#' + col(hex).multiplyScalar(k).getHexString();
    // 威し糸: 黒漆の板を、色糸で縦につづった模様
    const lacing = (hex, rows) => canvasTex(256, 64 * rows, (x, w) => { for (let r = 0; r < rows; r++) { const y = r * 64; x.fillStyle = shade(hex, 1); x.fillRect(0, y, w, 64);
      for (let i = 0; i < 32; i++) { x.fillStyle = shade(hex, i % 2 ? 0.55 : 1.35); x.fillRect(i * 8 + 5, y, 2, 64); for (let q = 0; q < 8; q++) { x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(i * 8, y + q * 8 + (i % 2) * 4, 6, 1.5); } }
      x.fillStyle = '#15100f'; x.fillRect(0, y + 46, w, 18); x.fillStyle = '#6b5a4a'; x.fillRect(0, y + 47, w, 2); x.fillStyle = '#b98d3c'; x.fillRect(0, y + 61, w, 3); for (let i = 0; i < 16; i++) { x.fillStyle = shade(hex, 1.3); x.fillRect(i * 16 + 6, y + 50, 5, 8); }
      const g = x.createLinearGradient(0, y, 0, y + 20); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, y, w, 20); } });
    const weave = canvasTex(64, 64, x => { x.fillStyle = '#808080'; x.fillRect(0, 0, 64, 64); for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) { const v = ((i + j) & 1 ? 150 : 100) + Math.random() * 30 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i * 2, j * 2, 2, 2); } }, 14, 14, false);
    const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
    const cloth = (c, o = {}) => std(c, { roughness: 0.95, bumpMap: weave, bumpScale: 0.6, ...o });
    const urushi = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, metalness: 0.1, clearcoat: 0.7, clearcoatRoughness: 0.22, ...o });

    const G = {};      // 形は全員で使い回す
    const geo = (k, f) => G[k] || (G[k] = f());
    const skinMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.56, sheen: 0.35, sheenRoughness: 0.5, sheenColor: col(0xd88a66) });
    const gold = std(0xc9963e, { metalness: 0.85, roughness: 0.32 }), iron = urushi(0x191517), cord = std(0xd8c7a2, { roughness: 0.9 });
    const eyeTex = canvasTex(256, 128, (x) => { x.fillStyle = '#e4dcd2'; x.fillRect(0, 0, 256, 128); const cx = 64, cy = 64; let g = x.createRadialGradient(cx, cy, 14, cx, cy, 40); g.addColorStop(0, 'rgba(150,70,50,0)'); g.addColorStop(1, 'rgba(150,70,50,.35)'); x.fillStyle = g; x.fillRect(0, 0, 256, 128); x.save(); x.translate(cx, cy); g = x.createRadialGradient(0, 0, 4, 0, 0, 17); g.addColorStop(0, '#5a3520'); g.addColorStop(0.75, '#3a2114'); g.addColorStop(1, '#120a07'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 17, 0, 7); x.fill(); x.fillStyle = '#050303'; x.beginPath(); x.arc(0, 0, 7.5, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(-5, -7, 3, 0, 7); x.fill(); x.restore(); });
    const eyeMat = std(0xffffff, { map: eyeTex, roughness: 0.12 });

    const add = (p, g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
    const folds = (n, a, seed = 0) => (t, v) => a * (Math.sin(t * n + Math.sin(v * 7 + seed) * 1.4) * 0.6 + Math.sin(t * (n - 3) + v * 9 + seed) * 0.4);

    const tints = {}, skinOf = kind => tints[kind] || (tints[kind] = (() => { const t = skinMat.clone(); t.color.setRGB(...FACES[kind].tint); return t; })());
    function hand(left, near = true, kind = 'samurai') {
      const o = new THREE.Mesh(geo('hand' + left + near, () => carved('hand' + (left ? 'L' : 'R') + (near ? 'near' : ''))), skinOf(kind)), fist = o.geometry;
      if (!left) o.userData.form = gun => { o.geometry = gun ? geo('handG' + near, () => carved('handG' + (near ? 'near' : ''))) : fist; };      // 銃だけは、銃床を握る形の手に替える
      return o;
    }

    /* 籠手（ひじから手首）。+y が手首 */
    function forearm(dye, armor, len) {
      const g = new THREE.Group();
      add(g, geo('kote', () => loft([[-len / 2 - 0.048, 0.008, 0.008], [-len / 2 - 0.036, 0.031, 0.032], [-len / 2 - 0.01, 0.047, 0.048], [-len * 0.36, 0.053, 0.055], [-len * 0.05, 0.05, 0.05], [len * 0.3, 0.038, 0.036], [len / 2, 0.034, 0.031]], { fold: folds(9, 0.0025) })), dye);
      for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.42, p = new THREE.Group(); p.rotation.y = a; add(p, geo('splint', () => loft([[-0.082, 0.006, 0.003], [-0.076, 0.0085, 0.004], [0.066, 0.0065, 0.0035], [0.072, 0.004, 0.003]], { seg: 10, sub: 3 })), armor, 0, 0.012, 0.049).rotation.x = -0.09; g.add(p); }
      const cuff = add(g, geo('cuff', () => loft([[0, 0.0375, 0.0345], [0.008, 0.041, 0.038], [0.022, 0.04, 0.037], [0.03, 0.036, 0.033]], { sub: 3 })), armor, 0, len / 2 - 0.03, 0); cuff.name = 'cuff';
      for (const y of [-0.075, 0.075]) { const c = add(g, geo('kcord', () => new THREE.TorusGeometry(0.05, 0.003, 6, 28)), cord, 0, y, 0); c.rotation.x = Math.PI / 2; c.scale.setScalar(y > 0 ? 0.86 : 1.13); }
      return g;
    }

    // 肩上（鎧を吊る帯）。肩の傾きに沿わせる。s は右 +1、左 -1
    function strap(s, seg = 24, round = 8) {
      const c = new THREE.CatmullRomCurve3([[0, 0.19, -0.118], [0, 0.25, -0.092], [0, 0.291, -0.046], [0, 0.308, 0.012], [0, 0.291, 0.07], [0, 0.25, 0.102], [0, 0.19, 0.121]].map(p => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, seg, 0.01, round); g.scale(2.3, 1, 1);
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - s * p.getX(i) * 0.75 * step(0.22, 0.3, p.getY(i))); g.computeVertexNormals(); return g;
    }
    // すねの前を包む当て具。rows: [y, 横半径, 奥行半径, 奥行のずれ]、half: 前から左右へ何ラジアン包むか
    function greave(rows, half, ribs) {
      const seg = ribs * 6, P = [], U = [], I = [], W = seg + 1, n = rows.length;
      rows.forEach(([y, rx, rz, cz], j) => { for (let i = 0; i <= seg; i++) { const u = i / seg * 2 - 1, a = Math.PI + u * half, k = i / seg * ribs % 1, e = 0.0045 * Math.sqrt(Math.max(0, Math.sin(k * Math.PI))) - (j === 0 || j === n - 1 ? 0.004 : 0); P.push(Math.sin(a) * (rx + e), y, (cz || 0) + Math.cos(a) * (rz + e)); U.push(i / seg, j / (n - 1)); } });
      for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * W + i; I.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
    }

    function collar(torso, mat) {
      for (const s of [1, -1]) add(torso, geo('collar' + s, () => {      // 打ち合わせの襟
        const c = new THREE.CatmullRomCurve3([[0, 0.345, 0.078], [s * 0.052, 0.342, 0.056], [s * 0.071, 0.328, 0.012], [s * 0.057, 0.3, -0.048], [s * 0.018, 0.262, -0.0865], [-s * 0.03, 0.215, -0.108]].map(p => new THREE.Vector3(...p)));
        const n = 30, P = [], I = [], up = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Vector3(), out = new THREE.Vector3();
        for (let i = 0; i <= n; i++) { c.getPoint(i / n, q); c.getTangent(i / n, t); out.set(q.x, 0.02, q.z - 0.012).normalize(); up.crossVectors(t, out).normalize(); if (up.y < 0) up.negate(); const l = s > 0 ? 0.004 : 0.001;
          for (const [a, b] of [[-0.013, 0], [-0.01, 0.005], [0.01, 0.006], [0.014, 0.001], [0.01, -0.004]]) P.push(q.x + up.x * a + out.x * (b + l), q.y + up.y * a + out.y * (b + l), q.z + up.z * a + out.z * (b + l)); }
        for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) { const a = i * 5 + k, b = i * 5 + (k + 1) % 5; I.push(a, b, a + 5, b, b + 5, a + 5); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); g.computeVertexNormals(); return g; }), mat);
    }
    function headBase(head, kind) {      // 顔、歯、まげ、目
      const faceMesh = add(head, geo('head' + kind, () => carved('head' + kind)), skinMat); faceMesh.frustumCulled = false;
      add(head, geo('teeth', () => { const g = new THREE.PlaneGeometry(1, 1, 48, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 3.7, v = 0.5 - p.getY(i), t = Math.abs(((x / 0.62) % 1 + 1.5) % 1 - 0.5) * 2; p.setXYZ(i, -x * 0.01, (-5.9 - v * (0.95 - 0.16 * t ** 6)) * 0.01, -(7.95 - x * x * 0.3 - 0.1 * t ** 4) * 0.01); } g.computeVertexNormals(); return g; }), std(FACES[kind].teeth, { roughness: 0.35, side: THREE.DoubleSide }));
      if (kind !== 'kenshi') { const bun = add(head, geo('bun', () => { const g = new THREE.CapsuleGeometry(0.0125, 0.04, 6, 14); g.rotateX(Math.PI / 2 - 0.12); return g; }), std(FACES[kind].hair, { roughness: 0.6 }), 0, 0.122, 0.008); add(bun, geo('bunTie', () => new THREE.TorusGeometry(0.0135, 0.003, 6, 18)), cord, 0, 0, 0.018); }
      const eyes = [];
      for (const s of [-1, 1]) { const e = add(head, geo('eye', () => { const g = new THREE.SphereGeometry(0.0135, 24, 16); g.rotateY(Math.PI); g.rotateY(Math.PI / 2 * 0); return g; }), eyeMat, s * 0.032, 0.0022, -0.0695); e.rotation.y = -Math.PI / 2 * 0 + s * 0.03; eyes.push(e); }
      return { faceMesh, eyes };
    }

    function samurai({ color, near }) {      // near: 自分の手元用。手を細かく作る
      const robe = 0x545a6b;
      const L = lacing(color, 1), laced = r => { const t = L.clone(); t.repeat.set(1, r); t.needsUpdate = true; return std(0xffffff, { map: t, roughness: 0.62, side: THREE.DoubleSide }); };
      const armor = urushi(color), robeM = cloth(robe), under = cloth(0xbfae90, { side: THREE.DoubleSide }), hak = cloth(0x4d4540), lace4 = laced(4), lace5 = laced(5);
      const torso = new THREE.Group(), head = new THREE.Group();

      // 胴: 着物、胴丸、草摺、帯、鞘
      add(torso, geo('robe', () => loft([[-0.24, 0.15, 0.11], [-0.12, 0.148, 0.108], [0.06, 0.168, 0.122], [0.17, 0.172, 0.119], [0.225, 0.171, 0.107, 0.004], [0.258, 0.153, 0.096, 0.008], [0.289, 0.112, 0.083, 0.012], [0.316, 0.078, 0.073, 0.015], [0.335, 0.069, 0.07, 0.016]], { seg: 36, fold: folds(8, 0.002) })), robeM);
      collar(torso, under);
      add(torso, geo('dou', () => { const lam = 6; return loft([[-0.15, 0.158, 0.122], [-0.08, 0.166, 0.134], [0.02, 0.187, 0.154], [0.09, 0.19, 0.157], [0.15, 0.175, 0.148], [0.205, 0.152, 0.13]], { seg: 48, sub: 12, open: true, fold: (a, v) => 0.006 * (1 - (v * lam % 1)) }); }), armor).material.side = THREE.DoubleSide;
      add(torso, geo('douTop', () => loft([[0, 0.154, 0.131], [0.006, 0.158, 0.135], [0.014, 0.153, 0.13]], { seg: 40, sub: 3, open: true })), gold, 0, 0.198, 0);
      for (let r = 0; r < 4; r++) for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) { const a = i * 0.27, x = Math.sin(a) * 0.196; const k = add(torso, geo('tie', () => new THREE.BoxGeometry(0.003, 0.019, 0.004)), cord, x + s * 0.005, -0.1 + r * 0.062, -Math.cos(a) * [0.139, 0.152, 0.162, 0.163][r] - 0.003); k.rotation.set(0, -a, s * 0.5); }
      for (const s of [-1, 1]) { add(torso, geo('strap' + s, () => strap(s)), armor, s * 0.088, 0, 0); add(torso, geo('knob', () => new THREE.SphereGeometry(0.011, 12, 8)), gold, s * 0.088, 0.2, -0.128); }
      const obi = add(torso, geo('obi', () => loft([[-0.03, 0.163, 0.126], [-0.015, 0.172, 0.135], [0.015, 0.172, 0.135], [0.03, 0.163, 0.126]], { seg: 36, sub: 3, fold: folds(5, 0.002) })), cloth(0xd2c4a0), 0, -0.15, 0);
      add(torso, geo('knot', () => new THREE.SphereGeometry(0.03, 14, 10).scale(1.3, 0.8, 0.7)), obi.material, 0.03, -0.15, -0.142);
      for (let i = 0; i < 7; i++) { const a = (i + 0.5) / 7 * Math.PI * 2, k = add(torso, geo('kusazuri', () => lames(0.15, 0.25, 0.2, 4, 0.3)), lace4, Math.sin(a) * 0.176, -0.165, Math.cos(a) * 0.145); k.name = 'flap'; k.rotation.order = 'YXZ'; k.rotation.set(-0.2, a, 0); }
      const saya = new THREE.Group(); saya.name = 'saya'; saya.position.set(-0.205, -0.13, -0.05); saya.rotation.set(1.95, 0, 0.2); torso.add(saya);
      add(saya, geo('saya', () => { const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, 0.3, -0.05), new THREE.Vector3(0, 0.68, 0.015)), g = new THREE.TubeGeometry(c, 24, 0.017, 10); g.scale(0.72, 1, 1); return g; }), iron);

      // 頭: 顔、目、兜
      const { faceMesh, eyes } = headBase(head, 'samurai'), cords = [];
      const kab = new THREE.Group(); kab.position.set(0, 0.044, 0.012); kab.rotation.x = 0.07; head.add(kab);
      add(kab, geo('hachi', () => { const g = new THREE.SphereGeometry(1, 96, 24, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), r = 1 + 0.028 * Math.pow(Math.abs(Math.cos(a * 12)), 10) * Math.min(1, (1 - y) * 4); p.setXYZ(i, x * 0.097 * r, y * 0.103, z * 0.115 * r); } g.computeVertexNormals(); return g; }), armor);
      add(kab, geo('rim', () => { const g = new THREE.TorusGeometry(1, 0.045, 8, 48); g.rotateX(Math.PI / 2); g.scale(0.0985, 0.12, 0.1165); return g; }), gold);
      add(kab, geo('tehen', () => { const g = new THREE.SphereGeometry(0.017, 16, 10); g.scale(1, 0.6, 1); return g; }), gold, 0, 0.103, 0);
      add(kab, geo('visor', () => { const g = new THREE.RingGeometry(0.98, 1.34, 40, 5, Math.PI * 0.12, Math.PI * 0.76), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y); p.setXYZ(i, x * 0.099, -(r - 0.98) * 0.045 - Math.abs(x) * 0.006, -y * 0.117); } g.computeVertexNormals(); return g; }), urushi(0x191517, { side: THREE.DoubleSide }), 0, -0.001, 0);
      const neck = std(0xffffff, { map: lace4.map, roughness: 0.62, side: THREE.DoubleSide });
      add(kab, geo('shikoro', () => { const pts = []; for (let i = 0; i < 4; i++) { const y = -i * 0.03, r = 0.1 + i * 0.013; pts.push(new THREE.Vector2(r, y), new THREE.Vector2(r + 0.017, y - 0.031)); } const g = new THREE.LatheGeometry(pts, 44, -Math.PI * 0.64, Math.PI * 1.28); g.scale(1, 1, 1.12); return g; }), neck, 0, -0.004, 0.002);
      for (const s of [-1, 1]) { const f = add(kab, geo('fuki', () => { const g = lames(0.055, 0.052, 0.05, 1); return g; }), neck, s * 0.098, -0.004, -0.062); f.rotation.order = 'YXZ'; f.rotation.set(0, Math.PI + s * -0.55, s * 0.15); }
      add(kab, geo('horns', () => { const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(0.03, 0.004, 0.075, 0.035, 0.088, 0.15); s.bezierCurveTo(0.095, 0.17, 0.08, 0.17, 0.076, 0.155); s.bezierCurveTo(0.06, 0.07, 0.035, 0.04, 0, 0.034); s.bezierCurveTo(-0.035, 0.04, -0.06, 0.07, -0.076, 0.155); s.bezierCurveTo(-0.08, 0.17, -0.095, 0.17, -0.088, 0.15); s.bezierCurveTo(-0.075, 0.035, -0.03, 0.004, 0, 0); return new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0014, bevelSegments: 2, curveSegments: 16 }); }), gold, 0, 0.012, -0.126).rotation.x = 0.14;
      add(kab, geo('mon', () => { const g = new THREE.CylinderGeometry(0.017, 0.019, 0.006, 24); g.rotateX(Math.PI / 2); return g; }), gold, 0, 0.032, -0.127);
      for (const s of [-1, 1]) cords.push(add(head, geo('chin' + s, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[s * 0.083, 0.02, -0.03], [s * 0.069, -0.05, -0.032], [s * 0.036, -0.097, -0.05], [0, -0.112, -0.06]].map(p => new THREE.Vector3(...p))), 20, 0.0034, 7)), cord));
      const bow = add(head, geo('bow', () => new THREE.SphereGeometry(0.009, 10, 8).scale(1.5, 1, 1)), cord, 0, -0.114, -0.062);

      // 腕: 袖のついた上腕と籠手
      const UA = 0.29, FA = 0.25;
      const arms = [-1, 1].map(s => { const u = new THREE.Group();
        add(u, geo('sleeve', () => loft([[-UA / 2 - 0.064, 0.008, 0.008], [-UA / 2 - 0.052, 0.036, 0.038], [-UA / 2 - 0.028, 0.055, 0.058], [-UA / 2 + 0.01, 0.064, 0.068], [-0.04, 0.063, 0.067], [0.06, 0.056, 0.059], [UA / 2 - 0.02, 0.051, 0.053], [UA / 2 + 0.012, 0.047, 0.049], [UA / 2 + 0.037, 0.031, 0.032], [UA / 2 + 0.049, 0.008, 0.008]], { fold: folds(7, 0.003, 2) })), robeM);
        const sd = new THREE.Group(); sd.position.set(0, -UA / 2 - 0.026, 0); u.add(sd); const p = add(sd, geo('sode', () => lames(0.19, 0.225, 0.13, 5, 0.1)), lace5, 0, 0, 0.076); p.rotation.z = Math.PI; sd.name = 'sode';
        add(sd, geo('sodeBar', () => { const g = lames(0.19, 0.02, 0.13, 1); return g; }), armor, 0, -0.008, 0.08).rotation.z = Math.PI;
        const l = forearm(robeM, armor, FA); l.traverse(o => { o.userData.side = s; }); return [u, l]; });

      // 脚: 袴、脛当、足袋とわらじ
      const TH = 0.41, SH = 0.39;
      const legs = [-1, 1].map(() => { const u = new THREE.Group();
        add(u, geo('hakama', () => loft([[-TH / 2 - 0.04, 0.05, 0.06], [-TH / 2 + 0.02, 0.085, 0.098], [-0.05, 0.093, 0.104], [0.1, 0.098, 0.106], [TH / 2 - 0.035, 0.088, 0.094], [TH / 2 + 0.012, 0.074, 0.079], [TH / 2 + 0.043, 0.045, 0.048], [TH / 2 + 0.056, 0.01, 0.01]], { seg: 40, fold: folds(11, 0.006, 1) })), hak);
        const l = new THREE.Group();
        add(l, geo('calf', () => loft([[-SH / 2 - 0.058, 0.01, 0.01], [-SH / 2 - 0.043, 0.04, 0.043], [-SH / 2 - 0.01, 0.061, 0.066, 0.002], [-SH / 2 + 0.04, 0.066, 0.073, 0.006], [-0.05, 0.057, 0.066, 0.012], [0.08, 0.043, 0.047, 0.006], [SH / 2 - 0.01, 0.038, 0.041], [SH / 2 + 0.018, 0.031, 0.033]], { fold: folds(6, 0.002) })), hak);
        add(l, geo('suneate', () => greave([[-0.158, 0.069, 0.074, 0.005], [-0.15, 0.0705, 0.0755, 0.005], [-0.1, 0.067, 0.074, 0.008], [-0.05, 0.062, 0.071, 0.011], [0.02, 0.054, 0.061, 0.0095], [0.08, 0.048, 0.052, 0.006], [0.125, 0.0455, 0.049, 0.003], [0.132, 0.0445, 0.048, 0.003]], 1.45, 7)), armor).material.side = THREE.DoubleSide;      // すね当て。すねの形に沿って巻く
        for (const [y, r] of [[-0.1, 0.0735], [0.07, 0.0545]]) { const c = add(l, geo('scord', () => { const g = new THREE.TorusGeometry(1, 0.05, 6, 30); g.rotateX(Math.PI / 2); return g; }), cord, 0, y, 0.007); c.scale.set(r, 0.07, r * 1.08); }
        const foot = new THREE.Group(); foot.position.y = SH / 2; foot.name = 'foot'; l.add(foot);
        add(foot, geo('foot', () => carved('foot')), std(0xffffff, { vertexColors: true, roughness: 0.95 }), 0, -0.045, 0);
        add(foot, geo('sole', () => { const g = new THREE.CylinderGeometry(1, 1, 0.012, 28); g.scale(0.044, 1, 0.111); return g; }), std(0x9c7b45, { roughness: 1 }), 0, -0.078, -0.042);
        for (const z of [-0.085, -0.03]) { const c = add(foot, geo('waraji', () => { const g = new THREE.TorusGeometry(1, 0.09, 6, 20, Math.PI); return g; }), std(0x9c7b45, { roughness: 1 }), 0, -0.072, z); c.scale.set(0.037, z < -0.05 ? 0.05 : 0.071, 0.036); }
        return [u, l]; });
      const hands = [hand(true, !!near), hand(false, !!near)];
      return { torso, head, arms, legs, hands, face: { mesh: faceMesh, eyes, cords, bow, helmet: kab }, L: { UA, FA, TH, SH } };
    }
    /* ---------- 公家、足軽、農民。骨組みと戻り値は侍と同じ ---------- */
    const UA = 0.29, FA = 0.25, TH = 0.41, SH = 0.39, Bones = { UA, FA, TH, SH }, CREAM = 0xd8cdb4, STRAW = 0xa88a52;
    const bareSkin = {}, skinPlain = kind => bareSkin[kind] || (bareSkin[kind] = std(FACES[kind].skin, { roughness: 0.6 }));
    const curve = (pts, closed = false) => new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed);

    // 裾: 腰から下の布。太ももとすねの動きに合わせて曲がる。点は立ち姿（足もとが y=0）で書く
    function drape(torso, legs, g, mat, hold = 0.6) {      // hold: すその近くが、すねの動きに付いていく強さ
      const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), R = step(-0.075, 0.075, x), leg = step(0.98, 0.68, y), low = hold * step(0.58, 0.28, y), k = i * 4;
        if (y > 0.58) { si.set([0, 1, 2, 0], k); sw.set([1 - leg, leg * (1 - R), leg * R, 0], k); } else { si.set([1, 2, 3, 4], k); sw.set([(1 - low) * (1 - R), (1 - low) * R, low * (1 - R), low * R], k); } }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      const at = (x, y) => new THREE.Matrix4().makeRotationZ(Math.PI).setPosition(x, y, 0).invert();
      const s = new THREE.SkinnedMesh(g, mat); s.frustumCulled = false; torso.add(s);
      s.bind(new THREE.Skeleton([torso, legs[0][0], legs[1][0], legs[0][1], legs[1][1]], [new THREE.Matrix4().makeTranslation(0, -1.12, 0), at(-0.1, 0.66), at(0.1, 0.66), at(-0.125, 0.27), at(0.125, 0.27)]), new THREE.Matrix4()); return s;
    }
    // 帯状の布。path の点に沿って幅 w の面を張る（幅は x 方向）
    function ribbon(path, w, seg = 30, across = 6, fold = 0) {
      const c = curve(path), g = new THREE.PlaneGeometry(1, 1, across, seg), p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { const u = p.getX(i), t = 0.5 - p.getY(i); c.getPoint(t, v); const W = typeof w === 'function' ? w(t) : w; p.setXYZ(i, v.x + u * W, v.y + fold * Math.sin(u * 14 + t * 5), v.z + fold * Math.cos(u * 17 + t * 6)); }
      g.computeVertexNormals(); return g;
    }
    // 腰に当たる所では、布を胴の丸みに沿わせる（まっすぐだと、胴の布とギザギザに交わる）
    function round(g) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setZ(i, z - z * (1 - Math.sqrt(Math.max(0, 1 - (x / 0.23) ** 2))) * step(0.3, 0.85, p.getY(i))); } g.computeVertexNormals(); return g; }
    // 大きな袖。+z がわへ垂れる袋。腕の向きに合わせて、垂れる向きは毎コマ下へ向け直す
    function bag(y0, y1, top0, top1, drop0, drop1, th, grow = 1) {
      const nv = 12, na = 36, P = [], U = [], I = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= na; i++) { const v = j / nv, a = i / na * Math.PI * 2, top = (top0 + (top1 - top0) * v) * grow, drop = (drop0 + (drop1 - drop0) * Math.pow(v, 0.8)) * (grow * 0.5 + 0.5), z = (drop - top) / 2 + (drop + top) / 2 * Math.cos(a), s = Math.sin(a), k = step(0.05, Math.max(0.2, drop1), z);
        const x = Math.sign(s) * Math.pow(Math.abs(s), 0.6 + 0.4 * (1 - Math.min(1, v * 3)) * (y0 < -0.1 ? 1 : 0)) * (th * grow * (1 - 0.62 * k)) + 0.011 * k * Math.sin(v * 9 + z * 17) * Math.abs(s); P.push(x, y0 + (y1 - y0) * v + 0.012 * k * Math.sin(z * 21), z); U.push(z * 3.2, (y0 + (y1 - y0) * v) * 3.2); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i; I.push(a, a + 1, a + na + 1, a + 1, a + na + 2, a + na + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
    }
    const bareLeg = kind => { const m = skinPlain(kind), u = new THREE.Group(), l = new THREE.Group();
      add(u, geo('bthigh', () => loft([[-TH / 2 - 0.02, 0.05, 0.055], [-0.12, 0.063, 0.07], [-0.03, 0.066, 0.074], [0.08, 0.059, 0.064], [TH / 2 - 0.05, 0.0525, 0.0565], [TH / 2 - 0.01, 0.049, 0.052], [TH / 2 + 0.015, 0.0455, 0.048], [TH / 2 + 0.038, 0.03, 0.032], [TH / 2 + 0.049, 0.008, 0.008]], { sub: 6 })), m);
      add(l, geo('bcalf', () => loft([[-SH / 2 - 0.049, 0.008, 0.008], [-SH / 2 - 0.038, 0.03, 0.032], [-SH / 2 - 0.015, 0.0455, 0.049, -0.001], [-SH / 2 + 0.015, 0.0475, 0.052, -0.001], [-SH / 2 + 0.05, 0.047, 0.052, 0.005], [-0.085, 0.052, 0.06, 0.013], [0.02, 0.042, 0.047, 0.012], [0.11, 0.031, 0.036, 0.004], [SH / 2 + 0.015, 0.032, 0.038]], { sub: 6 })), m); return [u, l]; };
    function sandalFoot(l, kind) {      // 素足にわらじ
      const foot = new THREE.Group(); foot.position.y = SH / 2; foot.name = 'foot'; l.add(foot);
      add(foot, geo('foot', () => carved('foot')), skinPlain(kind), 0, -0.045, 0);
      const straw = std(STRAW, { roughness: 1 }); add(foot, geo('sole', () => { const g = new THREE.CylinderGeometry(1, 1, 0.012, 28); g.scale(0.044, 1, 0.111); return g; }), straw, 0, -0.078, -0.042);
      for (const [z, h] of [[-0.1, 0.043], [-0.055, 0.058], [-0.014, 0.084]]) { const c = add(foot, geo('waraji', () => new THREE.TorusGeometry(1, 0.09, 6, 20, Math.PI)), straw, 0, -0.072, z); c.scale.set(0.038, h, 0.036); }
    }
    const bareFore = kind => { const l = new THREE.Group(); add(l, geo('bfore', () => loft([[-FA / 2 - 0.039, 0.006, 0.006], [-FA / 2 - 0.029, 0.025, 0.026], [-FA / 2 - 0.006, 0.0375, 0.039], [-FA * 0.3, 0.045, 0.044], [0, 0.04, 0.038], [FA * 0.34, 0.029, 0.026], [FA / 2 + 0.012, 0.028, 0.025]], { sub: 6 })), skinPlain(kind)); return l; };
    const kosode = m => geo('robe', () => loft([[-0.24, 0.15, 0.11], [-0.12, 0.148, 0.108], [0.06, 0.168, 0.122], [0.17, 0.172, 0.119], [0.225, 0.171, 0.107, 0.004], [0.258, 0.153, 0.096, 0.008], [0.289, 0.112, 0.083, 0.012], [0.316, 0.078, 0.073, 0.015], [0.335, 0.069, 0.07, 0.016]], { seg: 36, fold: folds(8, 0.002) }));
    const ringG = (n, k = 0.05) => geo(n, () => { const g = new THREE.TorusGeometry(1, k, 8, 40); g.rotateX(Math.PI / 2); return g; });

    /* 公家: 束帯（冠、袍、石帯、平緒、飾太刀、下襲の裾、表袴、沓） */
    const damask = canvasTex(256, 256, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#d3ccc5'; x.fillStyle = '#d3ccc5'; x.lineWidth = 5;
      for (const [cx, cy] of [[64, 64], [192, 192]]) { x.beginPath(); x.arc(cx, cy, 50, 0.5, 5.9); x.stroke(); for (let i = 0; i < 5; i++) { const a = i * 1.257; x.beginPath(); x.ellipse(cx + Math.cos(a) * 22, cy + Math.sin(a) * 22, 15, 9, a, 0, 7); x.fill(); } x.beginPath(); x.arc(cx, cy, 6, 0, 7); x.fillStyle = '#fff'; x.fill(); x.fillStyle = '#d3ccc5'; }
      for (const [cx, cy] of [[192, 64], [64, 192]]) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; x.beginPath(); x.ellipse(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 18, 7, a, 0, 7); x.fill(); } });
    const silk = (c, rep = [1, 1], o = {}) => { const t = damask.clone(); t.repeat.set(...rep); t.needsUpdate = true; return new THREE.MeshPhysicalMaterial({ color: c, map: t, roughness: 0.62, sheen: 0.6, sheenRoughness: 0.4, sheenColor: col(c).lerp(col(0xffffff), 0.4), side: THREE.DoubleSide, ...o }); };
    function kuge({ color, near }) {
      const c = col(color).multiplyScalar(1.25).getHex(), hou = silk(c, [10, 5]), houS = silk(c, [1.4, 1.4]), white = std(0xe9e2d3, { roughness: 0.85, side: THREE.DoubleSide, bumpMap: weave, bumpScale: 0.3 }), red = std(0xa8281f, { roughness: 0.8, side: THREE.DoubleSide }), black = std(0x100d0e, { roughness: 0.42, side: THREE.DoubleSide }), lacq = urushi(0x0f0c0c, { side: THREE.DoubleSide });
      const torso = new THREE.Group(), head = new THREE.Group();
      // 袍の上半身。帯の上に布がふくらんでかぶさる
      add(torso, geo('hou', () => loft([[-0.2, 0.17, 0.13], [-0.165, 0.19, 0.152], [-0.13, 0.214, 0.178, -0.004], [-0.06, 0.218, 0.176, -0.004], [0.06, 0.206, 0.158], [0.15, 0.197, 0.14], [0.215, 0.177, 0.119, 0.004], [0.258, 0.143, 0.102, 0.008], [0.29, 0.107, 0.087, 0.012], [0.324, 0.083, 0.08, 0.012]], { seg: 72, sub: 8, fold: (a, v) => 0.0065 * Math.sin(a * 11 + Math.sin(v * 5) * 1.6) * Math.max(0, 1 - v * 1.5) + 0.002 * Math.sin(a * 5 + v * 8) })), hou);
      const neck = add(torso, ringG('kubi', 0.12), houS, 0, 0.326, 0.012); neck.scale.set(0.077, 0.1, 0.075); neck.rotation.x = -0.12; const inner = add(torso, ringG('kubi', 0.12), white, 0, 0.335, 0.012); inner.scale.set(0.07, 0.09, 0.068); inner.rotation.x = -0.12;
      add(torso, geo('tonbo', () => new THREE.SphereGeometry(0.0095, 14, 10)), houS, 0.05, 0.318, -0.052);
      add(torso, geo('okumi', () => { const g = new THREE.TubeGeometry(curve([[0.052, 0.31, -0.054], [0.09, 0.235, -0.099], [0.118, 0.12, -0.133], [0.125, -0.02, -0.146], [0.12, -0.13, -0.146]]), 30, 0.0026, 6); return g; }), houS);
      const belt = add(torso, geo('sekitai', () => loft([[-0.018, 0.196, 0.156], [-0.013, 0.201, 0.161], [0.013, 0.201, 0.161], [0.018, 0.196, 0.156]], { seg: 48, sub: 2, open: true })), lacq, 0, -0.172, 0);
      for (let i = -4; i <= 4; i++) { const a = i * 0.24, s = add(belt, geo('seki', () => new THREE.BoxGeometry(0.026, 0.024, 0.008)), std(0xe8e4d2, { roughness: 0.25 }), Math.sin(a) * 0.217, -0.02, Math.cos(a) * 0.181); s.rotation.y = a; }

      const legs = [-1, 1].map(() => { const u = new THREE.Group(), l = new THREE.Group();      // 表袴（白）と沓
        add(u, geo('uebakama', () => loft([[-TH / 2 - 0.04, 0.03, 0.03], [-TH / 2 + 0.03, 0.055, 0.06], [0.05, 0.062, 0.066], [TH / 2, 0.064, 0.068], [TH / 2 + 0.05, 0.03, 0.03]], { seg: 40, fold: folds(9, 0.006, 1) })), white);
        add(l, geo('uebakama2', () => loft([[-SH / 2 - 0.045, 0.03, 0.03], [-SH / 2 + 0.03, 0.068, 0.072], [-0.05, 0.092, 0.096], [0.02, 0.1, 0.104], [0.125, 0.097, 0.101]], { seg: 40, open: true, fold: folds(9, 0.007, 1) })), white);
        add(l, geo('okuchi', () => loft([[0.08, 0.082, 0.086], [0.138, 0.088, 0.092]], { seg: 40, open: true, fold: folds(9, 0.007, 1) })), red);
        add(l, geo('shitozu', () => loft([[0.05, 0.05, 0.054], [SH / 2, 0.044, 0.05]], { seg: 20 })), white);
        const foot = new THREE.Group(); foot.position.y = SH / 2; foot.name = 'foot'; l.add(foot);
        add(foot, geo('kutsu', () => carved('kutsu')), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 }), 0, -0.045, 0);
        return [u, l]; });
      const hem = add0 => loft([[1.0, 0.2, 0.16], [0.93, 0.213, 0.176], [0.8, 0.232, 0.2, -0.004], [0.62, 0.252, 0.226], [0.46, 0.272, 0.25], [0.31, 0.29, 0.27, 0.004]].map(r => [r[0], r[1] + add0, r[2] + add0, r[3] || 0]), { seg: 96, sub: 6, open: true, fold: (a, v) => (0.004 + 0.019 * v) * Math.sin(a * 13 + Math.sin(v * 3 + a) * 0.8) * (0.55 + 0.45 * Math.cos(a) ** 2) });
      drape(torso, legs, geo('houHem', () => hem(0)), silk(c, [12, 6]));
      drape(torso, legs, geo('ran', () => loft([[0.386, 0.2815, 0.2605], [0.378, 0.2845, 0.2635], [0.303, 0.2935, 0.2735, 0.004]], { seg: 96, sub: 3, open: true, fold: (a, v) => 0.021 * Math.sin(a * 13 + Math.sin(2.7 + v * 0.3 + a) * 0.8) * (0.55 + 0.45 * Math.cos(a) ** 2) })), silk(c, [16, 0.8]));
      // 平緒（前に垂らす飾り帯）と、後ろへ長く引く下襲の裾
      const hirao = canvasTex(128, 512, (x, w, h) => { x.fillStyle = '#4b2a5e'; x.fillRect(0, 0, w, h); x.strokeStyle = '#d9ad55'; x.lineWidth = 5; x.strokeRect(8, -10, w - 16, h + 6); for (let i = 0; i < 7; i++) { const y = 40 + i * 68; x.fillStyle = i % 2 ? '#d9ad55' : '#e9e2d3'; x.beginPath(); x.moveTo(64, y - 24); x.lineTo(92, y); x.lineTo(64, y + 24); x.lineTo(36, y); x.fill(); x.fillStyle = '#4b2a5e'; x.beginPath(); x.arc(64, y, 8, 0, 7); x.fill(); } for (let i = 0; i < 26; i++) { x.fillStyle = i % 2 ? '#d9ad55' : '#8a5aa3'; x.fillRect(i * 5, h - 26, 3, 26); } });
      drape(torso, legs, geo('hirao', () => ribbon([[0, 0.965, -0.186], [0.004, 0.86, -0.222], [0.008, 0.7, -0.252], [0.008, 0.52, -0.278]], 0.095, 24, 4)), std(0xffffff, { map: hirao, roughness: 0.7, side: THREE.DoubleSide }));
      drape(torso, legs, geo('kyo', () => round(ribbon([[0, 0.99, 0.142], [0, 0.955, 0.172], [0, 0.915, 0.197], [0, 0.72, 0.262], [0, 0.42, 0.31], [0, 0.13, 0.37], [0, 0.03, 0.52], [0, 0.022, 0.8], [0, 0.02, 1.15]], t => 0.24 + 0.1 * t, 60, 14, 0.006))), silk(0xe7dfce, [2, 7]));
      // 飾太刀
      const tachi = new THREE.Group(); tachi.position.set(-0.235, -0.2, 0.06); tachi.rotation.set(1.84, Math.PI, -0.14); torso.add(tachi);
      add(tachi, geo('saya', () => { const k = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, 0.3, -0.05), new THREE.Vector3(0, 0.68, 0.015)), g = new THREE.TubeGeometry(k, 24, 0.017, 10); g.scale(0.72, 1, 1); return g; }), lacq);
      for (const y of [-0.08, 0.06, 0.22, 0.45, 0.66]) { const o = add(tachi, ringG('sfit', 0.35), gold, 0, y, -0.052 + Math.pow((y - 0.3) / 0.42, 2) * 0.05 + 0.026); o.scale.set(0.012, 0.03, 0.016); }
      add(tachi, geo('ttsuka', () => loft([[-0.27, 0.012, 0.015], [-0.18, 0.012, 0.016], [-0.115, 0.013, 0.017]], { seg: 16 })), std(0xe9e2d3, { roughness: 0.7 })); add(tachi, geo('ttsuba', () => new THREE.CylinderGeometry(0.03, 0.03, 0.007, 24)), gold, 0, -0.112, 0);

      // 冠: 額、巾子、簪、後ろへ垂れる纓
      const { faceMesh, eyes } = headBase(head, 'kuge'), kan = new THREE.Group(), tip = new THREE.Group(); head.add(kan); kan.add(tip); kan.position.set(0, 0.06, 0.01); tip.rotation.x = 0.13; const net = std(0x0e0b0c, { roughness: 0.55, side: THREE.DoubleSide, bumpMap: weave, bumpScale: 1 });
      add(tip, geo('hitai', () => loft([[-0.004, 0.0785, 0.0965], [0.012, 0.0785, 0.0965], [0.032, 0.073, 0.09], [0.05, 0.057, 0.071], [0.06, 0.03, 0.04]], { seg: 48, sub: 5 })), net);
      add(tip, geo('iso', () => loft([[-0.008, 0.078, 0.096], [-0.005, 0.0815, 0.0995], [0.011, 0.0815, 0.0995], [0.014, 0.078, 0.096]], { seg: 48, sub: 2, open: true })), lacq);
      add(tip, geo('koji', () => loft([[0.02, 0.031, 0.036], [0.07, 0.029, 0.034], [0.125, 0.027, 0.032], [0.15, 0.025, 0.03], [0.156, 0.02, 0.024]], { seg: 28, sub: 4 })), lacq, 0, 0, 0.044);
      add(tip, geo('kanzashi', () => { const g = new THREE.CylinderGeometry(0.003, 0.003, 0.17, 10); g.rotateZ(Math.PI / 2); return g; }), gold, 0, 0.055, 0.044);
      add(tip, geo('ei', () => ribbon([[0, 0.066, 0.078], [0, 0.12, 0.105], [0, 0.135, 0.142], [0, 0.09, 0.172], [0, -0.03, 0.18], [0, -0.16, 0.178], [0, -0.3, 0.19]], t => 0.05 + 0.022 * t, 40, 4)), net);

      const arms = [-1, 1].map(() => { const u = new THREE.Group(), l = new THREE.Group(), hu = new THREE.Group(), hl = new THREE.Group(); hu.name = hl.name = 'hang'; u.add(hu); l.add(hl);
        add(u, geo('hkata', () => loft([[-UA / 2 - 0.074, 0.008, 0.008], [-UA / 2 - 0.061, 0.043, 0.046], [-UA / 2 - 0.032, 0.067, 0.071], [-UA / 2 + 0.01, 0.077, 0.081], [-0.05, 0.082, 0.086], [0.02, 0.078, 0.082]], { seg: 36, fold: folds(7, 0.004, 2) })), houS);
        add(hu, geo('odeU', () => bag(-UA / 2 + 0.03, UA / 2 + 0.05, 0.074, 0.066, 0.074, 0.2, 0.074)), houS);
        add(hl, geo('odeL', () => bag(-FA / 2 - 0.05, FA / 2 + 0.02, 0.066, 0.058, 0.19, 0.4, 0.07)), houS);
        add(hl, geo('odeW', () => bag(-FA / 2 + 0.02, FA / 2 + 0.031, 0.058, 0.052, 0.2, 0.392, 0.064, 0.95)), white); add(hl, geo('odeR', () => bag(-FA / 2 + 0.04, FA / 2 + 0.041, 0.054, 0.048, 0.19, 0.378, 0.058, 0.9)), red);
        l.add(...bareFore('kuge').children); return [u, l]; });
      return { torso, head, arms, legs, hands: [hand(true, !!near, 'kuge'), hand(false, !!near, 'kuge')], face: { mesh: faceMesh, eyes, cords: [], bow: new THREE.Object3D(), helmet: kan }, robe: 1, L: Bones };
    }

    /* 足軽: 陣笠、お貸し胴、籠手、脚絆、わらじ */
    function ashigaru({ color, near }) {
      const robeC = col(color).lerp(col(0x8a7a66), 0.25).getHex(), robeM = cloth(robeC), blk = urushi(0x1c1817, { side: THREE.DoubleSide }), team = std(color, { roughness: 0.7 }), cream = cloth(CREAM), pants = cloth(0x4d4540);
      const torso = new THREE.Group(), head = new THREE.Group(); add(torso, kosode(), robeM); collar(torso, cream);
      add(torso, geo('okegawa', () => loft([[-0.15, 0.16, 0.124], [-0.08, 0.168, 0.137], [0.02, 0.188, 0.157], [0.09, 0.191, 0.159], [0.15, 0.176, 0.149], [0.2, 0.154, 0.132]], { seg: 48, sub: 10, open: true, fold: (a, v) => 0.005 * (1 - (v * 5 % 1)) })), blk);
      add(torso, geo('okeRim', () => loft([[0, 0.155, 0.132], [0.006, 0.159, 0.136], [0.013, 0.154, 0.131]], { seg: 40, sub: 3, open: true })), team, 0, 0.193, 0);
      const mon = new THREE.Group(); mon.position.set(0, 0.06, -0.171); mon.rotation.x = 0.05; torso.add(mon); add(mon, geo('amon', () => new THREE.CylinderGeometry(0.05, 0.05, 0.005, 40)), team).rotation.x = Math.PI / 2; add(mon, geo('amonR', () => new THREE.TorusGeometry(0.05, 0.0045, 8, 44)), gold); add(mon, geo('amonD', () => { const g = new THREE.CylinderGeometry(0.02, 0.02, 0.007, 4); g.rotateX(Math.PI / 2); return g; }), gold);
      for (const s of [-1, 1]) add(torso, geo('strap' + s, () => strap(s)), blk, s * 0.088, 0, 0);
      add(torso, geo('obi', () => loft([[-0.03, 0.163, 0.126], [-0.015, 0.172, 0.135], [0.015, 0.172, 0.135], [0.03, 0.163, 0.126]], { seg: 36, sub: 3, fold: folds(5, 0.002) })), cream, 0, -0.15, 0); add(torso, geo('knot', () => new THREE.SphereGeometry(0.03, 14, 10).scale(1.3, 0.8, 0.7)), cream, 0.03, -0.15, -0.142);
      for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2, k = new THREE.Group(); k.name = 'flap'; k.position.set(Math.sin(a) * 0.176, -0.168, Math.cos(a) * 0.145); k.rotation.order = 'YXZ'; k.rotation.set(-0.2, a, 0); torso.add(k); add(k, geo('akusa', () => lames(0.158, 0.2, 0.2, 3, 0.25)), blk);
        for (const x of [-0.045, 0, 0.045]) for (let r = 0; r < 3; r++) add(k, geo('aodoshi', () => new THREE.BoxGeometry(0.006, 0.024, 0.004)), team, x, -0.012 - r * 0.066, 0.006 + 0.012 * r - x * x * 2.4); }
      const { faceMesh, eyes } = headBase(head, 'ashigaru'), hat = new THREE.Group(), cords = []; hat.position.set(0, 0.093, 0.004); head.add(hat);
      add(hat, geo('jingasa', () => new THREE.LatheGeometry([[0, 0.05], [0.1, 0.02], [0.192, -0.029], [0.199, -0.031], [0.2, -0.027], [0.195, -0.022], [0.11, 0.04], [0.03, 0.082], [0, 0.088]].map(p => new THREE.Vector2(...p)), 72)), blk); const rim = add(hat, ringG('jrim', 0.02), gold, 0, -0.027, 0); rim.scale.setScalar(0.198);
      const jm = new THREE.Group(); jm.position.set(0, 0.037, -0.119); jm.rotation.x = -0.56 + Math.PI / 2 * 0; hat.add(jm); add(jm, geo('jmon', () => new THREE.CylinderGeometry(0.036, 0.036, 0.005, 32)), team); const jr = add(jm, ringG('jmonR', 0.1), gold, 0, 0.002, 0); jr.scale.setScalar(0.036);
      for (const s of [-1, 1]) cords.push(add(head, geo('chinA' + s, () => new THREE.TubeGeometry(curve([[s * 0.082, 0.075, -0.02], [s * 0.081, 0.01, -0.034], [s * 0.069, -0.05, -0.035], [s * 0.036, -0.097, -0.05], [0, -0.112, -0.06]]), 24, 0.0036, 7)), team));
      const bow = add(head, geo('bow', () => new THREE.SphereGeometry(0.009, 10, 8).scale(1.5, 1, 1)), team, 0, -0.114, -0.062);
      const arms = [-1, 1].map(() => { const u = new THREE.Group(); add(u, geo('sleeve', () => loft([[-UA / 2 - 0.064, 0.008, 0.008], [-UA / 2 - 0.052, 0.036, 0.038], [-UA / 2 - 0.028, 0.055, 0.058], [-UA / 2 + 0.01, 0.064, 0.068], [-0.04, 0.063, 0.067], [0.06, 0.056, 0.059], [UA / 2 - 0.02, 0.051, 0.053], [UA / 2 + 0.012, 0.047, 0.049], [UA / 2 + 0.037, 0.031, 0.032], [UA / 2 + 0.049, 0.008, 0.008]], { fold: folds(7, 0.003, 2) })), robeM); return [u, forearm(robeM, blk, FA)]; });
      const legs = [-1, 1].map(() => { const u = new THREE.Group(), l = new THREE.Group();
        add(u, geo('hakama', () => loft([[-TH / 2 - 0.04, 0.05, 0.06], [-TH / 2 + 0.02, 0.085, 0.098], [-0.05, 0.093, 0.104], [0.1, 0.098, 0.106], [TH / 2 - 0.035, 0.088, 0.094], [TH / 2 + 0.012, 0.074, 0.079], [TH / 2 + 0.043, 0.045, 0.048], [TH / 2 + 0.056, 0.01, 0.01]], { seg: 40, fold: folds(11, 0.006, 1) })), pants);
        add(l, geo('calf', () => loft([[-SH / 2 - 0.058, 0.01, 0.01], [-SH / 2 - 0.043, 0.04, 0.043], [-SH / 2 - 0.01, 0.061, 0.066, 0.002], [-SH / 2 + 0.04, 0.066, 0.073, 0.006], [-0.05, 0.057, 0.066, 0.012], [0.08, 0.043, 0.047, 0.006], [SH / 2 - 0.01, 0.038, 0.041], [SH / 2 + 0.018, 0.031, 0.033]], { fold: folds(6, 0.002) })), pants);
        add(l, geo('kyahan', () => loft([[-0.135, 0.062, 0.07, 0.006], [-0.128, 0.068, 0.076, 0.007], [-0.04, 0.061, 0.07, 0.012], [0.08, 0.047, 0.051, 0.006], [0.155, 0.0455, 0.0495, 0.002], [0.162, 0.041, 0.044]], { seg: 32, sub: 6, fold: (a, v) => 0.0016 * Math.sin(v * 42 + a) })), cream);
        for (const [y, r] of [[-0.118, 0.071], [0.12, 0.049]]) { const k = add(l, ringG('kyc', 0.06), team, 0, y, 0.006); k.scale.set(r, 0.06, r * 1.08); } sandalFoot(l, 'ashigaru'); return [u, l]; });
      return { torso, head, arms, legs, hands: [hand(true, !!near, 'ashigaru'), hand(false, !!near, 'ashigaru')], face: { mesh: faceMesh, eyes, cords, bow, helmet: hat }, L: Bones };
    }

    /* 農民: ほおかむり、つぎはぎの小袖、縄の帯、素足にわらじ */
    const patched = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(90,60,30,${Math.random() * 0.06})`; x.fillRect(Math.random() * w, 0, Math.random() * 9, h); }
      const pt = (px, py, pw, ph, c, r) => { x.save(); x.translate(px, py); x.rotate(r); x.fillStyle = c; x.fillRect(0, 0, pw, ph); x.strokeStyle = '#3a2c1c'; x.lineWidth = 2.5; x.setLineDash([9, 7]); x.strokeRect(5, 5, pw - 10, ph - 10); x.restore(); };
      pt(60, 215, 80, 90, '#8b97a3', 0.08); pt(300, 210, 70, 66, '#b98f66', -0.1); pt(215, 300, 90, 74, '#7d8a72', 0.06); pt(410, 330, 70, 100, '#8b97a3', -0.07); pt(40, 360, 86, 74, '#b98f66', 0.1); });
    function noumin({ color, near }) {
      const hemp = 0xb49a70, hempM = cloth(hemp, { map: patched, side: THREE.DoubleSide }), plain = cloth(hemp, { side: THREE.DoubleSide }), under = cloth(0x6b5a44, { side: THREE.DoubleSide }), rope = std(STRAW, { roughness: 1 });
      const torso = new THREE.Group(), head = new THREE.Group(); add(torso, kosode(), hempM); collar(torso, under);
      const rg = geo('nawa', () => { const P = []; for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2, t = i * 0.9; P.push([Math.sin(a) * (0.166 + 0.005 * Math.cos(t)), 0.006 * Math.sin(t), Math.cos(a) * (0.129 + 0.005 * Math.cos(t))]); } return new THREE.TubeGeometry(curve(P, true), 260, 0.0085, 7, true); }); add(torso, rg, rope, 0, -0.142, 0).rotation.y = 0; add(torso, rg, rope, 0, -0.156, 0).rotation.y = 0.035;
      add(torso, geo('nknot', () => new THREE.SphereGeometry(0.022, 14, 10).scale(1.2, 1, 0.8)), rope, -0.03, -0.15, -0.14); for (const s of [-1, 1]) add(torso, geo('nend' + s, () => new THREE.TubeGeometry(curve([[-0.03, -0.155, -0.146], [-0.03 + s * 0.022, -0.21, -0.166], [-0.03 + s * 0.03, -0.29, -0.172]]), 14, 0.0065, 7)), rope);
      const legs = [-1, 1].map(() => { const [u, l] = bareLeg('noumin'); sandalFoot(l, 'noumin'); return [u, l]; });
      drape(torso, legs, geo('suso', () => loft([[1.0, 0.152, 0.116], [0.93, 0.172, 0.138], [0.82, 0.19, 0.158], [0.7, 0.199, 0.168], [0.585, 0.205, 0.172]], { seg: 72, sub: 6, open: true, fold: (a, v) => (0.003 + 0.01 * v) * Math.sin(a * 9 + Math.sin(v * 4) * 1.2) })), hempM);
      drape(torso, legs, geo('susoE', () => ribbon([[0.045, 0.965, -0.13], [0.05, 0.8, -0.171], [0.062, 0.588, -0.189]], 0.012, 20, 2)), under);
      // ほおかむり: 顔の形に合わせて彫った、しわのある布
      const { faceMesh, eyes } = headBase(head, 'noumin'), ten = new THREE.Group(), dye = std(0xffffff, { map: canvasTex(8, 256, (x, w, h) => { x.fillStyle = '#' + col(color).lerp(col(0xffffff), 0.1).getHexString(); x.fillRect(0, 0, w, h); x.fillStyle = '#e6dcc8'; for (let i = 0; i < 2; i++) { x.fillRect(0, i * 128 + 40, w, 13); x.fillRect(0, i * 128 + 62, w, 5); } }), roughness: 0.95, side: THREE.DoubleSide }); head.add(ten);
      add(ten, geo('tenugui', () => carved('tenugui')), dye);
      const bow = new THREE.Group(); head.add(bow); bow.position.set(0, -0.114, -0.062); add(bow, geo('tknot', () => new THREE.SphereGeometry(0.0135, 14, 10).scale(1.1, 1, 0.9)), dye2(color)); for (const s of [-1, 1]) { const e = add(bow, geo('tear', () => { const g = new THREE.ConeGeometry(0.0145, 0.055, 12, 1); g.scale(1, 1, 0.45); g.translate(0, -0.03, 0); return g; }), dye2(color), 0, 0, -0.004); e.rotation.z = s * 1.0; }
      const cords = [-1, 1].map(s => add(head, geo('tcord' + s, () => { const g = new THREE.TubeGeometry(curve([[s * 0.07, -0.05, -0.026], [s * 0.05, -0.088, -0.04], [s * 0.026, -0.108, -0.052], [0, -0.114, -0.06]]), 18, 0.0085, 8); return g; }), dye2(color)));
      const arms = [-1, 1].map(() => { const u = new THREE.Group(), l = bareFore('noumin');
        add(u, geo('nsode', () => loft([[-UA / 2 - 0.066, 0.002, 0.002], [-UA / 2 - 0.054, 0.036, 0.038], [-UA / 2 - 0.028, 0.058, 0.061], [-UA / 2 + 0.01, 0.068, 0.071], [-0.04, 0.069, 0.074], [0.08, 0.072, 0.08], [UA / 2 - 0.02, 0.074, 0.086]], { seg: 32, open: true, fold: folds(7, 0.005, 2) })), plain); add(u, geo('nelbow', () => loft([[-0.02, 0.043, 0.045], [UA / 2 - 0.02, 0.039, 0.0405], [UA / 2 + 0.01, 0.0375, 0.0385], [UA / 2 + 0.03, 0.025, 0.026], [UA / 2 + 0.039, 0.006, 0.006]], { seg: 20 })), skinPlain('noumin')); return [u, l]; });
      return { torso, head, arms, legs, hands: [hand(true, !!near, 'noumin'), hand(false, !!near, 'noumin')], face: { mesh: faceMesh, eyes, cords, bow, helmet: ten }, robe: 0.35, L: Bones };
    }
    const dye2 = c => cloth(col(c).lerp(col(0xffffff), 0.12).getHex());
    /* 居合の剣士（居合の勝負だけに出る）: 紺の着物、白い半襟、ひだのある袴、白足袋に草履、前髪のある短い髪。両者とも同じ姿 */
    const chest = [[-0.24, 0.15, 0.118], [-0.13, 0.16, 0.124], [-0.05, 0.176, 0.136, -0.002], [0.06, 0.18, 0.136], [0.16, 0.182, 0.13], [0.222, 0.172, 0.113, 0.004], [0.258, 0.15, 0.097, 0.008], [0.289, 0.11, 0.084, 0.012], [0.316, 0.079, 0.074, 0.015], [0.33, 0.071, 0.071, 0.016]];
    const front = (x, y) => { let i = 0; while (i < chest.length - 2 && y > chest[i + 1][0]) i++; const a = chest[i], b = chest[i + 1], k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))), m = q => (a[q] || 0) + ((b[q] || 0) - (a[q] || 0)) * k; return m(3) - m(2) * Math.sqrt(Math.max(0.02, 1 - (x / m(1)) ** 2)); };      // 胸の表面の z
    // 襟。首の後ろから肩を回り、胸で打ち合わせて帯まで下りる帯状の布。s は右 +1・左 -1、w は幅の半分、in0 は首のほうへ寄せる量
    function eri(s, w, off, in0, end) {
      const P = [[0, 0.35, 0.082], [s * 0.045, 0.349, 0.066], [s * 0.074, 0.336, 0.022], [s * 0.074, 0.308, -0.03], [s * 0.054, 0.26], [s * 0.022, 0.196], [-s * 0.016, 0.12], [-s * 0.052, 0.04], [-s * 0.084, -0.04], [-s * 0.106, -0.1]].map(([x, y, z]) => new THREE.Vector3(x, y, z ?? front(x, y)));
      const c = new THREE.CatmullRomCurve3(P), n = 60, pos = [], uv = [], ix = [], t = new THREE.Vector3(), q = new THREE.Vector3(), out = new THREE.Vector3(), up = new THREE.Vector3(), m = 7;
      for (let i = 0; i <= n; i++) { const k = i / n * end; c.getPoint(k, q); c.getTangent(k, t); out.set(q.x * (q.y > 0.25 ? 1 : 0.55), q.y > 0.28 ? 0.035 : 0.01, q.z - 0.01).normalize(); up.crossVectors(t, out).normalize(); if (up.y < 0 || (Math.abs(up.y) < 0.2 && up.x * s > 0)) up.negate(); out.crossVectors(up, t).normalize(); if (out.z * (q.z > 0.03 ? -1 : 1) > 0 && Math.abs(out.x) < 0.9) out.negate();
        const W = w * (0.72 + 0.28 * step(0.1, 0.4, k)) * (end < 1 ? 1 - step(end * 0.8, end, k) : 1); for (let j = 0; j < m; j++) { const a = (j / (m - 1) * 2 - 1), e = off + 0.0045 * Math.sqrt(1 - Math.min(1, Math.abs(a)) ** 4) - 0.004; let x = q.x + up.x * (a * W + in0) + out.x * e, y = q.y + up.y * (a * W + in0) + out.y * e, z = q.z + up.z * (a * W + in0) + out.z * e; if (y < 0.27 && q.z < 0) z = Math.min(z, front(x, Math.max(-0.2, y)) - e); pos.push(x, y, z); uv.push(j / m, k * 6); } }
      for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; ix.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
    }
    function kenshi({ near }) {
      const NAVY = 0x43495c, SLATE = 0x59646f, navy = cloth(NAVY, { side: THREE.DoubleSide }), white = std(0xf1efe9, { roughness: 0.85, side: THREE.DoubleSide }), slub = canvasTex(256, 256, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 420; i++) { const v = 205 + Math.random() * 50 | 0; x.fillStyle = `rgba(${v},${v},${v},.55)`; x.fillRect(Math.random() * 256, Math.random() * 256, 1, 8 + Math.random() * 46); } }, 3, 5);      // 横に節のある、つむぎの生地
      const hak = cloth(SLATE, { side: THREE.DoubleSide, map: slub }), band = cloth(SLATE, { side: THREE.DoubleSide }), torso = new THREE.Group(), head = new THREE.Group(), bone = curve;
      add(torso, geo('kkimono', () => { const g = loft(chest, { seg: 64, sub: 7, fold: (a, v) => 0.0045 * Math.sin(a * 7 + Math.sin(v * 6) * 2) * Math.max(0, 1 - v * 1.25) }), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = 0.07 * Math.min(1, (y - 0.17) / 0.12); if (z < 0.01 && y > 0.17 && Math.abs(x) < w) p.setZ(i, z + 0.05 * step(w, w * 0.6, Math.abs(x))); } g.computeVertexNormals(); return g; }), navy);      // 襟元は、奥へ引っ込めて V 字に開ける
      add(torso, geo('kmune', () => loft([[0.1, 0.1, 0.1, 0.0], [0.17, 0.13, 0.114, 0.003], [0.225, 0.13, 0.102, 0.004], [0.262, 0.11, 0.086, 0.008], [0.292, 0.08, 0.07, 0.012], [0.33, 0.058, 0.058, 0.016], [0.37, 0.045, 0.045, 0.018]], { seg: 32 })), skinPlain('kenshi'));
      add(torso, geo('keriL', () => eri(-1, 0.022, 0.008, 0, 1)), navy); add(torso, geo('kjubanL', () => eri(-1, 0.012, 0.005, 0.026, 0.62)), white); add(torso, geo('kjubanR', () => eri(1, 0.012, 0.0095, 0.026, 0.56)), white); add(torso, geo('keriR', () => eri(1, 0.023, 0.015, 0, 1)), navy);

      // 袴。腰の布と、前で結ぶ紐、後ろの腰板
      add(torso, geo('kkoshi', () => loft([[-0.2, 0.172, 0.142], [-0.16, 0.168, 0.137], [-0.1, 0.168, 0.135], [-0.062, 0.171, 0.138]], { seg: 96, sub: 4, open: true, fold: (a, v) => 0.003 * Math.abs(Math.sin(a * 17)) * (1 - v) })), hak);
      for (const [i, y, h, r] of [[0, -0.072, 0.0125, 0], [1, -0.128, 0.015, 0.002]]) add(torso, geo('khimo' + i, () => loft([[-h, 0.172 + r, 0.139 + r], [-h * 0.7, 0.177 + r, 0.144 + r], [h * 0.7, 0.177 + r, 0.144 + r], [h, 0.172 + r, 0.139 + r]], { seg: 64, sub: 2, open: true })), band, 0, y, 0);
      { const knot = add(torso, geo('kknot', () => loft([[-0.018, 0.011, 0.006], [-0.014, 0.014, 0.0095], [0.014, 0.014, 0.0095], [0.018, 0.011, 0.006]], { seg: 16, sub: 2 })), band, 0.004, -0.13, -0.158); for (const s of [-1, 1]) { const w = add(knot, geo('kwing', () => loft([[0, 0.009, 0.005], [0.01, 0.014, 0.008], [0.045, 0.0165, 0.0075], [0.062, 0.016, 0.0065], [0.066, 0.012, 0.003]], { seg: 18, sub: 3 })), band, 0, 0.002, -0.001); w.rotation.set(s * 0.1, 0, s * 1.5); } }
      add(torso, geo('kita', () => { const g = new THREE.PlaneGeometry(1, 1, 16, 4), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i) + 0.5, x = p.getX(i) * (0.235 - 0.07 * v), y = -0.11 + 0.1 * v; p.setXYZ(i, x, y, 0.149 * Math.sqrt(1 - (x / 0.2) ** 2) + 0.003); } g.computeVertexNormals(); return g; }), band);
      const legs = [-1, 1].map(s => { const u = new THREE.Group(), l = new THREE.Group();
        add(u, geo('uebakama', () => loft([[-TH / 2 - 0.04, 0.03, 0.03], [-TH / 2 + 0.03, 0.055, 0.06], [0.05, 0.062, 0.066], [TH / 2, 0.064, 0.068], [TH / 2 + 0.05, 0.03, 0.03]], { seg: 40, fold: folds(9, 0.006, 1) })), hak);
        add(l, geo('ktabi', () => loft([[-SH / 2, 0.05, 0.052], [0.02, 0.043, 0.047, 0.004], [0.12, 0.036, 0.041], [SH / 2, 0.041, 0.047]], { seg: 24, sub: 4 })), white);
        const foot = new THREE.Group(); foot.position.y = SH / 2; foot.name = 'foot'; l.add(foot); const f = new THREE.Group(); f.scale.x = -s; foot.add(f);      // 親指が内側に来るよう、右足は裏返す
        add(f, geo('foot', () => carved('foot')), white, 0, -0.045, 0);
        const sole = (k, y, h, m, g = 1) => add(f, geo('kzori' + k, () => { const c = new THREE.CylinderGeometry(1, 1, h, 36), p = c.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), x = p.getX(i); p.setXYZ(i, x * (0.046 - 0.004 * z) * g, p.getY(i), Math.sign(z) * Math.abs(z) ** 0.86 * 0.131 * g); } c.computeVertexNormals(); return c; }), m, 0.002, y, -0.047);
        sole('a', -0.0865, 0.009, std(0xc4935c, { roughness: 0.8 })); sole('b', -0.08, 0.006, cloth(0x1d2536), 0.985);
        const check = canvasTex(64, 16, x => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#e9e6dc' : '#23252b'; x.fillRect(i * 4, j * 4, 4, 4); } }, 3, 1);
        for (const q of [-1, 1]) add(f, geo('khanao' + q, () => { const g = new THREE.TubeGeometry(bone([[0.0105, -0.07, -0.124], [0.0105, -0.03, -0.116], [0.0105 + q * 0.016, -0.019, -0.088], [q * 0.036, -0.037, -0.05], [q * 0.044, -0.075, -0.022]]), 26, 0.0062, 8); return g; }), std(0xffffff, { map: check, roughness: 0.9 }));
        return [u, l]; });
      // すそまでの布。前は左右から重ねた深いひだ、横は平ら、後ろは浅いひだ
      const pleat = (a, v) => { const s = Math.sin(a), fr = Math.max(0, -Math.cos(a)), x = s * 5.2, e = 0.9, m = Math.abs(x) < 3 ? 1 : Math.max(0, 1 - (Math.abs(x) - 3) * 1.6), k = (x + 9.35) % 1, saw = k < 0.86 ? k / 0.86 : (1 - k) / 0.14; return (fr > 0.05 ? (0.007 + 0.03 * v) * (x < 0.35 ? saw : 1 - saw) * m * Math.min(1, fr * 2.5) - 0.006 * m : 0) + (Math.cos(a) > 0 ? (0.002 + 0.009 * v) * Math.sin(a * 9) * Math.cos(a) : 0) + e * 0.0; };
      drape(torso, legs, geo('khakama', () => loft([[1.02, 0.166, 0.134], [0.96, 0.176, 0.146], [0.84, 0.2, 0.17, -0.002], [0.66, 0.216, 0.184], [0.48, 0.238, 0.203], [0.3, 0.266, 0.226], [0.16, 0.29, 0.246], [0.085, 0.302, 0.256]], { seg: 264, sub: 5, open: true, fold: pleat })), hak, 0.86);
      const saya = new THREE.Group(); saya.name = 'saya'; saya.position.set(-0.205, -0.13, -0.05); saya.rotation.order = 'YXZ'; saya.rotation.set(1.95, -0.14, 0.2); torso.add(saya);
      add(saya, geo('saya', () => { const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, 0.3, -0.05), new THREE.Vector3(0, 0.68, 0.015)), g = new THREE.TubeGeometry(c, 24, 0.017, 10); g.scale(0.72, 1, 1); return g; }), iron);

      const { faceMesh, eyes } = headBase(head, 'kenshi'), cap = new THREE.Object3D(); head.add(cap);      // cap: 倒れたときに飛ぶかぶり物。ないので、空
      add(head, geo('kami', () => carved('kami')), std(0xffffff, { vertexColors: true, roughness: 0.5 }));
      const arms = [-1, 1].map(() => { const u = new THREE.Group(), l = new THREE.Group(), hu = new THREE.Group(), hl = new THREE.Group(); hu.name = hl.name = 'hang'; u.add(hu); l.add(hl);
        add(u, geo('kkata', () => loft([[-UA / 2 - 0.07, 0.008, 0.008], [-UA / 2 - 0.058, 0.041, 0.044], [-UA / 2 - 0.03, 0.062, 0.066], [-UA / 2 + 0.01, 0.07, 0.074], [-0.05, 0.072, 0.077], [-0.01, 0.07, 0.074], [0.02, 0.058, 0.05], [0.03, 0.04, 0.03]], { seg: 36, fold: folds(7, 0.003, 2) })), navy);      // 先はすぼめて、袖の中へ隠す
        add(hu, geo('ksodeU', () => { const g = bag(-UA / 2 - 0.01, UA / 2 + 0.05, 0.073, 0.062, 0.076, 0.18, 0.07), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 - 0.8 * step(UA / 2 - 0.03, UA / 2 + 0.05, p.getY(i)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g; }), navy);      // ひじの先はすぼめて、下の袖の中へ隠す
        add(hl, geo('ksodeL', () => bag(-FA / 2 - 0.075, FA * 0.16, 0.07, 0.057, 0.16, 0.31, 0.068)), navy);
        l.add(...bareFore('kenshi').children); return [u, l]; });
      return { torso, head, arms, legs, hands: [hand(true, !!near, 'kenshi'), hand(false, !!near, 'kenshi')], face: { mesh: faceMesh, eyes, cords: [], bow: new THREE.Object3D(), helmet: cap }, robe: 0.7, L: Bones };
    }

    const person = o => ({ kuge, samurai, ashigaru, noumin, kenshi })[o.kind](o);

    /* ---------- 持ち物。握る所が原点、+y が先 ---------- */
    let cardKeep; const props = {
      card() {      // 和歌の札
        const g = new THREE.Group(); if (cardKeep) { add(g, ...cardKeep, 0, 0.12, 0); return g; }      // 絵と形は1つを使い回す
        const t = canvasTex(160, 512, (x, w, h) => { x.fillStyle = '#26305e'; x.fillRect(0, 0, w, h); x.fillStyle = '#7a2f4e'; x.fillRect(0, 0, w, 70); x.fillStyle = '#d8b566'; for (let i = 0; i < 60; i++) x.fillRect(Math.random() * w, Math.random() * h, 5, 5); x.strokeStyle = '#b98d3c'; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6); x.fillStyle = '#fff'; x.font = '700 35px "Yu Mincho",YuMincho,"Hiragino Mincho ProN","Noto Serif JP","MS PMincho",serif'; x.textAlign = 'center';
          ['ひさかたの光のどけき', '春の日にしづ心なく', '花の散るらむ'].forEach((s, c) => [...s].forEach((k, i) => x.fillText(k, w - 32 - c * 46, 112 + c * 24 + i * 37))); });      // 縦書き。英語の画面の中でも、札は日本語で、明朝体
        cardKeep = [new THREE.BoxGeometry(0.075, 0.24, 0.0022), std(0xffffff, { map: t, roughness: 0.85 })]; add(g, ...cardKeep, 0, 0.12, 0); return g;
      },
    };

    /* 足軽: 1部品 = 1つの面のかたまり。色は頂点に持たせ、まとめて描けるようにする */
    function bake(list) {
      const P = [], N = [], C = [], I = [], v = new THREE.Vector3(), c = new THREE.Color(), nm = new THREE.Matrix3();
      for (const [g, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of list) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)), p = g.attributes.position, n = g.attributes.normal, k = g.attributes.color, base = P.length / 3; nm.getNormalMatrix(m);
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); if (hex === null) c.fromBufferAttribute(k, i); else c.set(hex); C.push(c.r, c.g, c.b); }
        if (g.index) for (let i = 0; i < g.index.count; i++) I.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) I.push(base + i);
      }
      const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); o.setIndex(I); return o;
    }
    function crowdAshigaru(color) {
      const robe = new THREE.Color(color).lerp(col(0x8a7a66), 0.25).getHex(), BLACK = 0x1c1817, STRAW = 0x9c7b45, CREAM = 0xcbbb98, GOLD = 0xc9963e, sm = { seg: 16, sub: 2 };
      const torso = bake([
        [loft([[-0.24, 0.145, 0.105], [-0.05, 0.15, 0.11], [0.17, 0.168, 0.115], [0.225, 0.157, 0.104, 0.004], [0.262, 0.131, 0.091, 0.008], [0.296, 0.094, 0.078, 0.012], [0.335, 0.067, 0.068, 0.015]], sm), robe],
        [loft([[-0.14, 0.158, 0.122], [0.0, 0.178, 0.144], [0.09, 0.184, 0.15], [0.15, 0.172, 0.144], [0.2, 0.15, 0.13]], { seg: 20, sub: 4, open: true, fold: (a, v) => 0.005 * (1 - (v * 4 % 1)) }), BLACK],
        [loft([[-0.165, 0.166, 0.13], [-0.15, 0.172, 0.136], [-0.13, 0.166, 0.13]], sm), CREAM],
        [new THREE.CylinderGeometry(0.05, 0.05, 0.004, 20), color, 0, 0.06, -0.153, Math.PI / 2], [new THREE.TorusGeometry(0.05, 0.005, 5, 20), GOLD, 0, 0.06, -0.156],
        ...[-1, 1].map(s => [strap(s, 12, 5), BLACK, s * 0.086, 0, 0]),
        ...[0, 1, 2, 3, 4, 5].map(i => { const a = (i + 0.5) / 6 * Math.PI * 2, g = new THREE.PlaneGeometry(0.172, 0.19, 1, 3); g.translate(0, -0.095, 0); const q = g.toNonIndexed(); q.computeVertexNormals(); return [q, i % 2 ? BLACK : 0x241e1c, Math.sin(a) * 0.172, -0.16, Math.cos(a) * 0.137, -0.22, a, 0]; }),
      ]);
      const face = carved('headcrowd'), n0 = face.attributes.position.count, eye = new THREE.SphereGeometry(0.0138, 10, 8); eye.rotateX(-Math.PI / 2);
      const ec = []; { const p = eye.attributes.position; for (let i = 0; i < p.count; i++) { const f = -p.getZ(i) / 0.0138; const c = col(f > 0.86 ? 0x0c0706 : 0xe8e0d6); ec.push(c.r, c.g, c.b); } eye.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3)); }
      const head = bake([[face, null], [eye, null, -0.032, 0.0022, -0.0695], [eye, null, 0.032, 0.0022, -0.0695]]), total = head.attributes.position.count;
      head.morphAttributes.position = face.morphAttributes.position.map(a => { const f = new Float32Array(total * 3); f.set(a.array.subarray(0, n0 * 3)); return new THREE.BufferAttribute(f, 3); }); head.morphTargetsRelative = true;
      const hat = bake([
        [new THREE.LatheGeometry([[0, 0.088], [0.03, 0.082], [0.11, 0.04], [0.195, -0.022], [0.2, -0.03], [0.192, -0.029], [0.1, 0.02], [0, 0.05]].reverse().map(p => new THREE.Vector2(...p)), 28), BLACK],
        [new THREE.TorusGeometry(0.197, 0.004, 5, 32), GOLD, 0, -0.026, 0, Math.PI / 2],
        [new THREE.CylinderGeometry(0.036, 0.036, 0.004, 18), color, 0, 0.036, -0.124, -0.62], [new THREE.TorusGeometry(0.036, 0.004, 5, 18), GOLD, 0, 0.038, -0.126, -0.62 + Math.PI / 2],
      ]);
      const uarm = bake([[loft([[-0.204, 0.01, 0.01], [-0.19, 0.038, 0.04], [-0.165, 0.057, 0.06], [-0.13, 0.065, 0.068], [0.0, 0.06, 0.063], [0.12, 0.051, 0.053], [0.152, 0.046, 0.048], [0.178, 0.03, 0.031], [0.189, 0.008, 0.008]], { seg: 12, sub: 1 }), robe]]);
      const farm = left => bake([[loft([[-0.172, 0.01, 0.01], [-0.158, 0.034, 0.035], [-0.13, 0.047, 0.048], [-0.06, 0.05, 0.05], [0.07, 0.037, 0.036], [0.125, 0.033, 0.031]], { seg: 12, sub: 2 }), robe], [loft([[-0.04, 0.052, 0.052], [0.085, 0.041, 0.04]], { seg: 12, sub: 1 }), BLACK], [carved(left ? 'handLcrowd' : 'handRcrowd'), null, 0, 0.125 + 0.078, 0, Math.PI / 2]]);
      const thigh = bake([[loft([[-0.24, 0.05, 0.06], [-0.18, 0.085, 0.096], [0.0, 0.09, 0.098], [0.15, 0.077, 0.082], [0.215, 0.068, 0.072], [0.25, 0.045, 0.047], [0.262, 0.012, 0.012]], { seg: 14, sub: 2 }), 0x4d4540]]);
      const shin = bake([[loft([[-0.25, 0.012, 0.012], [-0.235, 0.042, 0.045], [-0.2, 0.058, 0.062], [-0.14, 0.059, 0.067, 0.006], [0.05, 0.043, 0.047, 0.006], [0.185, 0.036, 0.039], [0.213, 0.03, 0.032]], { seg: 12, sub: 2 }), 0x4d4540], [loft([[-0.13, 0.062, 0.07, 0.006], [0.12, 0.043, 0.047, 0.004]], { seg: 12, sub: 1 }), CREAM]]);
      const sole = new THREE.CylinderGeometry(1, 1, 0.013, 14); sole.scale(0.044, 1, 0.111); const foot = bake([[carved('footcrowd'), null, 0, -0.045, 0], [sole, STRAW, 0, -0.078, -0.042]]);      // 原点は足首
      const spear = bake([[new THREE.CylinderGeometry(0.0125, 0.0145, 2.75, 8), 0x3a2417, 0, 0.225, 0], [new THREE.CylinderGeometry(0.0165, 0.0165, 0.1, 10), GOLD, 0, 1.56, 0], [(() => { const g = new THREE.ConeGeometry(0.02, 0.24, 4).toNonIndexed(); g.scale(1, 1, 0.45); g.computeVertexNormals(); return g; })(), 0xdfe5ea, 0, 1.72, 0], [new THREE.CylinderGeometry(0.0175, 0.0175, 0.36, 10), 0xb57f4c, 0, 1.33, 0]]);
      return { torso, head, hat, uarm, farmL: farm(true), farmR: farm(false), thigh, shin, foot, spear };
    }
    /* 銃撃戦で隊列を組む侍。形は大将の侍に合わせ、面の数を 1/10 ほどに抑える。顔・手・ももは、足軽の部品 g を使い回す */
    function crowdSamurai(color, g) {
      const ROBE = 0x545a6b, DARK = new THREE.Color(color).lerp(col(0x120c0c), 0.45).getHex(), LACE = new THREE.Color(color).lerp(col(0xffffff), 0.12).getHex(), GOLD = 0xc9963e, SASH = 0xd2c4a0, sm = { seg: 16, sub: 2 }, row = i => i % 2 ? DARK : LACE;
      const torso = bake([
        [loft([[-0.24, 0.15, 0.11], [-0.06, 0.15, 0.11], [0.17, 0.172, 0.119], [0.225, 0.171, 0.107, 0.004], [0.258, 0.153, 0.096, 0.008], [0.289, 0.112, 0.083, 0.012], [0.335, 0.069, 0.07, 0.016]], sm), ROBE],
        ...[0, 1, 2, 3, 4, 5].map(i => { const y = -0.15 + i * 0.058, r = [0.16, 0.169, 0.183, 0.189, 0.183, 0.166][i], q = [0.124, 0.137, 0.15, 0.157, 0.151, 0.139][i]; return [loft([[y, r + 0.006, q + 0.006], [y + 0.06, r, q]], { seg: 20, sub: 1, open: true }), row(i)]; }),
        [loft([[0.19, 0.156, 0.133], [0.204, 0.158, 0.135], [0.212, 0.15, 0.128]], { seg: 20, sub: 1, open: true }), GOLD], [loft([[-0.18, 0.163, 0.126], [-0.15, 0.173, 0.136], [-0.12, 0.163, 0.126]], sm), SASH],
        ...[-1, 1].map(s => [strap(s, 12, 5), DARK, s * 0.088, 0, 0]),
        ...[0, 1, 2, 3, 4, 5, 6].flatMap(i => { const a = (i + 0.5) / 7 * Math.PI * 2; return [0, 1, 2, 3].map(k => { const p = new THREE.PlaneGeometry(0.15 + k * 0.012, 0.066, 2, 1).toNonIndexed(); p.computeVertexNormals(); return [p, row(k), Math.sin(a) * (0.182 + k * 0.014), -0.2 - k * 0.058, Math.cos(a) * (0.15 + k * 0.014), -0.24, a, 0]; }); }),
        [new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.2, -0.13, -0.14), new THREE.Vector3(-0.23, -0.15, 0.24), new THREE.Vector3(-0.3, -0.34, 0.6)), 10, 0.015, 6), 0x1a1718],
      ]);
      const bowl = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2); bowl.scale(0.099, 0.105, 0.117); const brim = new THREE.TorusGeometry(1, 0.05, 5, 24); brim.rotateX(Math.PI / 2); brim.scale(0.0985, 0.12, 0.1165);
      const horn = s => new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.03, -0.13), new THREE.Vector3(s * 0.075, 0.03, -0.135), new THREE.Vector3(s * 0.086, 0.17, -0.13)), 8, 0.0065, 5);
      const guard = i => { const o = new THREE.LatheGeometry([new THREE.Vector2(0.1 + i * 0.013, -i * 0.03), new THREE.Vector2(0.117 + i * 0.013, -i * 0.03 - 0.031)], 22, -Math.PI * 0.64, Math.PI * 1.28); o.scale(1, 1, 1.12); return o; }, peak = new THREE.CylinderGeometry(0.099, 0.132, 0.012, 20, 1, true, Math.PI * 0.62, Math.PI * 0.76); peak.scale(1, 1, 1.17);
      const K = -0.056, hat = bake([[bowl, DARK, 0, K, 0.012], [brim, GOLD, 0, K, 0.012], [peak, 0x191517, 0, K - 0.004, 0.012], ...[0, 1, 2, 3].map(i => [guard(i), row(i), 0, K - 0.004, 0.014]), ...[-1, 1].map(s => [horn(s), GOLD, 0, K, 0.012]), [new THREE.CylinderGeometry(0.018, 0.02, 0.007, 14), GOLD, 0, K + 0.035, -0.114, Math.PI / 2]]);
      const uarm = bake([[loft([[-0.209, 0.008, 0.008], [-0.197, 0.036, 0.038], [-0.173, 0.055, 0.058], [-0.13, 0.064, 0.068], [0.06, 0.056, 0.059], [0.15, 0.047, 0.049], [0.184, 0.03, 0.031], [0.194, 0.008, 0.008]], { seg: 12, sub: 1 }), ROBE],
        ...[0, 1, 2, 3, 4].map(i => [lames(0.185, 0.048, 0.13, 1, 0.1), row(i), 0, -0.166 + i * 0.045, 0.078, 0, 0, Math.PI])]);
      const farm = left => bake([[left ? g.farmL : g.farmR, null], [loft([[-0.172, 0.012, 0.012], [-0.15, 0.04, 0.041], [-0.06, 0.053, 0.053], [0.02, 0.05, 0.05]], { seg: 12, sub: 1 }), ROBE], [loft([[-0.045, 0.055, 0.055], [0.09, 0.043, 0.042]], { seg: 12, sub: 1 }), DARK]]);
      const shin = bake([[g.shin, null], ...[0, 1, 2, 3].map(i => [loft([[-0.155 + i * 0.07, 0.068 - i * 0.0055, 0.076 - i * 0.006], [-0.085 + i * 0.07, 0.064 - i * 0.0055, 0.072 - i * 0.006]], { seg: 12, sub: 1, open: true }), row(i)])]);
      return { ...g, torso, hat, uarm, farmL: farm(true), farmR: farm(false), shin };
    }
    // 細かい模型 o（武器）を、頂点に色を持たせた1つの形にまとめる
    function flat(o) {
      const l = []; o.updateMatrixWorld(true); const back = o.matrixWorld.clone().invert(); o.traverse(m => { if (!m.isMesh || m.visible === false) return; const q = m.geometry.clone().applyMatrix4(back.clone().multiply(m.matrixWorld)); if (!q.attributes.normal) q.computeVertexNormals(); l.push([q, m.material.color.getHex()]); }); return bake(l);
    }
    return { MORPHS, person, props, crowdAshigaru, crowdSamurai, flat, samurai, hand, forearm, cloth, urushi, loft, kit: { canvasTex, std, urushi, add, gold } };
  };
})(window);
