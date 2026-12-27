// ステージと時間帯のテスト。 node --test stages.test.cjs
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const S = require('./sim.js'), T = require('./stages.js');
const DT = 1 / 120, KEYS = T.LIST.map(s => s.key);
const only = (...solids) => ({ solids });      // 試験用の置き場所
function run(w, sec, fa = () => ({}), fb = () => ({})) { const out = []; for (let i = 0, t = 0; t < sec; t += DT, i++) { S.step(w, fa(i, t), fb(i, t), DT); out.push(...w.events.splice(0)); } return out; }
function pair(place, ax, az, bx, bz, weapon = 'katana', bw = 'katana') { const w = S.createFight(T.seeded(3), { kind: 'samurai', weapon }, { kind: 'samurai', weapon: bw }, 0, place); Object.assign(w.a, { x: ax, z: az }); Object.assign(w.b, { x: bx, z: bz }); return w; }
const face = (f, o) => Math.atan2(f.x - o.x, f.z - o.z);

test('ステージは、平原・森・城・河原・村の5つ', () => {
  assert.deepEqual(T.LIST.map(s => s.name), ['Plains', 'Forest', 'Castle', 'Riverside', 'Village']);
  assert.deepEqual(T.LIST.map(s => s.id), ['A', 'B', 'C', 'D', 'E']); assert.equal(new Set(KEYS).size, 5);
  for (const s of T.LIST) assert.ok(T.timeOf(s.thumb), s.name);
});
test('時間帯に夜はない。どれも日が地平線より上にある', () => {
  assert.equal(T.TIMES.length, 6); for (const t of T.TIMES) { assert.ok(!/night|midnight/i.test(t.key + t.name + t.when), t.name); assert.ok(t.sun[1] > 0.2 && t.lampK > 2, t.name); }
});
test('時間帯のくじは、続けて同じにならず、どれも同じくらい出る', () => {
  const r = T.seeded(1), n = {}; let last = 'sunset'; for (let i = 0; i < 6000; i++) { const k = T.drawTime(r, last); assert.notEqual(k, last); n[k] = (n[k] || 0) + 1; last = k; }
  for (const t of T.TIMES) assert.ok(n[t.key] > 850 && n[t.key] < 1150, `${t.key} ${n[t.key]}`);
  assert.ok(T.timeOf(T.drawTime(() => 1, 'noon')));      // 乱数が端の値でも、はみ出さない
});
test('画面に出る名前と説明は、すべて英語', () => {
  for (const s of [...T.LIST.flatMap(s => [s.name, s.text]), ...T.TIMES.flatMap(t => [t.name, t.when])]) assert.match(s, /^[\x20-\x7e]+$/);
});
test('戦場の広さは、ルールの側と同じ', () => assert.equal(T.ARENA, S.CFG.arena));
test('両軍の並ぶ所には何も置かれず、障害物は戦場の中に収まる', () => {
  for (const k of KEYS) for (const s of T.place(k).solids) {
    const X = s.r || s.hx, Z = s.r || s.hz; assert.ok(X > 0 && Z > 0 && s.h > 0.3, `${k} ${s.kind}`);
    assert.ok(Math.hypot(Math.abs(s.x) + (s.r ? 0 : X), Math.abs(s.z) + (s.r ? 0 : Z)) + (s.r || 0) < T.ARENA - 0.6, `${k} ${s.kind} ${s.x},${s.z}`);
    for (let x = -7.5; x <= 7.5; x += 0.5) for (const g of [-1, 1]) for (let z = 4; z <= 9.5; z += 0.5) assert.ok(T.gap(s, x, z * g) > 0.3, `${k} ${s.kind} が開始位置 ${x},${z * g} にある`);
  }
});
test('兵を20人ずつ出しても、始まったときに障害物へ重なる者はいない', () => {
  for (const k of KEYS) { const p = T.place(k), w = S.createFight(T.seeded(2), {}, {}, S.SIZE.max, p); for (const f of w.all) for (const s of p.solids) assert.ok(T.gap(s, f.x, f.z) > 0.3, `${k} ${f.id} ${s.kind}`); for (const f of w.all) assert.ok(T.inSpawn(f.x, f.z) && !T.inRiver(p.river, f.x, f.z), `${k} ${f.id}`); }
});
test('城と村は、どちらの軍から見ても同じ形', () => {
  for (const k of ['castle', 'village']) { const l = T.place(k).solids; for (const s of l) assert.ok(l.some(q => q.kind === s.kind && Math.abs(q.x + s.x) < 0.01 && Math.abs(q.z + s.z) < 0.01) || Math.hypot(s.x, s.z) < 5, `${k} ${s.kind} ${s.x},${s.z}`); }
});
test('人は障害物に入れない', () => {
  for (const s of [{ x: 0, z: 0, r: 0.4, h: 5 }, { x: 0, z: 0, hx: 2, hz: 1, h: 3 }]) {
    const w = pair(only(s), 0.1, 4, 0, -20); let near = 9; run(w, 3, () => { near = Math.min(near, T.gap(s, w.a.x, w.a.z)); return { mz: 1, yaw: 0 }; }); assert.ok(near > S.CFG.radius, String(near)); }
});
test('刀は、木や壁の向こうには届かない。どければ届く', () => {
  const wall = { x: 0, z: 0, hx: 2, hz: 0.1, h: 3 }, cut = p => { const w = pair(p, 0, 0.8, 0, -0.8); return run(w, 0.6, i => ({ pressed: i === 0, released: i === 1, dir: 'down', yaw: 0 })).some(e => e.type === 'hit'); };
  assert.equal(cut(only(wall)), false); assert.equal(cut(only()), true);
});
test('矢と弾は、木に当たって止まる。低い丸太は飛び越える', () => {
  for (const weapon of ['bow', 'gun']) { const go = h => { const w = pair(only({ x: 0, z: 0, r: 0.5, h }), 0, 4, 0, -4, weapon); return run(w, 3, (i, t) => ({ pressed: i === 0, held: t < 1.6, released: Math.abs(t - 1.6) < DT / 2, dir: 'shoot', yaw: 0, pitch: 0.02 })); };
    const tall = go(6), low = go(0.5); assert.ok(tall.some(e => e.type === 'land' && e.wall && e.y > 0.5), weapon); assert.ok(!tall.some(e => e.type === 'hit'), weapon); assert.ok(low.some(e => e.type === 'hit'), weapon + ' 低い丸太'); }
});
test('火薬の爆発は、壁の向こうには届かない', () => {
  const boom = p => { const w = pair(p, 0, 9, 0, -1); w.things.push({ id: 99, kind: 'powder', by: 'player', t: 1.55, x: 0, y: 0.06, z: 1, vx: 0, vy: 0, vz: 0, down: true }); run(w, 0.5); return w.b.hp; }, full = boom(only({ x: 0, z: 0, hx: 3, hz: 0.2, h: 3 }));
  assert.ok(boom(only()) < full);
});
test('川の中では遅くなり、体についた火が消える', () => {
  const p = T.place('river'), walk = x => { const w = pair(p, x, 9, -20, -9); let v = 0; run(w, 0.8, () => { v = Math.hypot(w.a.vx, w.a.vz); return { mz: -1, yaw: 0 }; }); return [v, w.a.wade]; };
  const free = pair(only(), 0, 9, -20, -9); let v0 = 0; run(free, 0.8, () => { v0 = Math.hypot(free.a.vx, free.a.vz); return { mz: -1, yaw: 0 }; });
  const [v, wade] = walk(T.riverX(p.river, 9)); assert.ok(wade); assert.ok(v < v0 * 0.75 && v > v0 * 0.55, `${v} / ${v0}`);
  const w = pair(p, T.riverX(p.river, 9), 9, -20, -9); w.a.burnT = 5; run(w, 0.1); assert.equal(w.a.burnT, 0);
});
test('平原には障害物も川もなく、これまでと同じ戦いになる', () => {
  const p = T.place('plains'); assert.equal(p.solids.length, 0); assert.equal(p.river, undefined);
  const go = place => { const r = T.seeded(8), w = S.createFight(r, {}, {}, 4, place), A = S.brain('normal'), B = S.brain('hard', undefined, true); for (let i = 0; i < 900 && !w.over; i++) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60, w), S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); w.events.length = 0; } return w.all.map(f => [f.x, f.z, f.hp]); };
  assert.deepEqual(go(p), go(undefined));
});
for (const k of KEYS) test(`${k}: 敵は、どこからでも障害物をよけて相手のところまで来る`, () => {
  const p = T.place(k), r = T.seeded(21), free = () => { for (;;) { const a = r() * 6.283, q = Math.sqrt(r()) * 23, o = { x: Math.sin(a) * q, z: Math.cos(a) * q }; if (!p.solids.some(b => T.gap(b, o.x, o.z) < 0.5)) return o; } };
  for (let i = 0; i < 40; i++) { const w = pair(p, 0, 0, 0, 0), b = S.brain('normal', undefined, true), A = free(), B = free(); Object.assign(w.a, A, { floor: 1 }); Object.assign(w.b, B); let t = 0; for (; t < 14; t += 1 / 60) { S.step(w, {}, S.think(b, w.b, w.a, r, 1 / 60, w), 1 / 60); w.events.length = 0; if (S.dist(w.a, w.b) < 2.1 && S.clear(w, w.b, w.a)) break; } assert.ok(t < 14, `${JSON.stringify(B)} → ${JSON.stringify(A)}`); }
});
test('視点の補助は、壁に隠れた敵をすぐには追わない。誰も見えなければ、少し待ってから振り向く', () => {
  const see = (p, n) => { const w = pair(p, 0, 5, 0.6, -5), look = { yaw: 0, pitch: 0 }, sight = {}; for (let i = 0; i < n; i++) S.gaze(sight, w, w.a, look, 1 / 60); return sight.mark; }, wall = only({ x: 0, z: 0, hx: 4, hz: 0.3, h: 4 });
  assert.equal(see(only(), 6), 'enemy'); assert.equal(see(wall, 6), null); assert.equal(see(wall, 240), 'enemy');
});
test('景色の側は、すべてのステージと障害物の描き方を持っている', () => {
  const src = fs.readFileSync(path.join(__dirname, 'scenery.js'), 'utf8'); for (const k of KEYS) assert.match(src, new RegExp(`\\n      ${k}: \\{ earth:`), k);
  for (const kind of new Set(KEYS.flatMap(k => T.place(k).solids.map(s => s.kind)))) assert.ok(new RegExp(`\\n      (log, )?${kind}\\(H, s`).test(src) || src.includes(`'${kind}'`) || kind === 'log', kind);
});

/* ---------- 坂のある森 ---------- */
const woods = T.place('forest'), H = woods.land, plain = { solids: [] }, incline = { solids: [], land: (x, z) => 0.3 * z };      // incline: 奥（-z）へ下る、同じ傾きの坂
test('高さがあるのは森だけ。ほかのステージは平ら', () => { for (const k of KEYS) assert.equal(typeof T.place(k).land, k === 'forest' ? 'function' : 'undefined', k); });
test('森の地形は点対称で、坂の条件はどちらの軍にも同じ。急すぎる所はない', () => {
  let steep = 0, lo = 9, hi = -9; for (let x = -24; x <= 24; x += 0.5) for (let z = -24; z <= 24; z += 0.5) {
    if (Math.hypot(x, z) > T.ARENA) continue; const y = H(x, z); assert.ok(Math.abs(y - H(-x, -z)) < 1e-9); lo = Math.min(lo, y); hi = Math.max(hi, y); steep = Math.max(steep, Math.hypot(H(x + 0.1, z) - H(x - 0.1, z), H(x, z + 0.1) - H(x, z - 0.1)) / 0.2);
  }
  assert.ok(steep > 0.3 && steep < 0.45, `傾き ${steep}`); assert.ok(hi - lo > 3, `高低差 ${hi - lo}`);
});
test('登りは遅く、下りは少し速い。横切るときは変わらない', () => {
  const run = (inp, place) => { const w = pair(place, 0, 0, 20, 20); for (let i = 0; i < 120; i++) S.step(w, { yaw: 0, ...inp }, {}, DT); return Math.hypot(w.a.x, w.a.z); }, rate = inp => run(inp, incline) / run(inp, plain);
  const down = rate({ mz: 1 }), up = rate({ mz: -1 }), side = rate({ mx: 1 }); assert.ok(up > 0.76 && up < 0.82, `登り ${up}`); assert.ok(down > 1.08 && down < 1.13, `下り ${down}`); assert.ok(Math.abs(side - 1) < 0.01, `横 ${side}`);
});
test('走っても、足は地面から離れない。跳べば離れ、また地面に戻る', () => {
  const w = pair(woods, -6, 14, 20, 10), off = () => Math.abs(w.a.y - H(w.a.x, w.a.z)); for (let i = 0; i < 480; i++) { S.step(w, { yaw: 0, mz: 1, mx: Math.sin(i / 40) }, {}, DT); assert.ok(off() < 1e-9, `${i}コマ目 ${off()}`); }
  let top = 0; for (let i = 0; i < 200; i++) { S.step(w, { yaw: 0, mz: 1, jump: i === 0 }, {}, DT); top = Math.max(top, S.hop(w.a)); } assert.ok(top > 0.5, `高さ ${top}`); assert.equal(S.hop(w.a), 0);
});
test('矢と弾は、坂の地面で止まる。登り坂では近くに、下り坂では遠くに落ちる', () => {
  const gentle = { solids: [], land: (x, z) => 0.05 * z }, fall = (weapon, place, yaw, pitch) => { const w = pair(place, 0, 0, 20, 3, weapon); for (let i = 0; i < 900; i++) { S.step(w, { yaw, pitch, pressed: i === 0, released: i === 260 }, {}, DT); const e = w.events.splice(0).find(q => q.type === 'land'); if (e) return e; } };
  for (const weapon of ['bow', 'gun']) { const [down, up] = [0, Math.PI].map(yaw => { const e = fall(weapon, gentle, yaw, -0.09); assert.ok(e && Math.abs(e.y - 0.05 * e.z) < 1e-9, `${weapon} ${yaw}`); return Math.hypot(e.x, e.z); }), flat = Math.abs(fall(weapon, plain, 0, -0.09).z); assert.ok(up < flat - 2 && down > flat + 2, `${weapon} 登り${up} 平ら${flat} 下り${down}`); }
});
test('投げた物は、坂でも狙った地面に落ちる', () => {
  for (const [yaw, k] of [[0, -0.3], [Math.PI, 0.3], [Math.PI / 2, 0]]) for (const D of [3, 5, 7]) {
    const w = S.createFight(() => 0.5, { items: { oil: 1 } }, {}, 0, incline); Object.assign(w.a, { x: 0, z: 0 }); Object.assign(w.b, { x: 20, z: 8 });
    for (let i = 0; i < 240; i++) S.step(w, { yaw, pitch: Math.atan2(k * D - 1.6, D), item: i === 0 ? 'oil' : undefined }, {}, DT); assert.equal(w.zones.length, 1, `${yaw} ${D}m`); const q = Math.hypot(w.zones[0].x, w.zones[0].z); assert.ok(Math.abs(q - D) < 0.4, `向き${yaw.toFixed(1)} ${D}m → ${q}`);
  }
});
test('丘の頂は、向こう側を隠す。谷ごしなら見える', () => {
  const hill = { solids: [], land: (x, z) => 2.4 * Math.exp(-z * z / 16) }, vale = { solids: [], land: (x, z) => 2.4 * (1 - Math.exp(-z * z / 16)) }, see = p => { const w = pair(p, 0, 9, 0, -9); return S.clear(w, w.a, w.b); };
  assert.equal(see(plain), true); assert.equal(see(hill), false); assert.equal(see(vale), true);
});
test('森でも、敵は坂を越えて近づき、戦いは決着する', () => {
  for (let s = 1; s <= 6; s++) { const r = T.seeded(s * 31), w = S.createFight(r, {}, {}, 4, woods), A = S.brain('hard'), B = S.brain('hard', undefined, true); let i = 0; for (; i < 60 * 120 && !w.over; i++) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60, w), S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); w.events.length = 0; for (const f of w.all) assert.ok(f.y >= f.g - 1e-9 && f.g === H(f.x, f.z), f.id); } assert.ok(w.over, `${s}番目`); }
});
test('景色は、どのステージも最後まで組み立つ（3Dの部品は、何をしても壊れない代役で試す）', () => {
  // 代役: 呼んでも、new しても、中を見ても、また代役が返る。数として見ると 3
  const fake = () => { const own = {}; return new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 3 : k === Symbol.iterator ? function* () {} : k === 'then' ? undefined : k in own ? own[k] : own[k] = k === 'built' ? false : fake(), set: (_, k, v) => (own[k] = v, true), apply: () => fake(), construct: () => fake(), has: () => true }); };
  const src = fs.readFileSync(path.join(__dirname, 'scenery.js'), 'utf8'), root = {}; new Function('window', 'document', 'globalThis', 'self', src)(root, fake(), root, root); assert.equal(typeof root.Scenery, 'function');
  const land = root.Scenery({ THREE: fake(), S, T, renderer: fake(), scene: fake() }); for (const k of KEYS) { land.show(k); assert.equal(land.key, k); assert.ok(Number.isFinite(+land.groundY(3, 4)), k); }
});
