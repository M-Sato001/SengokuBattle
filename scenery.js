/* 景色。空・日差し・遠くの山と、5つのステージの地面・草木・建物を描く。物の置き場所は stages.js にある
   使い方: const land = Scenery({ THREE, S, T, renderer, scene });  land.show('forest'); land.setTime('noon') */
(function (root) {
  'use strict';
  root.Scenery = function ({ THREE, S, T, renderer, scene }) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), smooth = THREE.MathUtils.smoothstep, FIELD = T.ARENA, TAU = Math.PI * 2;
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }), wind = { value: 0 };

    /* ---------- 空と日差し ---------- */
    const HAZE = new THREE.Color(0xe8a06a), GREY = new THREE.Color(0x59636f), SUN = V(-0.72, 0.3, -0.62).normalize(), fog = scene.fog = new THREE.Fog(HAZE.clone(), 28, 130);
    const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; scene.add(hemi, sun, sun.target);
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 100 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    // 影は、自分のまわり24mだけに落とす。影の点の並びがずれるとちらつくので、点の幅の整数倍で動かす
    const sunR = V(0, 0, 0), sunU = V(0, 0, 0);
    function aimSun(x, z) { const t = 48 / 2048, p = V(x, 0, z), snap = v => Math.round(p.dot(v) / t) * t, r = snap(sunR), u = snap(sunU), d = p.dot(SUN); sun.target.position.set(0, 0, 0).addScaledVector(sunR, r).addScaledVector(sunU, u).addScaledVector(SUN, d); sun.position.copy(sun.target.position).addScaledVector(SUN, 45); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); }
    const U = { s: { value: SUN }, low: { value: V(0, 0, 0) }, mid: { value: V(0, 0, 0) }, high: { value: V(0, 0, 0) }, glow: { value: V(0, 0, 0) }, halo: { value: new THREE.Vector2() }, cloud: { value: V(0, 0, 0) }, disk: { value: 1 } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U,
      vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 s,low,mid,high,glow,cloud; uniform vec2 halo; uniform float disk; void main(){ vec3 n=normalize(d); float h=max(n.y,0.);
        vec3 c=mix(low,mid,smoothstep(0.,.28,h)); c=mix(c,high,smoothstep(.2,.9,h));
        float a=max(dot(n,s),0.); c+=glow*pow(a,halo.x)*halo.y+vec3(1.,.9,.65)*smoothstep(.9975,.9985,a)*disk;
        float b=sin(n.x*7.+n.y*34.)*sin(n.z*5.-n.y*21.); c+=cloud*smoothstep(.25,.9,b)*smoothstep(.04,.2,h)*(1.-smoothstep(.35,.6,h));
        gl_FragColor=vec4(c,1.); }` }));
    scene.add(sky);
    const ridges = [];      // 山の影絵。[材質, いまの色, 雨の色]
    for (const [r, h, wet, seed] of [[150, 26, 0x474f5a, 1], [115, 14, 0x39414b, 5]]) {
      const pos = [], n = 160, y = a => h * (0.45 + 0.3 * Math.sin(a * 5 + seed) + 0.2 * Math.sin(a * 11 + seed * 2) + 0.07 * Math.sin(a * 31));
      for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, P = (t, yy) => [Math.cos(t) * r, yy, Math.sin(t) * r]; pos.push(...P(a, -5), ...P(b, -5), ...P(b, y(b)), ...P(a, -5), ...P(b, y(b)), ...P(a, y(a))); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }); scene.add(new THREE.Mesh(g, m)); ridges.push([m, new THREE.Color(), new THREE.Color(wet)]);
    }
    // 空と地面の色を、鎧や刀や肌への映り込みに使う。時間帯か地面が変わるたびに作り直す
    const pm = new THREE.PMREMGenerator(renderer), shell = new THREE.Scene(), floor = new THREE.Mesh(new THREE.CircleGeometry(280, 32), new THREE.MeshBasicMaterial()); floor.rotation.x = -Math.PI / 2; floor.position.y = -4; shell.add(sky.clone(), floor); let glass = null;
    const DAY = [3, 1, 0.75]; let time = null, here = null, glassKey = '', wet = 0, lit = 0;
    function tint() {
      const t = T.timeOf(time), k = `${time}/${here.key}`; if (k === glassKey) return; glassKey = k;
      HAZE.set(t.haze); if (here.haze) HAZE.lerp(new THREE.Color(here.haze[0]), here.haze[1]); fog.color.copy(HAZE); floor.material.color.set(here.earth).multiplyScalar(0.55 + 0.12 * t.lampK); const old = glass; glass = pm.fromScene(shell, 0.02, 0.1, 500); scene.environment = glass.texture; old?.dispose(); dry(0);
    }
    function setTime(key) {
      time = key; const t = T.timeOf(key); SUN.set(...t.sun).normalize(); sunR.set(0, 1, 0).cross(SUN).normalize(); sunU.copy(SUN).cross(sunR); aimSun(0, 0);
      U.low.value.set(...t.low); U.mid.value.set(...t.mid); U.high.value.set(...t.high); U.glow.value.set(...t.glow); U.halo.value.set(...t.halo); U.cloud.value.set(...t.cloud); U.disk.value = t.disk;
      sun.color.set(t.lamp); hemi.color.set(t.sky); hemi.groundColor.set(t.earth); DAY[0] = t.lampK; DAY[1] = t.fill; DAY[2] = t.env; ridges.forEach((r, i) => r[1].set(t.ridge[i])); if (here) tint();
    }
    function dry(k) {      // 雨の強さ k に合わせて、日差しと遠くの色を沈ませる
      wet = k; const [a, b] = here?.fog || [28, 130]; for (const [m, day, rainy] of ridges) m.color.copy(day).lerp(rainy, k); fog.color.copy(HAZE).lerp(GREY, k); fog.near = a * (1 - 0.5 * k); fog.far = b * (1 - 0.35 * k);
      sun.intensity = DAY[0] * (1 - 0.74 * k); hemi.intensity = DAY[1] * (1 - 0.1 * k) + lit; scene.environmentIntensity = DAY[2] * (1 - 0.3 * k);
    }
    function glare(k) { if (k === lit) return; lit = k; hemi.intensity = DAY[1] * (1 - 0.1 * wet) + k; }      // 雷の光。k だけ、まわり全体を明るくする

    /* ---------- 絵の材料 ---------- */
    function paint(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
    const grey = (v, d = 0) => `rgb(${v + d | 0},${v | 0},${v - d | 0})`;
    const TEX = {      // どれも必要になったときに一度だけ描く。横 1.0 が何 m かは、使う側の size で決まる
      stone: () => paint(512, 512, (g, W, H) => { g.fillStyle = '#4b463f'; g.fillRect(0, 0, W, H); const n = 8, h = H / n; for (let j = 0; j < n; j++) { let x = 0; const w0 = []; while (x < W) { const w = Math.min(W - x, rnd(48, 96)); w0.push([x, W - x - w < 40 ? W - x : w]); x += w0[w0.length - 1][1]; }
        for (const [a, w] of w0) { const v = rnd(128, 186), q = [[a + rnd(1, 7), j * h + rnd(1, 8)], [a + w - rnd(1, 7), j * h + rnd(1, 8)], [a + w - rnd(1, 9), (j + 1) * h - rnd(1, 8)], [a + rnd(1, 9), (j + 1) * h - rnd(1, 8)]], l = g.createLinearGradient(0, j * h, 0, (j + 1) * h); l.addColorStop(0, grey(v + 22, 6)); l.addColorStop(0.5, grey(v, 6)); l.addColorStop(1, grey(v - 46, 5)); g.fillStyle = l; g.beginPath(); q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fill(); } } }),
      tile: () => paint(128, 128, (g, W, H) => { for (let i = 0; i < 4; i++) { const l = g.createLinearGradient(i * 32, 0, i * 32 + 32, 0); l.addColorStop(0, '#3b4048'); l.addColorStop(0.35, '#6d757f'); l.addColorStop(0.55, '#8b949e'); l.addColorStop(0.8, '#4a5058'); l.addColorStop(1, '#31353c'); g.fillStyle = l; g.fillRect(i * 32, 0, 32, H); } for (let j = 0; j < 4; j++) { g.fillStyle = '#23262b88'; g.fillRect(0, j * 32, W, 4); g.fillStyle = '#ffffff1c'; g.fillRect(0, j * 32 + 4, W, 3); } }),
      thatch: () => paint(256, 256, (g, W, H) => { g.fillStyle = '#8d7445'; g.fillRect(0, 0, W, H); for (let i = 0; i < 2600; i++) { const v = rnd(0, 1); g.strokeStyle = `rgba(${90 + v * 120 | 0},${72 + v * 98 | 0},${38 + v * 60 | 0},.55)`; g.beginPath(); const x = rnd(0, W), y = rnd(-30, H); g.moveTo(x, y); g.lineTo(x + rnd(-4, 4), y + rnd(14, 46)); g.stroke(); } for (let j = 0; j < 4; j++) { g.fillStyle = '#3a2c1633'; g.fillRect(0, j * 64 + rnd(-3, 3), W, 7); } }),
      wood: () => paint(256, 256, (g, W, H) => { for (let i = 0; i < 8; i++) { const v = rnd(120, 168); g.fillStyle = `rgb(${v},${v * 0.76 | 0},${v * 0.54 | 0})`; g.fillRect(i * 32, 0, 32, H); for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(50,30,14,${rnd(0.05, 0.22)})`; g.fillRect(i * 32 + rnd(1, 30), 0, rnd(0.6, 2), H); } g.fillStyle = '#1c120acc'; g.fillRect(i * 32, 0, 2, H); } }),
      paving: () => paint(256, 256, (g, W, H) => { g.fillStyle = '#7f776a'; g.fillRect(0, 0, W, H); for (let j = 0; j < 4; j++) for (let i = -1; i < 3; i++) { const v = rnd(150, 184); g.fillStyle = grey(v, 6); g.fillRect(i * 128 + (j % 2) * 64 + 3, j * 64 + 3, 122, 58); } }),
      ripple: () => { const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), im = g.createImageData(N, N), H = (x, y) => { const a = x / N * TAU, b = y / N * TAU; return Math.sin(a * 3 + Math.sin(b * 2) * 1.3) * 0.5 + Math.sin(b * 5 + Math.sin(a * 4) * 0.9) * 0.35 + Math.sin(a * 7 - b * 6) * 0.22 + Math.sin(a * 2 + b * 9) * 0.2; }, h = new Float64Array(N * N), at = (x, y) => h[(y + N) % N * N + (x + N) % N]; for (let i = 0; i < N * N; i++) h[i] = H(i % N, i / N | 0);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = at(x + 1, y) - at(x - 1, y), dy = at(x, y + 1) - at(x, y - 1), i = (y * N + x) * 4; im.data[i] = 128 - dx * 160; im.data[i + 1] = 128 - dy * 160; im.data[i + 2] = 255; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; },
    }, texOf = {}, tex = k => texOf[k] ??= TEX[k]();
    const SIZE = { stone: 3.6, tile: 1.3, thatch: 2.4, wood: 1.7, paving: 2.6 }, stuff = {};
    const material = k => stuff[k] ??= k === 'plain' ? mat(0xffffff, { vertexColors: true }) : k === 'rough' ? mat(0xffffff, { vertexColors: true, flatShading: true, roughness: 0.95 }) : mat(0xffffff, { vertexColors: true, map: tex(k), roughness: k === 'tile' ? 0.55 : 0.92, side: k === 'thatch' ? THREE.DoubleSide : THREE.FrontSide });

    /* ---------- 動かない物は、材料ごとに1つの形へまとめて描く ---------- */
    class Heap {
      constructor(group, land) { this.group = group; this.land = land; this.bags = {}; this.at = new THREE.Matrix4(); }
      in(x, z, turn = 0, y = 0, tip = 0) { this.at.makeRotationY(turn); if (tip) this.at.multiply(new THREE.Matrix4().makeRotationZ(tip)); this.at.setPosition(x, y + (this.land ? this.land(x, z) : 0), z); return this; }      // これから置く物の、基準の位置と向き
      add(kind, color, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
        const b = this.bags[kind] ??= { p: [], n: [], c: [], u: [] }, g = geo.index ? geo.toNonIndexed() : geo, m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z).premultiply(this.at), nm = new THREE.Matrix3().getNormalMatrix(m), v = V(0, 0, 0), C = new THREE.Color(color), P = g.attributes.position, N = g.attributes.normal, T2 = g.attributes.uv;
        for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); b.p.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z); b.c.push(C.r, C.g, C.b); b.u.push(T2 ? T2.getX(i) : 0, T2 ? T2.getY(i) : 0); } return this;
      }
      box(kind, color, w, h, d, x, y, z, rx, ry, rz) {      // y は底の高さ。模様は、実際の大きさに合わせて貼る
        const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, k = SIZE[kind] || 1; [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([a, b], f) => { for (let i = f * 4; i < f * 4 + 4; i++) u.setXY(i, u.getX(i) * a / k, u.getY(i) * b / k); }); return this.add(kind, color, g, x, y + h / 2, z, rx, ry, rz);
      }
      rod(kind, color, r0, r1, l, x, y, z, rx, ry, rz, n = 7) { return this.add(kind, color, new THREE.CylinderGeometry(r1, r0, l, n), x, y, z, rx, ry, rz); }
      loft(kind, color, rings, cap) {      // 輪を下から順につないだ面。屋根や石垣に使う
        const k = SIZE[kind] || 1, p = [], u = [], n = rings[0].length; let v = 0; for (let j = 0; j < rings.length - 1; j++) { const A = rings[j], B = rings[j + 1], dv = Math.hypot(A[0][0] - B[0][0], A[0][1] - B[0][1], A[0][2] - B[0][2]) / 1.41 + 0.01; let s = 0; for (let i = 0; i < n; i++) { const q = (i + 1) % n, l = Math.hypot(A[i][0] - A[q][0], A[i][2] - A[q][2]); p.push(...A[i], ...A[q], ...B[q], ...A[i], ...B[q], ...B[i]); u.push(s / k, v / k, (s + l) / k, v / k, (s + l) / k, (v + dv) / k, s / k, v / k, (s + l) / k, (v + dv) / k, s / k, (v + dv) / k); s += l; } v += dv; }
        if (cap) { const Q = rings[rings.length - 1]; for (let i = 1; i < n - 1; i++) { p.push(...Q[0], ...Q[i], ...Q[i + 1]); u.push(...[Q[0], Q[i], Q[i + 1]].flatMap(q => [q[0] / k, q[2] / k])); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); return this.add(kind, color, g);
      }
      *done() { for (const k in this.bags) { yield; material(k); yield; const b = this.bags[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); const m = new THREE.Mesh(g, material(k)); m.castShadow = m.receiveShadow = true; this.group.add(m); } }
    }
    // 四角い輪。lift は軒の四隅の反り
    const ring = (hx, hz, y, lift = 0, n = 4) => { const l = []; for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) for (let i = 0; i < n; i++) { const t = i / n, c = Math.abs(2 * t - 1); l.push([(ax + (bx - ax) * t) * hx, y + lift * c ** 4, (az + (bz - az) * t) * hz]); } return l; };
    // 屋根。hx・hz は壁の半分の長さ、y は軒の高さ、h は棟までの高さ。長い辺に沿って棟を通す
    function roof(H, kind, color, hx, hz, y, h, over, lift = 0.2, thick = 0.14) {
      const X = hx + over, Z = hz + over, long = hx >= hz, a = Math.max(0.05, long ? hx - hz * 0.55 : 0.05), b = Math.max(0.05, long ? 0.05 : hz - hx * 0.55), mix = (p, q, t) => p + (q - p) * t;
      H.loft(kind, color, [ring(X, Z, y - thick, lift), ring(X, Z, y, lift), ring(mix(X, a, 0.42), mix(Z, b, 0.42), y + h * 0.32, lift * 0.35), ring(mix(X, a, 0.75), mix(Z, b, 0.75), y + h * 0.66), ring(a, b, y + h)]);
      H.loft('plain', 0x4a3a2b, [ring(hx * 0.96, hz * 0.96, y - thick + 0.02), ring(X, Z, y - thick, lift)]);
      return [a, b];
    }

    /* ---------- 地面と草木 ---------- */
    // function* は、途中の yield で一息つける関数。景色を裏で少しずつ作るために使う
    const hills = (x, z) => { const r = Math.hypot(x, z); return smooth(r, FIELD + 8, FIELD + 46) * (2.2 + 1.6 * Math.sin(x * 0.09) * Math.cos(z * 0.07) + r * 0.02); };
    function* normals(g) {      // computeVertexNormals と同じ計算を、少しずつ進める
      const p = g.attributes.position.array, ix = g.index.array, n = new Float32Array(p.length); for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2], vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; } if (i % 30000 === 29997) yield; }
      for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    }
    // fine: 戦場の中（真ん中から 26m まで）の目を 0.5m ほどに細かくし、外は遠くほど粗くする。坂のあるステージで、足と地面がずれないように
    const fineAt = v => { const s = Math.abs(v) / 130 * 100, k = s - 50; return Math.sign(v) * (k < 0 ? s * 0.52 : 26 + 0.52 * k + 0.0312 * k * k); };
    function* ground(G, land, low, high, seg = 130, shade, fine) {
      const g = new THREE.PlaneGeometry(260, 260, seg, seg); g.rotateX(-Math.PI / 2); yield; const p = g.attributes.position; if (fine) for (let i = 0; i < p.count; i++) p.setXYZ(i, fineAt(p.getX(i)), 0, fineAt(p.getZ(i))); const col = [], a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = land(x, z); p.setY(i, y); c.lerpColors(a, b, S.clamp(0.5 + 0.35 * Math.sin(x * 0.7 + z * 0.3) * Math.cos(z * 0.5) + rnd(-0.2, 0.2), 0, 1)); shade?.(c, x, z, y); col.push(c.r, c.g, c.b); if (i % 2500 === 2499) yield; }
      yield; g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); yield* normals(g); const m = new THREE.Mesh(g, mat(0xffffff, { vertexColors: true, roughness: 1 })); m.receiveShadow = true; G.add(m);
    }
    const onRing = (r0, r1) => { const a = rnd(0, TAU), r = Math.sqrt(rnd(r0 * r0, r1 * r1)); return [Math.sin(a) * r, Math.cos(a) * r]; };
    const outside = (r0, r1) => { let p; do p = onRing(r0, r1); while (T.inCamp(...p)); return p; };      // 両軍の旗が並ぶ所は、空けておく
    const sway = (m, k, up) => { m.onBeforeCompile = s => { s.uniforms.wind = wind;
      s.vertexShader = 'uniform float wind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip=instanceMatrix[3].xyz; float k=${k}; transformed.x+=k*.22*sin(wind*1.7+ip.x*.35+ip.z*.2); transformed.z+=k*.12*cos(wind*1.3+ip.z*.4);`);
      if (up) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); }; m.customProgramCacheKey = () => k + up; return m; };      // up: 裏から見た草が黒くならないよう、常に上向きの面として照らす
    function* many(G, geo, m, l, cast) {      // 同じ形をまとめて置く。l は [x, y, z, 横の倍率, 縦の倍率, 向き, 色, 傾き]
      const im = new THREE.InstancedMesh(geo, m, l.length), o = new THREE.Object3D(), c = new THREE.Color(); for (let i = 0; i < l.length; i++) { const [x, y, z, w, h, turn, color, tip = 0] = l[i]; if (i % 2000 === 1999) yield; o.position.set(x, y, z); o.rotation.set(tip, turn, 0); o.scale.set(w, h, w); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.set(color)); } im.castShadow = !!cast; im.receiveShadow = true; im.frustumCulled = false; G.add(im); yield;
    }
    const blend = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), Math.random());
    function* grass(G, land, count, h, w, spot, low, high) {      // spot(i) は [x, z, 大きさの倍率]。なければ飛ばす
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w * 0.5, h * 0.6, 0, -w, 0, 0, w * 0.5, h * 0.6, 0, -w * 0.5, h * 0.6, 0, -w * 0.5, h * 0.6, 0, w * 0.5, h * 0.6, 0, 0, h, 0.12 * h], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(9).fill([0, 1, 0]).flat(), 3));
      const l = []; for (let i = 0; i < count; i++) { const [x, z, k = 1] = spot(i), s = rnd(0.6, 1.3) * k; if (s) l.push([x, land(x, z), z, s, s, rnd(0, TAU), blend(low, high)]); if (i % 1000 === 999) yield; }
      yield* many(G, g, sway(mat(0xffffff, { side: THREE.DoubleSide, roughness: 1 }), 'position.y*position.y', true), l);
    }
    const lump = (r, n = 1, j = 0.16) => { const g = new THREE.IcosahedronGeometry(r, n), p = g.attributes.position, seen = {}; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(), f = seen[k] ??= 1 + rnd(-j, j); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); } g.computeVertexNormals(); return g; };
    const fuse = l => { const p = [], n = []; for (const g0 of l) { const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals(); p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g; };
    const cone = (r, h, y, n = 8) => { const g = new THREE.ConeGeometry(r, h, n, 1).toNonIndexed(), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.12 * Math.sin(a * 3 + y); p.setXYZ(i, p.getX(i) * k, p.getY(i) - 0.18 * h * Math.abs(Math.sin(a * n / 2)), p.getZ(i) * k); } g.translate(0, y, 0); return g; };
    const leafMat = () => sway(mat(0xffffff, { flatShading: true, roughness: 0.95 }), 'position.y*.035', false), barkMat = () => mat(0xffffff, { roughness: 1 });
    // 木。l は { x, z, r（幹の太さ）, s（高さの倍率）, turn }
    const SHAPES = {
      cedar: { trunk: () => new THREE.CylinderGeometry(0.62, 1.12, 1, 9, 1).translate(0, 0.5, 0), tall: 9, leaf: () => fuse([cone(2.5, 3.6, 6.1), cone(2.15, 3.5, 7.9), cone(1.75, 3.3, 9.6), cone(1.3, 3, 11.2), cone(0.8, 2.6, 12.8)]), bark: [0x5a4030, 0x74543f], tone: [0x2f4a2c, 0x4c6a38] },
      maple: { trunk: () => new THREE.CylinderGeometry(0.6, 1.1, 1, 8, 1).translate(0, 0.5, 0), tall: 4.6, leaf: () => fuse([lump(1.9).translate(0, 5.4, 0), lump(1.4).translate(1.5, 4.7, 0.4), lump(1.35).translate(-1.2, 4.8, 0.9), lump(1.3).translate(0.1, 4.6, -1.5), lump(1.2).translate(0.5, 6.6, 0.3)]), bark: [0x584a3c, 0x6e5c49], tone: [0xb8431f, 0xe09a35] },
      kaki: { trunk: () => new THREE.CylinderGeometry(0.5, 1.1, 1, 8, 1).translate(0, 0.5, 0), tall: 3.6, leaf: () => fuse([lump(1.3).translate(0, 4.3, 0), lump(1).translate(1.1, 3.7, 0.3), lump(0.95).translate(-0.9, 3.8, 0.6), lump(0.9).translate(0, 3.7, -1.1)]), bark: [0x4e4238, 0x5e5044], tone: [0x7f7a34, 0xb08a38] },
      pine: { trunk: () => fuse([new THREE.CylinderGeometry(0.85, 1.1, 0.5, 8).translate(0, 0.25, 0), new THREE.CylinderGeometry(0.6, 0.85, 0.52, 8).rotateZ(0.12).translate(-0.12, 0.74, 0)]), tall: 5, leaf: () => fuse([[0, 5.3, 0, 1.9], [1.7, 4.3, 0.3, 1.5], [-1.6, 3.7, 0.4, 1.4], [0.3, 4.4, -1.6, 1.3], [-0.3, 3.2, 1.5, 1.1]].map(([x, y, z, r]) => lump(r).scale(1, 0.36, 1).translate(x, y, z))), bark: [0x6a4a38, 0x7d5a44], tone: [0x33502f, 0x4a6a3a] },
    };
    const lowest = (land, x, z, r) => Math.min(land(x, z), land(x + r, z), land(x - r, z), land(x, z + r), land(x, z - r));      // 半径 r の中で、いちばん低い地面
    function* trees(G, land, kind, l, tones) {
      const K = SHAPES[kind], t = tones || K.tone; if (!l.length) return; yield* many(G, K.trunk(), barkMat(), l.map(q => { const y = lowest(land, q.x, q.z, q.r * 1.12) - 0.05; return [q.x, y, q.z, q.r, K.tall * (q.s || 1) + land(q.x, q.z) - 0.05 - y, q.turn || 0, blend(...K.bark)]; }), true);
      yield* many(G, K.leaf(), leafMat(), l.map(q => [q.x, land(q.x, q.z), q.z, (q.s || 1) * (q.w || 1), q.s || 1, q.turn || 0, blend(...t)]), true);
    }
    const bush = (G, land, l, low, high) => many(G, fuse([lump(0.8).scale(1, 0.75, 1).translate(0, 0.42, 0), lump(0.6).translate(0.65, 0.35, 0.2), lump(0.55).translate(-0.5, 0.32, 0.45)]), leafMat(), l.map(([x, z, s = 1]) => [x, land(x, z), z, s, s * rnd(0.8, 1.15), rnd(0, TAU), blend(low, high)]), true);
    const rocks = (G, land, l, low, high) => many(G, new THREE.DodecahedronGeometry(1, 0), mat(0xffffff, { flatShading: true }), l.map(({ x, z, r, h }) => [x, (land(x, z) + lowest(land, x, z, r * 0.8)) / 2 + h * 0.3, z, r * 1.06, h * 0.74, rnd(0, TAU), blend(low, high), rnd(-0.12, 0.12)]), true);
    const litter = (n, r0, r1, s0, s1) => Array.from({ length: n }, () => { const [x, z] = outside(r0, r1), r = rnd(s0, s1); return { x, z, r, h: r * rnd(0.7, 1.1) }; });
    const only = (P, ...k) => P.solids.filter(s => k.includes(s.kind));
    const bare = (P, spot, pad = 0.1) => { for (let i = 0; i < 20; i++) { const p = spot(); if (!P.solids.some(s => T.gap(s, p[0], p[1]) < pad) && !(P.river && Math.abs(p[0] - T.riverX(P.river, p[1])) < P.river.half + 0.2)) return p; } return [0, 0, 0]; };      // 物の中と、川の中には生やさない

    /* ---------- 置く物 ---------- */
    // 長い物が、坂に沿って寝る角度。[高さの直し, 傾き]
    const lean = (land, s) => { if (!land) return [0, 0]; const X = s.hx > s.hz, l = Math.max(s.hx, s.hz) * 0.8, a = X ? land(s.x + l, s.z) : land(s.x, s.z - l), b = X ? land(s.x - l, s.z) : land(s.x, s.z + l); return [(a + b) / 2 - land(s.x, s.z), Math.atan2(a - b, 2 * l)]; };
    const log = (H, s) => { const bark = 0x6b523c, X = s.hx > s.hz, l = 2 * Math.max(s.hx, s.hz), r = s.h * 0.52, [y, tip] = lean(H.land, s); H.in(s.x, s.z, X ? 0 : Math.PI / 2, y, tip).rod('rough', bark, r * 1.06, r * 0.94, l, 0, r * 0.92, 0, 0, 0, Math.PI / 2, 9).rod('plain', 0xc9a673, r * 0.86, r * 0.86, l + 0.02, 0, r * 0.92, 0, 0, 0, Math.PI / 2, 9).rod('rough', bark, 0.09, 0.05, 0.6, l * 0.2, r * 1.9, 0.1, 0.5, 0, 0.4); };
    const PUT = {
      log, stump(H, s) { H.in(s.x, s.z, s.turn).rod('rough', 0x5d4634, s.r * 1.15, s.r * 0.95, s.h + 0.3, 0, s.h / 2 - 0.15, 0, 0, 0, 0, 10).rod('plain', 0xcfae7c, s.r * 0.86, s.r * 0.86, 0.02, 0, s.h + 0.005, 0, 0, 0, 0, 10); },
      house(H, s) {      // 茅葺きの家。戸口は真ん中を向く
        const { hx, hz } = s, y = 2.3, W = 0x4d3a29; H.in(s.x, s.z).box('stone', 0xb0a698, hx * 2 + 0.1, 0.22, hz * 2 + 0.1, 0, 0, 0).box('plain', 0xb99a6b, hx * 2 - 0.06, y, hz * 2 - 0.06, 0, 0.1, 0).box('wood', 0xa98a66, hx * 2, 0.95, hz * 2, 0, 0.18, 0);
        const nx = 4, nz = 3; for (let i = 0; i <= nx; i++) for (const q of [-1, 1]) H.box('plain', W, 0.15, y, 0.12, (i / nx * 2 - 1) * (hx - 0.05), 0.1, q * hz); for (let i = 0; i <= nz; i++) for (const q of [-1, 1]) H.box('plain', W, 0.12, y, 0.15, q * hx, 0.1, (i / nz * 2 - 1) * (hz - 0.05));
        const alongX = Math.abs(s.z) > Math.abs(s.x) * 0.9 || hx > hz, face = alongX ? -Math.sign(s.z || 1) : -Math.sign(s.x); for (const f of [face, -face]) {      // 戸と格子窓
          const out = (alongX ? hz : hx) + 0.03, put = (c, w, h, t, a, yy, kind = 'plain') => alongX ? H.box(kind, c, w, h, t, a, yy, f * out) : H.box(kind, c, t, h, w, f * out, yy, a), door = f === face; put(0x1d1610, door ? 1.7 : 1.3, door ? 1.85 : 0.75, 0.05, door ? 0.4 : -0.3, door ? 0.15 : 1.15);
          for (let k = 0; k < (door ? 5 : 7); k++) put(0x7a5d40, 0.05, door ? 1.85 : 0.75, 0.08, (door ? 0.4 : -0.3) + (door ? -0.78 + k * 0.18 : -0.6 + k * 0.2), door ? 0.15 : 1.15); if (door) { put(0xe4d8bc, 0.72, 1.7, 0.08, 0.86, 0.2); put(0x7a5d40, 0.72, 0.05, 0.1, 0.86, 1.05); put(W, 1.9, 0.12, 0.12, 0.4, 1.98); } }
        const [a, b] = roof(H, 'thatch', 0xffffff, hx, hz, 2.45, 3.1, 0.95, 0.05, 0.42), L = Math.max(a, b), X = a > b, top = 5.55; for (let k = -2; k <= 2; k++) for (const q of [-1, 1]) X ? H.rod('plain', 0x6b5233, 0.06, 0.05, 1.5, k * L * 0.45, top - 0.1, 0, q * 0.7, 0, 0, 6) : H.rod('plain', 0x6b5233, 0.06, 0.05, 1.5, 0, top - 0.1, k * L * 0.45, 0, 0, q * 0.7, 6);
        X ? H.box('thatch', 0xb79a63, L * 2 + 0.5, 0.3, 0.5, 0, top - 0.12, 0) : H.box('thatch', 0xb79a63, 0.5, 0.3, L * 2 + 0.5, 0, top - 0.12, 0);
      },
      store(H, s) {      // 蔵
        const { hx, hz } = s, q = -Math.sign(s.x); H.in(s.x, s.z).box('stone', 0xb8b0a4, hx * 2 + 0.16, 0.45, hz * 2 + 0.16, 0, 0, 0).box('plain', 0xe9e4d8, hx * 2, 3.4, hz * 2, 0, 0.4, 0).box('wood', 0x4f4a46, hx * 2 + 0.05, 1.05, hz * 2 + 0.05, 0, 0.45, 0).box('plain', 0xe9e4d8, hx * 2 + 0.24, 0.24, hz * 2 + 0.24, 0, 3.45, 0)
          .box('plain', 0xd8d2c4, 0.14, 2.3, 1.9, q * (hx + 0.02), 0.45, 0).box('wood', 0x5b4634, 0.1, 2, 1.4, q * (hx + 0.08), 0.5, 0).box('plain', 0x2a241d, 0.06, 0.1, 0.5, q * (hx + 0.15), 1.4, 0); for (const z of [-1, 1]) H.box('plain', 0x24201b, 0.08, 0.5, 0.42, q * (hx + 0.01), 2.65, z * 2.1).box('plain', 0xd8d2c4, 0.42, 0.5, 0.08, 0, 2.5, z * (hz + 0.01)).box('plain', 0x24201b, 0.3, 0.38, 0.1, 0, 2.56, z * (hz + 0.02));
        roofTile(H, hx, hz, 3.85, 1.5, 0.5);
      },
      wall(H, s) { const X = s.hx > s.hz, L = 2 * Math.max(s.hx, s.hz); H.in(s.x, s.z, X ? 0 : Math.PI / 2); rampart(H, L, 2.3, 0.56); },
      stone(H, s) { H.in(s.x, s.z).loft('stone', 0xffffff, [ring(s.hx + 0.12, s.hz + 0.12, -0.05), ring(s.hx, s.hz, 0.8), ring(s.hx * 0.9, s.hz * 0.9, s.h)], false).box('plain', 0x7d7a45, s.hx * 1.78, 0.06, s.hz * 1.78, 0, s.h - 0.05, 0); },
      shield(H, s) { H.in(s.x, s.z); const q = s.z < 0 ? 1 : -1; for (let i = 0; i < 4; i++) H.box('wood', 0xb79468, s.hx * 0.48, s.h - (i % 2) * 0.05, 0.07, (i - 1.5) * s.hx * 0.5, 0, 0); H.box('plain', 0x4d3a29, s.hx * 2, 0.08, 0.05, 0, 0.95, 0.05 * q).add('plain', s.z < 0 ? 0x9d2b22 : 0x2d4f7c, new THREE.TorusGeometry(0.24, 0.045, 5, 18), 0, 0.72, 0.045 * q); for (const x of [-0.8, 0.8]) H.rod('plain', 0x4d3a29, 0.035, 0.035, 1.25, x, 0.55, -0.36 * q, 0.6 * q, 0, 0, 5); },
      bales(H, s) { H.in(s.x, s.z); for (const [n, y] of [[4, 0.28], [3, 0.78]]) for (let i = 0; i < n; i++) { const z = (i - (n - 1) / 2) * 0.6; H.rod('thatch', 0xf2dfae, 0.29, 0.29, 1.25, 0, y, z, 0, 0, Math.PI / 2, 10); for (const x of [-0.42, 0, 0.42]) H.rod('plain', 0x8a6f3e, 0.3, 0.3, 0.05, x, y, z, 0, 0, Math.PI / 2, 10); } },
      fire(H, s, out) { H.in(s.x, s.z); for (let i = 0; i < 3; i++) { const a = i * 2.094; H.rod('plain', 0x2c2723, 0.025, 0.025, 1.35, Math.cos(a) * 0.17, 0.62, Math.sin(a) * 0.17, Math.sin(a) * -0.27, 0, Math.cos(a) * 0.27, 5); } H.rod('plain', 0x2c2723, 0.17, 0.3, 0.32, 0, 1.2, 0, 0, 0, 0, 9); for (let i = 0; i < 4; i++) H.rod('rough', 0x3d2c1e, 0.045, 0.045, 0.5, rnd(-0.08, 0.08), 1.36, rnd(-0.08, 0.08), rnd(-0.5, 0.5), 0, rnd(-0.5, 0.5), 5); out.flames.push([s.x, 1.35, s.z]); },
      well(H, s) { H.in(s.x, s.z).rod('stone', 0xffffff, s.r * 0.95, s.r * 0.95, 0.2, 0, 0.1, 0, 0, 0, 0, 12); const w = s.r * 1.42; for (const [x, z, a, b] of [[0, 1, w + 0.2, 0.1], [0, -1, w + 0.2, 0.1], [1, 0, 0.1, w + 0.2], [-1, 0, 0.1, w + 0.2]]) H.box('wood', 0xa58460, a, s.h, b, x * w / 2, 0, z * w / 2); H.box('plain', 0x141b20, w - 0.05, 0.02, w - 0.05, 0, 0.45, 0); for (const x of [-1, 1]) H.box('plain', 0x57432f, 0.11, 2.3, 0.11, x * w * 0.56, 0, 0); H.box('plain', 0x57432f, w * 1.4, 0.1, 0.1, 0, 2.1, 0).rod('plain', 0x3b2f24, 0.16, 0.16, 0.08, 0, 1.9, 0, 0, 0, Math.PI / 2, 10).rod('plain', 0xc7b287, 0.012, 0.012, 1.1, 0.1, 1.35, 0, 0, 0, 0, 4).rod('wood', 0xb08c64, 0.13, 0.16, 0.24, 0.1, 0.85, 0, 0, 0, 0, 9); roof(H, 'thatch', 0xffffff, w * 0.62, 0.42, 2.3, 0.6, 0.24, 0, 0.1); },
      cart(H, s) { H.in(s.x, s.z).box('wood', 0x9c7a56, 1.05, 0.1, 2.3, 0, 0.55, 0.1).box('wood', 0x9c7a56, 0.06, 0.26, 2.2, 0.5, 0.62, 0.1).box('wood', 0x9c7a56, 0.06, 0.26, 2.2, -0.5, 0.62, 0.1).box('plain', 0x57432f, 0.08, 0.08, 1.5, 0.36, 0.5, -1.2, 0.18).box('plain', 0x57432f, 0.08, 0.08, 1.5, -0.36, 0.5, -1.2, 0.18); for (const x of [-0.66, 0.66]) { H.add('plain', 0x57432f, new THREE.TorusGeometry(0.46, 0.05, 6, 20), x, 0.5, 0.25, 0, Math.PI / 2, 0); for (let i = 0; i < 4; i++) H.box('plain', 0x6b5239, 0.05, 0.9, 0.05, x, 0.05, 0.25, i * Math.PI / 4); } H.add('thatch', 0xffe9b0, lump(0.55, 1, 0.1).scale(0.85, 0.6, 1.6), 0, 0.82, 0.15); },
      hay(H, s) { const r = s.r, h = s.h; H.in(s.x, s.z, rnd(0, 6)).loft('thatch', 0xf7e2a6, [[0.92, 0], [1.05, 0.25], [1.04, 0.52], [0.72, 0.74], [0.3, 0.92], [0.05, 1]].map(([k, y]) => Array.from({ length: 12 }, (_, i) => [Math.cos(-i / 12 * TAU) * r * k, y * h, Math.sin(-i / 12 * TAU) * r * k]))).rod('plain', 0x6b5233, 0.04, 0.03, 0.7, 0, h + 0.15, 0, 0, 0, 0, 5).rod('plain', 0x9a7c45, r * 0.8, r * 0.76, 0.08, 0, h * 0.72, 0, 0, 0, 0, 12); },
      fence(H, s) { const X = s.hx > s.hz, L = Math.max(s.hx, s.hz); H.in(s.x, s.z, X ? 0 : Math.PI / 2); for (let x = -L; x <= L + 0.01; x += 0.24) H.rod('plain', 0xb9a56a, 0.03, 0.026, s.h + rnd(-0.06, 0.08), x, s.h / 2, 0, 0, 0, rnd(-0.03, 0.03), 5); for (const y of [0.35, 0.85]) H.rod('plain', 0x9a8650, 0.032, 0.032, L * 2, 0, y, 0.05, 0, 0, Math.PI / 2, 5); for (const x of [-L, 0, L]) H.rod('plain', 0x5b4634, 0.05, 0.05, s.h + 0.15, x, s.h / 2 + 0.05, -0.05, 0, 0, 0, 6); },
      rack(H, s) { const L = s.hx; H.in(s.x, s.z); for (const x of [-L, 0, L]) for (const q of [-1, 1]) H.rod('plain', 0x6b5233, 0.045, 0.035, 2, x, 0.92, q * 0.2, -q * 0.22, 0, 0, 6); H.rod('plain', 0x8a7048, 0.045, 0.045, L * 2 + 0.5, 0, 1.68, 0, 0, 0, Math.PI / 2, 6); for (let x = -L + 0.12; x < L; x += 0.2) for (const q of [-1, 1]) H.add('thatch', 0xffe08a, new THREE.ConeGeometry(0.15, 1.15, 6), x, 1.16, q * 0.14, q * -0.12, rnd(0, 3), 0); },
      wood(H, s) { H.in(s.x, s.z); for (let j = 0; j < 6; j++) for (let i = 0; i < 11 - (j % 2); i++) { const z = (i - (10 - (j % 2)) / 2) * 0.2, r = rnd(0.085, 0.1), c = Math.random() < 0.5 ? 0x6b523c : 0x7a5e45; H.rod('rough', c, r, r, 0.86, 0, 0.1 + j * 0.175, z, 0, 0, Math.PI / 2, 6).rod('plain', 0xd2b07c, r * 0.8, r * 0.8, 0.875, 0, 0.1 + j * 0.175, z, 0, 0, Math.PI / 2, 6); } },
      boat(H, s) { const hull = (k, y, n = 20) => Array.from({ length: n }, (_, i) => { const a = -i / n * TAU, c = Math.cos(a), q = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** 0.7 * s.hx * k, y + 0.16 * Math.abs(q) ** 6, q * s.hz * (0.8 + 0.2 * k)]; }); H.in(s.x, s.z, 0, 0.02).loft('wood', 0xa88560, [hull(0.55, 0), hull(0.95, 0.35), hull(1.06, 0.66), hull(0.92, 0.66), hull(0.8, 0.35), hull(0.45, 0.12)], true); for (const z of [-0.8, 0.1, 0.95]) H.box('wood', 0x8f6e4c, s.hx * 1.75, 0.05, 0.22, 0, 0.46, z); H.rod('plain', 0xb59a62, 0.03, 0.025, 3.2, 0.2, 0.75, 0.2, Math.PI / 2 - 0.08, 0.1, 0, 5); },
    };
    function roofTile(H, hx, hz, y, h, over, lift = 0.22) { const [a, b] = roof(H, 'tile', 0xffffff, hx, hz, y, h, over, lift, 0.16), X = a > b; H.box('plain', 0x3c4148, X ? a * 2 + 0.3 : 0.26, 0.26, X ? 0.26 : b * 2 + 0.3, 0, y + h - 0.08, 0); for (const q of [-1, 1]) H.box('plain', 0x4a5058, 0.3, 0.44, 0.3, X ? q * (a + 0.1) : 0, y + h - 0.1, X ? 0 : q * (b + 0.1)); return [a, b]; }
    function rampart(H, L, h, t, holes = true) {      // 白壁の塀。x に沿って長さ L
      H.box('stone', 0xd8d0c4, L + 0.06, 0.5, t + 0.1, 0, -0.02, 0).box('plain', 0xece7da, L, h - 0.75, t * 0.62, 0, 0.45, 0).box('wood', 0x5a4c40, L + 0.02, 0.1, t * 0.7, 0, 1.02, 0); H.loft('tile', 0xffffff, [ring(L / 2 + 0.18, t * 0.95, h - 0.34), ring(L / 2 + 0.18, t * 0.95, h - 0.28), ring(L / 2 + 0.1, 0.09, h)], true);
      if (holes) for (let x = -L / 2 + 0.9; x < L / 2 - 0.4; x += 1.7) H.box('plain', 0x26211c, 0.17, 0.24, t * 0.66, x, 1.25, 0);
    }
    function keep(H, k = 1, tiers = 5, base = 13, foot = 7) {      // 天守。石垣の上に、上ほど小さくなる階を重ねる
      H.loft('stone', 0xffffff, [ring(base + 4, base * 0.86 + 4, -0.5), ring(base + 2.2, base * 0.86 + 2.2, foot * 0.4), ring(base + 0.8, base * 0.86 + 0.8, foot * 0.8), ring(base + 0.3, base * 0.86 + 0.3, foot)], true); let y = foot;
      for (let i = 0; i < tiers; i++) { const f = 1 - i / tiers * 0.68, hx = base * f, hz = base * 0.86 * f, h = i === tiers - 1 ? 3.4 : 3.1 * (1 - i * 0.04), last = i === tiers - 1;
        H.box('plain', 0xeee9dc, hx * 2, h, hz * 2, 0, y, 0).box('wood', 0x3f3833, hx * 2 + 0.12, h * 0.36, hz * 2 + 0.12, 0, y, 0); const n = Math.max(3, Math.round(hx * 0.8)); for (let j = 0; j < n; j++) for (const q of [-1, 1]) { const u = (j + 0.5) / n * 2 - 1; H.box('plain', 0x25211d, 0.75, h * 0.34, 0.1, u * hx * 0.94, y + h * 0.46, q * (hz + 0.02)).box('plain', 0x25211d, 0.1, h * 0.34, 0.75, q * (hx + 0.02), y + h * 0.46, u * hz * 0.94); }
        y += h; const next = base * (1 - (i + 1) / tiers * 0.68); if (last) { H.box('plain', 0x7a3b2a, hx * 2 + 1.5, 0.12, hz * 2 + 1.5, 0, y - h + 0.02, 0); const [a] = roofTile(H, hx, hz, y, 3.6, 1.7, 0.7); for (const q of [-1, 1]) H.loft('plain', 0xe8b83a, [ring(0.28, 0.2, y + 3.7), ring(0.36, 0.22, y + 4.2), ring(0.2, 0.12, y + 4.8), ring(0.42, 0.05, y + 5.4)].map(l => l.map(([x, yy, z]) => [x + q * (a + 0.1), yy, z])), true); }
        else { H.loft('tile', 0xffffff, [ring(hx + 1.6, hz + 1.6, y - 0.22, 0.55), ring(hx + 1.6, hz + 1.6, y, 0.55), ring((hx + next) / 2 + 0.6, (hx + next) / 2 * 0.86 + 0.6, y + 0.62, 0.15), ring(next - 0.05, next * 0.86 - 0.05, y + 1.5)]); H.loft('plain', 0xd9d3c5, [ring(hx * 0.98, hz * 0.98, y - 0.2), ring(hx + 1.6, hz + 1.6, y - 0.22, 0.55)]);
          if (i % 2 === (tiers % 2 ? 0 : 1)) for (const q of [-1, 1]) { const w = hx * 0.42, z = q * (hz + 1.15), g = new THREE.BufferGeometry(); const A = [-w, y + 0.1, z], B = [w, y + 0.1, z], C = [0, y + 2.5, z], D = [0, y + 2.5, z - q * 2.8], E = [-w * 1.12, y - 0.02, z + q * 0.2], F = [w * 1.12, y - 0.02, z + q * 0.2], P = [0, y + 2.72, z + q * 0.2]; H.box('plain', 0xeee9dc, 0.01, 0.01, 0.01, 0, y, 0);      // 千鳥破風
            const tri = (kind, c, l) => { const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(l.flat(), 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(l.flatMap(v => [v[0] / 1.3 + v[2] / 1.3, v[1] / 1.3]), 2)); o.computeVertexNormals(); H.add(kind, c, o); }; q > 0 ? tri('plain', 0xeee9dc, [A, B, C]) : tri('plain', 0xeee9dc, [B, A, C]); const R1 = [w * 1.12, y - 0.02, z - q * 2.8], L1 = [-w * 1.12, y - 0.02, z - q * 2.8], K = [0, y + 2.72, z - q * 2.8]; q > 0 ? tri('tile', 0xffffff, [E, P, K, E, K, L1, F, R1, K, F, K, P]) : tri('tile', 0xffffff, [E, K, P, E, L1, K, F, K, R1, F, P, K]); }
          y += 1.35; } }
    }
    const flag = [];

    /* ---------- 5つのステージ ---------- */
    function* farHouses(H, l) { for (const [x, z, hx, hz] of l) { PUT.house(H, { x, z, hx, hz }); yield; } }
    const LAND = {
      plains: { earth: 0x8a6c3c, fog: [28, 130], land: hills, *build(G, P, H, land) {
        yield* ground(G, land, 0x77703a, 0x9a7f48); yield* grass(G, land, 14000, 0.28, 0.02, () => onRing(0, FIELD + 16), 0x6f7434, 0xb09a50);
        // ススキ。戦場のふちに沿って濃く生やし、どこまで動けるかが見て分かるようにする。中にも、低い茂みを散らす
        const tufts = Array.from({ length: 16 }, () => onRing(9, FIELD - 1.5)); yield* grass(G, land, 11500, 1.5, 0.028, i => i < 640 ? [tufts[i % 16][0] + rnd(-1, 1) * rnd(0.2, 1), tufts[i % 16][1] + rnd(-1, 1) * rnd(0.2, 1), 0.42] : i < 3200 ? outside(FIELD + 0.7, FIELD + 4) : outside(FIELD + 0.7, FIELD + 40), 0x9a8244, 0xe6c98a);
        yield* rocks(G, land, litter(24, FIELD + 1.5, FIELD + 14, 0.3, 1), 0x6d665f, 0x857d74); } },
      forest: { earth: 0x4f5a34, fog: [15, 92], haze: [0x9fb08a, 0.28], land: (x, z) => P_.forest.land(x, z), *build(G, P, H, land) {
        const soil = new THREE.Color(0x5e4a30), moss = new THREE.Color(0x46552a), slope = (x, z, y) => Math.hypot(land(x + 0.6, z) - y, land(x, z + 0.6) - y) / 0.6;      // 坂は土がのぞき、谷の底は苔むす
        yield* ground(G, land, 0x4d4f2a, 0x6b5a36, 200, (c, x, z, y) => { if (Math.hypot(x, z) > 60) return; c.lerp(soil, 0.6 * smooth(slope(x, z, y), 0.14, 0.36)); c.lerp(moss, 0.5 * (1 - smooth(y, 0.1, 1.3))); }, true); yield* grass(G, land, 9000, 0.26, 0.026, () => bare(P, () => onRing(0, FIELD + 8)), 0x4f6a2e, 0x86924a);
        const tufts = Array.from({ length: 46 }, () => bare(P, () => onRing(2, FIELD - 1), 0.4)); yield* grass(G, land, 7000, 0.75, 0.05, i => i < 1700 ? [tufts[i % 46][0] + rnd(-0.6, 0.6), tufts[i % 46][1] + rnd(-0.6, 0.6), 0.75] : outside(FIELD + 0.6, i < 5000 ? FIELD + 4 : FIELD + 16), 0x3f6a2c, 0x7f9c46);      // シダと笹。ふちに濃く
        const wide = Array.from({ length: 300 }, () => { const [x, z] = outside(FIELD + 1.6, FIELD + 42); return { x, z, r: rnd(0.3, 0.55), s: rnd(0.9, 1.5), w: rnd(0.9, 1.15), turn: rnd(0, TAU) }; }).filter(q => !(Math.abs(q.x) < 14 && Math.abs(q.z) < FIELD + 9)), far = i => i % 5;
        yield* trees(G, land, 'cedar', [...only(P, 'cedar').map(q => ({ ...q, s: rnd(1, 1.35) })), ...wide.filter((_, i) => far(i))]); yield* trees(G, land, 'maple', [...only(P, 'maple').map(q => ({ ...q, s: rnd(0.95, 1.2) })), ...wide.filter((_, i) => !far(i)).map(q => ({ ...q, s: q.s * 0.95 }))]);
        yield* bush(G, land, Array.from({ length: 130 }, () => [...outside(FIELD + 1, FIELD + 12), rnd(0.7, 1.5)]), 0x3a5a2a, 0x69803a); yield* rocks(G, land, [...only(P, 'rock'), ...litter(26, FIELD + 1.5, FIELD + 14, 0.4, 1.2)], 0x5f6a4e, 0x7d8070);
        const leaf = new THREE.PlaneGeometry(0.09, 0.07).rotateX(-Math.PI / 2); yield* many(G, leaf, mat(0xffffff, { side: THREE.DoubleSide }), Array.from({ length: 3200 }, () => { const [x, z] = onRing(0, FIELD + 6); return [x, land(x, z) + rnd(0.012, 0.03), z, rnd(0.7, 1.6), 1, rnd(0, TAU), blend(0xa8401c, 0xd9a13c), rnd(-0.3, 0.3)]; }));
        H.in(-27.6, 5, Math.PI / 2 - 0.18); for (const x of [-1.9, 1.9]) H.rod('plain', 0xb23a22, 0.24, 0.2, 5, x, 2.4, 0, 0, 0, x * -0.02, 10).rod('plain', 0x2a2522, 0.3, 0.3, 0.4, x * 1.02, 0.15, 0, 0, 0, 0, 10); H.box('plain', 0xb23a22, 5.2, 0.3, 0.26, 0, 3.7, 0).box('plain', 0xb23a22, 6.2, 0.34, 0.36, 0, 4.85, 0).box('plain', 0x2a2522, 6.7, 0.2, 0.5, 0, 5.18, 0).box('plain', 0xb23a22, 0.3, 0.9, 0.2, 0, 3.95, 0); } },
      castle: { earth: 0xa39a88, fog: [34, 165], land: (x, z) => 0, *build(G, P, H, land) {
        yield* ground(G, land, 0x8f8265, 0xa5987a); yield* grass(G, land, 1500, 0.2, 0.02, () => { const p = bare(P, () => onRing(8, FIELD + 8), 0.15); return [p[0], p[1], Math.abs(p[0]) < 3 ? 0 : 1]; }, 0x6f7a3c, 0xa39a58);
        const path = (w, l, x, z) => { const g = new THREE.PlaneGeometry(w, l), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * w / 2.6, u.getY(i) * l / 2.6); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat(0xc4bdb0, { map: tex('paving'), roughness: 0.95 })); m.position.set(x, 0.012, z); m.receiveShadow = true; G.add(m); }; path(3.9, 74, 0, 0);
        const A = FIELD + 1.25, L = A * Math.tan(Math.PI / 8) * 2; for (let i = 0; i < 8; i++) { if (i % 4 === 0) continue; const a = i * Math.PI / 4; H.in(Math.sin(a) * A, Math.cos(a) * A, a); rampart(H, L + 0.2, 3, 0.7); }      // 中庭を囲む塀。両端は、兵が並ぶので開けておく
        for (const q of [-1, 1]) for (const x of [-1, 1]) { H.in(x * L / 2, q * (A + 5.8), Math.PI / 2); rampart(H, 11.6, 3, 0.7); } for (const x of [-1, 1]) { H.in(x * (L / 2 + 13), -(A + 11.4)); rampart(H, 26, 3, 0.7); H.in(x * (L / 2 + 13), A + 11.4); rampart(H, 26, 3, 0.7); }
        yield; H.in(0, -58); keep(H); yield; H.in(-38, -30, 0.3); keep(H, 1, 2, 4.2, 4.6); yield; H.in(39, 24, -0.4); keep(H, 1, 2, 4.2, 4.6); yield; H.in(41, -34, 0.2); keep(H, 1, 3, 4.6, 4.6); yield;
        H.in(0, 41); for (const x of [-1, 1]) H.loft('stone', 0xffffff, [ring(4.6, 3.4, -0.2), ring(4.1, 3, 2), ring(3.8, 2.8, 4.4)].map(l => l.map(([a, y, b]) => [a + x * 8.4, y, b])), true); H.box('wood', 0x5b4634, 9, 4.3, 0.4, 0, 0, 0).box('plain', 0x2a241d, 0.12, 4, 0.5, 0, 0, 0).box('plain', 0x3f3833, 9.4, 0.4, 1, 0, 4.2, 0).box('plain', 0xeee9dc, 23, 2.6, 5, 0, 4.4, 0).box('wood', 0x3f3833, 23.1, 0.9, 5.1, 0, 4.4, 0); for (let x = -10; x <= 10; x += 2) H.box('plain', 0x25211d, 0.8, 0.8, 5.2, x, 5.6, 0); roofTile(H, 11.5, 2.5, 7, 2.6, 1.3, 0.5);      // 櫓門
        yield* trees(G, land, 'pine', [...only(P, 'stone').map(q => ({ x: q.x, z: q.z, r: 0.2, s: 0.62, turn: 1 })), ...Array.from({ length: 34 }, () => { const [x, z] = onRing(FIELD + 6, FIELD + 40); return { x, z, r: rnd(0.24, 0.4), s: rnd(1, 1.6), turn: rnd(0, TAU) }; }).filter(q => Math.abs(q.x) > 19 && Math.hypot(q.x, q.z) > FIELD + 5 && !(Math.abs(q.x) > 31 && Math.abs(q.x) < 48 && Math.abs(Math.abs(q.z) - 29) < 11))].map(q => q)); lift(G, only(P, 'stone')); } },
      river: { earth: 0x8a867e, fog: [24, 125], land(x, z) {      // 川のまわりは谷にして、川底を掘り下げる
        const q = P_.river.river, d = Math.abs(x - T.riverX(q, z)), r = Math.hypot(x, z), k = 1 - smooth(d, q.half - 1.1, q.half + 0.9); return hills(x, z) * smooth(d, q.half + 2, q.half + 18) - k * (0.23 + 0.7 * smooth(r, FIELD + 1, FIELD + 12)); }, *build(G, P, H, land) {
        const q = P.river, wet = new THREE.Color(0x5d5a50), green = new THREE.Color(0x7d7b46); yield* ground(G, land, 0x79746a, 0x918a7a, 200, (c, x, z) => { const d = Math.abs(x - T.riverX(q, z)); c.lerp(wet, 0.75 * (1 - smooth(d, q.half - 0.3, q.half + 1.6))); c.lerp(green, 0.8 * smooth(Math.hypot(x, z), FIELD + 1, FIELD + 14) * smooth(d, q.half + 1, q.half + 5)); });
        yield; tex('ripple'); yield; const n = 130, w = q.half + 1.1, p = [], u = [], ix = []; for (let i = 0; i <= n; i++) { const z = (i / n - 0.5) * 260, x = T.riverX(q, z); for (const s of [-1, 1]) { p.push(x + s * w, -0.075, z); u.push(s * w / 5, z / 5); } if (i < n) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals(); const nm = tex('ripple'), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2c5558, roughness: 0.16, metalness: 0.1, transparent: true, opacity: 0.78, normalMap: nm, normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 1.1 })); m.receiveShadow = true; m.renderOrder = -1; G.add(m); this.flow = nm; yield; const grit = []; for (let i = 0; i < 5200; i++) { if (i % 900 === 899) yield; grit.push((() => { const [x, z] = onRing(0, FIELD + 9), r = rnd(0.03, 0.12) * (Math.random() < 0.12 ? 1.9 : 1); return [x, land(x, z) + r * 0.2, z, r, r * rnd(0.45, 0.7), rnd(0, TAU), blend(0x716d66, 0xc2bbad)]; })()); } yield* many(G, new THREE.IcosahedronGeometry(1, 0), mat(0xffffff, { flatShading: true }), grit); yield* rocks(G, land, [...only(P, 'rock'), ...litter(46, FIELD + 1, FIELD + 20, 0.35, 1.4)], 0x6f6c68, 0x98938a);
        const tufts = Array.from({ length: 22 }, () => bare(P, () => onRing(9, FIELD - 1), 0.5)); yield* grass(G, land, 9500, 1.45, 0.028, i => { const c = i < 700 ? [tufts[i % 22][0] + rnd(-0.7, 0.7), tufts[i % 22][1] + rnd(-0.7, 0.7), 0.5] : i < 4200 ? outside(FIELD + 0.6, FIELD + 4) : outside(FIELD + 0.6, FIELD + 40); return Math.abs(c[0] - T.riverX(q, c[1])) < q.half + 0.3 ? [0, 0, 0] : c; }, 0x7f8444, 0xdcc98c);      // 葦
        for (let a = 0; a < TAU; a += 0.045) { const x = Math.sin(a) * (FIELD + 0.7), z = Math.cos(a) * (FIELD + 0.7); if (Math.abs(x - T.riverX(q, z)) < q.half + 0.4) H.in(x, z).rod('rough', 0x5d4a38, 0.09, 0.08, rnd(1.1, 1.5), 0, 0.3, 0, rnd(-0.07, 0.07), 0, rnd(-0.07, 0.07), 6); }      // 川の中のふちは、杭の列で示す
        const bz = -45, bx = T.riverX(q, bz), B = 11; for (let i = -B; i < B; i += 0.5) { const t = i / B, y = 2.3 * (1 - t * t) + 0.75, a = Math.atan2(-2 * t * 2.3, B); H.in(bx + i, bz).box('wood', 0x9b7a55, 0.47, 0.13, 3, 0, y, 0, 0, 0, a); if (Number.isInteger(i) && i % 2 === 0) for (const s of [-1, 1]) H.box('plain', 0x7d3022, 0.16, 1.15, 0.16, 0, y, s * 1.45); for (const s of [-1, 1]) H.box('plain', 0x7d3022, 0.54, 0.12, 0.12, 0, y + 1, s * 1.45, 0, 0, a); if (i % 4 === 0) for (const s of [-1, 1]) H.rod('plain', 0x5b4634, 0.17, 0.17, y + 1.5, 0, (y - 1.5) / 2, s * 1.2); }      // 橋
        const bank = (n, r0, r1) => Array.from({ length: n }, () => outside(r0, r1)).filter(([x, z]) => Math.abs(x - T.riverX(q, z)) > q.half + 3); yield* trees(G, land, 'pine', bank(20, FIELD + 5, FIELD + 34).map(([x, z]) => ({ x, z, r: rnd(0.24, 0.36), s: rnd(0.9, 1.4), turn: rnd(0, TAU) }))); yield* trees(G, land, 'maple', bank(30, FIELD + 7, FIELD + 40).map(([x, z]) => ({ x, z, r: rnd(0.2, 0.32), s: rnd(0.8, 1.25), turn: rnd(0, TAU) })), [0x6f8038, 0xc9a040]); yield* bush(G, land, bank(60, FIELD + 2, FIELD + 26).map(p => [...p, rnd(0.7, 1.6)]), 0x5f7434, 0x93914a); } },
      village: { earth: 0x8a7850, fog: [28, 135], land: hills, *build(G, P, H, land) {
        const soil = new THREE.Color(0xa48a5e); yield* ground(G, land, 0x7f7a42, 0x9a8650, 180, (c, x, z) => { const r = Math.hypot(x, z); c.lerp(soil, 0.85 * (1 - smooth(r, FIELD - 5, FIELD + 0.5))); }); yield* grass(G, land, 5200, 0.24, 0.02, i => bare(P, () => onRing(i % 3 ? 11 : 3, FIELD + 1), 0.15), 0x6d7a36, 0xa89a52);
        yield* grass(G, land, 13000, 0.95, 0.03, i => outside(FIELD + 0.7, i < 8000 ? FIELD + 8 : FIELD + 20), 0xb8963a, 0xe9c860); yield* grass(G, land, 3000, 1.4, 0.028, () => outside(FIELD + 20, FIELD + 42), 0x8a8244, 0xd8c080);      // 実った稲。ふちから外は一面の田
        yield* farHouses(H, [[-37, -13, 3.6, 2.5], [-34, 19, 2.6, 3.4], [36, -17, 2.6, 3.4], [38, 12, 3.6, 2.5], [-22, -40, 3.4, 2.5], [24, -41, 3.4, 2.5], [-25, 41, 3.4, 2.5], [22, 43, 3.4, 2.5], [-50, 4, 3.4, 2.6], [52, -4, 3.4, 2.6]]);
        const fruit = []; const T1 = [...only(P, 'kaki').map(q => ({ ...q, s: 1.05 })), ...[[-33, -4], [32, 0], [-29, 30], [31, 27], [30, -30], [-30, -28]].map(([x, z]) => ({ x, z, r: 0.28, s: rnd(1, 1.3), turn: rnd(0, TAU) }))]; yield* trees(G, land, 'kaki', T1); for (const q of T1) for (let i = 0; i < 26; i++) { const a = rnd(0, TAU), r = rnd(0.8, 1.9), y = rnd(3, 4.7); fruit.push([q.x + Math.cos(a) * r, land(q.x, q.z) + y * q.s, q.z + Math.sin(a) * r, 0.1, 0.09, 0, blend(0xe0661a, 0xf08a2a)]); } yield* many(G, new THREE.SphereGeometry(1, 7, 6), mat(0xffffff, { roughness: 0.5 }), fruit, true);
        yield* trees(G, land, 'cedar', Array.from({ length: 60 }, () => { const [x, z] = outside(FIELD + 30, FIELD + 48); return { x, z, r: rnd(0.3, 0.5), s: rnd(0.7, 1.1), turn: rnd(0, TAU) }; })); yield* rocks(G, land, litter(14, FIELD + 0.8, FIELD + 6, 0.25, 0.6), 0x6d665f, 0x857d74);
        for (const [x, z, a] of [[-27.5, 1, 1.4], [28.5, -8, -1.2], [22, 21, -2.3], [-21, -20, 0.8]]) { H.in(x, z, a, land(x, z)).rod('plain', 0x7a6038, 0.04, 0.04, 2, 0, 1, 0).rod('plain', 0x7a6038, 0.035, 0.035, 1.7, 0, 1.45, 0, 0, 0, Math.PI / 2).loft('plain', 0x46607c, [ring(0.42, 0.14, 0.72), ring(0.3, 0.12, 1.2), ring(0.26, 0.1, 1.62)], true).box('plain', 0x46607c, 1.5, 0.24, 0.12, 0, 1.36, 0).add('plain', 0xe9d9b4, new THREE.SphereGeometry(0.17, 10, 8), 0, 1.84, 0).add('thatch', 0xffe9a8, new THREE.ConeGeometry(0.42, 0.24, 14), 0, 2.02, 0); for (const s of [-1, 1]) H.box('plain', 0x1d1712, 0.035, 0.045, 0.03, s * 0.06, 1.85, 0.16).box('thatch', 0xffe9a8, 0.26, 0.09, 0.09, s * 0.86, 1.41, 0); H.box('plain', 0x1d1712, 0.1, 0.02, 0.03, 0, 1.77, 0.16); } } },      // かかし
    };
    /* 銃撃戦の戦場。両軍の城が、広い野原をはさんで向かい合う。片方の城を1つの形で作り、もう片方は裏返して置く（land.siege で間の広さを変えられる） */
    LAND.siege = { earth: 0x8f8560, fog: [120, 360], land: () => 0, *build(G, P, H, land) {
      const soil = new THREE.Color(0xa09070); yield* ground(G, land, 0x6f7338, 0x8d8748, 130, (c, x, z) => { if (Math.abs(x) < 16) c.lerp(soil, 0.7 * smooth(Math.abs(z), 38, 47)); });
      yield* grass(G, land, 9000, 0.3, 0.022, () => [rnd(-34, 34), rnd(-60, 60) * 0.8, 1], 0x5f7434, 0xa89a52); yield* grass(G, land, 5000, 0.7, 0.034, i => { const a = i % 60; return [Math.sin(a * 7.3) * 34 + rnd(-1, 1), Math.cos(a * 3.7) * 40 + rnd(-1, 1), 0.8]; }, 0x6d7a36, 0xb9a65c);
      const far = (n, x0, x1) => Array.from({ length: n }, (_, i) => ({ x: (i % 2 ? 1 : -1) * rnd(x0, x1), z: rnd(-62, 62), r: rnd(0.24, 0.42), s: rnd(1, 1.6), turn: rnd(0, TAU) })); yield* trees(G, land, 'pine', far(30, 26, 60)); yield* trees(G, land, 'maple', far(16, 30, 64)); yield* bush(G, land, far(40, 19, 44).map(q => [q.x, q.z, q.s]), 0x5f7434, 0x93914a);
      yield* rocks(G, land, Array.from({ length: 22 }, () => { const r = rnd(0.2, 0.55); return { x: (Math.random() < 0.5 ? -1 : 1) * rnd(3, 24), z: rnd(-32, 32), r, h: r * 0.7 }; }), 0x6f6a60, 0x8d8779);
      const box = new THREE.Group(), h = new Heap(box, land);      // 自軍の城。塀の列が z = 0、うしろが +z
      h.in(0, 8.5).box('plain', 0xb3a688, 30, 0.02, 19, 0, 0, 0); for (const x of [-1, 1]) { h.in(x * 15, 6.5, Math.PI / 2); rampart(h, 15, 3, 0.7); h.in(x * 9.6, 14); rampart(h, 10.6, 3, 0.7); } yield;
      h.in(0, 14.4); for (const x of [-1, 1]) h.loft('stone', 0xffffff, [ring(2.2, 2.4, -0.2), ring(1.9, 2.1, 1.6), ring(1.7, 1.9, 3)].map(l => l.map(([a, y, b]) => [a + x * 5, y, b])), true); h.box('wood', 0x5b4634, 6.6, 3.1, 0.3, 0, 0, 0).box('plain', 0xeee9dc, 13.4, 2.1, 3.4, 0, 3, 0).box('wood', 0x3f3833, 13.5, 0.7, 3.5, 0, 3, 0); for (let x = -6; x <= 6; x += 1.5) h.box('plain', 0x25211d, 0.5, 0.6, 3.6, x, 4.1, 0); roofTile(h, 6.7, 1.7, 5, 1.9, 0.9, 0.4); yield;      // 櫓門
      h.in(0, 42); keep(h); yield; for (const x of [-1, 1]) { h.in(x * 24, 26, x * 0.3); keep(h, 1, 2, 4.2, 4.6); yield; h.in(x * 31, 18); rampart(h, 32, 3, 0.7); }
      for (const [x, z] of [[-12.6, 6], [12.6, 6.6], [-12.4, 10.4], [8.6, 11.2]]) { h.in(x, z); for (const [n, y] of [[3, 0.28], [2, 0.78]]) for (let i = 0; i < n; i++) h.rod('thatch', 0xf2dfae, 0.29, 0.29, 1.25, 0, y, (i - (n - 1) / 2) * 0.6, 0, 0, Math.PI / 2, 10); }      // 米俵
      for (let x = -14; x <= 14; x += 0.62) if (Math.random() < 0.86) h.in(x + rnd(-0.12, 0.12), -9 + rnd(-0.35, 0.35)).rod('rough', 0x6b5239, 0.05, 0.012, rnd(1, 1.3), 0, 0.36, 0, -0.75 + rnd(-0.12, 0.12), 0, rnd(-0.3, 0.3), 5);      // 逆茂木。先をとがらせた杭の列
      yield* h.done(); this.halves = [1, -1].flatMap(s => box.children.map(q => { const m = q.clone(); m.rotation.y = s > 0 ? 0 : Math.PI; m.userData.side = s; G.add(m); return m; }));
      // 塀。無傷・ひび・瓦礫の3つの姿を先に作り、当たるたびに置き替える
      this.walls = {}; for (const kind of ['plaster', 'bamboo']) { this.walls[kind] = []; for (let state = 0; state < 3; state++) { const g = new THREE.Group(), q = new Heap(g); COVER[kind](q.in(0, 0), state); yield* q.done(); this.walls[kind].push(g.children.map(o => { const im = new THREE.InstancedMesh(o.geometry, o.material, 16); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.count = 1; im.setMatrixAt(0, new THREE.Matrix4().makeScale(0.0005, 0.0005, 0.0005)); G.add(im); return im; })); } }
      spread(this, this.gap || 100); } };
    const COVER = {      // 前（敵の側）は -z。高さは volley.js の RULE.tall と同じ 1.15m、瓦礫は 0.35m
      plaster(H, k) {
        H.box('stone', 0xd8d0c4, 2, 0.32, 0.36, 0, 0, 0); if (k === 2) { H.box('plain', 0xd9d2c2, 0.5, 0.2, 0.24, -0.6, 0.28, 0, 0.1, 0.2, 0.12).box('plain', 0xe4ddce, 0.34, 0.13, 0.22, 0.35, 0.28, 0.02, 0, -0.3, -0.1); for (let i = 0; i < 16; i++) { const s = rnd(0.08, 0.24); H.box(i % 3 ? 'plain' : 'tile', i % 3 ? [0xe4ddce, 0xcfc6b4, 0xb49a78][i % 2 + (i % 5 === 0)] : 0xffffff, s, s * 0.5, s * 0.8, rnd(-1, 1), rnd(-0.01, 0.05), (i % 2 ? 1 : -1) * rnd(0.22, 0.6), rnd(-0.3, 0.3), rnd(0, 3), rnd(-0.3, 0.3)); } return; }
        H.box('plain', 0xece7da, 1.98, 0.64, 0.24, 0, 0.32, 0).box('wood', 0x5a4c40, 2, 0.07, 0.27, 0, 0.8, 0); for (const x of [-0.5, 0.5]) H.box('plain', 0x26211c, 0.13, 0.18, 0.25, x, 0.5, 0); const cap = (a, b, tip) => H.loft('tile', 0xffffff, [ring((b - a) / 2, 0.3, 0.92), ring((b - a) / 2, 0.3, 0.97), ring((b - a) / 2 - 0.02, 0.06, 1.15)].map(l => l.map(([x, y, z]) => [x + (a + b) / 2, y - (tip ? Math.max(0, x) * tip : 0), z])), true);
        if (!k) return cap(-1.04, 1.04); cap(-1.04, -0.32); cap(0.18, 1.04, 0.16); for (const [x, y, s] of [[-0.05, 0.62, 0.34], [-0.72, 0.42, 0.18], [0.66, 0.66, 0.2], [0.3, 0.38, 0.14]]) H.box('plain', 0x8d7655, s, s * 0.72, 0.26, x, y, 0, 0, 0, rnd(-0.4, 0.4)).box('plain', 0x4c3d2b, s * 0.5, s * 0.36, 0.27, x + 0.01, y + s * 0.16, 0, 0, 0, rnd(-0.6, 0.6)); for (let i = 0; i < 7; i++) { const s = rnd(0.06, 0.15); H.box('plain', 0xe4ddce, s, s * 0.5, s, rnd(-0.9, 0.9), 0, (i % 2 ? 1 : -1) * rnd(0.26, 0.5), 0, rnd(0, 3), 0); } },
      bamboo(H, k) {
        const tone = i => [0x9aa35a, 0x8a9450, 0xb0a868, 0x7d8a48][i % 4]; if (k === 2) { for (let i = 0; i < 13; i++) H.rod('plain', tone(i), 0.05, 0.05, rnd(0.7, 1.7), rnd(-0.5, 0.5), 0.05 + (i % 4) * 0.07, rnd(-0.32, 0.32), rnd(-0.12, 0.12), rnd(-0.5, 0.5), Math.PI / 2 + rnd(-0.14, 0.14), 7); return; }
        for (const x of [-0.72, -0.24, 0.24, 0.72]) for (let i = 0; i < 8; i++) { const a = i / 7 * TAU, r = i === 7 ? 0 : 0.155, cut = k && (i * 7 + Math.round(x * 10)) % 3 === 0 ? rnd(0.3, 0.7) : 0, l = 1.15 - cut - rnd(0, 0.05); H.rod('plain', tone(i + Math.round(x * 4 + 4)), 0.066, 0.063, l, x + Math.cos(a) * r, l / 2, Math.sin(a) * r, k ? rnd(-0.05, 0.05) : 0, 0, k ? rnd(-0.08, 0.08) : 0, 7); }      // 竹束。鉄砲の弾をそらす、竹の束
        for (const y of [0.3, 0.86]) { H.box('plain', 0x4a3a28, 1.96, 0.05, 0.05, 0, y, 0.24, 0, 0, k ? 0.05 : 0); for (const x of [-0.72, -0.24, 0.24, 0.72]) H.rod('plain', 0xc9b27c, 0.232, 0.232, 0.045, x, y, 0, 0, 0, 0, 12); } for (const x of [-0.6, 0.6]) H.rod('plain', 0x5a4632, 0.03, 0.03, 1.1, x, 0.48, 0.52, -0.55, 0, 0, 5); },
    };
    const spread = (L, gap) => { L.gap = gap; for (const m of L.halves || []) m.position.z = m.userData.side * gap / 2; };
    function siege(gap, solids) {      // 両軍の間と、塀の並びを合わせる。塀が崩れたときも、これを呼ぶ
      const L = LAND.siege, M4 = new THREE.Matrix4(), n = new Map(); if (gap !== L.gap || !L.set) { spread(L, gap); L.set = true; pitch(true); }
      for (const l of Object.values(L.walls).flat(2)) l.count = 0; for (const s of solids) { const ims = L.walls[s.kind][s.hp <= 0 ? 2 : s.hp <= s.full / 2 ? 1 : 0]; M4.makeRotationY(s.team ? Math.PI : 0).setPosition(s.x, 0, s.z); for (const im of ims) im.setMatrixAt(im.count++, M4); }
      for (const l of Object.values(L.walls).flat(2)) { l.visible = l.count > 0; l.instanceMatrix.needsUpdate = true; }
    }
    const lift = (G, l) => { const n = l.length; G.children.filter(o => o.isInstancedMesh && o.castShadow).slice(-2).forEach(im => { const m = new THREE.Matrix4(); for (let i = 0; i < n; i++) { im.getMatrixAt(i, m); m.elements[13] += l[i].h; im.setMatrixAt(i, m); } im.instanceMatrix.needsUpdate = true; }); };      // 石垣の上の松を、その高さまで持ち上げる

    /* ---------- 両軍の旗 ---------- */
    function banner(x, near, far, sign, color) {
      const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 4.4, 6), mat(0x4a3524)); pole.position.y = 2.2; const cg = new THREE.PlaneGeometry(0.75, 2.7, 6, 10); cg.translate(0.4, 0, 0); const m = mat(color, { side: THREE.DoubleSide });
      m.onBeforeCompile = s => { s.uniforms.wind = wind; s.uniforms.ph = { value: x }; s.vertexShader = 'uniform float wind; uniform float ph;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.z+=position.x*.28*sin(wind*4.+position.y*2.2+position.x*3.+ph);'); };
      const cloth = new THREE.Mesh(cg, m); cloth.position.y = 2.95; const mark = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.23, 24), new THREE.MeshBasicMaterial({ color: 0xf3e7d0, side: THREE.DoubleSide })); mark.position.set(0.4, 3.6, 0.06);
      g.add(pole, cloth, mark); g.rotation.y = rnd(-0.3, 0.3); g.traverse(o => o.castShadow = !!o.isMesh); scene.add(g); flag.push([g, x, near, far, sign]);
    }
    for (let i = -3; i <= 3; i++) for (const [sign, color] of [[-1, 0x9d2b22], [1, 0x2d4f7c]]) banner(i * 4.2 + rnd(-0.6, 0.6), 19.5 - Math.abs(i) * 0.9, FIELD + 6 - Math.abs(i) * 0.7, sign, color);
    const pitch = wide => { for (const [g, x, near, far, sign] of flag) { const X = here?.key === 'castle' && wide ? x * 0.72 : x, z = sign * (here?.key === 'siege' ? here.gap / 2 + 8 - Math.abs(x) * 0.12 : wide ? far : near); g.position.set(X, groundY(X, z), z); } };      // 旗を立てる。タイトルでは近く、戦場では外へ

    /* ---------- 切り替え。景色は、はじめて使うときに作り、作った後は残しておく ---------- */
    for (const k in LAND) LAND[k].key = k;
    const P_ = Object.fromEntries(Object.keys(LAND).map(k => [k, T.place(k)])), groundY = (x, z) => here ? here.land(x, z) : 0;
    const flameGeo = fuse([new THREE.ConeGeometry(0.17, 0.62, 7).translate(0, 0.31, 0)]), flameMat = [new THREE.MeshBasicMaterial({ color: 0xff8a2c, transparent: true, opacity: 0.85, depthWrite: false }), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95, depthWrite: false })];
    function* build(key) {
      const L = LAND[key], P = P_[key], G = L.group = new THREE.Group(), H = new Heap(G, P.land), out = { flames: [] }; G.visible = false; for (const s of P.solids) { PUT[s.kind]?.(H, s, out); yield; }
      yield* L.build(G, P, H, (x, z) => L.land(x, z)); yield* H.done(); L.flames = out.flames.flatMap(([x, y, z]) => [0, 1].map(i => { const m = new THREE.Mesh(flameGeo, flameMat[i]); m.position.set(x, y, z); m.userData = { i, ph: rnd(0, 6) }; G.add(m); return m; })); scene.add(G); L.built = true;
    }
    function show(key) { const L = LAND[key]; if (here === L) return; if (!L.built) for (const _ of L.job ??= build(key)); if (here) here.group.visible = false; here = L; L.group.visible = true; if (time) tint(); }      // 裏で作りかけなら、残りをここで作り切る

    /* 5つのステージを、タイトルや人物を選ぶ画面の裏で、先に用意しておく: 形を作る → 描き方の準備（シェーダー）を頼む → 1つずつ試しに描いて画像と形を送る。
       毎コマ呼ぶと、1回に 5ms ほどずつ進む。'rest' は「続きは次のコマで」の印 */
    const peek = new THREE.PerspectiveCamera(60, 1, 0.1, 500); peek.position.set(0, 30, 30); peek.lookAt(0, 0, 0);
    function tryOut(L, o, draw) {      // 部品 o だけを、画面の隅の4点に描いてみる。すぐ後に、いつもの絵で塗りつぶされる
      const rest = [...scene.children, ...L.group.children].map(q => [q, q.visible]), cull = o.frustumCulled, box = renderer.getViewport(new THREE.Vector4()), cut = renderer.getScissorTest(); for (const [q] of rest) if (!q.isLight) q.visible = false; L.group.visible = o.visible = true; o.frustumCulled = false;
      renderer.setScissorTest(false); renderer.setViewport(0, 0, 4, 4); renderer.shadowMap.needsUpdate = true; draw(scene, peek); renderer.shadowMap.needsUpdate = true; renderer.setViewport(box); renderer.setScissorTest(cut); o.frustumCulled = cull; for (const [q, v] of rest) q.visible = v;
    }
    let draw, can, want;
    const ahead = (function* () {
      while (true) {
        const { key } = Object.keys(LAND).filter(k => k === want && !LAND[k].ok).map(key => ({ key }))[0] || T.LIST.find(s => !LAND[s.key].ok) || (!LAND.siege.ok && { key: 'siege' }) || {}, L = LAND[key]; if (!L) return;
        L.job ??= build(key); while (!L.built) { L.job.next(); yield; }
        for (const o of L.group.children) { can(o); yield; } while (!L.group.children.every(o => can(o))) yield 'rest';
        for (const o of [...L.group.children]) { tryOut(L, o, draw); yield 'rest'; } L.ok = true;
      }
    })(); let busy = true;
    // draw: 場面を描く関数  can: 描く準備ができたかを聞く関数  want: 先に用意したいステージ。何かしたら true
    function prepare(...a) { [draw, can, want] = a; const t = performance.now(), was = busy; while (busy) { const r = ahead.next(); if (r.done) busy = false; else if (r.value === 'rest' || performance.now() - t > 5) break; } return was; }
    function update(clock) { wind.value = clock; if (!here) return; if (here.flow) here.flow.offset.set(Math.sin(clock * 0.3) * 0.02, clock * 0.11 % 1); for (const m of here.flames) { m.visible = wet < 0.9; const { i, ph } = m.userData, q = 1 - 0.85 * wet, k = 1 + 0.2 * Math.sin(clock * 13 + ph) + 0.12 * Math.sin(clock * 29 + ph * 2); m.scale.set((i ? 0.55 : 1) * q, (i ? 0.62 : 1) * k * q, (i ? 0.55 : 1) * q); m.rotation.y = clock * 2 + ph; } }
    return { siege, FIELD, wind, sun, hemi, aimSun, setTime, dry, glare, show, pitch, groundY, update, get key() { return here?.key; }, get time() { return time; }, get place() { return P_[here.key]; }, prepare, ok: k => !!LAND[k].ok, get ready() { return Object.keys(LAND).filter(k => LAND[k].ok); } };
  };
})(window);
