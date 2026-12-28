/* 道具の見た目。握った手の上に載る向き（+y が上）で作る */
(function () {
  window.Items = (THREE, M) => {
    const { canvasTex, std, add } = M.kit, lathe = (pts, seg = 28) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(40), seg), made = {};
    const bits = [], bit = i => (bits[i] ??= (() => { const g = lump(0.042, 0.1, 3.4 + i * 1.7, 9).scale(1.15, 0.86, 1).toNonIndexed(); g.computeVertexNormals(); return new THREE.Mesh(g, std([0x8d8a84, 0x77736c, 0xa39c90][i], { roughness: 0.95, flatShading: true })); })()).clone(), one = i => { const g = new THREE.Group(); g.add(bit(i)); return g; };      // 河原の石
    const lump = (r, k, seed, n = 24) => { const g = new THREE.SphereGeometry(r, n, n), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, s = 1 + k * (Math.sin(x * 7 + seed) * Math.cos(y * 6 - seed) + 0.6 * Math.sin(z * 11 + x * 5 + seed * 2)); p.setXYZ(i, x * r * s, y * r * s, z * r * s); } g.computeVertexNormals(); return g; };
    const make = {
      hyoro() {      // 兵糧丸: 笹の葉に載せた団子
        const g = new THREE.Group(), leaf = new THREE.SphereGeometry(0.05, 24, 8).scale(1.25, 0.09, 0.5), ball = std(0x7a4f2a, { roughness: 0.95 }); add(g, leaf, std(0x4f6b34, { roughness: 0.7 }), 0, 0.004, 0);
        for (const [x, y, z, s] of [[-0.022, 0.02, 0.003, 1], [0.017, 0.02, -0.006, 2], [-0.002, 0.045, 0, 3]]) add(g, lump(0.0195, 0.035, s), ball, x, y, z); return g;
      },
      ume() { const g = new THREE.Group(); add(g, lump(0.022, 0.09, 2.2, 32), std(0xb32a2c, { roughness: 0.38 }), 0, 0.02, 0); add(g, new THREE.SphereGeometry(0.03, 16, 6).scale(1.2, 0.08, 0.6), std(0x6b2740, { roughness: 0.6 }), 0, 0.002, 0); return g; },
      hoshii() {      // 糒: 口を縛った布袋と、こぼれた米
        const g = new THREE.Group(), cloth = std(0xd9ccb0, { roughness: 1 }); add(g, lathe([[0.002, 0], [0.034, 0.004], [0.042, 0.03], [0.032, 0.058], [0.011, 0.07], [0.02, 0.086], [0.024, 0.094]]), cloth); add(g, new THREE.TorusGeometry(0.0125, 0.0035, 8, 20).rotateX(Math.PI / 2), std(0x8a3b2a, { roughness: 0.9 }), 0, 0.07, 0);
        const rice = new THREE.SphereGeometry(0.0034, 8, 6).scale(1, 1.7, 1), w = std(0xf6f1e2, { roughness: 0.6 }); for (let i = 0; i < 9; i++) add(g, rice, w, Math.sin(i * 2.4) * 0.016, 0.094, Math.cos(i * 2.4) * 0.016).rotation.z = i; return g;
      },
      oil() {      // 油: 紙でふたをした小さな壺
        const g = new THREE.Group(), clay = std(0x5a3a24, { roughness: 0.32 }); add(g, lathe([[0.001, 0], [0.034, 0.002], [0.056, 0.04], [0.054, 0.075], [0.028, 0.104], [0.027, 0.118], [0.033, 0.124]]), clay);
        add(g, lathe([[0.001, 0.136], [0.026, 0.132], [0.036, 0.122], [0.042, 0.108]]), std(0xd8c8a0, { roughness: 0.95, side: THREE.DoubleSide })); add(g, new THREE.TorusGeometry(0.034, 0.003, 8, 28).rotateX(Math.PI / 2), std(0x9c7a44, { roughness: 1 }), 0, 0.117, 0);
        const t = canvasTex(128, 128, (x, w) => { x.fillStyle = '#7a1f18'; x.fillRect(0, 0, w, w); x.fillStyle = '#fff'; x.font = '700 58px "Segoe UI","Helvetica Neue",Arial,sans-serif'; x.textAlign = 'center'; x.fillText('OIL', 64, 85); }); add(g, new THREE.CylinderGeometry(0.0585, 0.0585, 0.042, 12, 1, true, -0.42, 0.84), std(0xffffff, { map: t, roughness: 0.9, side: THREE.DoubleSide }), 0, 0.056, 0).rotation.y = Math.PI; return g;
      },
      flint() {      // 火打石と、火打鎌
        const g = new THREE.Group(), st = lump(0.027, 0.13, 5, 7); add(g, st.toNonIndexed(), std(0x6d6a66, { roughness: 0.55, flatShading: true }), 0, 0.022, 0).geometry.computeVertexNormals();
        const k = new THREE.Group(); add(k, new THREE.BoxGeometry(0.075, 0.02, 0.012), std(0x8a5f38, { roughness: 0.8 }), 0, 0.012, 0); add(k, new THREE.BoxGeometry(0.066, 0.012, 0.004), std(0x9a9ca0, { roughness: 0.35, metalness: 0.8 }), 0, -0.002, 0); k.position.set(0.045, 0.045, -0.02); k.rotation.set(0.2, 0.3, 0.7); g.add(k); return g;
      },
      smoke() {      // 煙玉: 和紙を張り重ねた玉に、導火線
        const g = new THREE.Group(); add(g, lump(0.05, 0.03, 2.7), std(0xd6d0c2, { roughness: 1 }), 0, 0.05, 0); for (const r of [0, 1.05, 2.1]) add(g, new THREE.TorusGeometry(0.051, 0.0028, 6, 32), std(0x6f7a58, { roughness: 1 }), 0, 0.05, 0).rotation.y = r;
        add(g, new THREE.CylinderGeometry(0.004, 0.004, 0.04, 8), std(0xb59a6a, { roughness: 1 }), 0, 0.115, 0); return g;
      },
      powder() {      // 火薬: 焼き物の玉に、火のついた縄
        const g = new THREE.Group(); add(g, new THREE.SphereGeometry(0.054, 32, 24), std(0x2a2421, { roughness: 0.5 }), 0, 0.05, 0); add(g, new THREE.TorusGeometry(0.054, 0.0045, 8, 36), std(0xa07c46, { roughness: 1 }), 0, 0.05, 0); add(g, new THREE.TorusGeometry(0.054, 0.0045, 8, 36).rotateY(Math.PI / 2), std(0xa07c46, { roughness: 1 }), 0, 0.05, 0);
        add(g, new THREE.CylinderGeometry(0.015, 0.018, 0.016, 16), std(0x6b4a30, { roughness: 0.8 }), 0, 0.106, 0); add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.11, 0], [0.004, 0.13, 0], [0.018, 0.146, 0.004], [0.028, 0.15, 0.004]].map(p => new THREE.Vector3(...p))), 16, 0.0038, 7), std(0xc9b48a, { roughness: 1 })); add(g, new THREE.SphereGeometry(0.0065, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb050 }), 0.029, 0.15, 0.004); return g;
      },
      /* 儀式の道具。握る所が原点で、+y が先 */
      rain() {      // 御幣: 竹の串に、白い紙垂
        const g = new THREE.Group(), paper = std(0xf7f4ea, { roughness: 0.9, side: THREE.DoubleSide }); add(g, new THREE.CylinderGeometry(0.007, 0.008, 0.36, 10), std(0xb89a5e, { roughness: 0.7 }), 0, 0.08, 0);
        const top = std(0xf2ecdc, { roughness: 0.9, side: THREE.DoubleSide }); add(g, new THREE.PlaneGeometry(0.05, 0.1), top, 0, 0.27, 0); add(g, new THREE.PlaneGeometry(0.05, 0.1).rotateY(Math.PI / 2), top, 0, 0.27, 0);
        for (const d of [1, -1]) for (let k = 0; k < 4; k++) { const p = add(g, new THREE.PlaneGeometry(0.05, 0.06), paper, d * (0.034 + k * 0.019), 0.235 - k * 0.048, (k % 2 ? 1 : -1) * 0.004); p.rotation.set(0, d * 0.25, -d * (0.3 + (k % 2 ? 0.25 : -0.1))); } return g;
      },
      torch() {      // 松明: 割った木を束ねて、藁縄で縛る。火は動く部品
        const g = new THREE.Group(); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283, r = k % 3 ? 0.015 : 0.008; const s = add(g, new THREE.CylinderGeometry(0.0085, 0.007, 0.4 + (k % 4) * 0.012, 6), std(k % 2 ? 0x7a5532 : 0x946b40, { roughness: 0.95 }), Math.cos(a) * r, 0.07, Math.sin(a) * r); s.rotation.set(Math.sin(a) * 0.04, 0, -Math.cos(a) * 0.04); }
        for (const y of [0.05, 0.13, 0.2]) add(g, new THREE.TorusGeometry(0.024, 0.0045, 8, 22).rotateX(Math.PI / 2), std(0xc9ad72, { roughness: 1 }), 0, y, 0); add(g, lump(0.03, 0.14, 3, 14), std(0x1d1512, { roughness: 1 }), 0, 0.28, 0); return g;
      },
      dance() {      // 稲穂の束
        const g = new THREE.Group(), straw = std(0xc7a34a, { roughness: 0.85 }), grain = new THREE.SphereGeometry(0.0062, 8, 6).scale(0.8, 1.6, 0.8), gold = std(0xe8bf4c, { roughness: 0.6 });
        for (let k = 0; k < 9; k++) { const a = k * 2.4, lean = 0.05 + 0.02 * (k % 3), x = Math.cos(a), z = Math.sin(a), at = u => new THREE.Vector3(x * lean * (0.12 + u * u * 1.8), -0.09 + 0.36 * u - (u > 0.7 ? (u - 0.7) * (u - 0.7) * 1.1 : 0), z * lean * (0.12 + u * u * 1.8)), c = new THREE.CatmullRomCurve3([0, 0.35, 0.7, 0.85, 1].map(at)); add(g, new THREE.TubeGeometry(c, 14, 0.0022, 5), straw); for (let n = 0; n < 9; n++) { const p = c.getPoint(0.6 + n * 0.05); add(g, grain, gold, p.x + Math.sin(n * 2.1 + k) * 0.006, p.y, p.z + Math.cos(n * 2.1 + k) * 0.006).rotation.set(n, k, 0.4); } }
        add(g, new THREE.TorusGeometry(0.013, 0.0045, 8, 18).rotateX(Math.PI / 2), std(0xb3261e, { roughness: 0.8 }), 0, 0.035, 0); return g;
      },
      oath() {      // 朱塗りの盃と、灰の溶けた水
        const g = new THREE.Group(), red = std(0x9c1f16, { roughness: 0.22, side: THREE.DoubleSide }); add(g, lathe([[0.018, 0.002], [0.02, 0.014], [0.012, 0.018], [0.036, 0.024], [0.06, 0.042], [0.068, 0.056]], 40), red); add(g, new THREE.CircleGeometry(0.0585, 36).rotateX(-Math.PI / 2), std(0x9aa3a0, { roughness: 0.08, metalness: 0.2 }), 0, 0.046, 0); return g;
      },
      /* 戦法の道具 */
      stone() {      // ひとつかみの石つぶて
        const g = new THREE.Group(); [[0, 0.02, 0.026], [0.032, 0.02, 0], [-0.031, 0.02, 0.004], [0.004, 0.02, -0.03], [0.014, 0.052, 0.008], [-0.017, 0.05, -0.008]].forEach(([x, y, z], i) => { const o = bit(i % 3); o.scale.setScalar(0.46 + 0.08 * (i % 3)); o.position.set(x, y, z); o.rotation.set(i, i * 2, i * 3); g.add(o); }); return g;
      },
      pebble0: () => one(0), pebble1: () => one(1), pebble2: () => one(2),      // 飛んでいく1つ。形と色は3通り
      brace() {      // 采配: 漆塗りの柄に、紙の房
        const g = new THREE.Group(), white = std(0xf7f4ea, { roughness: 0.9, side: THREE.DoubleSide }), gold = std(0xc9963e, { metalness: 0.85, roughness: 0.32 }); add(g, new THREE.CylinderGeometry(0.0085, 0.0095, 0.3, 14), std(0x14100f, { roughness: 0.3 }), 0, 0.05, 0);
        for (const [y, r] of [[0.2, 0.0125], [-0.1, 0.0125], [0.07, 0.0105]]) add(g, new THREE.CylinderGeometry(r, r, 0.012, 16), gold, 0, y, 0);
        for (let k = 0; k < 22; k++) { const a = k * 2.4, len = 0.2 + 0.02 * (k % 4), out = 0.05 + 0.012 * (k % 5), s = new THREE.PlaneGeometry(0.013, len, 1, 8), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const u = 0.5 - p.getY(i) / len; p.setXYZ(i, p.getX(i), 0.2 + 0.035 * Math.sin(Math.min(1, u * 3) * Math.PI / 2) - 0.21 * u * u, out * Math.sin(Math.min(1, u * 1.5) * Math.PI / 2)); } s.computeVertexNormals(); add(g, s, white).rotation.y = a; }
        add(g, new THREE.TorusGeometry(0.012, 0.004, 8, 18).rotateX(Math.PI / 2), std(0xb3261e, { roughness: 0.8 }), 0, 0.188, 0); return g;
      },
      cheer() {      // 法螺貝: らせんに巻いた殻に、口金と網の紐。-y の先を口に当てる
        const g = new THREE.Group(), n = 64, m = 60, geo = new THREE.CylinderGeometry(1, 1, 1, n, m, true), p = geo.attributes.position, c = new Float32Array(p.count * 3), A = new THREE.Color(0xd9bf92), B = new THREE.Color(0x935f36), q = new THREE.Color();
        for (let i = 0; i < p.count; i++) { const u = p.getY(i) + 0.5, a = Math.atan2(p.getZ(i), p.getX(i)), env = 0.007 + 0.074 * Math.pow(u, 1.15) * (u > 0.8 ? 1 - 1.4 * (u - 0.8) : 1), w = Math.pow(u, 1.6) * 5 - a / 6.283, ridge = 0.72 + 0.34 * Math.pow(Math.abs(Math.cos(Math.PI * w)), 0.6), lip = u > 0.72 ? 1 + 0.55 * (u - 0.72) / 0.28 * Math.max(0, Math.cos(a - 0.6)) : 1, r = env * (u < 0.12 ? 1 : ridge) * lip;
          p.setXYZ(i, Math.cos(a) * r, -0.15 + 0.31 * u, Math.sin(a) * r); q.copy(A).lerp(B, Math.min(1, Math.max(0, 0.9 * Math.sin(a * 7 + u * 9 + Math.sin(u * 40) * 0.8) * Math.sin(w * 6.283) + 0.25))); c.set([q.r, q.g, q.b], i * 3); }
        geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.computeVertexNormals(); add(g, geo, std(0xffffff, { vertexColors: true, roughness: 0.38, side: THREE.DoubleSide }));
        add(g, new THREE.SphereGeometry(0.05, 20, 12).scale(1, 0.25, 1), std(0xe8a98a, { roughness: 0.4 }), 0.006, 0.14, 0.006); add(g, lathe([[0.006, -0.012], [0.011, 0], [0.0085, 0.016], [0.0075, 0.03]], 20), std(0xc9963e, { metalness: 0.85, roughness: 0.32 }), 0, -0.172, 0);
        const cord = std(0xb3261e, { roughness: 0.85 }); for (const [y, r] of [[-0.03, 0.036], [0.03, 0.056], [0.085, 0.072]]) add(g, new THREE.TorusGeometry(r, 0.0034, 8, 36).rotateX(Math.PI / 2), cord, 0, y, 0); return g;
      },
    };
    // 倒れた者の道具を包んだ、唐草模様の風呂敷。たくさん転がるので、1枚の形にまとめて返す
    function sack() {
      const arabesque = canvasTex(256, 256, (x, w) => { x.fillStyle = '#1c6a45'; x.fillRect(0, 0, w, w); x.strokeStyle = '#eee6cf'; x.lineWidth = 7; x.lineCap = 'round';
        for (let ox = -1; ox < 2; ox++) for (let oy = -1; oy < 2; oy++) for (const [cx, cy, d] of [[64, 60, 1], [192, 124, -1], [64, 188, 1], [192, 252, -1]]) { x.save(); x.translate(cx + ox * 256, cy + oy * 256); x.scale(d, 1); x.beginPath(); for (let a = 0; a < 9.2; a += 0.2) { const r = 5 + a * 4.6; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.quadraticCurveTo(-52, 52, -78, 34); x.stroke(); x.beginPath(); x.moveTo(-40, -30); x.quadraticCurveTo(-58, -46, -52, -62); x.stroke(); x.restore(); } });
      arabesque.wrapS = arabesque.wrapT = THREE.RepeatWrapping; const parts = [], put = (g, u, v) => { const q = g.index ? g.toNonIndexed() : g, t = q.attributes.uv; for (let n = 0; n < t.count; n++) t.setXY(n, t.getX(n) * u, t.getY(n) * v); parts.push(q); };
      const body = lathe([[0.002, 0], [0.13, 0.002], [0.19, 0.05], [0.2, 0.115], [0.155, 0.185], [0.075, 0.232], [0.04, 0.262]], 48), p = body.attributes.position;
      for (let n = 0; n < p.count; n++) { const x = p.getX(n), y = p.getY(n), z = p.getZ(n), a = Math.atan2(z, x), up = Math.min(1, Math.max(0, (y - 0.08) / 0.15)), k = 1 + 0.09 * up * Math.sin(a * 9) + 0.05 * Math.sin(a * 2 + 0.7) + 0.02 * Math.sin(a * 5 + y * 30); p.setXYZ(n, x * k, y, z * k); } body.computeVertexNormals(); put(body, 3, 1.4);
      put(lump(0.044, 0.1, 1.3, 14).scale(1.25, 0.85, 1).translate(0, 0.275, 0), 0.6, 0.4);
      for (const s of [1, -1]) { const g = new THREE.SphereGeometry(1, 14, 12), q = g.attributes.position; for (let n = 0; n < q.count; n++) { const t = (q.getY(n) + 1) / 2, w = 0.024 + 0.05 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.75) * (1 - 0.55 * t * t), a = t * 0.9; q.setXYZ(n, s * (0.03 + 0.15 * Math.sin(a) + 0.02), 0.285 + 0.12 * t - 0.09 * t * t + q.getX(n) * 0.014, q.getZ(n) * w + 0.02 * s * t); } g.computeVertexNormals(); put(g, 0.7, 0.5); }
      const all = new THREE.BufferGeometry(); for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2]]) { const arr = new Float32Array(parts.reduce((n, g) => n + g.attributes[k].array.length, 0)); let at = 0; for (const g of parts) { arr.set(g.attributes[k].array, at); at += g.attributes[k].array.length; } all.setAttribute(k, new THREE.BufferAttribute(arr, size)); }
      return { geo: all, mat: std(0xffffff, { map: arabesque, roughness: 0.95, side: THREE.DoubleSide }) };
    }
    const pick = k => (made[k] ??= make[k]()).clone();      // 形と材料は1つを使い回す
    pick.sack = sack; pick.has = k => k in make; return pick;
  };
})();
