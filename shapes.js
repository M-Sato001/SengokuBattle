/* 顔・手・足など、「距離の式」で彫る形。計算に時間がかかる（全部で14秒ほど）ので、結果を shapes.data.js に書き出して同梱してある。
   この中を直したら、必ず  node bake.cjs  で書き出し直すこと。忘れても動くが、起動のたびに計算し直すので遅くなる（テストでも分かる）
   使い方: await Shapes.load(文字列);  Shapes.get('headsamurai') → { position, normal, color, index, uv, morphs }（どれも数の配列。単位は m） */
(function (root) {
  'use strict';
  const Shapes = (function build() {
    // 色。計算の仕方は Three.js の Color と同じ（画面の色 → 光の強さ）
    class Color { constructor() { this.r = this.g = this.b = 1; } set(h) { const f = c => c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4); this.r = f((h >> 16 & 255) / 255); this.g = f((h >> 8 & 255) / 255); this.b = f((h & 255) / 255); return this; }
      copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; } lerp(c, k) { this.r += (c.r - this.r) * k; this.g += (c.g - this.g) * k; this.b += (c.b - this.b) * k; return this; } multiplyScalar(k) { this.r *= k; this.g *= k; this.b *= k; return this; } }

    /* ---------- 彫刻（距離の式 → 面）。式の中の単位は cm ---------- */
    const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
    const smax = (a, b, k) => -smin(-a, -b, k);
    const ball = (x, y, z, cx, cy, cz, r) => Math.hypot(x - cx, y - cy, z - cz) - r;
    const egg = (x, y, z, cx, cy, cz, rx, ry, rz) => {
      const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz, k0 = Math.sqrt(a * a + b * b + c * c);
      const k1 = Math.hypot(a / rx, b / ry, c / rz); return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
    };
    const bone = (x, y, z, ax, ay, az, bx, by, bz, ra, rb) => {
      const ux = bx - ax, uy = by - ay, uz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz)));
      return Math.hypot(x - ax - ux * t, y - ay - uy * t, z - az - uz * t) - (ra + (rb - ra) * t);
    };
    const rbox = (x, y, z, cx, cy, cz, hx, hy, hz, r) => {
      const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r, c = Math.abs(z - cz) - hz + r;
      return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
    };

    function sculpt(sdf, lo, hi, h, color, o = {}) {
      // 目盛り。o.fine = [[細かくする範囲の始, 終] ×3 軸] があれば、その外は o.coarse 倍に粗くする
      const ax = [0, 1, 2].map(i => { const a = []; let v = lo[i]; while (v < hi[i] + h) { a.push(v); const f = o.fine?.[i]; v += f && (v < f[0] || v > f[1]) ? h * o.coarse : h; } return a; });
      const n = ax.map(a => a.length), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(9), B = 6, at = (i, j, k) => i + nx * (j + ny * k), end = (a, i) => a[Math.min(a.length - 1, i)];
      for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
        const c0 = [I, J, K].map((q, i) => ax[i][q]), c1 = [I, J, K].map((q, i) => end(ax[i], q + B)), mid = c0.map((v, i) => (v + c1[i]) / 2);
        const c = sdf(...mid), skip = Math.abs(c) > Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]) * 0.87 * (o.safe || 1);
        for (let k = K; k < Math.min(K + B, nz); k++) for (let j = J; j < Math.min(J + B, ny); j++) for (let i = I; i < Math.min(I + B, nx); i++)
          F[at(i, j, k)] = skip ? c : sdf(ax[0][i], ax[1][j], ax[2][k]);
      }
      const id = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], C = [], S = [], raw = [], sx = o.mirror ? -0.01 : 0.01, sz = o.flip ? -0.01 : 0.01;
      const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Float32Array(8), tmp = new Color();
      for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        let mask = 0; for (let q = 0; q < 8; q++) { v[q] = F[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (v[q] < 0) mask |= 1 << q; }
        if (mask === 0 || mask === 255) continue;
        let x = 0, y = 0, z = 0, m = 0;
        for (const [a, b] of edges) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; m++; }
        x = ax[0][i] + x / m * (ax[0][i + 1] - ax[0][i]); y = ax[1][j] + y / m * (ax[1][j + 1] - ax[1][j]); z = ax[2][k] + z / m * (ax[2][k + 1] - ax[2][k]);
        const e = 0.06; let gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e); const g = Math.hypot(gx, gy, gz) || 1; gx /= g; gy /= g; gz /= g;
        const d = Math.max(-h * 0.5, Math.min(h * 0.5, sdf(x, y, z))); x -= gx * d; y -= gy * d; z -= gz * d;
        id[at(i, j, k)] = P.length / 3; raw.push([x, y, z]); P.push(x * sx, y * 0.01, z * sz); N.push(gx * Math.sign(sx), gy, gz * Math.sign(sz)); color(x, y, z, tmp, gx, gy, gz); C.push(tmp.r, tmp.g, tmp.b);
      }
      const quad = (a, b, c, d, inside) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (inside !== ((sx < 0) !== (sz < 0))) S.push(a, b, c, a, c, d); else S.push(a, c, b, a, d, c); };
      for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const s = F[at(i, j, k)] < 0;
        if (s !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s);
        if (s !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s);
        if (s !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s);
      }
      const g = { position: Float32Array.from(P), normal: Float32Array.from(N), color: Float32Array.from(C), index: Uint32Array.from(S), morphs: [] }; o.raw?.(g, raw); return g;
    }

    const col = h => new Color().set(h), mixTo = (c, t, k) => c.lerp(t, Math.max(0, Math.min(1, k)));
    const SKIN = col(0xc98f68), RUDDY = col(0xb4674a), LIP = col(0x9a5546), HAIR = col(0x1d1613), SHADE = col(0x8d5c43), NAIL = col(0xe0b496);
    const soft = (d, w) => Math.max(0, Math.min(1, 0.5 - d / w));

    /* 身分ごとの顔。同じ身分は全員この顔になる
       jaw あごの幅, chin あご先, bone ほお骨, fat ほおの肉, ridge 眉の骨, nose 鼻先, wing 小鼻, fold ほうれい線, slit 目の開き, slant つり目, lip 唇の幅, by 眉の高さ, sock 目のくぼみの浅さ */
    const near0 = (X, y, ax, ay, bx, by, r0, r1, bend = 0) => { const t = Math.max(0, Math.min(1, (X - ax) / (bx - ax))); return Math.hypot(X - (ax + (bx - ax) * t), y - (ay + (by - ay) * t + bend * Math.sin(t * Math.PI))) - (r0 + (r1 - r0) * t); };
    const goatee = (x, y) => Math.hypot(x * 0.8, (y + 9.2) * 0.7) - 1.0;
    const BASE = { skin: 0xc98f68, ruddy: 0xb4674a, lipC: 0x9a5546, hair: 0x1d1613, shade: 0x8d5c43, teeth: 0xe9dfc8, jaw: 5.0, chin: 1.75, bone: 1, fat: 1, ridge: 0.95, nose: 1.08, wing: 0.85, fold: 0.2, slit: 0.44, slant: 0.1, lip: 2.35, by: 2.3, hairZ: 3.2, stubble: 0.2, blush: 1, browSoft: 0.22, tint: [1, 1, 1], sock: 0 };
    const FACES = {
      samurai: { ...BASE, brow: (X, y) => browD(X, y), beard: (x, y) => Math.min(tacheD(Math.abs(x), y), goatee(x, y)) },
      // 公家: おしろい、額の上の丸い眉（殿上眉）、小さな紅、お歯黒
      kuge: { ...BASE, skin: 0xf1e6da, ruddy: 0xe9b3a6, lipC: 0xb3202a, hair: 0x120e0e, shade: 0xcfae9f, teeth: 0x120b0c, jaw: 4.6, chin: 1.45, bone: 0.55, fat: 1.28, ridge: 0.45, nose: 0.88, wing: 0.62, fold: 0.05, slit: 0.33, slant: 0.2, lip: 1.35, by: 5.3, stubble: 0, blush: 0.55, flat: true, browSoft: 1.1, tint: [1.17, 1.32, 1.5],
        brow: (X, y) => (Math.hypot((X - 2.75) / 1.45, (y - 5.35) / 0.72) - 0.75) * 0.9 },
      // 足軽: 若く丸顔、太く短い眉、だんご鼻、無精ひげ
      ashigaru: { ...BASE, skin: 0xc4895f, jaw: 4.9, chin: 1.55, bone: 0.8, fat: 1.12, ridge: 0.8, nose: 1.3, wing: 1.02, fold: 0.1, slit: 0.53, slant: 0.0, stubble: 0.36, tint: [0.98, 0.96, 0.92],
        brow: (X, y) => near0(X, y, 1.5, 2.1, 4.7, 2.5, 0.66, 0.45, 0.55) },
      // 農民: 日焼け、こけたほお、下がり眉、しわ、白髪まじりのひげ
      noumin: { ...BASE, skin: 0xa56a43, ruddy: 0x96492e, lipC: 0x87503f, hair: 0x6e645b, shade: 0x63391f, teeth: 0xd3bd8c, jaw: 4.6, chin: 1.7, bone: 1.25, fat: 0.62, ridge: 1.05, nose: 1.22, wing: 0.98, fold: 0.34, slit: 0.4, slant: -0.12, hairZ: 1.6, stubble: 0.42, wrinkle: 1, tint: [0.82, 0.74, 0.65],
        brow: (X, y) => near0(X, y, 1.2, 3.0, 4.9, 1.75, 0.5, 0.3, 0.35), beard: (x, y) => Math.min(near0(Math.abs(x), y, 0.5, -4.75, 2.8, -5.5, 0.26, 0.16) + 0.05, Math.hypot(x * 0.55, (y + 9.6) * 0.75) - 1.15) },
      // 居合の剣士: 若く細面、ひげはなく、眉はまっすぐ。髪は別に彫る（kami）
      kenshi: { ...BASE, skin: 0xdcab88, ruddy: 0xc98268, lipC: 0xb06a5c, hair: 0x15110f, shade: 0xa9765a, teeth: 0xf0e8d8, jaw: 4.45, chin: 1.4, bone: 0.68, fat: 0.92, ridge: 0.72, nose: 0.94, wing: 0.7, fold: 0.05, slit: 0.43, slant: 0.1, lip: 2.0, hairZ: 2.2, stubble: 0, blush: 0.6, tint: [1.08, 1.12, 1.16], sock: 0.5,
        brow: (X, y) => near0(X, y, 1.35, 1.95, 4.95, 2.5, 0.42, 0.2, 0.4) },
    };
    /* 顔の形。z は前が + で彫り、最後に裏返す */
    function headSDF(x, y, z, p) {
      const X = Math.abs(x);
      let d = egg(x, y, z, 0, 3.4, -1, 7.5, 8.2, 9.3);
      d = smin(d, egg(x, y, z, 0, -3.4, 2.2, 5.9, 7.6, 6.5), 3);
      d = smin(d, bone(X, y, z, p.jaw, -4.6, 0.6, 1.4, -9.0, 5.9, 1.5, p.chin - 0.05), 2.4);           // あご
      d = smin(d, ball(X, y, z, 0.5, -9.3, 6.6, p.chin), 1.6);
      d = smin(d, egg(X, y, z, 4.7, -1.5, 5.0, 2.0 + 0.2 * p.bone, 1.5 * (0.7 + 0.3 * p.bone), 1.75 + 0.55 * p.bone), 1.8);                        // ほお骨
      d = smin(d, egg(X, y, z, 4.3, -4.4, 2.6, 1.9 * p.fat, 2.8, 3.0 * p.fat), 2.2);
      d = smin(d, egg(x, y, z, 0, -5.8, 6.2, 3.1, 2.6, 2.5), 1.6);                          // 口元
      d = smin(d, bone(X, y, z, 1.2, 1.75, 8.35, 4.7, 2.15, 6.5, p.ridge, p.ridge * 0.9), 1.3);          // 眉の骨
      d = smax(d, -egg(X, y, z, 3.25, 0.2 + 0.4 * p.sock, 9.1 + p.sock, 2.05, 1.2, 1.75), 1.0);                      // 目のくぼみ
      const lid = smax(ball(X, y, z, 3.2, 0.25, 6.95, 1.5), -egg(X, y - (X - 3.2) * p.slant, z, 3.2, 0.14, 8.6, 1.28, p.slit, 1.7), 0.14);
      d = smin(d, lid, 0.4);
      d = smin(d, bone(x, y, z, 0, 1.4, 8.3, 0, -2.4, 10.3, 0.72, p.nose * 0.88), 0.9);              // 鼻
      d = smin(d, ball(x, y, z, 0, -2.75, 10.25, p.nose), 0.7);
      d = smin(d, egg(X, y, z, 1.25, -3.15, 9.15, p.wing, p.wing * 0.85, 1.05), 0.55);
      d = smax(d, -egg(X, y, z, 0.68, -3.95, 9.75, 0.36, 0.42, 0.55), 0.25);
      d = smax(d, -bone(X, y, z, 2.15, -3.6, 9.0, 3.6, -6.4, 7.7, p.fold, p.fold + 0.05), 0.9);          // ほうれい線
      d = smin(d, egg(x, y, z, 0, -5.55, 8.2, 2.35, 0.55, 0.95), 0.45);
      d = smin(d, egg(x, y, z, 0, -6.75, 8.05, 1.95, 0.62, 0.95), 0.45);
      d = smax(d, -bone(X, y, z, 0, -6.12, 9.15, 2.5, -6.3, 8.0, 0.17, 0.13), 0.22);
      d = smin(d, smax(egg(X, y, z, 7.7, -0.6, -0.6, 0.8, 3.0, 1.9), -egg(X, y, z, 8.6, -0.3, -0.2, 0.8, 1.9, 1.1), 0.4), 0.5);
      d = smin(d, bone(x, y, z, 0, -7, -1.4, 0, -17, -2.6, 5.0, 5.6), 1.8);
      d = smin(d, bone(X, y, z, 5.6, -5, -1.8, 1.2, -16, 2.2, 0.8, 0.9), 1.6);               // 首すじ
      if (p.wrinkle && z > 4 && d < 1) { d += 0.09 * Math.max(0, Math.sin(y * 4.6 + Math.cos(x * 0.8) * 0.9)) ** 3 * step(3.4, 4.4, y) * (1 - step(4.5, 6, X)); d += 0.07 * Math.max(0, Math.sin((y + (X - 5) * 0.4) * 5.5)) ** 3 * Math.exp(-((X - 5.6) ** 2 / 0.7 + (y - 0.2) ** 2 / 2.2)); }
      return d;
    }
    const wob = (x, y, z) => Math.sin(x * 5.1 + y * 2.3) * Math.sin(y * 6.7 - z * 3.1) * Math.sin(z * 4.9 + x * 1.7);
    const browD = (X, y) => { const t = Math.max(0, Math.min(1, (X - 1.15) / 3.9)); return Math.hypot(X - (1.15 + 3.9 * t), y - (1.75 + 1.25 * Math.sin(t * 2.3))) - (0.5 - 0.28 * t); };
    const tacheD = (X, y) => { const t = Math.max(0, Math.min(1, X / 3.1)); return Math.hypot(X - 3.1 * t, y - (-4.55 - 1.5 * t * t)) - (0.42 - 0.2 * t); };
    const step = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    /* 口は「開いた形」で彫り、閉じた形へ畳んでおく。こうすると開いたときに中が見える */
    const LIPY = -6.15, JAW = 3.0, LIPW = 2.6;
    const gape = x => Math.abs(x) < LIPW ? Math.sqrt(1 - (x / LIPW) ** 2) : 0;
    const jawShift = (x, y, z) => { const n = step(0, 3.2, LIPY - y), w = 1 - step(2.5, 6.8, Math.abs(x)); return JAW * step(0.5, 5, z) * (1 - step(10.5, 17, -y)) * (gape(x) * (1 - n) + w * n); };
    function closeMouth(x, y, z) {      // 開いた形の点 → 閉じた形での高さ（口の中の点は唇の線に畳む）
      if (y >= LIPY || z <= 0.5 || Math.abs(x) >= 6.8) return y;
      if (y > LIPY - JAW * step(0.5, 5, z) * gape(x)) return LIPY;
      let lo = y, hi = LIPY; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (m - jawShift(x, m, z) < y) lo = m; else hi = m; } return (lo + hi) / 2;
    }
    const inMouth = (x, y, z) => y < LIPY - 0.02 && z > 0.5 && y > LIPY - JAW * step(0.5, 5, z) * gape(x);
    const MORPHS = ['open', 'blink', 'wide', 'up', 'down', 'grin', 'frown'];
    function makeHead(kind, res = 0.25) {
      const f = FACES[kind], beard = f.beard, SKIN = col(f.skin), RUDDY = col(f.ruddy), LIP = col(f.lipC), HAIR = col(f.hair), SHADE = col(f.shade);
      const closed = (x, y, z) => { let d = headSDF(x, y, z, f); if (!f.flat && z > 5 && y > 0 && y < 4 && d < 1) d -= 0.16 * soft(f.brow(Math.abs(x), y), 0.3);
        if (beard && z > 5 && y < -3.5 && d < 1) d -= 0.26 * soft(beard(x, y), 0.4); return d; };
      const sdf = (x, y, z) => {
        const d = closed(x, closeMouth(x, y, z), z); if (y > 0 || z < 3) return d;
        const cave = Math.max(y - LIPY, LIPY - JAW * step(0.5, 5, z) * gape(x) - y, 4.2 - z, Math.abs(x) - LIPW); return smax(d, -cave, 0.15);
      };
      const paint = (x, y, z, c, gy) => {
        const X = Math.abs(x), n = wob(x, y, z); c.copy(SKIN);
        if (z > 2) {
          mixTo(c, RUDDY, f.blush * 0.25 * Math.exp(-((X - 4.2) ** 2 + (y + 2) ** 2) / 6) + f.blush * 0.5 * Math.exp(-(x * x + (y + 2.9) ** 2) / 2.2));
          mixTo(c, SHADE, 0.5 * (1 - f.sock) * Math.exp(-((X - 3.2) ** 2 / 3.4 + (y - 0.2) ** 2 / 0.9)));
          mixTo(c, LIP, 0.75 * soft(Math.hypot(x / f.lip, (y + 6.15) / 1.0) - 1, 0.35) * (z > 6.5 ? 1 : 0));
          mixTo(c, HAIR, (f.flat ? 0.8 : 0.94) * soft(f.brow(X, y) + n * 0.12, f.browSoft) * (z > 5 ? 1 : 0));
          if (beard) mixTo(c, HAIR, 0.92 * soft(beard(x, y) + n * (f.wrinkle ? 0.5 : 0.15), 0.3));
          mixTo(c, HAIR, f.stubble * soft(Math.max(y + 4.2, 3 - X * 0.2 - z * 0.5), 3));
        }
        mixTo(c, HAIR, 0.95 * soft(Math.max(z - f.hairZ + Math.max(0, -y) * 1.1, -y - 6) + n * 0.4, 0.8) * (y > -6 ? 1 : 0) * (X > 7.35 && y < 2.6 && z > -2.8 && z < 1.6 ? 0 : 1));
        c.multiplyScalar(1 + n * 0.035 - (gy < -0.5 ? 0.1 : 0));
      };
      const CAVE = col(0x240a0a), g2 = (a, b, s) => Math.exp(-(a * a + b * b) / s);
      // まぶたは眼球のまわりを回す。to は目の縁の角度の変え方
      const lidMove = (x, y, z, f) => { const X = Math.abs(x), dx = X - 3.2, dy = y - 0.25, dz = z - 6.95, r = Math.hypot(dx, dy, dz); if (r > 2.1 || dz < 0) return null;
        const a = Math.atan2(dy, dz), q = Math.hypot(dy, dz), k = 1 - step(1.55, 2.1, r), b = f(a * 57.3) / 57.3, na = a + (b - a) * k; return [0, Math.sin(na) * q - dy, Math.cos(na) * q - dz]; };
      const move = {
        blink: (x, y, z) => lidMove(x, y, z, a => a > 0 ? Math.max(-9, a - 34 * (1 - step(20, 75, a))) : Math.min(-9, a + 10 * (1 - step(20, 60, -a)))),
        wide: (x, y, z) => lidMove(x, y, z, a => a > 0 ? a + 17 * (1 - step(25, 80, a)) : a - 11 * (1 - step(25, 70, -a))),
        up: (x, y, z) => { if (z < 3 || y < 0.6) return null; const X = (Math.abs(x) - 2.6) / 3.2, k = step(0.7, 1.5, y) * Math.max(Math.exp(-(X * X + ((y - 2.3) / 1.9) ** 2)), Math.exp(-(X * X + ((y - f.by) / 1.6) ** 2))); return [0, 1.15 * k, -0.1 * k]; },
        down: (x, y, z) => { if (z < 3 || y < 0.6) return null; const X = Math.abs(x), k = step(0.7, 1.4, y), i = k * Math.max(g2(X - 1.4, y - 2, 3.2), g2(X - 1.4, y - f.by + 0.3, 3.2)), o = k * Math.max(g2(X - 4.6, y - 2.6, 3), g2(X - 4.6, y - f.by - 0.3, 3)); return [-Math.sign(x) * 0.4 * i, -0.75 * i + 0.5 * o, 0.25 * i]; },
        grin: (x, y, z) => { if (z < 3 || y > 1 || y < -10) return null; const X = Math.abs(x), k = g2(X - 2.6, y + 6.1, 2.6), h = g2(X - 4.2, y + 2.6, 5); return [Math.sign(x) * 0.7 * k, 1.05 * k + 0.45 * h, -0.25 * k + 0.35 * h]; },
        frown: (x, y, z) => { if (z < 3 || y > -3 || y < -10) return null; const k = g2(Math.abs(x) - 2.5, y + 6.2, 2.4), c = g2(x, y + 7, 2.2); return [Math.sign(x) * 0.25 * k, -0.95 * k + 0.3 * c, 0.1 * c]; },
      };
      return sculpt(sdf, res > 0.4 ? [-12, -17, -14] : [-9.4, -17, -11.4], [9.4, 12.2, 12.4], res, (x, y, z, c, gx, gy) => {
        paint(x, closeMouth(x, y, z), z, c, gy); if (inMouth(x, y, z)) { const g = step(0.45, 0.75, gape(x)); c.lerp(LIP, 0.55 * (1 - g) * (f.lip < 2 ? 0.25 : 1)); c.lerp(CAVE, (1 - step(8.0, 8.9, z)) * g); }
      }, { flip: true, safe: 2.2, fine: [[-5.2, 5.2], [-10.6, f.by + 2.1], [4.6, 13]], coarse: res > 0.4 ? 2.6 : 2, raw: (g, raw) => {
        const set = (a, i, x, y, z) => { a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z; }, n = raw.length, M = MORPHS.map(() => new Float32Array(n * 3)), put = (m, i, d) => { M[m][i * 3] = d[0] * 0.01; M[m][i * 3 + 1] = d[1] * 0.01; M[m][i * 3 + 2] = -d[2] * 0.01; };
        raw.forEach(([x, y, z], i) => {
          const cave = inMouth(x, y, z), yc = closeMouth(x, y, z), zc = cave ? Math.min(z, 8.0) : z;
          set(g.position, i, x * 0.01, yc * 0.01, -zc * 0.01); put(0, i, [0, y - yc, z - zc]);
          const corner = z > 4 && Math.abs(yc - LIPY) < 0.7 && Math.abs(x) > 1.7 && Math.abs(x) < 3.4;
          if ((!cave && yc !== y) || corner) { const e = corner ? 0.45 : 0.08, a = closed(x + e, yc, z) - closed(x - e, yc, z), b = closed(x, yc + e, z) - closed(x, yc - e, z), c = closed(x, yc, z + e) - closed(x, yc, z - e), l = Math.hypot(a, b, c) || 1; set(g.normal, i, a / l, b / l, -c / l); }
          MORPHS.forEach((k, q) => { if (!q) return; const d = move[k](x, yc, z); if (d) put(q, i, d); });
        });
        g.morphs = M;
      } });
    }

    /* 柄を握った右手。柄は y 軸、手首は +z 側 */
    const fing = [[2.95, 0.93], [0.98, 0.98], [-0.98, 0.93], [-2.8, 0.8]];
    function handSDF(x, y, z) {
      let d = rbox(x, y, z, 2.35, 0.1, 1.7, 1.25, 3.75, 3.1, 1.15);
      d = smin(d, egg(x, y, z, 0.9, -1.4, 3.3, 1.9, 2.8, 2.0), 1.2);
      d = smin(d, bone(x, y, z, 1.7, -0.1, 4.2, 0.9, -0.5, 10, 2.5, 2.55), 1.8);
      let f = 99;
      for (const [fy, r] of fing) {
        const y1 = fy * 0.96; let q = bone(x, y, z, 2.75, fy, -1.0, 1.0, y1, -3.05, r * 1.08, r * 1.02);
        q = smin(q, bone(x, y, z, 1.0, y1, -3.05, -1.9, y1, -2.2, r * 1.02, r * 0.95), 0.35); q = smin(q, bone(x, y, z, -1.9, y1, -2.2, -2.55, y1, 0.25, r * 0.95, r * 0.82), 0.35);
        q = smin(q, ball(x, y, z, 2.95, fy, -1.15, r * 1.12), 0.5); f = smin(f, q, 0.16);
      }
      d = smin(d, f, 0.7);
      let t = bone(x, y, z, 1.6, 2.5, 3.6, -0.7, 3.9, 2.7, 1.45, 1.08); t = smin(t, bone(x, y, z, -0.7, 3.9, 2.7, -2.75, 3.75, 0.7, 1.08, 0.86), 0.4);
      return smin(d, t, 0.8);
    }
    const handColor = (x, y, z, c, gx, gy, gz) => {
      c.copy(SKIN); for (const [fy] of fing) { mixTo(c, RUDDY, 0.42 * Math.exp(-((x - 3.2) ** 2 + (y - fy) ** 2 + (z + 1.4) ** 2) / 0.9)); mixTo(c, RUDDY, 0.3 * Math.exp(-((x - 1) ** 2 + (y - fy) ** 2 + (z + 3.6) ** 2) / 0.8)); }
      let g = 9; for (let i = 0; i < 3; i++) g = Math.min(g, Math.abs(y - (fing[i][0] + fing[i + 1][0]) / 2)); if (z < 0.4) mixTo(c, SHADE, 0.55 * soft(g - 0.1, 0.4));
      mixTo(c, NAIL, 0.9 * soft(Math.hypot((x + 2.5) * 0.9, (z - 0.75) * 0.75) - 0.6, 0.15) * (gy > 0.35 && y > 3 ? 1 : 0)); c.multiplyScalar(1 + wob(x, y, z) * 0.03);
    };
    /* 銃床を右から握る手。座標は銃と同じ向き（+y が銃口、+z が下、-x が右）。手のひらを右の面に当て、親指は上を越え、人差し指は引き金へ、残りの3本は下を回って左へ */
    const STOCK = [
      [[-3.35, 7.6, -1.9], [-3.25, 11.4, 0.2], [-2.3, 13.8, 1.9], [-0.7, 14.8, 2.9], 0.95],
      [[-3.65, 6.5, -0.4], [-3.1, 8.2, 2.9], [-0.6, 8.8, 3.75], [1.9, 9.1, 3.1], 0.98],
      [[-3.6, 5.1, 0.9], [-3.0, 6.3, 3.4], [-0.6, 6.9, 3.95], [1.8, 7.2, 3.35], 0.93],
      [[-3.3, 3.7, 1.9], [-2.6, 4.7, 3.7], [-0.5, 5.2, 4.1], [1.5, 5.4, 3.6], 0.82]], ROOT = [-4.1, -1.2, -2.1];
    function stockSDF(x, y, z) {
      let d = bone(x, y, z, ...ROOT, -4.75, -5.3, -1.1, 2.2, 2.1), f = 99;
      for (const [a, b, c, e, r] of STOCK) {
        d = smin(d, bone(x, y, z, ...ROOT, ...a, 1.75, r * 1.22), 1.1);
        let q = bone(x, y, z, ...a, ...b, r * 1.12, r * 1.03); q = smin(q, bone(x, y, z, ...b, ...c, r * 1.03, r * 0.95), 0.35); q = smin(q, bone(x, y, z, ...c, ...e, r * 0.95, r * 0.8), 0.35); f = smin(f, q, 0.16);
      }
      d = smin(d, bone(x, y, z, -3.7, 0.6, -0.6, -3.1, 3.4, 1.9, 1.6, 1.2), 1.2); d = smin(d, f, 0.6);
      let t = bone(x, y, z, -3.9, 0.2, -2.8, -2.7, 3.4, -3.6, 1.75, 1.3); t = smin(t, bone(x, y, z, -2.7, 3.4, -3.6, -0.7, 6.0, -4.15, 1.3, 1.08), 0.5); t = smin(t, bone(x, y, z, -0.7, 6.0, -4.15, 1.9, 7.6, -3.75, 1.08, 0.82), 0.4);
      return smin(d, t, 0.8);
    }
    const stockColor = (x, y, z, c) => {
      c.copy(SKIN); let g = 9, last = 9; for (const [a, b, e, h] of STOCK) { for (const [p, k] of [[a, 0.4], [b, 0.3], [e, 0.2]]) mixTo(c, RUDDY, k * Math.exp(-((x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2) / 1.6)); const v = Math.min(bone(x, y, z, ...a, ...b, 0, 0), bone(x, y, z, ...b, ...e, 0, 0), bone(x, y, z, ...e, ...h, 0, 0)); if (v < last) { g = last - v; last = v; } else g = Math.min(g, v - last); }
      if (z > 0.6 || y > 8) mixTo(c, SHADE, 0.5 * soft(g - 0.12, 0.4)); mixTo(c, NAIL, 0.85 * soft(Math.hypot(x - 1.75, (y - 7.5) * 0.9) - 0.55, 0.2) * (z < -4.1 ? 1 : 0)); c.multiplyScalar(1 + wob(x, y, z) * 0.03);
    };
    // 足首の関節は (0, 4.5, 0)。すねがどちらへ傾いても、関節の丸みで切れ目が出ない
    const footSDF = (x, y, z) => { let d = bone(x, y, z, 0, 0.5, -2.6, 0.2, -0.5, 6, 3.3, 3.3); d = smin(d, bone(x, y, z, 0.2, -0.6, 6, 0.4, -1.3, 12, 3.3, 2.5), 2); d = smin(d, bone(x, y, z, 0, 4.6, 0, 0.1, 0.6, 1.6, 3.7, 3.4), 3.2); d = smax(d, -(y + 3), 0.8); return smax(d, -rbox(x, y, z, 1.0, 0, 14.3, 0.12, 4, 2.4, 0.1), 0.3); };

    /* 前髪のある短い髪。つむじから毛先へ流れる束（先の細い棒）を、頭の丸みに沿って並べる。a は頭の真上から見た角度（0 が前、+ が左）、end は毛先の高さ */
    const HAIRC = [0, 3.3, -0.9], hairAt = (a, y, up = 0) => { const k = y > HAIRC[1] ? Math.sqrt(Math.max(0, 1 - ((y - HAIRC[1]) / 9) ** 2)) : 1 - 0.2 * ((HAIRC[1] - y) / 9) ** 1.4; return [Math.sin(a) * (7.9 * k + up), y + up * 0.4 * (y > 8 ? 1 : 0), HAIRC[2] + Math.cos(a) * (9.9 * k + up)]; };
    const LOCKS = (() => {
      const l = []; let q = 7; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
      const end = a => { const A = Math.abs(a); return A < 0.75 ? 2.9 - 0.9 * Math.sin(a * 2.2 + 0.5) : A < 1.18 ? 1.6 - 3.4 * (A - 0.75) / 0.43 : A < 1.95 ? 0.5 : A < 2.3 ? -2.6 : -5.2; };
      for (const [n, lift, more] of [[19, 0.15, 0], [23, 0.55, 1.1]]) for (let i = 0; i < n; i++) {
        const a1 = (i + 0.5 + (rnd() - 0.5) * 0.7) / n * 6.2832 - 3.1416, face = step(1.5, 0.7, Math.abs(a1)), a0 = a1 - 0.5 * face - 0.16, y1 = end(a1) + more + (rnd() - 0.5) * 1.5, pts = [[a0, 11.9], [a0 + (a1 - a0) * 0.35, 9.6], [a0 + (a1 - a0) * 0.7, (9 + y1) / 2], [a1 + 0.05, y1]].map(([a, y], j) => hairAt(a, y, lift + (j === 3 ? 0.1 : j === 2 ? 0.3 : 0)));
        for (let j = 0; j < 3; j++) l.push([...pts[j], ...pts[j + 1], [1.55, 1.6, 1.25][j], [1.6, 1.25, 0.16][j], rnd()]);
      } return l;
    })();
    const hairSDF = (x, y, z) => {
      const a = Math.atan2(x, z - HAIRC[2]); let d = egg(x, y, z, 0, 3.4, -0.9, 8.0, 9.2, 9.6); d = smin(d, egg(x, y, z, 0, -1.2, -4.8, 6.9, 6.2, 5.2), 2.2); d = smax(d, (Math.abs(a) < 1.2 ? 5.2 : Math.abs(a) < 1.95 ? 1.6 : -4.4) - y, 0.5);
      if (d > 4) return d - 1.5; for (const k of LOCKS) { const e = bone(x, y, z, k[0], k[1], k[2], k[3], k[4], k[5], k[6], k[7]); if (e < d + 0.5) d = smin(d, e, 0.45); } return d - 0.05 * Math.sin(a * 46 + y * 0.5 + 2 * Math.sin(y * 0.6));
    };
    const hairColor = (x, y, z, c) => { let d = 9, t = 0; for (const k of LOCKS) { const e = bone(x, y, z, k[0], k[1], k[2], k[3], k[4], k[5], k[6], k[7]); if (e < d) { d = e; t = k[8]; } } const a = Math.atan2(x, z - HAIRC[2]); c.set(0x17120f).multiplyScalar(0.75 + 0.5 * t + 0.28 * Math.sin(a * 46 + y * 0.5 + 2 * Math.sin(y * 0.6))); };

    /* ---------- 全部の形。名前 → 計算 ---------- */
    const handOf = (h, mirror) => () => sculpt(handSDF, h > 1 ? [-6.7, -7.7, -7.1] : [-4.6, -5.6, -5], [5, 6.2, 9], h, handColor, { mirror }), MAKE = {
      headsamurai: () => makeHead('samurai'), headkuge: () => makeHead('kuge'), headashigaru: () => makeHead('ashigaru'), headnoumin: () => makeHead('noumin'), headkenshi: () => makeHead('kenshi'),
      kami: () => sculpt(hairSDF, [-11, -9, -13.4], [11, 14.6, 12.4], 0.34, hairColor, { flip: true, safe: 1.6 }),      // 居合の剣士の髪
      headcrowd: () => makeHead('ashigaru', 0.75),      // 大勢の足軽の顔。粗い
      handR: handOf(0.42, false), handL: handOf(0.42, true), handRnear: handOf(0.23, false), handLnear: handOf(0.23, true), handRcrowd: handOf(1.05, false), handLcrowd: handOf(1.05, true),      // near: 一人称で見える手
      handG: () => sculpt(stockSDF, [-8.4, -9.4, -6.8], [4, 16.6, 5.8], 0.42, stockColor), handGnear: () => sculpt(stockSDF, [-8.4, -9.4, -6.8], [4, 16.6, 5.8], 0.25, stockColor),      // 銃床を握る右手
      foot: () => sculpt(footSDF, [-5.4, -4.4, -7.6], [5.4, 10, 16.4], 0.45, (x, y, z, c) => c.set(0xd9d0bd), { flip: true }),
      footcrowd: () => sculpt(footSDF, [-6.5, -5.5, -8.8], [6.5, 11, 16.4], 1.1, (x, y, z, c) => c.set(0xb98a68), { flip: true }),      // 大勢の足軽の足。粗い
      kutsu: () => sculpt((x, y, z) => { let d = bone(x, y, z, 0, 0.2, -2.6, 0, 0, 10.5, 4.3, 4.2); d = smin(d, ball(x, y, z, 0, 1.6, 13, 2.6), 2.6); d = smin(d, bone(x, y, z, 0, 2, -0.6, 0, 6.6, 0, 4.5, 5.0), 2); d = smax(d, -(y + 3.2), 0.7); return smax(d, y - 6.2, 0.5); }, [-6, -4.6, -8.6], [6, 7.6, 17.4], 0.5, (x, y, z, k) => k.set(y > 4.3 && y < 5.6 ? 0xb98d3c : 0x14100f), { flip: true }),      // 公家の沓
      tenugui: () => sculpt((x, y, z) => { let e = egg(x, y, z, 0, 1.5, -1.2, 8.8, 12.7, 10.4); e = smin(e, bone(x, y, z, 0, -4, -4.6, 0, -11, -5.4, 5.6, 6.2), 3); const a = Math.atan2(x, z); e -= 0.24 * Math.sin(a * 5 + y * 0.5 + Math.sin(y * 0.7)) * step(9, 1, y) + 0.16 * Math.sin(y * 1.1 + z * 0.5 + Math.cos(a * 2));
        let d = Math.max(e - 0.25, -(e + 0.55)); d = smax(d, -egg(x, y, z, 0, -1.7, 9.5, 6.5, 7.7, 9.5), 0.4); return smax(d, -(y + 10.2 + z * 0.12), 0.4); }, [-10.4, -13, -13], [10.4, 14, 11.5], 0.42, (x, y, z, c) => c.set(0xffffff), { flip: true, safe: 1.6, raw: (g, raw) => { const U = []; for (const [x, y, z] of raw) U.push(x * 0.04, (y + z * 0.45) * 0.07 + 0.015 * Math.sin(x * 0.5)); g.uv = Float32Array.from(U); } }),      // 農民の手ぬぐい
    };

    const LATER = ['headkenshi', 'kami'];      // 居合の勝負だけで使う形。別のファイル（shapes.iai.js）に分けて、起動のあとで裏から読む

    /* ---------- 小さく詰める・広げる。位置と表情と向きは16ビット、色は8ビットの整数にし、前の点との差を取って、上の桁と下の桁に分ける（よく縮む） ---------- */
    const span = a => { let m = 1e-9; for (const v of a) m = Math.max(m, Math.abs(v)); return m; }, FINE = { position: 32767, normal: 4095, morphs: 8191 };
    function planes(a, k, wide = 3) {      // k 倍して整数にした値の、wide 個前との差。差は正負を交互に並べて、0に近いほど小さい数にする
      const n = a.length, o = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { const d = (Math.round(a[i] * k) - (i < wide ? 0 : Math.round(a[i - wide] * k))) << 16 >> 16, z = (d << 1 ^ d >> 31) & 0xffff; o[i] = z & 255; o[n + i] = z >> 8; } return o;
    }
    function unplanes(o, n, k, wide = 3, a = new Float32Array(n)) { for (let w = 0; w < wide; w++) for (let i = w, q = 0; i < n; i += wide) { const z = o[i] | o[n + i] << 8; q = (q + (z >>> 1 ^ -(z & 1))) << 16 >> 16; a[i] = q * k; } return a; }
    function pack(all) {
      const head = [], parts = []; for (const name in all) {
        const s = all[name], e = { name, n: s.position.length / 3, i: s.index.length, p: span(s.position) / FINE.position, c: span(s.color), m: s.morphs.map(a => span(a) / FINE.morphs), u: s.uv && span(s.uv) / FINE.position }; head.push(e); if (e.n > 32767) throw new Error(name + ' の点が多すぎる');
        parts.push(planes(s.position, 1 / e.p), planes(s.normal, FINE.normal), Uint8Array.from(s.color, v => Math.round(Math.sqrt(Math.max(0, v) / e.c) * 255)), planes(s.index, 1, 1), ...(s.uv ? [planes(s.uv, 1 / e.u, 2)] : []), ...s.morphs.map((a, i) => planes(a, 1 / e.m[i])));
      }
      const h = new TextEncoder().encode(JSON.stringify({ sign, head })), out = new Uint8Array(4 + h.length + parts.reduce((s, p) => s + p.length, 0)); new DataView(out.buffer).setUint32(0, h.length); out.set(h, 4); let at = 4 + h.length; for (const p of parts) { out.set(p, at); at += p.length; } return out;
    }
    function unpack(b) {
      const l = new DataView(b.buffer, b.byteOffset).getUint32(0), { sign: s, head } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + l))), all = {}; let at = 4 + l; const take = n => b.subarray(at, at += n);
      for (const e of head) { const n = e.n * 3, position = unplanes(take(n * 2), n, e.p), normal = unplanes(take(n * 2), n, 1 / FINE.normal), tone = Float32Array.from({ length: 256 }, (_, v) => v * v / 65025 * e.c), c8 = take(n), color = new Float32Array(n); for (let i = 0; i < n; i++) color[i] = tone[c8[i]]; const index = unplanes(take(e.i * 2), e.i, 1, 1, new Uint32Array(e.i)), uv = e.u ? unplanes(take(e.n * 4), e.n * 2, e.u, 2) : undefined; all[e.name] = { position, normal, color, index, uv, morphs: e.m.map(k => unplanes(take(n * 2), n, k)) }; }
      return { sign: s, all };
    }

    // このファイルの計算の部分から作る印。書き出したときと違えば、同梱の形は古い
    const sign = (() => { let h = 0x811c9dc5; for (const c of build.toString().replace(/\r/g, '')) h = Math.imul(h ^ c.codePointAt(0), 16777619); return (h >>> 0).toString(16); })(), done = {};
    async function load(text) {      // 同梱の形を広げる。古い、壊れている、ブラウザが対応していない、のどれでも、計算し直して動く
      if (!text) return false; try {
        const s = atob(text), z = new Uint8Array(s.length); for (let i = 0; i < z.length; i++) z[i] = s.charCodeAt(i);
        const r = unpack(new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())); if (r.sign !== sign) throw new Error('shapes.js has changed. Run: node bake.cjs'); Object.assign(done, r.all); return true;
      } catch (e) { console.warn('Could not use the prepared shapes. Making them again (slow)', e); return false; }
    }
    return { MORPHS, FACES, NAMES: Object.keys(MAKE), LATER, make: k => MAKE[k](), get: k => done[k] ??= MAKE[k](), has: k => k in done, pack, unpack, load, sign, math: { smin, step } };
  })();
  if (typeof module !== 'undefined' && module.exports) module.exports = Shapes; else root.Shapes = Shapes;
})(typeof window !== 'undefined' ? window : globalThis);
