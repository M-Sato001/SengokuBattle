// 銃撃戦のテスト: node --test volley.test.cjs
const test = require('node:test'), assert = require('node:assert/strict'), S = require('./sim.js'), V = require('./volley.js'), DT = 1 / 60;
const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const war = (o = {}, seed = 7) => V.create(seeded(seed), o), still = w => { for (const f of w.all) f.mind = null; return w; };
const run = (w, sec, ia = () => ({}), see) => { const ev = []; for (let i = 0; i < sec / DT; i++) { V.step(w, { yaw: w.a.yaw, pitch: w.a.pitch, ...ia(w, i) }, DT); for (const e of w.events.splice(0)) { ev.push(e); see?.(e, w); } } return ev; };
const face = (f, o, y = 0) => ({ yaw: Math.atan2(f.x - o.x, f.z - o.z), pitch: Math.atan2(o.y + S.MARK - S.DUCK.body * o.low + y - S.eyeOf(f) - f.y, S.dist(f, o)) });
const down = (w, f) => { f.hp = 0; f.state = 'dead'; f.t = 0; };

test('両軍は8人ずつ。全員が同じ身分・同じ体力で、持ち物の合計も同じ', () => {
  for (const kind of V.KINDS) { const w = war({ kind }), team = t => w.all.filter(f => f.team === t), bag = t => team(t).reduce((o, f) => { for (const k in f.items) if (f.items[k]) o[k] = (o[k] || 0) + f.items[k]; return o; }, {});
    assert.equal(team(0).length, 8); assert.equal(team(1).length, 8); assert.ok(w.all.every(f => f.kind === kind && f.hp === S.CLASSES[kind].hp && !f.lead)); assert.deepEqual(bag(0), bag(1)); assert.deepEqual(Object.keys(bag(0)).sort(), ['hoshii', 'hyoro', 'smoke', 'ume']);
    for (const t of [0, 1]) assert.equal(team(t).filter(f => f.weapon === 'gun').length + team(t).filter(f => f.weapon === 'bow').length, 8); }
});
test('両軍の列は選んだ間だけ離れ、1人に1枚ずつ塀がある', () => {
  for (const gap of [50, 100]) { const w = war({ gap }); assert.equal(Math.abs(w.a.z - w.b.z), gap); assert.equal(w.solids.length, 16); assert.ok(w.all.every(f => !V.bare(w, f))); }
});
test('敵の組頭を倒しても終わらず、全滅で決着する', () => {
  const w = still(war()); down(w, w.b); run(w, 0.5); assert.ok(!w.over); for (const f of w.all) if (f.team) down(w, f); const ev = run(w, 0.1); assert.equal(w.winner, 'player'); assert.equal(ev.filter(e => e.type === 'end').length, 1);
});
test('倒れると少し後に、近くの味方に乗り移る。最後の1人が倒れたら負け', () => {
  const w = still(war()), near = w.all.filter(f => !f.team && f !== w.a).sort((p, q) => S.dist(p, w.a) - S.dist(q, w.a))[0], hp = near.hp = 77; down(w, w.a); assert.ok(!run(w, V.RULE.next - 0.2).some(e => e.type === 'takeover'));
  const e = run(w, 0.4).find(e => e.type === 'takeover'); assert.equal(e.from, near.id); assert.equal(w.a.hp, hp); assert.equal(w.a.x, near.x); assert.equal(V.left(w, 0), 7); assert.ok(!w.all.includes(near));
  for (let i = 0; i < 7; i++) { assert.ok(!w.over); down(w, w.a); run(w, V.RULE.next + 0.2); } assert.equal(w.winner, 'enemy');
});
test('銃は、塀の陰に伏せた相手には当たらず、立った相手には当たる。塀は撃たれ続けると崩れる', () => {
  for (const gap of [50, 100]) { const go = (low, n) => { const w = still(war({ gap })), o = w.b, b = w.solids.find(b => b.team && Math.abs(b.x - o.x) < 0.1); w.a.x = o.x; let hit = 0, broke = 0;
    for (let i = 0; i < n; i++) { w.a.loads.gun = 1; o.hp = 999; const ev = run(w, 2.6, (w, i) => { o.low = low; if (!low) { o.state = 'ready'; o.dir = 'shoot'; o.t = 0; } return { ...face(w.a, o, low ? -0.2 : 0), pressed: i === 0, released: i > 100 }; }); hit += ev.filter(e => e.type === 'hit').length; broke += ev.filter(e => e.type === 'crumble').length; } return { hit, broke, b }; };
    const up = go(0, 6), hid = go(1, 6); assert.ok(up.hit >= 5, `${gap}m 立っている ${up.hit}`); assert.equal(hid.hit, 0, `${gap}m 伏せている ${hid.hit}`); assert.ok(hid.b.hp < hid.b.full); const long = go(1, 16); assert.equal(long.broke, 1); assert.equal(long.b.h, V.RULE.rubble); assert.ok(long.hit > 0, '崩れた後は当たる'); }
});
test('弓は山なりに飛び、塀の陰の相手にも届く', () => {
  const w = still(war({ arm: 'bow' })), o = w.b; w.a.x = o.x; let hit = 0; for (let i = 0; i < 14; i++) { o.hp = 999; hit += run(w, 5, (w, i) => ({ ...face(w.a, o), yaw: 0, pitch: Math.atan2(1.05 - S.EYE, 100), pressed: i === 0, released: i > 100 })).filter(e => e.type === 'hit').length; } assert.ok(hit >= 3 && hit < 14, `${hit}/14`);
});
test('立ち上がりきるまでは放てず、放つと伏せる。受けと跳躍はない', () => {
  const w = still(war()); let low = null; run(w, 3, (w, i) => ({ pressed: i === 0, released: true, guard: true, jump: true }), (e, w) => { if (e.type === 'shoot') low = w.a.low; }); assert.ok(low !== null && low <= 0.05); assert.equal(w.a.low, 1); assert.equal(w.a.guard, false); assert.equal(w.a.y, 0);
});
test('煙玉は煙を張り、向こうの敵を狙えなくする。しばらくすると消える', () => {
  const w = still(war()), look = { yaw: 0, pitch: 0 }; assert.ok(V.aim(w, look)); const ev = run(w, 3, (w, i) => ({ yaw: 0, pitch: 0.1, item: i === 0 ? 'smoke' : undefined })); assert.equal(ev.filter(e => e.type === 'smoke').length, 1); assert.equal(w.a.items.smoke, V.BAG.lead.smoke - 1);
  const s = w.smokes[0]; w.a.x = s.x; const o = w.all.find(f => f.team && Math.abs(f.x - s.x) < 1.2); assert.ok(S.veiled(w, w.a, o)); assert.notEqual(V.aim(w, look), o.id); run(w, S.ITEMS.smoke.life); assert.equal(w.smokes.length, 0); assert.ok(!S.veiled(w, w.a, o));
});
test('頭脳どうしで戦わせると、必ず決着する。体力が減れば食べ、道具は落とさない', () => {
  for (const [kind, gap] of [['samurai', 100], ['ashigaru', 50]]) { const w = war({ kind, gap }, 11), n = {}; while (!w.over && w.time < 400) { V.step(w, w.mind(w, w.a, DT), DT); for (const e of w.events.splice(0)) n[e.type] = (n[e.type] || 0) + 1; assert.equal(w.loot.length, 0); } assert.ok(w.over, kind); assert.ok(w.time > 30 && w.time < 300, `${w.time}`); assert.ok(n.eat > 0 && n.crumble > 0); }
});
test('ふつうの合戦には、銃撃戦の決まりが入らない', () => {
  const w = S.createFight(seeded(1), { kind: 'samurai', weapon: 'bow' }, { kind: 'samurai', weapon: 'katana' }, 3); assert.ok(!w.war && !w.smokes && !w.sight); assert.ok(w.all.every(f => f.low === 0 && !f.items.smoke)); assert.ok(w.a.lead && w.b.lead); assert.match(S.ITEMS.smoke.name, /^[A-Za-z ]+$/);
});
