const test = require('node:test');
const assert = require('node:assert');
const S = require('./sim.js');
const DT = 1 / 120;

function seeded(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function duel(gap = 1.7) {
  const w = S.createFight(() => 0.5); w.a.z = gap / 2; w.b.z = -gap / 2; return w;
}
function run(w, sec, fa = {}, fb = {}) {
  if (typeof fa !== 'function') { const v = fa; fa = () => v; } if (typeof fb !== 'function') { const v = fb; fb = () => v; }
  const out = []; let i = 0;
  for (let t = 0; t < sec; t += DT, i++) { S.step(w, fa(i, t), fb(i, t), DT); out.push(...w.events.map(e => ({ ...e, at: t }))); w.events.length = 0; }
  return out;
}
const tap = dir => i => ({ pressed: i === 0, released: i === 1, dir });
const types = ev => ev.map(e => e.type);

test('マウスの向きが斬る向きになる', () => {
  assert.equal(S.swingDir(-30, 5, 10), 'left'); assert.equal(S.swingDir(30, 5, 10), 'right');
  assert.equal(S.swingDir(3, 30, 10), 'down'); assert.equal(S.swingDir(3, -30, 10), 'up');
  assert.equal(S.swingDir(2, 2, 10), null);
});
test('素早いクリックで、どの向きも正面の相手に一度だけ当たる', () => {
  for (const d of Object.keys(S.SWING).filter(d => d !== 'shoot' && !S.WEAPONS.spear.combo.includes(d))) {
    const ev = run(duel(), 0.6, tap(d));
    assert.deepEqual(types(ev), ['swing', 'hit'], d); assert.equal(ev[0].dir, d);
  }
});
test('向きなしのクリックは袈裟斬り', () => assert.equal(run(duel(), 0.4, tap(null))[0].dir, 'diag'));
test('間合いの外と背後には当たらない', () => {
  assert.deepEqual(types(run(duel(3), 0.6, tap('left'))), ['swing']);
  const w = duel(); w.a.yaw = Math.PI; assert.deepEqual(types(run(w, 0.6, tap('left'))), ['swing']);
});
test('左右は斜めの相手に当たり、縦は当たらない', () => {
  for (const [d, n] of [['left', 2], ['right', 2], ['down', 1], ['up', 1]]) {
    const w = duel(); w.a.yaw = 0.7; assert.equal(run(w, 0.6, tap(d)).length, n, d);
  }
});
test('押している間は斬らず、離すと斬る', () => {
  const ev = run(duel(), 1.5, i => ({ pressed: i === 0, released: i === 120, dir: 'left' }));
  assert.equal(ev[0].type, 'swing'); assert.ok(ev[0].at >= 0.99);
});
test('上から下は重く、下から上は軽い', () => {
  const amt = d => run(duel(), 0.6, tap(d)).find(e => e.type === 'hit').amount;
  assert.ok(amt('down') > amt('left') && amt('left') > amt('up'));
});
test('受け: 正面は防ぎ、背後は防げない', () => {
  const g = (i, t) => ({ guard: true });
  const w = duel(); run(w, 0.5, undefined, g);
  assert.ok(types(run(w, 0.6, tap('left'), g)).includes('block')); assert.equal(w.b.hp, 160);
  const v = duel(); v.b.yaw = 0; run(v, 0.5, undefined, g);
  assert.ok(types(run(v, 0.6, tap('left'), g)).includes('hit'));
});
test('直前に受けると弾き返し、相手がよろめく', () => {
  const w = duel(); const ev = run(w, 0.4, tap('left'), (i, t) => ({ guard: t > 0.12 }));
  assert.ok(types(ev).includes('parry')); assert.equal(w.a.state, 'stagger'); assert.equal(w.b.hp, 160);
});
test('弾き返した直後は、受けを押したままでもすぐ反撃が当たる', () => {
  for (const gap of [1.3, 1.7, 2.0]) {
    const w = duel(gap); let parried = null, clicked = false;
    const ev = run(w, 0.8, tap('left'), (i, t) => {
      if (parried === null && w.a.state === 'stagger') parried = t;
      const click = parried !== null && !clicked; if (click) clicked = true;
      return { guard: t > 0.12, pressed: click, released: click, combo: true };
    });
    const hit = ev.find(e => e.type === 'hit'); assert.ok(hit && hit.by === 'enemy', `間合い ${gap}`);
    assert.ok(hit.at - parried < 0.2, `${hit.at - parried}秒`); assert.equal(w.b.hp, 160);
  }
});
test('斬った隙を受けで消して弾いても、待たずに反撃できる', () => {
  const w = duel(12); run(w, S.CFG.windup + S.CFG.strike + 0.04, tap('diag')); assert.ok(w.a.lock > S.CFG.recover * 0.5);
  w.a.x = 0; w.a.z = 0.85; w.b.x = 0; w.b.z = -0.85; w.b.state = 'strike'; w.b.dir = 'left'; w.b.t = 0; w.b.hitDone = false;
  const ev = run(w, 0.4, (i, t) => ({ guard: true, pressed: i === 14, released: i === 14, combo: true }));
  assert.ok(types(ev).includes('parry')); assert.ok(ev.find(e => e.type === 'hit' && e.by === 'player'));
});
test('受けを押したままでもクリックで斬れ、斬った後は受けに戻る', () => {
  for (const at of [40, 70, 100]) {
    const w = duel(); run(w, 0.5, undefined, () => ({ guard: true }));
    const ev = run(w, 1.4, tap('left'), i => ({ guard: true, pressed: i === at, released: i === at, combo: true }));
    assert.ok(types(ev).includes('block')); const s = ev.find(e => e.type === 'swing' && e.by === 'enemy');
    assert.ok(s && Math.abs(s.at - at * DT - S.CFG.windup) < 0.03, `クリックから ${s && s.at - at * DT}秒`);
    assert.ok(ev.some(e => e.type === 'hit' && e.by === 'enemy')); assert.ok(w.b.guard);
  }
});
test('受けを押したまま連打しても、斬る間隔は縮まない', () => {
  const w = duel(12); const s = run(w, 3, i => ({ guard: true, pressed: i % 12 === 0, released: i % 12 === 0, combo: true })).filter(e => e.type === 'swing');
  assert.ok(s.length >= 4); for (let i = 1; i < s.length; i++) assert.ok(s[i].at - s[i - 1].at >= S.CFG.strike + S.CFG.recover + S.CFG.windup - 0.03);
});
test('構えた後に受けを押すと、斬るのをやめて受ける', () => {
  const w = duel(12); const ev = run(w, 0.6, i => ({ pressed: i === 0, released: i === 0, guard: i > 8 }));
  assert.equal(ev.length, 0); assert.ok(w.a.guard);
});
test('受けの連打では弾き返せない', () => {
  const w = duel(); run(w, 0.5, undefined, () => ({ guard: true })); run(w, 0.1);
  const ev = run(w, 0.5, tap('left'), (i, t) => ({ guard: t > 0.1 }));
  assert.ok(types(ev).includes('block'));
});
test('3秒以内に3回受けると崩れる', () => {
  const w = duel(); const g = () => ({ guard: w.b.state !== 'stagger' }); run(w, 0.5, undefined, g);
  let all = [];
  for (let k = 0; k < 3; k++) { w.a.z = 0.85; w.b.z = -0.85; w.a.kz = w.b.kz = 0; all.push(...types(run(w, 0.75, tap('left'), g))); }
  assert.deepEqual(all.filter(t => t !== 'swing'), ['block', 'block', 'break']);
});
test('回避: 押した向きへ約2m滑り、入力なしなら後ろへ下がる', () => {
  for (const [inp, x, z] of [[{ mx: 1 }, 1, 0], [{ mx: -1 }, -1, 0], [{ mz: 1 }, 0, -1], [{}, 0, 1]]) {
    const w = duel(8), z0 = w.a.z; run(w, S.CFG.dodgeTime, i => ({ ...inp, dodge: i === 0 }));
    const dx = w.a.x, dz = w.a.z - z0; assert.ok(Math.hypot(dx, dz) > 1.7 && Math.hypot(dx, dz) < 2.6, `${dx},${dz}`);
    assert.ok(dx * x + dz * z > 1.7);
  }
});
test('回避した瞬間の斬撃は当たらず、遅れると当たる', () => {
  const at = t0 => { const w = duel(1.3); return types(run(w, 0.5, tap('left'), (i, t) => ({ mz: 1, dodge: Math.abs(t - t0) < DT / 2 }))); };
  assert.ok(at(0.15).includes('evade') && !at(0.15).includes('hit')); assert.ok(at(0.45).includes('hit'));
});
test('回避は連発できず、斬っている最中とよろめき中は出せない', () => {
  const w = duel(12); const ev = run(w, S.CFG.dodgeRest - 0.05, () => ({ dodge: true })); assert.equal(ev.filter(e => e.type === 'dodge').length, 1);
  const v = duel(12); run(v, 0.2, tap('left')); assert.equal(v.a.state, 'strike');
  assert.equal(run(v, 0.05, () => ({ dodge: true })).filter(e => e.type === 'dodge').length, 0);
  const u = duel(12); u.a.state = 'stagger'; u.a.stun = 1; assert.equal(run(u, 0.3, () => ({ dodge: true })).length, 0);
});
test('回避や受けで、次の斬撃は早まらない', () => {
  const w = duel(12); const ev = run(w, 1.5, i => ({ pressed: i === 0 || i === 75, released: i === 0 || i === 75, dodge: i === 42 }));
  const s = ev.filter(e => e.type === 'swing'); assert.equal(s.length, 2); assert.ok(ev.some(e => e.type === 'dodge'));
  assert.ok(s[1].at - s[0].at >= S.CFG.strike + S.CFG.recover + S.CFG.windup - 0.03);
});
test('クリックを続けると袈裟、横、縦の順に斬る', () => {
  const w = duel(9), at = new Set([0, 90, 180, 270].map(Number));
  const ev = run(w, 3.2, i => ({ pressed: at.has(i), released: at.has(i), combo: true }));
  assert.deepEqual(ev.filter(e => e.type === 'swing').map(e => e.dir), ['diag', 'right', 'down', 'diag']);
  const v = run(w, 2.5, i => ({ pressed: i === 200, released: i === 200, combo: true })); assert.equal(v[0].dir, 'diag');
});
test('斬った直後でも受けられるが、受けで次の斬撃は早まらない', () => {
  const w = duel(9); const guards = []; let first = null;
  const ev = run(w, 1.5, (i, t) => { if (w.a.guard && first === null) first = t; return { pressed: i === 0 || i === 48, released: i === 0 || i === 48, combo: true, guard: t > 0.3 && t < 0.39 }; });
  assert.ok(first < 0.36, `受け開始 ${first}`);
  const s = ev.filter(e => e.type === 'swing'); assert.equal(s.length, 2);
  assert.ok(s[1].at - s[0].at >= S.CFG.strike + S.CFG.recover + S.CFG.windup - 0.03);
});
test('雷: 札は飛ばず、詠み終わった瞬間に、狙った先へ落ちる', () => {
  const T = S.WAKA.findIndex(k => k.name === 'Thunder'), field = (o = {}, foe = {}) => { const w = S.createFight(seeded(3), { kind: 'kuge', weapon: 'fan' }, { kind: 'samurai', ...foe }); Object.assign(w.a, { x: 0, z: 8, yaw: 0, pitch: 0 }); Object.assign(w.b, { x: 0, z: -8, yaw: Math.PI, hp: 900 }, o); w.a.turn[0] = 1; return w; };
  const cast = (w, inp = {}, foe) => { const L = []; for (let i = 0; i < 90; i++) { S.step(w, { yaw: 0, pitch: 0, ...inp, spell: i === 0 ? 0 : undefined }, foe ? foe(i) : {}, DT); L.push(...w.events.splice(0).map(e => ({ ...e, i }))); assert.equal(w.shots.length, 0, '飛んでいる札はない'); } return L; }, at = (L, t) => L.find(e => e.type === t);
  let L = cast(field()), c = at(L, 'cast'), h = at(L, 'hit'); assert.equal(h.waka, T); assert.equal(h.i, c.i, '16 m 先でも、詠み終わりと同時');
  L = cast(field({ x: 6 })); let l = at(L, 'land'); assert.ok(!at(L, 'hit') && l.i === at(L, 'cast').i); assert.ok(Math.abs(l.x) < 0.01 && Math.abs(l.z + S.CFG.arena) < 0.01, '外れたら、狙った線の先。相手の脇へは寄らない');
  L = cast(field({ x: 6 }), { pitch: -0.2 }); l = at(L, 'land'); assert.ok(Math.abs(l.x) < 0.01 && Math.abs(l.z - (8 - 1.55 / Math.tan(0.2))) < 0.9, `地面を狙えば、その地面 ${l.z}`);
  L = cast(field(), {}, () => ({ yaw: Math.PI, guard: true })); h = at(L, 'hit'); assert.ok(h.waka === T && h.pierced && !at(L, 'block'), '受けても防げない');
  L = cast(field({ z: 4 }), {}, i => ({ yaw: Math.PI, dodge: i === 34, mx: i === 34 ? 1 : 0 })); assert.ok(at(L, 'evade') && at(L, 'land') && !at(L, 'hit'), '避けた所に落ちる');
});
test('AI同士の決闘が、どの難易度でも決着する', () => {
  for (const lv of ['easy', 'normal', 'hard']) {
    let wins = 0, time = 0; const N = 60;
    for (let s = 1; s <= N; s++) {
      const r = seeded(s), w = S.createFight(r), p = S.brain(lv), q = S.brain(lv);
      while (!w.over && w.time < 240) { S.step(w, S.think(p, w.a, w.b, r, DT), S.think(q, w.b, w.a, r, DT), DT); w.events.length = 0;
        assert.ok(Number.isFinite(w.a.x + w.b.x + w.a.yaw + w.b.yaw)); }
      assert.ok(w.over, `${lv} seed ${s}`); wins += w.winner === 'player'; time += w.time;
    }
    console.log(`${lv}: 左側の勝ち ${wins}/${N}, 平均 ${(time / N).toFixed(1)}秒`);
    assert.ok(wins > N * 0.25 && wins < N * 0.75);
  }
});
test('人垣の内側: 開始位置から後ろへ回避しきれ、足軽の列には届かない', () => {
  const w = S.createFight(() => 0.5), z0 = w.a.z; run(w, S.CFG.dodgeTime, i => ({ dodge: i === 0 })); assert.ok(w.a.z - z0 > 1.7);
  run(w, 12, () => ({ mz: -1 })); const r = Math.hypot(w.a.x, w.a.z); assert.ok(r <= S.CFG.arena + 0.01 && r > S.CFG.arena - 0.5 && S.CFG.arena >= 20);
});
test('早押し: 斬り始めから次に斬れるまで、いつ押しても次の一撃が出る', () => {
  for (const mv of [{}, { mz: 1 }, { mx: -1, mz: -1 }]) for (let k = 2; k < 90; k += 3) {
    const w = duel(12), s = run(w, 1.6, i => ({ ...mv, pressed: i === 0 || i === k, released: i === 0 || i === k, combo: true })).filter(e => e.type === 'swing');
    assert.equal(s.length, 2, `${(k * DT).toFixed(2)}秒後に押した分: 斬撃 ${s.length}回`); assert.ok(s[1].at <= Math.max(s[0].at + S.CFG.strike + S.CFG.recover, k * DT) + S.CFG.windup + 0.05);
    assert.equal(w.a.state === 'ready', false);
  }
});
test('早押し: ひるみ中と回避中に押した分も、終わったらすぐ出る', () => {
  for (const st of [{ state: 'stagger', stun: S.CFG.flinch }, { state: 'dodge' }]) {
    const w = duel(12); Object.assign(w.a, st, { t: 0 });
    const s = run(w, 1, i => ({ pressed: i === 6, released: i === 6, combo: true })).filter(e => e.type === 'swing');
    assert.equal(s.length, 1, st.state); assert.ok(s[0].at < 0.28 + S.CFG.windup + 0.05);
  }
});
test('長くよろめいている間の古い早押しは出ない', () => {
  const w = duel(12); Object.assign(w.a, { state: 'stagger', stun: 1, t: 0 });
  assert.equal(run(w, 2, i => ({ pressed: i === 6, released: i === 6, combo: true })).filter(e => e.type === 'swing').length, 0);
});
test('身分: 速さと体力が表のとおりに変わり、武器3つで少し遅くなる', () => {
  const go = o => { const w = S.createFight(() => 0.5, o); w.b.x = 6; for (let i = 0; i < 60; i++) S.step(w, { mz: 1 }, {}, DT); return [w.a.hp, 5 - w.a.z]; };
  const [hs, s] = go({ kind: 'samurai' }), [ha, a] = go({ kind: 'ashigaru' }), [hn, n] = go({ kind: 'noumin' }), [, v] = go({ kind: 'samurai', heavy: true });
  assert.deepEqual([hs, ha, hn], [160, 140, 124]); assert.ok(a > s && s > n && v < s && v > s * 0.93);
  assert.equal(S.createFight().a.stats.hp, 160);
});

/* ---------- 槍 ---------- */
const spear = (gap, seed = () => 0.5) => { const w = S.createFight(seed, { weapon: 'spear' }); w.a.z = gap / 2; w.b.z = -gap / 2; return w; };
const poke = (gap, dir) => run(spear(gap), 0.8, tap(dir));
test('槍: 刀の届かない間合いから突ける', () => {
  const gap = S.CFG.reach + S.CFG.radius + 0.5;
  assert.deepEqual(types(poke(gap, 'thrust')), ['swing', 'hit']); assert.deepEqual(types(run(duel(gap), 0.8, tap('diag'))), ['swing']);
});
test('槍: 突きは正面にしか当たらず、払いは横にも当たる', () => {
  const at = dir => { const w = spear(2.4); w.b.x = 1.3; return types(run(w, 0.8, tap(dir))); };
  assert.deepEqual(at('thrust'), ['swing']); assert.deepEqual(at('sweep'), ['swing', 'hit']);
});
test('槍: 近すぎると払いに変わり、威力は落ちるが大きく押し返す', () => {
  const far = poke(2.6, 'thrust')[1], w = spear(1.0), ev = run(w, 0.8, tap('thrust')), k = duel(1.0); run(k, 0.8, tap('diag'));
  assert.equal(ev[0].dir, 'sweep'); assert.ok(ev[1].near && !far.near && ev[1].amount < far.amount * 0.5); assert.ok(S.dist(w.a, w.b) > S.dist(k.a, k.b) + 0.2);
});
test('槍: 懐では、柄の打撃が突きより速く続き、手数が刀に近づく', () => {
  // 相手を同じ所に置き直しながら連打し、3秒間に何回振れるかを数える
  const beats = (weapon, gap) => { const w = S.createFight(() => 0.5, { weapon }); let n = 0; for (let i = 0; i < 3 / DT; i++) { w.a.x = w.b.x = w.a.kx = w.a.kz = w.b.kx = w.b.kz = 0; w.a.z = gap / 2; w.b.z = -gap / 2; w.b.hp = w.b.stats.hp; S.step(w, { yaw: 0, combo: true, pressed: i % 6 === 0, released: i % 6 === 0 }, {}, DT); n += w.events.splice(0).filter(e => e.type === 'swing').length; } return n; };
  const far = beats('spear', 2.6), near = beats('spear', 1), sword = beats('katana', 1); assert.ok(near >= far + 1 && near < sword, `突き${far} 柄${near} 刀${sword}`);
});
test('槍: 懐で打った後に離れれば、突きはもとの重さに戻る', () => {
  const w = spear(1); run(w, 0.8, tap('thrust')); assert.equal(w.a.short, true); w.a.z = 1.3; w.b.z = -1.3; run(w, 0.3, tap('thrust')); assert.equal(w.a.short, false); assert.equal(S.restTime(w.a), S.WEAPONS.spear.recover);
  const k = spear(1); run(k, 0.8, tap('thrust')); run(k, 0.6, i => (i ? {} : { weapon: 'katana' })); assert.equal(k.a.weapon, 'katana'); assert.equal(S.restTime(k.a), S.CFG.recover);
});
test('敵の槍: 懐に入っても、振る前の合図は短くならない', () => {
  const r = seeded(8), b = { ...S.brain('normal', undefined, true) }, w = S.createFight(r, {}, { weapon: 'spear' }); let at = null, n = 0;
  for (let i = 0; i < 60 / DT; i++) {
    w.b.x = 0; w.b.z = 0; w.a.x = 0; w.a.z = 1; w.a.hp = w.a.stats.hp; S.step(w, {}, S.think(b, w.b, w.a, r, DT, w), DT);
    if (w.b.state === 'ready') at ??= w.time; else if (w.b.state !== 'strike') at = null;
    for (const e of w.events.splice(0)) if (e.type === 'swing' && e.by === 'enemy') { n++; assert.equal(e.dir, 'sweep'); assert.ok(w.time - at >= S.LEVELS.normal.windup - 0.03, `${w.time - at}`); }
  }
  assert.ok(n > 10, `${n}`);
});
test('槍: 連続技は 突き・突き・払い', () => {
  const w = spear(12); assert.deepEqual(run(w, 3, i => ({ pressed: i % 100 === 0, released: i % 100 === 0, combo: true })).filter(e => e.type === 'swing').slice(0, 3).map(e => e.dir), ['thrust', 'thrust', 'sweep']);
});
test('槍も受けと弾き返しの対象になる', () => {
  const g = from => types(run(spear(2.4), 0.8, tap('thrust'), i => ({ guard: i >= from })));
  assert.deepEqual(g(0), ['swing', 'block']); assert.ok([20, 25, 30, 35, 40].some(n => g(n)[1] === 'parry'));
});
test('持ち替え: 斬っている間に一周して元の武器を選び直すと、替えずに済む', () => {
  const go = l => run(duel(), 0.8, i => ({ pressed: i === 0, released: i === 1, weapon: l[i] }));
  assert.equal(types(go({ 6: 'spear' })).filter(e => e === 'swap').length, 1); assert.equal(types(go({ 6: 'spear', 10: 'katana' })).filter(e => e === 'swap').length, 0);
});
test('持ち替え: いつ押しても一度で替わり、直後のクリックも出る', () => {
  for (let k = 2; k < 100; k += 4) {
    const w = duel(12), ev = run(w, 2.2, i => ({ pressed: i === 0 || i === k + 6, released: i === 0 || i === k + 6, weapon: i === k ? 'spear' : undefined, combo: true }));
    assert.equal(ev.filter(e => e.type === 'swap').length, 1, `${k}`); assert.equal(w.a.weapon, 'spear'); assert.equal(ev.filter(e => e.type === 'swing').length, 2, `${k}: ${types(ev)}`);
  }
});
test('敵の槍: 突きも払いも使い、構えから突くまで見てから動ける時間がある', () => {
  const seen = new Set(), gaps = [], r = seeded(5);
  for (let n = 0; n < 12; n++) {
    const w = S.createFight(r, {}, { weapon: 'spear' }), b = S.brain('normal'); let at = null;
    for (let i = 0; i < 120 * 12 && !w.over; i++) {
      S.step(w, S.think({ ...S.brain('easy'), wait: 9 }, w.a, w.b, r, DT), S.think(b, w.b, w.a, r, DT), DT);
      if (w.b.state === 'ready') at ??= w.time; else if (w.b.state !== 'strike') at = null;
      for (const e of w.events.splice(0)) if (e.type === 'swing' && e.by === 'enemy') { seen.add(e.dir); gaps.push(w.time - at); }
    }
  }
  assert.deepEqual([...seen].sort(), ['sweep', 'thrust']); assert.ok(Math.min(...gaps) >= S.LEVELS.normal.windup - 0.03, `${Math.min(...gaps)}`);
});

/* ---------- 鍬・鎌・扇子・長弓・火縄銃・和歌 ---------- */
const hold = (weapon, gap, kind = 'samurai', seed = () => 0.5) => { const w = S.createFight(seed, { weapon, kind }); w.a.z = gap / 2; w.b.z = -gap / 2; return w; };
const click = (at = 0) => (i => ({ pressed: i === at, released: i === at, combo: true }));
const fire = (weapon, gap, sec = 1.6, foe, kind, pitch = Math.atan2(-0.4, gap)) => { const w = hold(weapon, gap, kind); return [w, run(w, sec, i => ({ ...click()(i), pitch }), foe)]; };
test('鍬: 受けを2回で崩し、刀より重い', () => {
  const w = hold('hoe', 1.7), ev = run(w, 2.4, i => ({ mz: S.dist(w.a, w.b) > 1.7 ? 1 : 0, pressed: i % 110 === 0, released: i % 110 === 0, combo: true }), () => ({ guard: true }));
  assert.deepEqual(types(ev).filter(t => t !== 'swing').slice(0, 2), ['block', 'break']);
  assert.ok(run(hold('hoe', 1.7), 1, tap('down')).find(e => e.type === 'hit').amount > run(duel(), 1, tap('down')).find(e => e.type === 'hit').amount);
});
test('鍬: 受けた相手にも少し傷が入り、大きく後ろへ飛ばす。刀では、どちらも起きない', () => {
  const go = (weapon, more = {}, e = {}) => { const w = hold(weapon, 1.7); Object.assign(w.b, e); const hp = w.b.hp, z = w.b.z, ev = run(w, 1, tap('down'), () => more); return { w, lost: hp - w.b.hp, back: z - w.b.z, type: ev.find(e => ['hit', 'block', 'break', 'parry'].includes(e.type)).type }; };
  const g = go('hoe', { guard: true }), h = go('hoe'), k = go('katana', { guard: true }); assert.equal(g.type, 'block'); assert.ok(g.lost > 0 && Math.abs(g.lost / h.lost - 0.2) < 0.06, `${g.lost} / ${h.lost}`); assert.ok(g.back > 1.4 && g.back < 2.2, String(g.back)); assert.ok(h.back > 1.4); assert.equal(k.lost, 0); assert.ok(k.back < 0.5);
  const low = go('hoe', { guard: true }, { hp: 3 }); assert.equal(low.w.b.hp, 1); assert.equal(low.w.over, false); assert.equal(go('hoe', { guard: true }, { hp: 1 }).w.b.hp, 1);      // 受けたまま倒れることはない
});
test('鍬: 弾き返されれば、傷も押し返しも入らない。受けが崩れたときは、追い打ちが届く近さに残る', () => {
  const w = hold('hoe', 1.7), hp = w.b.hp, ev = run(w, 1, tap('down'), i => ({ guard: i > 28 })); assert.ok(types(ev).includes('parry'), types(ev).join()); assert.equal(w.b.hp, hp);
  const b = hold('hoe', 1.7); b.b.blocks = [0]; const z = b.b.z; assert.ok(types(run(b, 0.9, tap('down'), () => ({ guard: true }))).includes('break')); assert.ok(z - b.b.z < 0.5);
});
test('鎌: 刀より短いが、同じ時間に多く斬れる', () => {
  const n = weapon => run(hold(weapon, 12), 3, () => ({ pressed: true, released: true, combo: true })).filter(e => e.type === 'swing').length;
  assert.ok(n('sickle') > n('katana') * 1.8, `${n('sickle')} ${n('katana')}`); 
  const far = weapon => { let g = 1.4; while (types(run(hold(weapon, g), 0.6, tap('diag'))).includes('hit')) g += 0.02; return g; };      // 当たらなくなる距離
  assert.ok(far('katana') - far('sickle') > 0.1); assert.ok(far('hoe') > far('katana')); assert.ok(S.WEAPONS.fan.reach < S.WEAPONS.sickle.reach);
});
test('長弓: 引き絞ってから放ち、押し続ければ狙ったまま待つ', () => {
  const [w, ev] = fire('bow', 8); assert.deepEqual(types(ev), ['shoot', 'hit']); assert.ok(ev[0].at >= S.WEAPONS.bow.windup - 0.02); assert.ok(ev[1].at - ev[0].at > 0.15); assert.equal(w.shots.length, 0);
  const h = run(hold('bow', 8), 3, i => ({ pressed: i === 0, released: i >= 200, pitch: -0.05, combo: true })); assert.ok(Math.abs(h[0].at - 200 * DT) < 0.03);
});
test('長弓: 動きながら放つと矢がぶれ、止まればまっすぐ飛ぶ。火縄銃はぶれない', () => {
  const off = (weapon, mv, calm = 0, side = 'a') => { const out = []; for (let n = 1; n <= 40; n++) { const w = S.createFight(seeded(n), { weapon }, { weapon }); w.a.z = 10; w.b.z = -10; let got = null; const me = i => ({ yaw: side === 'a' ? 0 : Math.PI, pitch: 0, pressed: i === 0, ...(i < 240 - calm / DT ? mv : {}), released: i >= 240 });
    for (let i = 0; i < 300 && !got; i++) { S.step(w, side === 'a' ? me(i) : {}, side === 'a' ? {} : me(i), DT); const s = w.shots[0]; if (s) got = [Math.hypot(S.wrap(Math.atan2(-s.vx, -s.vz) - w[side].yaw), Math.asin(s.vy / Math.hypot(s.vx, s.vy, s.vz))), S.swayOf(w[side])]; w.events.length = 0; } assert.ok(got, weapon); out.push(got); } return out; };
  const most = l => Math.max(...l.map(g => g[0])), run_ = off('bow', { mx: 1 }), foe = off('bow', { mx: 1 }, 0, 'b'); assert.ok(most(run_) > 0.08 && run_.every(([d, r]) => d <= r + 0.01), String(most(run_))); assert.ok(most(foe) > 0.08);      // 画面に出す円の中に収まる。敵も同じ
  assert.ok(most(off('bow', {})) < 0.012); assert.ok(most(off('bow', { mx: 1 }, 0.5)) < 0.012); assert.ok(most(off('bow', { mx: 1 }, 0.1)) > most(off('bow', { mx: 1 }, 0.3))); assert.ok(most(off('gun', { mx: 1 })) < 0.003);
});
test('矢: 受けられ、弾かれ、避けられ、外れれば地面に刺さる', () => {
  assert.deepEqual(types(fire('bow', 8, 1.6, () => ({ guard: true }))[1]), ['shoot', 'block']);
  const at = fire('bow', 8)[1][1].at, p = fire('bow', 8, 1.6, (i, t) => ({ guard: t > at - 0.1 }))[1]; assert.deepEqual(types(p), ['shoot', 'deflect']);
  const hop = mv => types(fire('bow', 8, 1.6, (i, t) => Math.abs(t - at + 0.08) < DT / 2 ? { dodge: true, ...mv } : {})[1]); assert.ok(hop({ mz: 1 }).includes('evade') && hop({ mz: -1 }).includes('evade')); assert.ok(!hop({ mx: 1 }).includes('hit'));
  const miss = fire('bow', 8, 4, undefined, 'samurai', 0.02), w = miss[0]; w.b.x = 9; const [, e2] = (() => { const v = hold('bow', 8); v.b.x = 5; return [v, run(v, 4, i => ({ ...click()(i), pitch: -0.05 }))]; })(); assert.deepEqual(types(e2), ['shoot', 'land']);
});
test('矢: 頭に当たると会心になる', () => { const head = fire('bow', 6, 1.6, undefined, 'samurai', 0.03)[1][1], body = fire('bow', 6)[1][1]; assert.ok(head.head && head.crit && !body.head && head.amount > body.amount * 1.3); });
test('火縄銃: 受けを貫き、撃った後は手に持って込め終わるまで撃てない', () => {
  assert.deepEqual(types(fire('gun', 8, 1, () => ({ guard: true }))[1]), ['shoot', 'hit']);
  const w = hold('gun', 13), ev = run(w, 12, i => ({ pressed: i % 12 === 0, released: i % 12 === 0, combo: true })), s = ev.filter(e => e.type === 'shoot');
  assert.ok(s[1].at - s[0].at >= S.WEAPONS.gun.load && s[1].at - s[0].at < S.WEAPONS.gun.load + 0.8); assert.ok(ev.some(e => e.type === 'dry'));
  const v = hold('gun', 13); run(v, 1, click()); const l = v.a.loads.gun; run(v, 0.5, i => ({ weapon: i === 0 ? 'katana' : undefined })); assert.ok(v.a.loads.gun - l < 0.1); run(v, 2); assert.ok(v.a.loads.gun < 0.4);
});
test('受けながら空の火縄銃を押しても、受けは解けない', () => { const w = hold('gun', 13); run(w, 1, click()); run(w, 1, i => ({ guard: true, pressed: i > 20 && i % 5 === 0, released: i % 5 === 0, combo: true })); assert.ok(w.a.guard); });
test('扇子: ダメージは必ず1で、どの武器よりも速い', () => {
  const far = n => { const w = hold(n, 12, n === 'fan' ? 'kuge' : 'samurai'); w.a.loads.fan = -9; return run(w, 2, () => ({ pressed: true, released: true, combo: true })).filter(e => e.type === 'swing').length; };
  for (const n of ['katana', 'spear', 'hoe', 'sickle']) assert.ok(far('fan') > far(n), n);
  const w = hold('fan', 1.3, 'kuge', seeded(3)); w.a.loads.fan = -9; const h = run(w, 2, () => ({ pressed: true, released: true, combo: true })).filter(e => e.type === 'hit'); assert.ok(h.length > 3 && h.every(e => e.amount === 1 && !e.crit));
});
/* 和歌。poet(d) は公家が d m 先の相手と向き合う戦い。say(k) は k 番（0〜3）を最初に1回押す */
const poet = (d = 5, foe) => { const w = S.createFight(() => 0.5, { weapon: 'fan', kind: 'kuge' }, foe); w.a.z = d / 2; w.b.z = -d / 2; return w; };
const say = (k, pitch = -0.08) => i => ({ spell: i === 0 ? k : undefined, pitch });
const nth = (w, name) => { const k = S.WAKA.find(s => s.name === name), f = w.a; f.turn[k.key] = S.SPELLS[k.key].indexOf(k); return k.key; };      // 次に name の歌が出るようにして、番号を返す
const chant = (name, { d = 5, foe, sec = 1.6, fb, set } = {}) => { const w = poet(d, foe), k = nth(w, name); set?.(w); return [w, run(w, sec, say(k), fb)]; };
const got = (ev, type) => ev.filter(e => e.type === type);
test('和歌: 14首がそろい、番号ごとに攻撃4・デバフ4・バフ4・回復2に分かれる', () => {
  assert.deepEqual(S.SPELLS.map(l => l.map(k => k.name)), [['Fire', 'Thunder', 'Ice', 'Blast'], ['Slow', 'Attack Down', 'Defense Down', 'Disarm'], ['Speed Up', 'Attack Up', 'Defense Up', 'Mist'], ['Barrier', 'Heal']]);
  assert.equal(new Set(S.WAKA.map(k => k.uta.join())).size, 14); for (const k of S.WAKA) { assert.equal(k.uta.length, 5, k.name); assert.ok(k.by && k.note, k.name); }
});
test('和歌: 詠むたびに同じ番号の次の歌へ替わり、最後まで行くと最初に戻る', () => {
  for (let k = 0; k < 4; k++) { const w = poet(9), n = S.SPELLS[k].length, names = []; for (let i = 0; i <= n; i++) { w.a.breath = 0; names.push(...got(run(w, 1, say(k)), 'cast').map(e => S.WAKA[e.waka].name)); } assert.deepEqual(names, [...S.SPELLS[k], S.SPELLS[k][0]].map(s => s.name)); }
  const w = poet(9); run(w, 1, say(0)); assert.deepEqual(w.a.turn, [1, 0, 0, 0]);      // ほかの番号は替わらない
});
test('和歌: どの歌も、詠み終わってから1.5秒は次を詠めない。別の番号でも同じ', () => {
  assert.equal(S.BREATH, 1.5); const at = (a, b, gap) => { const w = poet(9), t0 = S.SPELLS[a][0].cast; return got(run(w, t0 + gap + 1.2, i => ({ spell: i === 0 ? a : Math.abs(i * DT - t0 - gap) < DT / 2 ? b : undefined })), 'cast').length; };
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { assert.equal(at(a, b, 1), 1, `${a}→${b} 1秒後`); assert.equal(at(a, b, 1.55), 2, `${a}→${b} 1.55秒後`); }
  const w = poet(9), ev = run(w, 3, i => ({ spell: [0, 100, 200].includes(i) ? [0, 1, 2][i / 100] : undefined })); assert.equal(got(ev, 'refuse')[0].why, 'rest');
  const c = got(run(poet(9), 9, () => ({ spell: 0 })), 'cast'); for (let i = 1; i < c.length; i++) assert.ok(c[i].at - c[i - 1].at >= 1.5 + 0.3 - 0.02, '押しっぱなしでも間が空く'); assert.ok(c.length >= 4);
});
test('和歌: 息継ぎが終わる少し前に押しても、待ってから出る', () => { const v = poet(9); assert.equal(got(run(v, 2.6, i => ({ spell: i === 0 || i === Math.round((0.3 + 1.3) / DT) ? 0 : undefined })), 'cast').length, 2); });
test('和歌: 詠み終わる前に斬られるか、受けや回避を出すと、息継ぎは要らず、順番もそのまま', () => {
  for (const inp of [{ guard: true }, { dodge: true }]) { const w = poet(9), ev = run(w, 1, i => ({ ...say(0)(i), ...(i === 15 ? inp : {}) })); assert.equal(got(ev, 'cast').length, 0); assert.equal(w.a.breath, 0); assert.equal(w.a.turn[0], 0); assert.equal(w.a.chant, null); }
  const w = poet(1.6), ev = run(w, 1, say(3), i => ({ pressed: i === 0, released: true, dir: 'diag' })); assert.ok(got(ev, 'hit').length); assert.equal(got(ev, 'cast').length, 0); assert.equal(w.a.turn[3], 0);
});
const casts = ev => got(ev, 'cast').map(e => S.WAKA[e.waka].name + (e.again ? '*' : '')), press = (k, from, sec) => i => { const t = i * DT; return { spell: i === Math.round(from / DT) ? k : undefined, held: t >= from - 1e-9 && t < from + sec ? k : undefined, pitch: -0.08 }; };
test('長押し: 直前に詠んだ歌を、離すまで息継ぎのたびに繰り返す。順番は進まない', () => {
  const w = poet(12); w.b.z = -40; assert.deepEqual(casts(run(w, 2.2, press(0, 0, 0.08))), ['Fire']); assert.deepEqual(w.a.turn, [1, 0, 0, 0]);
  const ev = run(w, 4, press(0, 0, 4)); assert.deepEqual(casts(ev), ['Fire*', 'Fire*', 'Fire*'], '次は雷の番でも、火球を繰り返す'); assert.deepEqual(w.a.turn, [1, 0, 0, 0]); const t = got(ev, 'cast').map(e => e.at); assert.ok(t[0] < 0.5 && t[1] - t[0] > S.BREATH + 0.25, '息継ぎは短くならない');
  run(w, 2); assert.deepEqual(casts(run(w, 2.2, press(0, 0, 0.08))), ['Thunder'], '短く押せば、順番の続き'); assert.deepEqual(casts(run(w, 0.8, press(0, 0, 0.8))), ['Thunder*']);
});
test('長押し: 短く押したときに遅れは出ない。まだ詠んでいない番号は、ふつうに詠んでから繰り返す', () => {
  const at = sec => { const w = poet(12); w.b.z = -40; w.a.last[0] = S.WAKA[3]; return got(run(w, 1, press(0, 0, sec)), 'cast')[0]; }; assert.ok(Math.abs(at(0.1).at - 0.3) < 0.02); assert.equal(S.WAKA[at(0.1).waka].name, 'Fire'); assert.equal(S.WAKA[at(0.5).waka].name, 'Blast'); assert.ok(at(0.5).at < 0.45);
  const w = poet(12); w.b.z = -40; assert.deepEqual(casts(run(w, 3.6, press(1, 0, 3.6))), ['Slow', 'Slow*']); assert.deepEqual(casts(run(w, 3.9, press(3, 2, 0.1))), ['Barrier']);
});
test('長押し: 息継ぎの間から押していても、終わると直前の歌が出る。受けている間は出ず、公家でなければ何も起きない', () => {
  const w = poet(12); w.b.z = -40; run(w, 0.4, press(0, 0, 0.08)); assert.ok(w.a.breath > 1); assert.deepEqual(casts(run(w, 2, press(0, 0.2, 1.8))), ['Fire*']); run(w, 2);
  assert.deepEqual(casts(run(w, 1.5, i => ({ held: 0, guard: true }))), []); const d = duel(12); assert.equal(got(run(d, 2, () => ({ held: 0 })), 'chant').length, 0);
});
test('和歌: 公家でなければ詠めない', () => { const w = duel(5); assert.equal(got(run(w, 1, say(0)), 'refuse')[0].why, 'none'); });
test('左クリックは、いつでも扇子で叩く', () => { const ev = run(poet(1.4), 1, () => ({ pressed: true, released: true, combo: true })); assert.ok(got(ev, 'swing').length > 3); assert.equal(got(ev, 'cast').length, 0); });

test('攻撃の和歌: 炎は燃え続け、雷は速く、氷は3つに分かれて鈍らせ、気弾は大きく飛ばす', () => {
  const [f, fe] = chant('Fire', { sec: 3 }); assert.equal(got(fe, 'hit').length, 1); assert.ok(got(fe, 'scald').length >= 4); assert.equal(f.b.burnT <= 0, true);
  const lag = n => { const ev = chant(n)[1]; return got(ev, 'hit')[0].at - got(ev, 'cast')[0].at; }; assert.ok(lag('Thunder') < lag('Fire') / 2);
  const [i, ie] = chant('Ice'); assert.equal(got(ie, 'hit').length, 3); assert.ok(i.b.slowT > 0);
  const away = n => { const [w] = chant(n); return S.dist(w.a, w.b); }; assert.ok(away('Blast') > away('Thunder') + 1.5);
});
test('雷: 近くの敵2人まで伝わり、離れた敵や味方には伝わらない', () => {
  const w = S.createFight(seeded(4), { weapon: 'fan', kind: 'kuge' }, {}, 4), at = (id, x, z) => Object.assign(w.all.find(f => f.id === id), { x, z, mind: null }); w.a.z = 5; w.a.x = 0; w.b.z = 0; w.b.x = 0;
  for (const m of w.all) m.mind = null; ['f0', 'f1', 'f2', 'f3'].forEach((id, i) => at(id, i === 0 ? 1 : 8, i === 0 ? 0 : 6 + i)); at('e0', 1.5, 0); at('e1', -1.8, 0); at('e2', 0, -2.4); at('e3', 7, 0);
  const ev = run(w, 1, say(nth(w, 'Thunder'))), hit = got(ev, 'hit'); assert.deepEqual(hit.map(e => e.to), ['enemy', 'e0', 'e1']); assert.ok(hit[1].amount < hit[1].amount + 1 && hit[1].from2 === 'enemy');
});
test('炎の札は、油に火をつける', () => { const w = poet(5); w.zones.push({ id: 900, kind: 'oil', by: 'player', x: 0, z: -2.5, r: 1.8, t: 0, life: 25 }); assert.ok(got(run(w, 1.2, say(0)), 'ignite').length); });

const walk = (w, sec = 1) => { const x = w.b.x, z = w.b.z; run(w, sec, undefined, () => ({ mx: 1 })); return Math.hypot(w.b.x - x, w.b.z - z); };
test('デバフ: 鈍足・攻撃低下・防御低下が当たると、書いてある値だけ下がり、時間で戻る', () => {
  const plain = walk(poet()), [w] = chant('Slow', { sec: 0.9 }); w.b.kx = w.b.kz = 0; const k = walk(w) / plain; assert.ok(k > 0.4 && k < 0.6, k);
  const [a] = chant('Attack Down', { sec: 0.9 }); assert.equal(S.atkOf(a.b), 200 * S.FX.weak); run(a, 12); assert.equal(S.atkOf(a.b), 200);
  const [d] = chant('Defense Down', { sec: 0.9 }); assert.equal(S.defOf(d.b), 140 * S.FX.frail); assert.equal(S.defOf(d.b, true), 50 * S.FX.frail); assert.equal(d.b.hp, 160);      // 傷は与えない
});
test('武器封じ: 数秒間は斬れず、構えも解ける。受けと移動はできる', () => {
  const [w] = chant('Disarm', { sec: 0.9 }); assert.ok(w.b.fx.seal > 2); const press = () => ({ pressed: true, released: true, dir: 'diag' }), ev = run(w, 2, undefined, press); assert.equal(got(ev, 'swing').length, 0); assert.ok(got(ev, 'refuse').some(e => e.why === 'seal'));
  run(w, 0.1, undefined, () => ({ guard: true })); assert.ok(w.b.guard); run(w, 1.5); assert.ok(got(run(w, 1, undefined, press), 'swing').length);
  const v = chant('Disarm', { sec: 0.9, fb: i => ({ pressed: i === 20 }) })[0]; assert.notEqual(v.b.state, 'ready');
  const p = poet(); p.a.fx.seal = 3; assert.equal(got(run(p, 0.5, say(0)), 'refuse')[0].why, 'seal');      // 公家が受けると、和歌も詠めない
});
test('デバフの札は、横へ歩く相手を追いかけ、受ければ防げる', () => {
  for (const mx of [1, -1]) assert.ok(got(chant('Slow', { d: 8, sec: 2, fb: () => ({ mx }) })[1], 'hex').length, String(mx));
  const [w, ev] = chant('Attack Down', { fb: () => ({ guard: true }) }); assert.equal(got(ev, 'block').length, 1); assert.equal(w.b.fx.weak, 0);
});
test('梅干しは、和歌の弱りをまとめて治す', () => { const w = bag({ ume: 1 }, 6, 160); Object.assign(w.a.fx, { weak: 5, frail: 5, seal: 3 }); w.a.slowT = 5; assert.ok(got(run(w, 1, useAt('ume')), 'eat').length); assert.deepEqual([w.a.fx.weak, w.a.fx.frail, w.a.fx.seal, w.a.slowT], [0, 0, 0, 0]); });

test('バフ: 俊足・攻撃上昇・防御上昇が自分に付き、時間で切れる', () => {
  const go = w => { const x = w.a.x; run(w, 0.6, () => ({ mx: 1 })); return w.a.x - x; }; const [h] = chant('Speed Up', { sec: 1 }); const k = go(h) / go(poet()); assert.ok(k > 1.25 && k < 1.45, k);
  const [m] = chant('Attack Up', { sec: 1 }); assert.ok(Math.abs(S.atkOf(m.a, true) - 200 * S.FX.might) < 1e-9); const [g] = chant('Defense Up', { sec: 1 }); assert.equal(S.defOf(g.a), 100 * S.FX.ward); run(g, 15); assert.equal(S.defOf(g.a), 100);
  const hurt = ward => { const w = duel(1.6); w.b.fx.ward = ward; return got(run(w, 1, tap('diag')), 'hit')[0].amount; }; assert.ok(hurt(5) < hurt(0) * 0.7);
});
test('気弾: 2発、くじで3発になり、放つ間隔は毎回ちがう。次の1発は、そのとき向いている方へ飛ぶ', () => {
  const k = S.WAKA.find(q => q.name === 'Blast'), gaps = [], N = 200; let three = 0, seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let s = 0; s < N; s++) {
    const w = poet(20), key = nth(w, 'Blast'); w.rng = rng; let from = 0, c, l = []; for (let i = 0; i < 90; i++) { const yaw = l.length || c ? 0.5 : 0; for (const e of run(w, 1 / 60, () => ({ spell: i ? undefined : key, yaw }))) { if (e.type === 'cast') { c = e; from = i; } if (e.type === 'loose') { l.push(e); if (l.length === 1) gaps.push(i - from); const q = w.shots.filter(x => !(x.wait > 0)).at(-1); assert.ok(Math.abs(Math.atan2(-q.vx, -q.vz) - 0.5) < 1e-6); } } }
    assert.ok(c.n === 2 || c.n === 3, String(c.n)); assert.equal(l.length, c.n - 1); if (c.n === 3) three++;
  }
  assert.ok(Math.abs(three / N - k.luck) < 0.1, String(three)); assert.ok(Math.min(...gaps) / 60 < k.gap[0] + 0.05 && Math.max(...gaps) / 60 > k.gap[1] - 0.05 && new Set(gaps).size > 8, String([...new Set(gaps)]));
});
test('気弾: 途中でよろめくと、残りは出ない', () => {
  const w = poet(20), key = nth(w, 'Blast'); let i = 0; run(w, 1 / 60, say(key)); while (!w.shots.length && i++ < 60) run(w, 1 / 60); assert.ok(w.shots.some(s => s.wait > 0)); w.a.state = 'stagger'; w.a.t = 0; w.a.stun = 1; assert.equal(got(run(w, 1), 'loose').length, 0);
});
test('火球: 当たると弾けて、相手を押しのける。受けていても同じ。ダメージは増えず、外れたときは弾けない', () => {
  const push = (guard, pop) => { const k = S.WAKA[0], p = k.pop; if (!pop) k.pop = undefined; try { const [w, ev] = chant('Fire', { d: 5, sec: 1, fb: () => ({ guard }) }); return [Math.abs(w.b.z - w.a.z), (got(ev, 'hit')[0] || {}).amount, got(ev, 'block').length]; } finally { k.pop = p; } };
  for (const guard of [false, true]) { const on = push(guard, true), off = push(guard, false); assert.ok(on[0] > off[0] + 0.05, String([guard, on, off])); assert.equal(on[1], off[1]); assert.equal(on[2], 0); assert.ok(on[1] > 0); }
});
test('火球と雷は、受けても弾いても防げず、回避と光の壁でなら防げる。氷と気弾は、受けで防げる', () => {
  for (const name of ['Fire', 'Thunder', 'Ice', 'Blast']) { const no = name === 'Fire' || name === 'Thunder';
    for (const parry of [false, true]) { const ev = chant(name, { fb: () => ({ guard: true, parry }) })[1], hit = got(ev, 'hit'); assert.equal(hit.length > 0, no, name); assert.ok(hit.every(e => e.pierced)); if (no) assert.equal(got(ev, 'block').length + got(ev, 'deflect').length, 0); else assert.ok(got(ev, 'block').length + got(ev, 'deflect').length > 0); }
    assert.ok(got(chant(name)[1], 'hit').every(e => !e.pierced), '受けていなければ、貫いたとは言わない');
    if (no) { let safe = 0; for (let i = 0; i < 100; i += 2) { const ev = chant(name, { fb: k => ({ dodge: k === i, mx: k === i ? 1 : 0 }) })[1]; safe += got(ev, 'cast').length === 1 && !got(ev, 'hit').length; } assert.ok(safe >= 10 && safe < 45, `${name} ${safe}`); }      // 早すぎても遅すぎても当たる
    const w = lit(8, { kind: 'kuge', weapon: 'fan' }), hp = w.a.hp; w.b.turn[0] = S.SPELLS[0].findIndex(k => k.name === name); const ev = run(w, 1.6, undefined, i => ({ yaw: Math.PI, pitch: -0.06, spell: i === 0 ? 0 : undefined })); assert.ok(got(ev, 'soak').length > 0, name); assert.equal(w.a.hp, hp, '光の壁は、どの攻撃の和歌も止める'); }
});
test('雷: 伝わる先の相手も、ちょうど回避していれば当たらない', () => {
  const go = i0 => { const w = S.createFight(seeded(4), { weapon: 'fan', kind: 'kuge' }, {}, 1), e0 = w.all.find(f => f.id === 'e0'), f0 = w.all.find(f => f.id === 'f0'); for (const m of w.all) m.mind = null; Object.assign(w.a, { x: 0, z: 5 }); Object.assign(w.b, { x: 0, z: 0 }); Object.assign(e0, { x: 1.5, z: 0 }); Object.assign(f0, { x: 9, z: 9 }); w.a.turn[0] = 1; const L = []; for (let i = 0; i < 50; i++) { if (i === i0) Object.assign(e0, { state: 'dodge', t: 0, dodgeX: 0, dodgeZ: 0 }); S.step(w, { yaw: 0, pitch: -0.05, spell: i === 0 ? 0 : undefined }, {}, DT); L.push(...w.events.splice(0)); } return L.filter(e => e.type === 'hit').map(e => e.to); };
  assert.deepEqual(go(-1), ['enemy', 'e0']); assert.deepEqual(go(15), ['enemy']);
});
test('和歌の弾は、矢と同じくらい速い。火球と氷は、大きい分だけ脇をかすめても当たる', () => {
  for (const k of S.WAKA) if (k.speed && !k.sky) { const [w, ev] = chant(k.name, { d: 10 }), t = (got(ev, 'hit')[0] || got(ev, 'hex')[0]).at - got(ev, 'cast')[0].at; assert.ok(t > 0.2 && t < 0.4, `${k.name} 10 m を ${t.toFixed(2)} 秒`); }
  const graze = (name, x) => got(chant(name, { d: 5, set: w => { w.b.x = x; } })[1], 'hit').length, R = S.CFG.radius + 0.12; for (const name of ['Fire', 'Ice']) { const out = R + 0.1 + (name === 'Ice' ? 5 * Math.tan(0.07) : 0); assert.equal(graze(name, out), 1, name); assert.equal(graze(name, out + 0.1), 0, name); }
});
test('敵は、火球と雷を受けようとせず、横へ跳んで避ける', () => {
  for (const turn of [0, 1]) { let hop = 0, hit = 0, blocked = 0; for (let s = 1; s <= 40; s++) { const r = seeded(s * 31), w = S.createFight(r, { kind: 'kuge', weapon: 'fan' }, { kind: 'samurai', weapon: 'katana' }, 0), b = S.brain('hard', ['katana'], true); Object.assign(w.a, { x: 0, z: 5 }); Object.assign(w.b, { x: 0, z: -3, yaw: Math.PI }); w.a.turn[0] = turn; for (let i = 0; i < 150; i++) { const d = S.dist(w.a, w.b); S.step(w, { yaw: Math.atan2(w.a.x - w.b.x, w.a.z - w.b.z), pitch: Math.atan2(-0.45, d), spell: i === 0 ? 0 : undefined }, S.think(b, w.b, w.a, r, DT, w), DT); for (const e of w.events.splice(0)) { hop += e.type === 'dodge' && e.by === 'enemy'; hit += e.type === 'hit' && e.waka !== undefined; blocked += e.type === 'block' || e.type === 'deflect'; } } } assert.equal(blocked, 0); assert.ok(hop >= 16 && hit >= 5 && hit <= 30, `${turn} 跳んだ${hop} 当たった${hit}`); }
});
test('霧: 受けている相手にも通り、術への守りが高い相手にも大きく効く', () => {
  const blow = (mist, fb, foe) => got(chant('Blast', { foe, fb, set: w => { w.a.fx.mist = mist; } })[1], 'hit'); const guard = () => ({ guard: true });
  assert.equal(blow(0, guard).length, 0); assert.ok(blow(8, guard).length >= 1); const kuge = { kind: 'kuge', weapon: 'fan' }; assert.ok(blow(8, undefined, kuge)[0].amount > blow(0, undefined, kuge)[0].amount * 3);
});
test('体力回復: 決まった量だけ戻り、上限を超えない', () => {
  const [w, ev] = chant('Heal', { d: 9, set: w => { w.a.hp = 30; } }); assert.equal(w.a.hp, 70); assert.equal(got(ev, 'cast')[0].amount, 40);
  const [f, fe] = chant('Heal', { d: 9 }); assert.equal(f.a.hp, 90); assert.equal(got(fe, 'cast')[0].amount, 0);
});
/* 光の壁。lit(w) は、味方の公家の前に壁を立て終えた状態にする。壁は公家の 1.5m 前（z = w.a.z - 1.5）に立つ */
const lit = (d = 5, foe) => { const w = poet(d, foe); run(w, 1, say(nth(w, 'Barrier'))); assert.equal(w.walls.length, 1); return w; };
test('光の壁: 詠むと、目の前の地面からせり出す。時間がたっても、斬られても撃たれても消えない', () => {
  const w = poet(12); run(w, 0.55, say(nth(w, 'Barrier'))); const b = w.walls[0]; assert.ok(S.topOf(b) < b.h, 'せり上がる途中'); run(w, 0.5); assert.equal(S.topOf(b), S.LIGHT.h); assert.ok(Math.abs(b.z - (6 - S.LIGHT.ahead)) < 1e-9 && Math.abs(b.x) < 1e-9);
  w.a.x = 9; w.b.z = b.z - 1.2; w.b.x = 0; const ev = run(w, 120, undefined, i => ({ yaw: Math.PI, pressed: i % 40 === 0, released: true, dir: 'down' })); assert.ok(got(ev, 'soak').length > 20); assert.deepEqual(w.walls, [b]);
});
test('光の壁: 1人2枚まで。3枚目を立てると、いちばん古い壁が消える。相手の壁は数えない', () => {
  const w = poet(16, { kind: 'kuge', weapon: 'fan' }), put = x => { w.a.x = x; w.a.breath = 0; return got(run(w, 1, say(nth(w, 'Barrier'))), 'cast')[0]; }; w.b.breath = 0; w.b.turn[3] = 0; run(w, 1, undefined, i => ({ yaw: Math.PI, spell: i === 0 ? 3 : undefined })); const foe = w.walls[0].id;
  const [p, q, r, s] = [-6, -2, 2, 6].map(put); assert.equal(p.gone, undefined); assert.equal(q.gone, undefined); assert.equal(r.gone, p.wall); assert.equal(s.gone, q.wall); assert.deepEqual(w.walls.map(b => b.id), [foe, r.wall, s.wall]);
});
test('光の壁: 敵の刃は届かず、味方は壁ごしに攻撃できる', () => {
  const near = mist => { const w = lit(5); w.b.z = w.walls[0].z - 0.6; w.a.z = w.walls[0].z + 0.6; w.b.fx.mist = mist; if (mist) w.a.hp = 500; return [w, run(w, 0.8, undefined, tap('diag'))]; };
  const [w, ev] = near(0); assert.equal(got(ev, 'hit').length, 0); assert.equal(got(ev, 'soak')[0].wall, w.walls[0].id); assert.equal(w.a.hp, 90); assert.ok(got(near(5)[1], 'hit').length, '霧をまとった刃は、すり抜ける');
  const m = lit(5); m.b.z = m.walls[0].z - 0.6; m.a.z = m.walls[0].z + 0.6; assert.ok(got(run(m, 1, i => ({ pressed: i % 10 === 0, released: true })), 'hit').length, '扇子'); const c = lit(8); c.a.breath = 0; assert.ok(got(run(c, 1.5, say(nth(c, 'Thunder'))), 'hit').length, '和歌');
});
test('光の壁: 敵の矢・弾・札は止まり、霧をまとった札だけがすり抜ける。上を越える矢は通る', () => {
  for (const weapon of ['bow', 'gun']) { const go = pitch => { const w = lit(9, { weapon }); if (weapon === 'gun') w.b.loads.gun = 1; return [w, run(w, 4, undefined, i => ({ yaw: Math.PI, pitch, pressed: i === 0, released: i > 190 }))]; }, [w, ev] = go(-0.05); assert.ok(got(ev, 'shoot').length, weapon); assert.equal(got(ev, 'soak')[0].shot, w.b.weapon === 'gun' ? 'ball' : 'arrow'); assert.equal(w.a.hp, 90); assert.equal(got(go(0.35)[1], 'soak').length, 0, '越える'); }
  const hexed = mist => { const w = lit(8, { kind: 'kuge', weapon: 'fan' }); w.b.fx.mist = mist; const ev = run(w, 1.6, undefined, i => ({ yaw: Math.PI, pitch: -0.06, spell: i === 0 ? 1 : undefined })); return [w.a.slowT > 0, got(ev, 'soak').length]; }; assert.deepEqual(hexed(0), [false, 1]); assert.deepEqual(hexed(5), [true, 0]);
});
test('光の壁: 敵の体は通れず、味方は通り抜けられる', () => {
  const w = lit(8), z = w.walls[0].z; run(w, 2, undefined, () => ({ yaw: Math.PI, mz: 1 })); assert.ok(w.b.z < z - 0.4, String(w.b.z)); const v = lit(12), y = v.walls[0].z; run(v, 1.2, () => ({ mz: 1 })); assert.ok(v.a.z < y - 0.4, String(v.a.z));
  const e = lit(8); Object.assign(e.b, { x: 2.6 }); run(e, 1.6, undefined, () => ({ yaw: Math.PI, mz: 1 })); assert.ok(e.b.z > e.walls[0].z + 0.4, '端の外は通れる');
});
test('光の壁: 斜めに立てても、同じように敵だけを止める', () => {
  for (const yaw of [0.6, 2.2, -1.1]) { const w = poet(9), k = nth(w, 'Barrier'); Object.assign(w.a, { x: 0, z: 0 }); w.b.x = 9; w.b.z = 9; run(w, 1, i => ({ yaw, spell: i === 0 ? k : undefined })); const s = Math.sin(yaw), c = Math.cos(yaw); Object.assign(w.b, { x: -s * 4, z: -c * 4, vx: 0, vz: 0 }); run(w, 2, () => ({ yaw }), () => ({ yaw: yaw + Math.PI, mz: 1 })); const d = -(w.b.x * s + w.b.z * c); assert.ok(d > S.LIGHT.ahead + 0.4 && d < S.LIGHT.ahead + 0.7, `${yaw} ${d}`); }
});
test('光の壁: せり上がるとき、目の前の敵を壁の外へ押し出す', () => {
  for (const d of [0.9, 1.2, 1.6]) { const w = poet(d); run(w, 1, say(nth(w, 'Barrier'))); assert.ok(w.b.z < w.walls[0].z - 0.4, `${d} ${w.b.z} ${w.walls[0].z}`); }
  const w = poet(5); w.b.x = 3; w.b.z = w.a.z - 0.8; run(w, 1, say(nth(w, 'Barrier'))); assert.ok(w.b.z > w.walls[0].z, '横にいる敵は、動かない');
});
test('光の壁: 爆風・雷の伝わり・一喝・虫送りも止める。立てた側の攻撃は止めない', () => {
  const blast = by => { const w = lit(6); w.a.z = w.walls[0].z + 0.7; w.things.push({ id: 900, kind: 'powder', by, t: 0, x: 0, y: 0.06, z: w.walls[0].z - 0.7, vx: 0, vy: 0, vz: 0, down: true }); return got(run(w, 2.2), 'scald').some(e => e.to === 'player'); }; assert.equal(blast('enemy'), false); assert.equal(blast('player'), true);
  const rite = (kind, weapon, k) => { const w = lit(6, { kind, weapon }); w.b.z = w.walls[0].z - 0.7; w.a.z = w.walls[0].z + 0.7; run(w, 1.6, undefined, i => ({ yaw: Math.PI, rite: i === 0 ? k : undefined })); return w; }; const r = rite('samurai', 'katana', 'roar'), t = rite('noumin', 'hoe', 'torch'); assert.ok(r.b.rites.roar > 0 && t.b.rites.torch > 0); assert.equal(r.a.kz, 0); assert.equal(t.a.hp, 90);
  const arc = shield => { const w = S.createFight(seeded(4), { weapon: 'fan', kind: 'kuge' }, { kind: 'kuge', weapon: 'fan' }, 4), e0 = w.all.find(f => f.id === 'e0'); for (const m of w.all) if (!m.lead) Object.assign(m, { mind: null, x: 9, z: 9 }); Object.assign(w.a, { x: 0, z: 5 }); Object.assign(e0, { x: 0, z: 0 }); Object.assign(w.b, { x: 0, z: -3.4, yaw: Math.PI }); if (shield) { w.b.turn[3] = 0; run(w, 1, undefined, i => ({ yaw: Math.PI, spell: i === 0 ? 3 : undefined })); Object.assign(w.b, { z: -2.6 }); } else w.b.z = -2.6; return got(run(w, 1, say(nth(w, 'Thunder'))), 'hit').map(e => e.to); }; assert.deepEqual(arc(false), ['e0', 'enemy']); assert.deepEqual(arc(true), ['e0']);
});
test('光の壁: 投げた油や火薬は、壁に当たって手前に落ちる', () => { const w = lit(7), z = w.walls[0].z; w.b.items = { oil: 1 }; run(w, 2, undefined, i => ({ yaw: Math.PI, pitch: -0.25, item: i === 0 ? 'oil' : undefined })); assert.equal(w.zones.length, 1); assert.ok(w.zones[0].z < z, String(w.zones[0].z)); });
test('光の壁: 頭脳は、敵の壁の脇を回って攻めてくる。足軽も同じ', () => {
  for (const army of [0, 3]) for (let s = 1; s <= 4; s++) { const r = seeded(s), w = S.createFight(r, { kind: 'kuge', weapon: 'fan' }, {}, army), k = nth(w, 'Barrier'); if (army) for (const m of w.all) if (!m.team && !m.lead) m.hp = 0, m.state = 'dead'; w.a.floor = 1; const B = S.brain('normal', undefined, true); let hit = false; for (let i = 0; i < 60 * 25 && !hit; i++) { S.step(w, { yaw: w.a.yaw, spell: i === 0 ? k : undefined }, S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); hit = w.events.splice(0).some(e => e.type === 'hit' && e.to === 'player'); } assert.ok(hit, `${army} ${s}`); }
});
test('敵の公家: 息継ぎを守り、4つの番号をすべて使い、バリアも張る。足軽も和歌の効き目を受ける', () => {
  const used = new Set(), names = new Set(); let crew = 0; for (let s = 0; s < 14 || !crew && s < 60; s++) { const r = seeded(s * 13 + 5), w = S.createFight(r, {}, { kind: 'kuge', weapon: 'fan' }, 4), A = S.brain('normal'), B = S.brain('normal', undefined, true); let i = 0, last = -9;
    while (!w.over && i++ < 60 * 60) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60, w), S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); for (const e of w.events.splice(0)) { if (e.type === 'chant') assert.ok(w.time - last > 1.45, '息継ぎ'); if (e.type === 'cast') { last = w.time; used.add(e.key); names.add(S.WAKA[e.waka].name); } if (e.type === 'hex' && /^f/.test(e.to)) crew++; } } }
  assert.deepEqual([...used].sort(), [0, 1, 2, 3]); assert.ok(names.has('Barrier')); assert.ok(crew > 0);
});
test('敵の公家: 強い敵でも、詠み始めてから札が出るまで0.4秒以上ある', () => { const r = seeded(5), w = S.createFight(r, {}, { kind: 'kuge', weapon: 'fan' }), B = S.brain('hard', undefined, true); let n = 0, t0 = 0; w.a.z = 5; w.b.z = -2; for (let i = 0; i < 1200; i++) { w.a.hp = 160; S.step(w, {}, S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); for (const e of w.events.splice(0)) { if (e.type === 'chant') t0 = w.time; if (e.type === 'cast' && e.key < 2) { n++; assert.ok(w.time - t0 >= 0.4, String(w.time - t0)); } } } assert.ok(n > 3); });
test('構え中に斬られると、引いた弓は戻る。持ち替えと受けでも中断できる', () => {
  for (const [inp, st] of [[{ weapon: 'katana' }, 'swap'], [{ guard: true }, 'idle']]) { const w = hold('bow', 8); run(w, 0.3, i => ({ pressed: i === 0 })); assert.equal(w.a.state, 'ready'); run(w, 0.05, () => inp); assert.equal(w.a.state, st); assert.equal(run(w, 1).filter(e => e.type === 'shoot').length, 0); }
});
test('自動対戦: どの身分とどの武器の組でも、止まらずに決着する', () => {
  for (const [kind, list] of [['samurai', ['bow', 'gun']], ['ashigaru', ['hoe', 'sickle', 'bow', 'gun']], ['noumin', ['hoe', 'sickle', 'bow']], ['kuge', ['fan']]]) for (const weapon of list) for (let n = 0; n < 4; n++) {
    const r = seeded(n * 31 + 7), w = S.createFight(r, { kind, weapon }), A = S.brain('normal', weapon === 'fan' ? undefined : [weapon, 'katana']), B = S.brain('normal'); let i = 0;
    while (!w.over && i++ < 60 * 90) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60), S.think(B, w.b, w.a, r, 1 / 60), 1 / 60); w.events.length = 0; assert.ok(Number.isFinite(w.a.x + w.b.x + w.a.hp + w.b.hp)); }
    assert.ok(w.over, `${kind} ${weapon}`);
  }
});

/* ---------- 敵の身分 ---------- */
const aimed = (weapon, level, move) => {      // 敵に7mから8秒狙わせ、放たれた数と当たった数を返す
  let shots = 0, hits = 0; for (let n = 0; n < 12; n++) { const r = seeded(n * 31 + 7), w = S.createFight(r, {}, { weapon }), B = S.brain(level, undefined, true); let side = 1, turned = false; w.a.z = 7; w.b.z = 0;
    for (let i = 0; i < 480; i++) { const b = w.b, left = b.state === 'ready' ? S.readyTime(b) - b.t : 9, me = { yaw: Math.atan2(w.a.x - b.x, w.a.z - b.z), mx: 0, mz: 0 };
      if (left > 1) turned = false; if (move === 'walk') me.mx = 1; if (move === 'turn') { if (left < 0.15 && !turned) { side = -side; turned = true; } me.mx = side; } if (move === 'dodge') { me.mx = 1; if (left < 0.05 && !turned) { me.dodge = true; turned = true; } }
      w.a.hp = 160; S.step(w, me, S.think(B, b, w.a, r, 1 / 60), 1 / 60); b.x = b.z = b.vx = b.vz = 0; const q = 7 / Math.hypot(w.a.x, w.a.z); w.a.x *= q; w.a.z *= q; }
    shots += w.events.filter(e => e.type === 'shoot').length; hits += w.events.filter(e => e.type === 'hit' && e.shot).length; } return hits / shots; };
test('敵の弓と銃: 立っていれば当たり、直前に回避すれば当たらない', () => { for (const weapon of ['bow', 'gun']) for (const lv of ['normal', 'hard']) { assert.ok(aimed(weapon, lv, 'stand') > 0.8, weapon + lv); assert.ok(aimed(weapon, lv, 'dodge') < 0.1, weapon + lv); } });
test('敵の弓と銃: ふつうは歩けばかわせ、強いは向きを変えないと当たる', () => { for (const weapon of ['bow', 'gun']) { assert.ok(aimed(weapon, 'normal', 'walk') < 0.1); assert.ok(aimed(weapon, 'hard', 'walk') > 0.7); assert.ok(aimed(weapon, 'hard', 'turn') < 0.1); } });
test('敵の弓と銃: 強い敵でも、放つまでに0.7秒以上の前ぶれがある', () => { for (const weapon of ['bow', 'gun']) { const r = seeded(5), w = S.createFight(r, {}, { weapon }), B = S.brain('hard', undefined, true); let t0 = null, ok = 0; w.a.z = 7; w.b.z = 0; for (let i = 0; i < 600; i++) { const was = w.b.state; S.step(w, {}, S.think(B, w.b, w.a, r, 1 / 60), 1 / 60); if (was !== 'ready' && w.b.state === 'ready') t0 = w.time; if (was === 'ready' && w.b.state === 'strike') { assert.ok(w.time - t0 >= 0.7); ok++; } } assert.ok(ok); } });
test('敵の身分: どの身分とどの武器でも、止まらずに決着する', () => {
  for (const [kind, list] of [['samurai', ['katana', 'spear', 'bow', 'gun']], ['ashigaru', ['spear', 'katana', 'hoe', 'sickle', 'bow', 'gun']], ['noumin', ['hoe', 'sickle', 'spear', 'katana', 'bow']], ['kuge', ['fan']]]) for (const weapon of list) for (const me of [['samurai', 'katana'], ['kuge', 'fan']]) for (let n = 0; n < 2; n++) {
    const r = seeded(n * 17 + 3), w = S.createFight(r, { kind: me[0], weapon: me[1] }, { kind, weapon }), A = S.brain('normal'), B = S.brain('normal', S.WEAPONS[weapon].shot ? [weapon, 'katana'] : undefined, true); let i = 0; assert.equal(w.b.hp, S.CLASSES[kind].hp);
    while (!w.over && i++ < 60 * 180) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60), S.think(B, w.b, w.a, r, 1 / 60), 1 / 60); w.events.length = 0; } assert.ok(w.over, `${me[0]} 対 ${kind} ${weapon}`); }
});

/* ---------- 道具 ---------- */
const bag = (items, gap = 6, hp = 100) => { const w = S.createFight(() => 0.5, { items }); w.a.z = gap / 2; w.b.z = -gap / 2; w.a.hp = hp; return w; };
const useAt = (item, at = 0) => i => ({ item: i === at ? item : undefined });
test('兵糧丸: 食べ終わると60回復し、1つ減る。続けては食べられない', () => {
  const w = bag({ hyoro: 2 }, 6, 60); let ev = run(w, 0.85, useAt('hyoro')); assert.equal(w.a.hp, 60); ev = run(w, 0.3); assert.equal(w.a.hp, 120); assert.equal(w.a.items.hyoro, 1);
  assert.equal(run(w, 0.2, useAt('hyoro'))[0].why, 'sated'); run(w, 6); run(w, 1.3, useAt('hyoro')); assert.equal(w.a.hp, 160); assert.equal(run(w, 0.2, useAt('hyoro'))[0].why, 'none');
  assert.equal(run(bag({ hyoro: 1 }, 6, 160), 0.2, useAt('hyoro'))[0].why, 'full');
});
test('食べている途中で斬られたり、回避や受けを出したりすると、食べずに終わる', () => {
  const w = bag({ hyoro: 1 }, 1.6), ev = run(w, 1.5, useAt('hyoro'), tap('right', 0.1)); assert.ok(types(ev).includes('hit') && !types(ev).includes('eat')); assert.equal(w.a.items.hyoro, 1);
  for (const other of [{ dodge: true }, { guard: true }]) { const v = bag({ hyoro: 1 }); run(v, 1.5, i => ({ item: i === 0 ? 'hyoro' : undefined, ...(i === 40 ? other : {}) })); assert.equal(v.a.hp, 100); assert.equal(v.a.items.hyoro, 1); }
});
test('受けを押したままでも道具は使え、使い終わると受けに戻る', () => { const w = bag({ ume: 1 }); run(w, 0.8, i => ({ guard: true, item: i === 24 ? 'ume' : undefined })); assert.equal(w.a.hp, 124); assert.ok(w.a.guard); });
test('梅干し: 炎と鈍りを消す。体力が満タンでも、燃えていれば食べられる', () => { const w = bag({ ume: 1 }, 6, 160); w.a.burnT = 1.6; w.a.burnTick = 9; w.a.slowT = 5; run(w, 0.5, useAt('ume')); assert.equal(w.a.burnT, 0); assert.equal(w.a.slowT, 0); });
test('糒: 8秒かけて80回復する', () => { const w = bag({ hoshii: 1 }, 6, 60); run(w, 0.6, useAt('hoshii')); assert.ok(w.a.hp < 63); run(w, 8.2); assert.ok(Math.abs(w.a.hp - 140) <= 1, String(w.a.hp)); });
const spill = (gap = 6) => { const w = bag({ oil: 1, flint: 1 }, gap, 160); run(w, 1.6, i => ({ ...useAt('oil')(i), pitch: -0.25 })); return w; };
test('油: 投げた先に広がり、踏んで歩いた者は滑る。止まっていれば滑らない', () => {
  const w = spill(12); assert.equal(w.zones.length, 1); const z = w.zones[0], d = w.a.z - z.z; assert.ok(d > 2 && d < 7, String(d));
  w.b.x = z.x; w.b.z = z.z; assert.ok(!types(run(w, 0.3)).includes('slip')); assert.ok(types(run(w, 0.6, () => ({}), () => ({ mz: 1 }))).includes('slip')); assert.equal(w.b.hp, 160);
});
test('火打石: 油に火をつけ、燃えた者は傷を負い続ける。石はなくならない', () => {
  const w = spill(12), z = w.zones[0]; w.a.z = z.z + 3.2; run(w, 0.4, useAt('flint')); assert.equal(w.zones[0].kind, 'fire'); assert.equal(w.a.items.flint, 1); w.b.x = z.x; w.b.z = z.z; run(w, 2); assert.ok(w.b.hp < 150 && w.b.hp > 130, String(w.b.hp));
  w.b.z = -7; const h = w.b.hp; run(w, 2.5); assert.ok(h - w.b.hp <= 24); const k = w.b.hp; run(w, 1); assert.equal(w.b.hp, k); run(w, 4); assert.equal(w.zones.length, 0);
});
test('火打石: 油がなければ、目の前の草が少しだけ燃える。連発はできない', () => { const w = bag({ flint: 1 }, 12); run(w, 0.4, useAt('flint')); assert.ok(w.zones[0].r < 1 && w.zones[0].kind === 'fire'); assert.equal(run(w, 0.2, useAt('flint'))[0].why, 'wait'); run(w, 4.2); assert.equal(w.zones.length, 0); assert.ok(types(run(w, 0.4, useAt('flint'))).includes('spark')); assert.equal(w.a.hp, 100); });
const boom = (at, dodge) => { const w = bag({}, 12, 160); w.things.push({ id: 1, kind: 'powder', by: 'player', t: 1, x: 0, y: 0.06, z: -5, vx: 0, vy: 0, vz: 0, down: true }); w.b.z = -5 + at; const ev = run(w, 0.8, () => ({}), (i, t) => ({ dodge: dodge && t > 0.5 && t < 0.5 + DT, mz: -1 * !!dodge })); return [w, ev]; };
test('火薬: 近いほど痛く、範囲の外は無傷。直前の回避でかわせる', () => { const loss = d => 160 - boom(d)[0].b.hp; assert.ok(loss(0.5) > 45); assert.ok(loss(2.4) < 40 && loss(2.4) > 10); assert.equal(loss(3), 0); const [w, ev] = boom(1, true); assert.equal(w.b.hp, 160); assert.ok(types(ev).includes('evade')); });
test('火薬: 投げた本人も巻き込まれる。油があれば燃え、火の中に落ちるとすぐ爆発する', () => {
  const w = bag({ powder: 1 }, 12, 160); run(w, 2.2, i => ({ ...useAt('powder')(i), pitch: -1.3 })); assert.ok(w.a.hp < 150, String(w.a.hp)); assert.equal(w.things.length, 0);
  const v = bag({}, 12); v.zones.push({ id: 5, kind: 'oil', x: 2, z: 0, r: 1.5, t: 0, life: 25 }); v.things.push({ id: 6, kind: 'powder', by: 'player', t: 1.5, x: 0, y: 0.06, z: 0, vx: 0, vy: 0, vz: 0, down: true }); run(v, 0.3); assert.equal(v.zones[0].kind, 'fire');
  const u = bag({}, 12); u.zones.push({ id: 5, kind: 'fire', x: 0, z: 0, r: 1.5, t: 0, life: 7 }); u.things.push({ id: 6, kind: 'powder', by: 'player', t: 0, x: 0, y: 0.06, z: 0, vx: 0, vy: 0, vz: 0, down: true }); assert.ok(types(run(u, 0.1)).includes('boom'));
});
test('火や爆発で体力がなくなっても、勝ち負けがつく', () => { for (const [who, win] of [['b', 'player'], ['a', 'enemy']]) { const w = bag({}, 12, 160); w[who].hp = 5; w.zones.push({ id: 1, kind: 'fire', x: w[who].x, z: w[who].z, r: 1.5, t: 0, life: 7 }); const ev = run(w, 1.5); assert.equal(w.winner, win); assert.equal(ev.filter(e => e.type === 'kill').length, 1); } });
test('敵は、火をよけて回り込み、火薬から離れる', () => {
  let burnt = 0, blown = 0; for (let n = 0; n < 20; n++) { const r = seeded(n * 13 + 1), w = S.createFight(r), B = S.brain('hard', undefined, true); w.zones.push({ id: 1, kind: 'fire', x: 0, z: 0, r: 1.9, t: 0, life: 7 }); const evs = run(w, 5, () => ({}), () => S.think(B, w.b, w.a, r, DT, w)); burnt += evs.some(e => e.type === 'scald' && e.to === 'enemy');
    const v = S.createFight(r), C = S.brain('hard', undefined, true); v.b.z = 0; v.a.z = 7; v.things.push({ id: 1, kind: 'powder', by: 'player', t: 0, x: 0, y: 0.06, z: 0.8, vx: 0, vy: 0, vz: 0, down: true }); run(v, 2, () => ({}), () => S.think(C, v.b, v.a, r, DT, v)); blown += v.b.hp < 125; }
  assert.ok(burnt <= 3, `燃えた ${burnt}`); assert.ok(blown <= 5, `爆発 ${blown}`);
});
test('投げた物は照準の先の地面に落ち、体に向ければ当たる。火薬は当たるとすぐ爆発する', () => {
  for (const D of [2, 4, 6]) { const w = bag({ oil: 1 }, 14); run(w, 1.6, i => ({ ...useAt('oil')(i), pitch: -Math.atan2(1.6, D) })); assert.ok(Math.abs(w.a.z - w.zones[0].z - D) < 0.35, `${D}m → ${w.a.z - w.zones[0].z}`); }
  for (const d of [3, 4.5, 6]) { const w = bag({ powder: 1 }, d, 160), ev = run(w, 1.4, i => ({ ...useAt('powder')(i), pitch: -Math.atan2(0.5, d) })); assert.ok(types(ev).includes('boom') && w.b.hp < 115, `${d}m ${w.b.hp}`); assert.ok(w.a.hp > 120 || d < 4); }
});
test('道具のボタンを連打しても、持っている数より多くは使えない', () => { for (const k of ['oil', 'powder', 'ume', 'hyoro', 'hoshii']) { const w = bag({ [k]: 1 }, 12, 60), ev = run(w, 4, i => ({ item: i % 7 === 0 ? k : undefined })); assert.equal(w.a.items[k], 0, k); assert.equal(ev.filter(e => e.type === 'throw' || e.type === 'eat').length, 1, k); } });
test('敵の持ち物は、決めた数ちょうど。火打石は1つまでで、必ず油と一緒', () => { for (let n = 0; n < 300; n++) { const r = seeded(n), a = n % 11, b = n % 5, p = S.pack(a, b, r), sum = l => l.reduce((x, k) => x + (p[k] || 0), 0); assert.equal(sum(['hyoro', 'ume', 'hoshii']), a); assert.equal(sum(['oil', 'flint', 'powder']), b); assert.ok(!p.flint || (p.flint === 1 && p.oil >= 1)); } });
test('敵は道具を使う。持っていなければ使わず、体力が満タンなら食べない', () => {
  const used = {}; for (let n = 0; n < 60; n++) { const r = seeded(n * 7 + 3), w = S.createFight(r, {}, { items: { hyoro: 1, ume: 1, hoshii: 1, oil: 1, flint: 1, powder: 1 } }), A = S.brain('normal'), B = S.brain('hard', undefined, true), hp = []; run(w, 20, () => S.think(A, w.a, w.b, r, DT, w), () => { hp.push(w.b.hp); return S.think(B, w.b, w.a, r, DT, w); }).forEach(e => { if (e.by === 'enemy' && ['eat', 'throw', 'spark'].includes(e.type)) used[e.item] = (used[e.item] || 0) + 1; }); for (const k in w.b.items) assert.ok(w.b.items[k] >= 0); }
  for (const k of ['hyoro', 'ume', 'oil', 'flint', 'powder']) assert.ok(used[k] > 0, k + JSON.stringify(used));
  const w = bag({}, 5), B = S.brain('hard', undefined, true), r = seeded(5); w.b.items = { hyoro: 3, ume: 3 }; assert.ok(!types(run(w, 3, () => ({}), () => S.think(B, w.b, w.a, r, DT, w))).includes('use'));
});
test('敵の火薬は、立ち止まれば食らい、ふつうの強さまでなら歩けばよけられる', () => {
  const rate = walk => { let hit = 0; for (let n = 0; n < 40; n++) { const r = seeded(n * 53 + 11), w = bag({}, 4.8, 160); w.b.items = { powder: 1 }; const B = S.brain('normal', undefined, true); B.itemT = 0; const ev = run(w, 4, () => ({ mx: walk, yaw: Math.atan2(w.a.x - w.b.x, w.a.z - w.b.z) }), () => { B.wait = 99; return S.think(B, w.b, w.a, r, DT, w); }); hit += ev.some(e => e.type === 'scald' && e.to === 'player'); } return hit / 40; };
  assert.ok(rate(0) > 0.75, '止まる'); assert.ok(rate(1) < 0.15, '歩く');
});

/* ---------- 小さな合戦 ---------- */
const army = (n = 4, r = () => 0.5, p, e) => { const w = S.createFight(r, p, e, n); return w; };
const crew = (w, team) => w.all.filter(f => !f.lead && f.team === team);
const freeze = w => { for (const f of w.all) if (!f.lead) f.mind = null; };      // 足軽を、立っているだけにする
const only = (w, ...keep) => { w.all = w.all.filter(f => f.lead || keep.includes(f)); };      // 残りの足軽を片付けて、場面を作る

test('足軽の数だけ両軍に並び、名前はすべて違う。0なら一騎打ちのまま', () => {
  const w = army(4); assert.equal(w.all.length, 10); assert.equal(crew(w, 0).length, 4); assert.equal(crew(w, 1).length, 4);
  assert.equal(new Set(w.all.map(f => f.id)).size, 10); assert.ok(crew(w, 0).every(f => f.z > 0) && crew(w, 1).every(f => f.z < 0)); assert.equal(w.arena, S.CFG.arena);
  const one = S.createFight(); assert.equal(one.all.length, 2); assert.equal(one.arena, S.CFG.arena);
});
test('足軽が倒れても合戦は続き、大将が倒れるとその場で決まる', () => {
  const w = army(2); freeze(w); const e = crew(w, 1)[0]; only(w, e); e.x = 0; e.z = w.a.z - 1.5; e.hp = 1; w.b.z = -9;
  const ev = run(w, 0.6, i => ({ ...tap('left')(i), yaw: 0 }));
  assert.ok(ev.some(x => x.type === 'fall' && x.to === e.id)); assert.ok(!ev.some(x => x.type === 'kill')); assert.equal(w.over, false); assert.equal(w.a.downs, 1);
  w.b.x = 0; w.b.z = w.a.z - 1.5; w.b.hp = 1; const last = run(w, 1, i => ({ ...tap('left')(i - 20), yaw: 0 }));
  assert.ok(last.some(x => x.type === 'kill' && x.to === 'enemy')); assert.equal(w.winner, 'player');
});
test('横に振ると並んだ敵をまとめて斬り、振り下ろしは1人だけ', () => {
  const hits = dir => { const w = army(2); freeze(w); const [p, q] = crew(w, 1); w.all = [w.a, w.b, p, q]; Object.assign(p, { x: -0.55, z: w.a.z - 1.4 }); Object.assign(q, { x: 0.55, z: w.a.z - 1.4 }); if (dir === 'down') { p.x = -0.38; q.x = 0.38; } w.b.z = -9;
    return new Set(run(w, 0.5, i => ({ ...tap(dir)(i), yaw: 0 })).filter(e => e.type === 'hit' && e.by === 'player').map(e => e.to)).size; };
  assert.equal(hits('left'), 2); assert.equal(hits('down'), 1);
});
test('受けられた刃は、そこで止まる', () => {
  const w = army(2); freeze(w); const [p, q] = crew(w, 1); w.all = [w.a, w.b, p, q]; Object.assign(p, { x: 0.6, z: w.a.z - 1.3 }); Object.assign(q, { x: -0.6, z: w.a.z - 1.3 }); w.b.z = -9;
  p.mind = Object.assign(S.brain('easy'), { guardT: 9, parry: false });      // 左への振りは右から始まる。右の足軽が受けている
  const ev = run(w, 0.9, i => ({ ...tap('left')(i - 40), yaw: 0 })).filter(e => e.by === 'player' && e.to);
  assert.ok(ev.length === 1 && ['block', 'parry'].includes(ev[0].type) && ev[0].to === p.id, JSON.stringify(ev));
});
test('味方の刃と矢は味方に当たらず、矢は手前の敵に当たる', () => {
  const w = army(2, () => 0.5, { weapon: 'bow' }); freeze(w); const f = crew(w, 0)[0], e = crew(w, 1)[0]; only(w, f, e); Object.assign(f, { x: 0, z: w.a.z - 2 }); Object.assign(e, { x: 0, z: w.a.z - 5 }); w.b.x = 0; w.b.z = -8;
  const pin = () => { f.x = e.x = w.b.x = 0; f.z = w.a.z - 2; e.z = w.a.z - 5; };
  const ev = []; for (let i = 0; i < 240; i++) { pin(); S.step(w, { yaw: 0, pitch: -0.03, pressed: i === 0, released: i > 100 }, {}, DT); ev.push(...w.events.splice(0)); }
  assert.ok(ev.some(x => x.type === 'hit' && x.shot === 'arrow' && x.to === e.id)); assert.equal(f.taken, 0); assert.equal(w.b.taken, 0);
});
test('爆発は敵味方の別なく巻き込み、火薬を投げた者の手柄になる', () => {
  const w = army(2); freeze(w); const f = crew(w, 0)[0], e = crew(w, 1)[0]; only(w, f, e); Object.assign(f, { x: -0.8, z: 0 }); Object.assign(e, { x: 0.8, z: 0, hp: 5 }); w.b.z = -9;
  w.things.push({ id: 99, kind: 'powder', by: 'player', t: 1.59, x: 0, y: 0.06, z: 0, vx: 0, vy: 0, vz: 0, down: true });
  const ev = run(w, 0.1); assert.ok(f.hp < f.stats.hp); assert.ok(ev.some(x => x.type === 'fall' && x.to === e.id && x.from === 'player')); assert.equal(w.a.downs, 1); assert.equal(w.over, false);
});
test('自分の爆発で味方を倒しても、手柄にはならない', () => {
  const w = army(2); freeze(w); const f = crew(w, 0)[0]; only(w, f); Object.assign(f, { x: 0.5, z: 0, hp: 5 }); w.b.z = -9;
  w.things.push({ id: 99, kind: 'powder', by: 'player', t: 1.59, x: 0, y: 0.06, z: 0, vx: 0, vy: 0, vz: 0, down: true }); run(w, 0.1); assert.ok(f.hp <= 0); assert.equal(w.a.downs, 0);
});
test('1人の敵に、足軽が同時に突きかかることはない', () => {
  const w = army(4, seeded(5)); w.b.z = -9; w.b.hp = 1e6; w.a.hp = 1e6; for (const f of crew(w, 0)) f.hp = 0, f.state = 'dead'; let most = 0, any = 0;
  for (let i = 0; i < 120 * 25; i++) { S.step(w, {}, {}, DT); w.events.length = 0; const n = crew(w, 1).filter(f => f.state === 'ready' || f.state === 'strike').length; most = Math.max(most, n); any += n; }
  assert.ok(any > 50, '一度も突いてこない'); assert.equal(most, 1);
});
test('敵の大将は足軽の後ろに控え、近寄られると出てくる', () => {
  const go = near => { const w = army(4, seeded(3)), b = S.brain('normal', undefined, true); freeze(w); let min = 99; if (near) { w.a.x = 0; w.a.z = -6; } for (let i = 0; i < 120 * 5; i++) { S.step(w, {}, S.think(b, w.b, w.a, w.rng, DT, w), DT); w.events.length = 0; min = Math.min(min, S.dist(w.b, { x: 0, z: -8.6 })); if (!near) for (const f of w.all) if (!f.lead) f.x = f.team ? 6 : -6; } return w; };
  assert.ok(!go(false).b.out); assert.ok(go(true).b.out);
});
test('いろいろな人数と難易度で最後まで戦え、位置も体力もおかしくならない', () => {
  for (const n of [2, 4, 6, 8]) for (const lv of ['easy', 'normal', 'hard']) for (let s = 0; s < 4; s++) {
    const r = seeded(s * 31 + n), bag = () => S.pack(5, 3, r), w = S.createFight(r, { kind: ['samurai', 'kuge', 'ashigaru', 'noumin'][s], weapon: ['bow', 'fan', 'spear', 'hoe'][s], items: s === 1 ? {} : bag() }, { weapon: ['katana', 'gun', 'spear', 'bow'][s], items: bag() }, n), A = S.brain('normal', undefined, true), B = S.brain(lv, undefined, true);
    for (let i = 0; i < 60 * 120 && !w.over; i++) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60, w), S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); w.events.length = 0;
      for (const f of w.all) assert.ok(Number.isFinite(f.x + f.z + f.hp + f.yaw) && Math.hypot(f.x, f.z) <= w.arena + 0.6, `${n} ${lv} ${s} ${f.id}`); }
    assert.ok(w.over, `終わらない ${n} ${lv} ${s}`);
  }
});

/* ---------- 倒れた者の道具 ---------- */
const fallen = (items, o = {}) => { const w = army(2, () => 0.5, o.p, o.e); freeze(w); const e = crew(w, 1)[0]; only(w, e); e.items = items; Object.assign(e, { x: 0, z: 0, hp: 1 }); w.a.x = 6; w.a.z = 0; w.b.x = -8; w.b.z = 0; w.things.push({ id: 99, kind: 'powder', by: 'player', t: 1.59, x: 0.3, y: 0.06, z: 0, vx: 0, vy: 0, vz: 0, down: true }); const ev = run(w, 2); return { w, e, ev }; };
const walkTo = (w, f, l) => { f.x = l.x; f.z = l.z + 0.3; return run(w, 0.1); };

test('足軽は少しずつ道具を持ち、倒れるとひとつの包みになって転がる', () => {
  const all = army(4, seeded(8)); assert.ok(crew(all, 0).concat(crew(all, 1)).every(f => Object.values(f.items).reduce((a, b) => a + b, 0) >= 1));
  const { w, e, ev } = fallen({ hyoro: 2, powder: 1 }); assert.equal(w.loot.length, 1); assert.deepEqual(w.loot[0].items, { hyoro: 2, powder: 1 }); assert.deepEqual(e.items, {}); assert.ok(w.loot[0].down && w.loot[0].y === 0); assert.ok(ev.some(x => x.type === 'thump'));
});
test('何も持たない者が倒れても、包みは落ちない', () => { assert.equal(fallen({}).w.loot.length, 0); });
test('大将が包みの上を通ると、全部拾える', () => {
  const { w } = fallen({ hyoro: 2, powder: 1 }), ev = walkTo(w, w.a, w.loot[0]); assert.equal(w.a.items.hyoro, 2); assert.equal(w.a.items.powder, 1); assert.equal(w.loot.length, 0);
  const got = ev.filter(x => x.type === 'loot'); assert.equal(got.length, 1); assert.deepEqual(got[0].got, { hyoro: 2, powder: 1 }); assert.equal(got[0].left, false);
});
test('持ちきれない分は、包みに残る。火打石は1つまで', () => {
  const { w } = fallen({ hyoro: 3, powder: 1, flint: 1 }, { p: { items: { ume: 9, oil: 3, flint: 1 } } }), l = w.loot[0]; let ev = walkTo(w, w.a, l);
  assert.equal(w.a.items.hyoro, 1); assert.ok(!w.a.items.powder); assert.equal(w.a.items.flint, 1); assert.deepEqual(l.items, { hyoro: 2, powder: 1, flint: 1 }); assert.ok(ev.some(x => x.type === 'loot' && x.left));
  ev = run(w, 1); assert.ok(!ev.some(x => x.type === 'loot' || x.type === 'full'), '立っている間、何度も知らせない'); w.a.x += 4; run(w, 0.1); ev = walkTo(w, w.a, l); assert.equal(ev.filter(x => x.type === 'full').length, 1);
  w.a.items.ume = 0; run(w, 0.1); assert.equal(w.a.items.hyoro, 3);
});
test('公家と足軽は拾わない', () => {
  const { w } = fallen({ ume: 1 }, { p: { kind: 'kuge', weapon: 'fan' } }); const ev = walkTo(w, w.a, w.loot[0]); assert.equal(w.loot.length, 1); assert.ok(!ev.some(x => x.type === 'loot' || x.type === 'full'));
  const v = fallen({ ume: 1 }).w, f = S.createFight(() => 0.5, {}, {}, 2).all[2]; f.mind = null; v.all.push(f); walkTo(v, f, v.loot[0]); assert.equal(v.loot.length, 1);
});
test('傷ついて食べ物のない敵の大将は、包みを拾いに行って食べる', () => {
  let picked = 0, ate = 0; for (let n = 0; n < 12; n++) { const { w } = fallen({ hyoro: 1 }), r = seeded(n + 1), b = S.brain('hard', undefined, true); Object.assign(w.b, { hp: 60, x: w.loot[0].x - 4, z: w.loot[0].z }); w.a.x = 9; w.a.z = 4;
    for (let i = 0; i < 120 * 6; i++) { S.step(w, {}, S.think(b, w.b, w.a, r, DT, w), DT); for (const e of w.events.splice(0)) { if (e.type === 'loot' && e.by === 'enemy') picked++; if (e.type === 'eat' && e.by === 'enemy') ate++; } } }
  assert.ok(picked >= 9 && ate >= 7, `拾った${picked} 食べた${ate}`);
});
test('大将が倒れたときも、残りの道具は転がる。勝負のあとは拾えない', () => {
  const w = S.createFight(() => 0.5, {}, { items: { oil: 2 } }); w.a.z = 0.8; w.b.z = -0.8; w.b.hp = 1; const ev = run(w, 3, i => ({ ...tap('left')(i), yaw: 0 })); assert.ok(ev.some(e => e.type === 'kill')); assert.deepEqual(w.loot[0].items, { oil: 2 });
  assert.ok(!walkTo(w, w.a, w.loot[0]).some(e => e.type === 'loot')); assert.equal(w.loot.length, 1);
});

/* ---------- 視点の補助 ---------- */
const field = (spots, o = {}) => { const w = army(4, () => 0.5, o.p, o.e); freeze(w); const es = crew(w, 1); w.all = [w.a, w.b]; w.a.x = w.a.z = 0; w.b.x = 0; w.b.z = -9; spots.forEach(([x, z], i) => { Object.assign(es[i], { x, z }); w.all.push(es[i]); }); return { w, es, g: {}, look: { yaw: 0, pitch: 0 } }; };
const watch = (s, sec) => { for (let i = 0; i < sec / DT; i++) S.gaze(s.g, s.w, s.w.a, s.look, DT); return s; };
test('ロックオン: Tab で 近い敵 → 将軍 → 切る → 近い敵。一騎打ちでは、切るか入れるか', () => {
  const turn = (g, army) => { const to = S.nextAim(g, army); S.setAim(g, to); return to; }, g = {}; assert.deepEqual([1, 2, 3, 4].map(() => turn(g, true)), ['chief', 'off', 'near', 'chief']); const d = {}; assert.deepEqual([1, 2, 3].map(() => turn(d, false)), ['off', 'near', 'off']);
});
test('ロックオン: 切っている間は、視点が動かず、印も出ない。入れ直すと、また近い敵へ向く', () => {
  const s = field([[3, -3], [-6, -8]]); watch(s, 0.5); assert.ok(s.g.mark); const y = s.look.yaw, p = s.look.pitch; S.setAim(s.g, 'off'); s.w.a.x += 2; watch(s, 2); assert.equal(s.g.mark, null); assert.deepEqual([s.look.yaw, s.look.pitch], [y, p]);
  S.setAim(s.g, 'near'); watch(s, 1.5); assert.ok(s.g.mark); assert.notEqual(s.look.yaw, y);
});
const facing = (s, o) => Math.abs(S.wrap(s.look.yaw - Math.atan2(s.w.a.x - o.x, s.w.a.z - o.z)));

test('視点は、視界の中でいちばん近い敵へ向く。後ろのもっと近い敵には向かない', () => { const s = watch(field([[2, -3], [-3, -4], [0.5, 1.5]]), 1); assert.equal(s.g.mark, s.es[0].id); assert.ok(facing(s, s.es[0]) < 0.02); });
test('弓や銃で拡大している間は、狭くなった視界の外の近い敵へは向かない', () => {
  const spots = [[2.2, -2.8], [0.5, -7]], wide = watch(field(spots), 1), near = field(spots); near.g.view = 0.53; watch(near, 1); assert.equal(wide.g.mark, wide.es[0].id); assert.equal(near.g.mark, near.es[1].id); assert.ok(facing(near, near.es[1]) < 0.02);
});
test('視界に誰もいないときは、少し待ってから、いちばん近い敵へ振り向く', () => {
  const s = field([[0.5, 3], [2, 6]]); s.w.b.z = 9; watch(s, 0.4); assert.equal(s.look.yaw, 0); watch(s, 1.6); assert.equal(s.g.mark, s.es[0].id); assert.ok(facing(s, s.es[0]) < 0.02);
  const v = field([[0.3, 2]]); v.w.b.x = 8; v.w.b.z = 0; watch(v, 2); assert.equal(v.g.mark, v.es[0].id, '振り向く途中に見えた遠い敵で止まらない');
});
test('自分で視点を動かした直後は、手を出さない', () => { const s = field([[2, -3]]); s.g.hands = S.GAZE.hands; watch(s, 0.55); assert.equal(s.look.yaw, 0); watch(s, 1); assert.ok(facing(s, s.es[0]) < 0.02); });
test('同じくらいの距離に敵が並んでも、目移りしない。倒れたら次の敵へ移る', () => {
  const s = watch(field([[1, -3], [-1, -3.1]]), 0.5); let turns = 0, was = s.g.mark; for (let i = 0; i < 240; i++) { s.es[1].z = -3.1 + Math.sin(i / 9) * 0.5; S.gaze(s.g, s.w, s.w.a, s.look, DT); turns += s.g.mark !== was; was = s.g.mark; } assert.equal(turns, 0);
  s.es[0].state = 'dead'; watch(s, 1); assert.equal(s.g.mark, s.es[1].id);
});
test('大将を狙うと決めたら、近くに足軽がいても大将を追う', () => { const s = field([[1, -2]]); s.w.b.x = 6; s.w.b.z = 2; s.g.chief = true; watch(s, 1.5); assert.equal(s.g.mark, 'enemy'); assert.ok(facing(s, s.w.b) < 0.02); });
test('立っている敵には、視点の補助だけで矢も弾も札も当たる', () => {
  for (const [kind, weapon] of [['samurai', 'bow'], ['samurai', 'gun'], ['kuge', 'fan']]) for (const d of [3, 6, 9]) {
    const w = S.createFight(() => 0.5, { kind, weapon }), g = {}, look = { yaw: 0.5, pitch: 0.2 }; Object.assign(w.a, { x: 0, z: 0 }); let hit = false;
    for (let i = 0; i < 120 * 5 && !hit; i++) { Object.assign(w.b, { x: 0, z: -d, vx: 0, vz: 0 }); S.gaze(g, w, w.a, look, DT); S.step(w, { mx: 0, mz: 0, ...look, ...(weapon === 'fan' ? { spell: i === 90 ? 0 : undefined } : { pressed: i === 90, released: i > 240 }) }, {}, DT); for (const e of w.events.splice(0)) if (e.type === 'hit' && e.by === 'player') hit = true; } assert.ok(hit, `${weapon} ${d}m`);
  }
});
test('弓で狙っている間に自分で動かしたら、放つまで任せる', () => { const s = field([[0, -6]], { p: { weapon: 'bow' } }); s.w.a.state = 'ready'; s.w.a.dir = 'shoot'; s.g.hands = 0.1; watch(s, 0.2); s.look.yaw = 0.3; watch(s, 2); assert.equal(s.look.yaw, 0.3); s.w.a.state = 'recover'; watch(s, 1); assert.ok(facing(s, s.es[0]) < 0.02); });
test('投げる道具は、狙った敵の足元へ届く', () => {
  for (const d of [3, 5, 7]) { const w = S.createFight(() => 0.5, { items: { oil: 1 } }), g = {}, look = { yaw: 0, pitch: 0 }; Object.assign(w.a, { x: 0, z: 0 }); let first = true;
    for (let i = 0; i < 120 * 3 && !w.zones.length; i++) { Object.assign(w.b, { x: 1, z: -d, hp: 160 }); S.gaze(g, w, w.a, look, DT); S.step(w, { mx: 0, mz: 0, ...look, item: first ? 'oil' : undefined }, {}, DT); first = false; w.events.length = 0; } assert.ok(w.zones.length && S.dist(w.zones[0], w.b) < 1.2, `${d}m ずれ${w.zones[0] && S.dist(w.zones[0], w.b).toFixed(2)}`); }
});

/* ---------- 連打への切り返し ---------- */
// 近くで、振る回数と休みを決めて斬り続ける。敵の体力は減らさない
const spam = (n, rest, o = {}) => { const r = seeded(o.seed || 1), w = S.createFight(r, { weapon: o.weapon || 'katana', kind: o.kind }, {}), b = S.brain(o.lv || 'hard', undefined, true), ev = []; let cnt = 0, wait = 0, was = 'idle', t = 0;
  for (let i = 0; i < 120 * (o.sec || 6); i++) { w.a.hp = w.b.hp = 160; w.a.x = w.a.z = 0; const d = Math.hypot(w.b.x, w.b.z) || 1; if (d > 2 || d < 1) { w.b.x *= 1.5 / d; w.b.z *= 1.5 / d; } wait -= DT; if (w.a.state === 'strike' && was !== 'strike' && ++cnt >= n) { cnt = 0; wait = rest; } was = w.a.state;
    S.step(w, { yaw: Math.atan2(-w.b.x, -w.b.z), combo: true, released: true, pressed: wait <= 0 && i % 12 === 0 && (n > 9 || w.a.state === 'idle') }, S.think(b, w.b, w.a, r, DT, w), DT); for (const e of w.events.splice(0)) ev.push({ ...e, at: i * DT }); } return { w, b, ev }; };
test('休まず振り続けると、敵の大将は拍子を読んで、弾くか避ける', () => { let read = 0, stopped = 0; for (let s = 1; s <= 10; s++) { const { ev } = spam(99, 0, { seed: s }); read += ev.filter(e => e.type === 'read').length; stopped += ev.filter(e => (e.type === 'parry' && e.by === 'player') || (e.type === 'evade' && e.to === 'enemy')).length; } assert.ok(read >= 20, `読み${read}`); assert.ok(stopped >= read * 0.6, `読み${read} 防ぎ${stopped}`); });
test('2回斬って間をあける戦い方は、読まれない', () => { for (let s = 1; s <= 10; s++) assert.equal(spam(2, 1.6, { seed: s }).ev.filter(e => e.type === 'read').length, 0); });
test('拍子を読んで弾いたあと、敵はよろめいている間に斬り返す', () => { let n = 0, back = 0; for (let s = 1; s <= 12; s++) { const { ev } = spam(99, 0, { seed: s }); for (const p of ev.filter(e => e.type === 'parry' && e.by === 'player' && e.at < 5 && ev.some(q => q.type === 'read' && q.at <= e.at && q.at > e.at - 0.3))) { n++; back += ev.some(e => e.type === 'hit' && e.by === 'enemy' && e.at > p.at && e.at < p.at + 0.85); } } assert.ok(n >= 10 && back >= n * 0.9, `弾き${n} 斬り返し${back}`); });
test('弱い敵ほど、読まれにくい', () => { const c = lv => { let n = 0; for (let s = 1; s <= 80; s++) n += spam(3, 1.3, { seed: s, lv, sec: 5 }).ev.filter(e => e.type === 'read').length; return n; }, e = c('easy'), h = c('hard'); assert.ok(e < h * 0.7, `弱い${e} 強い${h}`); });
test('扇子で叩く手数と、足軽の頭脳は、読みに関わらない', () => { assert.equal(spam(99, 0, { kind: 'kuge', weapon: 'fan' }).ev.filter(e => e.type === 'read').length, 0); assert.equal(S.CREW.read, undefined); });

test('追っていた敵が横へ飛びのいて視界から出ても、待たずに追う', () => { const s = watch(field([[0, -1.5], [0.5, -7]]), 0.5); assert.equal(s.g.mark, s.es[0].id); Object.assign(s.es[0], { x: 2, z: 0.2 }); watch(s, 0.45); assert.equal(s.g.mark, s.es[0].id); assert.ok(facing(s, s.es[0]) < 0.2, facing(s, s.es[0])); });

/* ---------- 農民: 道具の名人と儀式 ---------- */
const farm = (gap = 6, items = {}, e = {}, army = 0) => { const w = S.createFight(() => 0.5, { kind: 'noumin', weapon: 'hoe', items }, e, army); Object.assign(w.a, { x: 0, z: gap / 2 }); Object.assign(w.b, { x: 0, z: -gap / 2 }); return w; };
const does = k => i => (i === 0 ? { yaw: 0, rite: k } : { yaw: 0 });
test('農民は、道具をほかの身分の2倍持てる', () => {
  const f = farm().a; assert.equal(S.room(f, 'hyoro'), 20); assert.equal(S.room(f, 'oil'), 8); assert.equal(S.room(f, 'flint'), 1); assert.equal(S.room(duel().a, 'hyoro'), 10); assert.equal(S.holdOf('noumin', true), 20); assert.equal(S.holdOf('samurai', false), 4);
});
test('農民は、食べるのも投げるのも早く、次に使えるまでも短い', () => {
  const eat = kind => { const w = S.createFight(() => 0.5, { kind, items: { hyoro: 2 } }); w.a.hp = 20; const ev = run(w, 1.2, i => ({ item: i === 0 ? 'hyoro' : undefined })); return [ev.find(e => e.type === 'eat').at, w.a.foodT]; };
  const [t1, r1] = eat('samurai'), [t2, r2] = eat('noumin'); assert.ok(Math.abs(t2 / t1 - 0.6) < 0.03, `${t2} ${t1}`); assert.ok(r2 < r1 - 1);
  const w = farm(6, { oil: 1 }); assert.ok(run(w, 0.5, i => ({ item: i === 0 ? 'oil' : undefined })).find(e => e.type === 'throw').at < 0.17);
});
test('敵の農民も、投げるときは大きく振りかぶる', () => { const f = farm(6, { oil: 1 }).a; f.using = 'oil'; f.slowHand = true; assert.equal(S.useTime(f), S.ITEMS.oil.use * 2.6); });
test('農民は、油で滑らない', () => {
  const go = kind => { const w = S.createFight(() => 0.5, { kind }); w.b.x = 9; w.zones.push({ id: 90, kind: 'oil', by: 'enemy', x: 0, z: 4, r: 1.8, t: 0, life: 25 }); return run(w, 1, () => ({ mz: 1, yaw: 0 })).filter(e => e.type === 'slip').length; }; assert.equal(go('samurai'), 1); assert.equal(go('noumin'), 0);
});
test('儀式は農民だけができ、やり終えると同じ儀式だけ休みが要る', () => {
  assert.equal(S.refuseRite(duel().a, 'rain'), 'none'); assert.ok(run(duel(6), 0.1, does('rain')).some(e => e.type === 'refuse' && e.why === 'none'));
  const w = farm(), ev = run(w, 1.5, does('oath')); assert.deepEqual(types(ev), ['rite', 'rited']); assert.ok(Math.abs(ev[1].at - S.RITES.oath.cast) < 0.03); assert.equal(S.refuseRite(w.a, 'oath'), 'rest'); assert.equal(S.refuseRite(w.a, 'dance'), null);
  assert.deepEqual(types(run(w, 0.2, does('oath'))), ['refuse']);
});
test('儀式の途中で斬られると、やり直し。待ち時間は要らない', () => {
  const w = farm(1.6), ev = run(w, 1.6, does('dance'), i => ({ yaw: Math.PI, ...tap('diag')(i) })); assert.ok(ev.some(e => e.type === 'hit')); assert.ok(!ev.some(e => e.type === 'rited')); assert.equal(S.refuseRite(w.a, 'dance'), null);
});
test('儀式は、回避でも受けでもやめられる', () => { for (const q of [{ dodge: true }, { guard: true }]) { const w = farm(), ev = run(w, 1.6, i => (i === 0 ? { rite: 'rain' } : i === 40 ? q : {})); assert.ok(!ev.some(e => e.type === 'rited'), JSON.stringify(q)); assert.equal(w.rain, 0); } });
test('雨乞い: 火が消え、火薬もしめり、火打石も使えない', () => {
  const w = farm(6, { flint: 1, powder: 1 }); w.a.burnT = 5; w.zones.push({ id: 90, kind: 'fire', by: 'enemy', x: 5, z: 5, r: 1, t: 0, life: 20 }); const ev = run(w, 1.4, does('rain')); assert.ok(ev.some(e => e.type === 'rited')); assert.equal(w.a.burnT, 0);
  run(w, 0.7); assert.ok(!w.zones.some(z => z.kind === 'fire')); assert.equal(S.refuse(w.a, 'flint'), 'wet'); assert.equal(S.refuse(w.a, 'powder'), 'wet'); w.things.push({ id: 91, kind: 'powder', by: 'enemy', t: 0, x: 0, y: 0.06, z: 3, vx: 0, vy: 0, vz: 0, down: true });
  assert.deepEqual(types(run(w, 2)), ['fizz']); run(w, S.RITES.rain.time); assert.equal(w.rain, 0); assert.equal(S.refuse(w.a, 'flint'), null);
});
test('雨乞い: 油に火がつかない', () => { const w = farm(); w.rain = 5; w.zones.push({ id: 90, kind: 'oil', by: 'player', x: 6, z: 0, r: 1.8, t: 0, life: 25 }, { id: 92, kind: 'fire', by: 'player', x: 6, z: 0, r: 1, t: 0, life: 9 }); run(w, 1); assert.deepEqual(w.zones.map(z => z.kind), ['oil']); });
test('雨乞い: 火縄銃が撃てず、敵の足の速さが半分になる。農民も鈍り、降らせた側と弓はそのまま', () => {
  const shots = weapon => { const w = farm(8, {}, { weapon }); w.rain = 5; w.rainTeam = 0; return run(w, 1.2, undefined, i => ({ yaw: Math.PI, pressed: i === 5, released: i > 60 })).filter(e => e.type === 'shoot').length; }; assert.equal(shots('gun'), 0); assert.equal(shots('bow'), 1);
  const pace = (rain, kind) => { const w = farm(8, {}, { kind }); w.rain = rain; w.rainTeam = 0; run(w, 1, undefined, () => ({ yaw: 0, mz: 1 })); return -w.b.z; }; assert.equal(S.RITES.rain.time, 12); const go = kind => { const w = farm(8, {}, { kind }), at = w.b.z; w.rain = 5; w.rainTeam = 0; run(w, 1, undefined, () => ({ yaw: 0, mz: 1 })); const wet = Math.abs(w.b.z - at), d = farm(8, {}, { kind }); run(d, 1, undefined, () => ({ yaw: 0, mz: 1 })); return wet / Math.abs(d.b.z - at); }; for (const k of ['samurai', 'noumin']) assert.ok(Math.abs(go(k) - 0.5) < 0.04, `${k} ${go(k)}`); assert.ok(pace(5, 'samurai') < pace(0, 'samurai'));
  const both = slowT => { const w = farm(8, {}, { kind: 'samurai' }), at = w.b.z; w.rain = 5; w.rainTeam = 0; w.b.slowT = slowT; run(w, 1, undefined, () => ({ yaw: 0, mz: 1 })); return w.b.z - at; }; assert.ok(Math.abs(both(9) - both(0)) < 0.05);      // 公家の歌と重なっても、それより遅くはならない
  const mine = rain => { const w = farm(8); const at = w.a.z; w.rain = rain; w.rainTeam = 0; run(w, 1, () => ({ yaw: Math.PI, mz: 1 })); return w.a.z - at; }; assert.equal(mine(5), mine(0));
});
test('虫送り: まわりの敵を焼いて押し返し、自分の悪い効き目が消える', () => {
  const w = farm(2.4); w.a.fx.weak = 9; w.a.slowT = 9; const ev = run(w, 1, does('torch')); const hit = ev.find(e => e.type === 'hit'); assert.equal(hit.shot, 'torch'); assert.ok(hit.amount >= 30 && hit.amount <= 50, `傷${hit.amount}`); assert.ok(run(farm(4.6), 1, does('torch')).some(e => e.type === 'hit')); assert.ok(S.dist(w.a, w.b) > 3, `距離${S.dist(w.a, w.b)}`); assert.ok(w.b.burnT > 0); assert.equal(w.a.fx.weak + w.a.slowT, 0);
  const far = farm(S.RITES.torch.r + 0.5); assert.ok(!run(far, 1, does('torch')).some(e => e.type === 'hit'));
});
test('虫送り: まわりの油に火がつくが、自分の立っている油にはつかない', () => {
  const w = farm(9); w.zones.push({ id: 90, kind: 'oil', by: 'player', x: 0, z: 4.5, r: 1.8, t: 0, life: 25 }, { id: 91, kind: 'oil', by: 'player', x: 4.4, z: 4.5, r: 1.8, t: 0, life: 25 }); const ev = run(w, 0.7, does('torch')); assert.equal(ev.filter(e => e.type === 'ignite').length, 1); assert.equal(w.zones.find(z => z.id === 90).kind, 'oil');
});
test('誓い: 大将の攻撃力と守りが侍を上回り、味方の足軽には公家の歌と同じだけ効く。唱える時間は0.9秒', () => {
  for (const k of ['rain', 'dance', 'oath']) assert.equal(S.RITES[k].cast, 0.9); const sam = S.CLASSES.samurai, m = S.createFight(() => 0.5, { kind: 'noumin', weapon: 'hoe' }, {}, 2), pal = m.all.find(f => f.team === 0 && !f.lead); for (const f of m.all) f.mind = null; Object.assign(m.a, { x: 0, z: 9 }); Object.assign(m.b, { x: 0, z: -15 }); Object.assign(pal, { x: 2, z: 9 }); const a0 = S.atkOf(pal), d0 = S.defOf(pal);
  run(m, 1, does('oath')); assert.ok(Math.abs(S.atkOf(m.a) - 124 * S.FX.vow.might) < 1e-9 && S.atkOf(m.a) > sam.atk); assert.ok(Math.abs(S.defOf(m.a) - 124 * S.FX.vow.ward) < 1e-9 && S.defOf(m.a) > sam.dfe); assert.ok(S.FX.vow.might > S.FX.might && S.FX.vow.ward > S.FX.ward);
  assert.ok(Math.abs(S.atkOf(pal) / a0 - S.FX.might) < 1e-9 && Math.abs(S.defOf(pal) / d0 - S.FX.ward) < 1e-9); run(m, S.RITES.oath.time); assert.equal(S.atkOf(m.a), 124); assert.equal(S.defOf(m.a), 124);
});
test('豊年踊りと一味神水は、近くの味方にも効き、敵には効かない', () => {
  const w = farm(12, {}, {}, 2), pal = w.all.find(f => f.id === 'f0'), far = w.all.find(f => f.id === 'f1'); for (const f of w.all) { f.mind = null; f.hp = 50; } Object.assign(pal, { x: 2, z: 6 }); Object.assign(far, { x: -11, z: 6 }); Object.assign(w.b, { x: 0, z: 3 });
  const ev = run(w, 1.4, does('dance')); assert.deepEqual([w.a.hp, pal.hp, far.hp, w.b.hp], [90, 90, 50, 50]); assert.equal(ev.find(e => e.type === 'rited').heals.length, 2);
  run(w, 1.4, does('oath')); assert.ok(w.a.fx.might > 7 && w.a.fx.ward > 7 && pal.fx.might > 7 && pal.fx.ward > 7); assert.equal(far.fx.might + w.b.fx.might, 0);
});
test('豊年踊りは、体力の上限を超えない', () => { const w = farm(); w.a.hp = 110; run(w, 1.4, does('dance')); assert.equal(w.a.hp, w.a.stats.hp); });
test('敵の大将は、技か道具を使ったら、難易度ごとの秒数だけ次を使わない。止められたら、使ったことにせず、すぐやり直せる。道具の回数にも上限がある。油に火をつける続き技だけは例外', () => {
  const lv = l => S.LEVELS[l]; assert.ok(lv('easy').lull > lv('normal').lull && lv('normal').lull > lv('hard').lull); assert.ok(lv('easy').uses < lv('normal').uses && lv('normal').uses < lv('hard').uses);
  let total = 0, chains = 0; for (const l of ['easy', 'normal', 'hard']) for (const [kind, weapon] of [['samurai', 'katana'], ['ashigaru', 'spear'], ['noumin', 'hoe']]) for (let s = 0; s < 5; s++) {
    const r = seeded(s * 7 + 2), w = S.createFight(r, { kind: 'samurai' }, { kind, weapon, items: S.pack(6, 4, r) }, s % 2 * 4), A = S.brain('normal'), B = S.brain(l, undefined, true); let was = null, end = -99, last = null, used = 0, had = 0; w.a.floor = 1; w.b.floor = 1;
    for (let i = 0; i < 60 * 40; i++) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60, w), S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); w.events.length = 0; const f = w.b, now = f.state === 'rite' ? f.rite : f.state === 'use' ? f.using : null;
      if (now && !was) { had = f.items[now]; const chain = now === 'flint' && last === 'oil'; total++; if (chain) chains++; else { assert.ok(w.time - end > (last ? lv(l).lull : 0.5) - 0.1, `${l} ${kind} ${last}→${now} ${(w.time - end).toFixed(2)}秒`); if (f.state === 'use') assert.ok(used < lv(l).uses, `${l} ${kind} 道具${used + 1}回目`); } } if (was && !now) { const item = was in S.ITEMS, done = item ? (f.items[was] || 0) < had : f.rites[was] > 0; end = w.time; last = done ? was : null; if (done && item) used++; } was = now; } }
  assert.ok(total > 60, `${total}回`); assert.ok(chains > 0, '続き技が出ない');
});
test('自分の頭脳（練習やタイトルの映像で動く味方側）には、敵の手加減がかからない', () => { const w = S.createFight(seeded(1), { kind: 'ashigaru', weapon: 'spear' }), b = S.brain('hard'); w.a.state = 'rite'; w.a.rite = 'dash'; S.think(b, w.a, w.b, seeded(1), DT, w); assert.equal(b.lullT, 0); });
test('農民の頭脳は、4つの儀式をどれも使う。侍と足軽は、自分の身分の技だけを使う', () => {
  const seen = (kind, weapon, foe, N = 16) => { const n = {}; for (let s = 1; s <= N; s++) { const r = seeded(s), w = S.createFight(r, { kind: 'samurai', weapon: foe[s % foe.length] }, { kind, weapon }, s % 2 * 3), A = S.brain('normal', w.a.weapon === 'gun' ? ['gun', 'katana'] : undefined), B = S.brain('normal', undefined, true); for (let i = 0; i < 60 * 40 && !w.over; i++) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60, w), S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); for (const e of w.events.splice(0)) if (e.type === 'rited') n[e.rite] = (n[e.rite] || 0) + 1; } } return n; };
  const n = seen('noumin', 'hoe', ['gun', 'katana'], 40); for (const k in S.RITES) assert.ok(n[k] >= 2, `${k} ${n[k]}`); const q = seen('samurai', 'katana', ['katana', 'spear'], 40); assert.deepEqual(Object.keys(q).filter(k => !S.FEATS[k]), []);
  const m = seen('ashigaru', 'spear', ['bow', 'gun', 'bow', 'katana'], 40); for (const k in m) assert.ok(S.FEATS[k] || S.TACTICS[k], k); for (const k in S.TACTICS) assert.ok(m[k] >= 2, `${k} ${m[k]}`); for (const k in S.FEATS) assert.ok(q[k] >= 2, `${k} ${q[k]}`);      // 足軽は、4つの戦法を使う
});
/* ---------- 足軽: 戦法 ---------- */
const foot = (gap = 6, o = {}, e = {}, army = 0) => { const w = S.createFight(() => 0.5, { kind: 'ashigaru', weapon: 'spear', ...o }, e, army); Object.assign(w.a, { x: 0, z: gap / 2 }); Object.assign(w.b, { x: 0, z: -gap / 2 }); return w; };
const back = more => i => ({ yaw: Math.PI, ...(typeof more === 'function' ? more(i) : more) });      // 敵がこちらを向いて動く
test('戦法は足軽の大将だけが使え、儀式は使えない', () => {
  const f = foot(6, {}, {}, 2); for (const k in S.TACTICS) { assert.equal(S.refuseRite(f.a, k), null); assert.equal(S.refuseRite(duel().a, k), 'none'); assert.equal(S.refuseRite(farm().a, k), 'none'); assert.equal(S.refuseRite(f.all.find(m => !m.lead), k), 'none'); } for (const k in S.RITES) assert.equal(S.refuseRite(f.a, k), 'none');
  const w = foot(), ev = run(w, 1.2, does('cheer')); assert.deepEqual(types(ev), ['rite', 'rited']); assert.equal(S.refuseRite(w.a, 'cheer'), 'rest'); assert.equal(S.refuseRite(w.a, 'dash'), null); assert.deepEqual(types(run(w, 0.2, does('cheer'))), ['refuse']);
});
test('投石: 遠くの敵に当たり、傷は浅い。受ければ防げる', () => {
  const go = fb => { const w = foot(8); return run(w, 1.2, i => ({ yaw: 0, pitch: 0, rite: i ? undefined : 'stone' }), back(fb)).filter(e => e.shot === 'stone'); }; const h = go({})[0]; assert.equal(h.type, 'hit'); assert.ok(h.amount >= 4 && h.amount <= 11, `傷${h.amount}`); assert.equal(go({ guard: true })[0].type, 'block');
});
test('投石: 弓の狙い・和歌・儀式・食事を止める', () => {
  for (const [e, act, bad] of [[{ weapon: 'bow' }, i => ({ pressed: i === 0, released: i > 118 }), 'shoot'], [{ kind: 'kuge', weapon: 'fan' }, i => ({ spell: i === 45 ? 3 : undefined }), 'cast'], [{ kind: 'noumin', weapon: 'hoe' }, i => ({ rite: i ? undefined : 'dance' }), 'rited'], [{ items: { hyoro: 1 } }, i => ({ item: i ? undefined : 'hyoro' }), 'eat']]) {
    const go = throws => { const w = foot(8, {}, e); w.b.hp = 60; return run(w, 1.4, i => ({ yaw: 0, pitch: 0, rite: throws && !i ? 'stone' : undefined }), back(act)).some(q => q.type === bad && q.by === 'enemy'); }; assert.ok(go(false), bad + ' もともと出ない'); assert.ok(!go(true), bad + ' が止まらない'); }
});
test('投石: 5、6個の石つぶてを一度に投げる。近いほど多く当たり、1つの威力は、大きな石だったときの0.66倍', () => {
  assert.ok(Math.abs(S.TACTICS.stone.power - 12 * 0.66) < 1e-9); const count = {}, near = [], far = [];
  for (let s = 1; s <= 40; s++) for (const [d, l] of [[2.5, near], [12, far]]) { const w = foot(d); w.rng = seeded(s); w.b.floor = 1; const T = d / 24, pitch = Math.atan2(1.15 - 1.6 + 3 * T * T, d); let seen = 0, hit = 0; for (const e of run(w, 1.4, i => ({ yaw: 0, pitch, rite: i ? undefined : 'stone' }), () => { seen = Math.max(seen, w.shots.length); return { yaw: Math.PI }; })) if (e.shot === 'stone' && e.type === 'hit') { assert.equal(e.nth, hit++); } count[seen] = (count[seen] || 0) + 1; l.push(hit); assert.ok(w.a.hits <= 1, '1回投げて、数えるのは1回'); }
  const avg = l => l.reduce((a, b) => a + b, 0) / l.length; assert.deepEqual(Object.keys(count), ['5', '6']); assert.ok(avg(near) > 4.8, `近く ${avg(near)}`); assert.ok(avg(far) >= 1 && avg(far) < 2.2, `遠く ${avg(far)}`);
});
test('投石: 全部受けても、大きくは押されない', () => { const w = foot(4), z = w.b.z; run(w, 1.4, i => ({ yaw: 0, pitch: -0.05, rite: i ? undefined : 'stone' }), () => ({ yaw: Math.PI, guard: true })); assert.ok(Math.abs(w.b.z - z) < 0.5, `${w.b.z - z}`); });
test('敵の足軽の大将は、間近では石を投げない', () => {
  let n = 0; for (let s = 1; s <= 14; s++) { const r = seeded(s * 7), w = S.createFight(r, {}, { kind: 'ashigaru', weapon: 'spear' }, 3), p = S.brain('normal', undefined, false), q = S.brain('normal', undefined, true); while (!w.over && w.time < 25) { const d = S.dist(w.a, w.b), st = w.b.state; S.step(w, S.think(p, w.a, w.b, r, 1 / 60, w), S.think(q, w.b, w.a, r, 1 / 60, w), 1 / 60); if (st !== 'rite' && w.b.state === 'rite' && w.b.rite === 'stone') { n++; assert.ok(d > 3.8, `${d}`); } w.events.length = 0; } } assert.ok(n > 2, `${n}回`);
});
test('投石: 立て続けには投げられない', () => { const w = foot(8), n = run(w, 8.9, () => ({ yaw: 0, rite: 'stone' })).filter(e => e.type === 'rited').length; assert.equal(n, 4); });
test('敵の足軽は、大きく振りかぶってから石を投げる', () => { const f = foot().a; f.rite = 'stone'; const t = S.castTime(f); f.slowHand = true; assert.ok(S.castTime(f) > t * 2); f.rite = 'cheer'; assert.equal(S.castTime(f), S.TACTICS.cheer.cast); });
test('武器の性能の表示: 速さは、実際に続けて攻撃した回数と合う。火縄銃は弾込めも含む', () => {
  for (const n of Object.keys(S.WEAPONS)) {
    const q = S.specOf(n), far = !!S.WEAPONS[n].shot, w = S.createFight(() => 0.5, { kind: 'samurai', weapon: n }, {}, 0); let c = 0, t0, t1; assert.equal(q.power, S.WEAPONS[n].power); assert.equal(q.reach, far ? null : S.WEAPONS[n].reach);
    for (let i = 0; i < 120 * 14; i++) { Object.assign(w.a, { x: 0, z: 9 }); Object.assign(w.b, { x: 0, z: -9 }); S.step(w, { yaw: 0, pressed: far ? w.a.state === 'idle' : i % 2 === 0, released: far ? w.a.state === 'ready' && w.a.t >= S.readyTime(w.a) : i % 2 === 1 }, { yaw: Math.PI }, DT); for (const e of w.events.splice(0)) if (['swing', 'shoot'].includes(e.type) && e.by === 'player') { c++; t0 ??= w.time; t1 = w.time; } }
    const real = (c - 1) / (t1 - t0); assert.ok(Math.abs(q.speed / real - 1) < 0.13, `${n} 表示${q.speed.toFixed(2)} 実際${real.toFixed(2)}`);
  }
});
/* 槍の連携。味方が近くにいれば4人までが付いて近くの敵を払い、いなければ一人で四連続技 */
const pair = (gap = 2.4, o = {}, e = {}, n = 4) => { const w = foot(gap, o, e, n); for (const f of w.all) if (f.team && !f.lead) Object.assign(f, { mind: null, x: 16, z: -10 }); w.a.floor = w.b.floor = 1; return w; }, mates = w => w.all.filter(f => !f.team && !f.lead), jabs = ev => ev.filter(e => e.type === 'swing' && e.jab);
const lined = w => { run(w, 1.6, does('brace'), back({})); return w; }, beat = (i, at = 10) => ({ yaw: 0, pressed: i === at, released: i === at }), calmed = w => { for (const f of mates(w)) Object.assign(f, { jabAt: w.time + 9, jabbed: -9, state: 'idle' }); return w; };      // calmed: 自分からは、しばらく攻めない
test('槍の連携: いちばん近い味方の足軽が4人まで、まわりに付いてくる。時間が過ぎると離れる', () => {
  const w = pair(20, {}, {}, 6); run(w, 2.6, does('brace'), back({})); const l = mates(w).filter(f => f.fx.brace > 0), a = w.a; assert.equal(l.length, 4); assert.deepEqual(l.map(f => f.slot).sort((p, q) => p - q), [-2, -1, 1, 2]); assert.equal(mates(w).filter(f => !(f.fx.brace > 0)).length, 2);
  const off = yaw => Math.max(...l.map(f => { const dx = f.x - a.x, dz = f.z - a.z; return Math.hypot(dx * Math.cos(yaw) - dz * Math.sin(yaw) - f.slot * S.JAB.gap, -dx * Math.sin(yaw) - dz * Math.cos(yaw) - S.JAB.ahead + (Math.abs(f.slot) - 1) * S.JAB.back); })); assert.ok(off(0) < 0.3, `ずれ${off(0)}`); run(w, 2, i => ({ yaw: 0.8, mz: i < 130 ? 1 : 0 })); assert.ok(off(0.8) < 0.4, `動いた後のずれ${off(0.8)}`);
  run(w, S.TACTICS.brace.time); assert.ok(w.all.every(f => !(f.fx.brace > 0)));
  for (const [n, slots] of [[1, 1], [2, 2], [3, 3]]) { const v = pair(20); mates(v).slice(n).forEach(f => { f.state = 'dead'; }); run(v, 1, does('brace'), back({})); assert.equal(mates(v).filter(f => f.fx.brace > 0).length, slots); }
});
test('槍の連携: 自分が何もしなくても、近くの敵を攻める。おもに薙ぎ払い、自分から離れすぎない', () => {
  const n = { sweep: 0, stab: 0 }; let far = 0, hits = 0; for (let s = 1; s <= 12; s++) { const w = pair(4.4); w.rng = seeded(s); run(w, 1.6, does('brace'), back({})); for (let i = 0; i < 960; i++) { S.step(w, { yaw: 0 }, { yaw: Math.PI, mz: S.dist(w.a, w.b) > 2 ? 1 : 0 }, DT); for (const e of w.events.splice(0)) if (e.jab) { if (e.type === 'swing') n[e.jab]++; else if (e.type === 'hit') hits++; } for (const f of mates(w)) if (f.fx.brace > 0) far = Math.max(far, S.dist(f, w.a)); } }
  assert.ok(n.sweep + n.stab > 12 * 10, JSON.stringify(n)); assert.ok(n.sweep / (n.sweep + n.stab) > 0.7 && n.stab > 0, JSON.stringify(n)); assert.ok(hits > (n.sweep + n.stab) * 0.6, `${hits}`); assert.ok(far < S.JAB.leash + 0.8, `${far}`);
  assert.equal(jabs(run(lined(pair(12)), 3, () => ({ yaw: 0 }), back({}))).length, 0, '遠い敵へは行かない');
});
test('槍の連携: 薙ぎ払いは突きより強く、並んだ敵をまとめて払う。突きは1人だけ', () => {
  assert.ok(S.JAB.sweep.power > 12 && S.JAB.stab.power < 12);
  for (const [move, many] of [['sweep', 3], ['stab', 1]]) { const w = pair(9); mates(w).slice(1).forEach(f => { f.state = 'dead'; }); w.all.filter(f => f.team && !f.lead).slice(0, 3).forEach((f, i) => Object.assign(f, { x: (i - 1) * 0.9 + 1, z: i === 1 ? 1.9 : 1.6, yaw: Math.PI })); run(w, 0.55, does('brace'), back({})); const f = mates(w)[0]; Object.assign(f, { x: 1, z: 4, yaw: 0, move, jabAt: w.time, state: 'idle', kx: 0, kz: 0 }); w.a.x = 1; const by = {}; for (const e of run(w, 0.9, () => ({ yaw: 0 }), back({}))) if (e.jab === move && ['hit', 'fall'].includes(e.type)) by[e.to] = 1; assert.equal(Object.keys(by).length, many, move); }
});
test('槍の連携: 自分が斬ると、付いている者も早めに、少しずつ遅れて同じ敵を攻める', () => {
  for (const weapon of ['spear', 'katana', 'hoe', 'sickle']) { assert.equal(jabs(run(calmed(lined(pair(1.7, { weapon }))), 1.4, () => ({ yaw: 0 }), back({}))).length, 0, weapon); const w = calmed(lined(pair(1.7, { weapon }))), ev = run(w, 1.4, i => beat(i), back({})), j = jabs(ev); assert.ok(j.length >= 3, `${weapon} ${j.length}`); assert.equal(new Set(j.map(e => e.by)).size, j.length); assert.ok(ev.filter(e => e.type === 'hit' && e.jab && e.to === 'enemy').length >= 2, weapon); }
});
test('槍の連携: 受けたとき・弾いたとき・かわしたときも、早めに攻める', () => {
  const go = me => { const w = calmed(lined(pair(1.6))); Object.assign(w.b, { x: w.a.x, z: w.a.z - 1.6, state: 'idle', kx: 0, kz: 0 }); return run(w, 1.6, me, back(i => ({ pressed: i === 20, released: i === 20, dir: 'diag' }))); };
  for (const [type, me] of [['block', () => ({ yaw: 0, guard: true, parry: false })], ['parry', i => ({ yaw: 0, guard: i > 36, parry: true })], ['dodge', i => ({ yaw: 0, dodge: i === 36, mx: 1 })]]) { const ev = go(me), at = ev.findIndex(e => e.type === type && (e.to === 'player' || e.by === 'player')); assert.ok(at >= 0, type); assert.ok(jabs(ev.slice(at)).length >= 1, type + 'の後に攻めない'); assert.equal(jabs(ev.slice(0, at)).length, 0, type); }
  assert.equal(jabs(run(calmed(lined(pair(2))), 1, i => ({ yaw: 0, dodge: i === 10, mx: 1 }), back({}))).length, 0, '攻めてこない敵の前で跳んでも、早めない');
});
test('槍の連携: 連打しても、1人の攻撃は決まった間隔より速くならない', () => {
  const w = lined(pair(1.4, { weapon: 'sickle' })), t = {}; for (let i = 0; i < 480; i++) { S.step(w, { yaw: 0, pressed: i % 6 === 0, released: i % 6 === 1, mz: 1 }, back({})(i), DT); for (const e of w.events.splice(0)) if (e.type === 'swing' && e.jab) { if (t[e.by]) assert.ok(w.time - t[e.by] > S.JAB.least - 0.02, `${w.time - t[e.by]}`); t[e.by] = w.time; } } assert.equal(Object.keys(t).length, 4);
});
test('槍の連携: 味方が1人でも付く。敵の大将が使えば敵の足軽も攻めるが、構えが長く、自分へは2人ずつ', () => {
  const w = pair(2.2); mates(w).slice(1).forEach(f => { f.state = 'dead'; }); lined(w); assert.ok(new Set(jabs(run(w, 3, () => ({ yaw: 0 }), back({}))).map(e => e.by)).size === 1);
  assert.ok(S.JAB.tell >= S.JAB.windup * 2); let n = 0, most = 0; for (let s = 1; s <= 6; s++) { const v = foot(2.6, { kind: 'samurai', weapon: 'katana' }, { kind: 'ashigaru', weapon: 'spear' }, 5); v.rng = seeded(s); for (const f of v.all) if (!f.team && !f.lead) Object.assign(f, { mind: null, x: 18, z: 10 }); v.a.floor = v.b.floor = 1; for (let i = 0; i < 1100; i++) { S.step(v, { yaw: 0 }, { yaw: Math.PI, rite: i ? undefined : 'brace' }, DT); n += jabs(v.events.splice(0)).filter(e => /^e/.test(e.by)).length; most = Math.max(most, v.all.filter(f => f.team && f.jab && ['ready', 'strike'].includes(f.state)).length); } }
  assert.ok(n > 20, `${n}`); assert.equal(most, S.JAB.mob);
});
test('槍の連携: 敵の足軽の薙ぎ払いは、受ければ防げ、弾けば相手がよろける。跳んでかわすこともできる', () => {
  const go = me => { const v = foot(2.2, { kind: 'samurai', weapon: 'katana' }, { kind: 'ashigaru', weapon: 'spear' }, 1), e = v.all.find(f => f.team && !f.lead); Object.assign(v.all.find(f => !f.team && !f.lead), { mind: null, x: 18, z: 10 }); run(v, 0.6, { yaw: 0 }, back(i => ({ rite: i ? undefined : 'brace' }))); Object.assign(v.b, { x: 0, z: -4 }); Object.assign(e, { x: 0, z: v.a.z - 1.9, yaw: Math.PI, state: 'idle', move: 'sweep', jabAt: v.time, kx: 0, kz: 0 }); const T = S.JAB.tell; return run(v, 1.2, i => ({ yaw: 0, ...me(i * DT, T) }), back({})).filter(q => q.to === 'player' || q.by === 'player'); };
  assert.ok(go(() => ({})).some(q => q.type === 'hit' && q.jab === 'sweep')); const g = go(() => ({ guard: true, parry: false })); assert.ok(g.some(q => q.type === 'block') && !g.some(q => q.type === 'hit'));
  const p = go((t, T) => ({ guard: t > T - 0.04, parry: true })); assert.ok(p.some(q => q.type === 'parry') && !p.some(q => q.type === 'hit')); assert.ok(!go((t, T) => ({ dodge: Math.abs(t - T) < DT * 0.6, mz: -1 })).some(q => q.type === 'hit'));
});
const solo = (gap, me = {}, fb = {}, sec = 2.6, e = {}) => { const w = foot(gap, me, e); w.b.floor = 1; return [run(w, sec, does('brace'), back(fb)), w]; };
test('一人のときの四連続技: 突き・薙ぎ払い・薙ぎ払い・柄の突きの4発がつながり、最後に大きく吹き飛ばす', () => {
  assert.deepEqual(S.CHAIN.map(c => c.dir), ['thrust', 'sweep', 'back', 'butt']);
  for (const weapon of ['spear', 'katana', 'hoe', 'sickle']) for (const gap of [1.2, 2.4, 3.3]) { const [ev, w] = solo(gap, { weapon }), h = ev.filter(e => e.type === 'hit'); assert.deepEqual(h.map(e => e.step), [0, 1, 2, 3], `${weapon} ${gap}m`); assert.ok(h.every(e => e.feat === 'chain')); const sum = h.reduce((s, e) => s + e.amount, 0); assert.ok(sum > 45 && sum < 85, `傷${sum}`); assert.ok(S.dist(w.a, w.b) > 3, `間${S.dist(w.a, w.b)}`); assert.equal(w.a.weapon, weapon); }
  const w = foot(2.4), gaps = []; w.b.floor = 1; run(w, 1.12, does('brace'), back({})); gaps.push(S.dist(w.a, w.b)); run(w, 1); gaps.push(S.dist(w.a, w.b)); assert.ok(gaps[1] - gaps[0] > 2, `飛んだ距離${gaps[1] - gaps[0]}`);
});
test('四連続技: 受け続けても、途中で崩れて最後の突きが入る。弾き返せば止まる', () => {
  const [ev] = solo(2.4, {}, { guard: true, parry: false }); assert.ok(ev.some(e => e.type === 'break')); assert.deepEqual(ev.filter(e => e.type === 'hit').map(e => e.step), [3]);
  const [p, w] = solo(2.4, {}, i => ({ guard: i > 26, parry: true }), 0.6); assert.ok(p.some(e => e.type === 'parry')); assert.equal(p.filter(e => e.type === 'hit').length, 0); assert.equal(w.a.state, 'stagger');
});
test('四連続技: 空を切っても最後まで出て、長い隙ができる。途中で回避すれば切り上げられ、斬られれば止まる', () => {
  const [ev, w] = solo(12, {}, {}, 1.5); assert.deepEqual(ev.filter(e => e.type === 'swing').map(e => e.step), [0, 1, 2, 3]); assert.equal(ev.filter(e => e.type === 'hit').length, 0); assert.equal(w.a.state, 'recover'); assert.ok(S.restTime(w.a) > 0.6);
  const v = foot(12), dodged = run(v, 1.5, i => ({ yaw: 0, rite: i ? undefined : 'brace', dodge: i === 50 }), back({})); assert.ok(dodged.some(e => e.type === 'dodge')); assert.ok(dodged.filter(e => e.type === 'swing').length < 4);
  const u = foot(5); u.a.floor = 1; run(u, 0.35, does('brace'), back({})); S.step(u, { yaw: 0 }, back({})(0), DT); u.b.x = 0; u.b.z = u.a.z - 9; u.a.state = 'stagger'; u.a.t = 0; u.a.stun = 0.5; u.a.skill = null; assert.equal(run(u, 1.2, () => ({ yaw: 0 }), back({})).filter(e => e.type === 'swing').length, 0);
});
test('四連続技: 味方が近くにいる間は出ない。武器を封じられていると出せない。敵は大きく引いてから出す', () => {
  const near = pair(2.4); assert.ok(!run(near, 1.6, does('brace'), back({})).some(e => e.step !== undefined)); const far = pair(2.4); for (const f of mates(far)) Object.assign(f, { mind: null, z: 20 }); assert.ok(run(far, 1.6, does('brace'), back({})).some(e => e.step === 3));
  const w = foot(2.4); run(w, 0.1, {}); assert.equal(S.refuseRite(w.a, 'brace'), null); w.a.fx.seal = 3; assert.equal(S.refuseRite(w.a, 'brace'), 'seal'); const v = pair(2.4); run(v, 0.1, {}); v.a.fx.seal = 3; assert.equal(S.refuseRite(v.a, 'brace'), null);
  w.a.rite = 'brace'; const t = S.castTime(w.a); w.a.slowHand = true; assert.ok(S.castTime(w.a) >= t * 2);
});
test('早駆け: その間に手の武器で当てた攻撃は1.4倍。投石や、早駆けが切れた後は変わらない', () => {
  const cut = (dash, weapon = 'katana') => { const w = foot(1.6, { weapon }); w.a.fx.dash = dash; return run(w, 1, i => ({ yaw: 0, pressed: i === 0, released: i === 0, dir: 'down' }), back({})).find(e => e.type === 'hit' && e.by === 'player').amount; };
  for (const weapon of ['katana', 'hoe']) assert.ok(Math.abs(cut(3, weapon) / cut(0, weapon) - 1.4) < 0.05, `${weapon} ${cut(3, weapon)} ${cut(0, weapon)}`);
  const toss = dash => { const w = foot(8); w.a.fx.dash = dash; return run(w, 1.2, i => ({ yaw: 0, pitch: 0, rite: i ? undefined : 'stone' }), back({})).find(e => e.shot === 'stone').amount; }; assert.equal(toss(3), toss(0));
});
test('鍬: 刀より遅いが、振り下ろしの1秒あたりの威力は刀に負けない', () => {
  const sec = k => { const g = S.WEAPONS[k]; return g.windup + g.strike + g.recover; }; assert.ok(sec('hoe') > sec('katana')); assert.ok(S.WEAPONS.hoe.power / sec('hoe') > S.WEAPONS.katana.power / sec('katana'));
});
test('早駆け: 数秒だけ、とても速く走れる', () => { const go = k => { const w = foot(4); w.b.x = 15; const z = w.a.z; run(w, 1.2, i => ({ yaw: 0, mz: 1, rite: i ? undefined : k })); return [z - w.a.z, w]; }, [d, w] = go('dash'), [n] = go(); assert.ok(d > n * 1.35, `${d} ${n}`); run(w, S.TACTICS.dash.time); assert.equal(w.a.fx.dash, 0); });
test('合戦の足軽は、3人から20人まで1人単位で選べる。8人を超えたら後ろに列を重ね、誰とも重ならない', () => {
  assert.deepEqual([S.SIZE.min, S.SIZE.max], [3, 20]);
  for (let n = S.SIZE.min; n <= S.SIZE.max; n++) { const w = S.createFight(seeded(n), {}, {}, n); for (const t of [0, 1]) { const l = w.all.filter(f => !f.lead && f.team === t); assert.equal(l.length, n); assert.ok(l.every(f => Math.abs(f.x) < 7.5)); assert.equal(new Set(l.map(f => Math.round((Math.abs(f.z) - 4.6) / 2 - 0.2))).size, Math.ceil(n / S.SIZE.row)); }
    for (const p of w.all) { assert.ok(Math.hypot(p.x, p.z) < S.CFG.arena - 2); for (const q of w.all) assert.ok(p === q || S.dist(p, q) > 1.4, `${n}人 ${p.id} ${q.id} ${S.dist(p, q)}`); } }
});
test('鬨の声の勢いは、槍の連携をしても消えない。先に連携していたら、声を上げると皆も離れて攻める', () => {
  const w = foot(20, {}, {}, 4); run(w, 1.2, does('cheer'), back({})); const l = w.all.filter(f => !f.team); assert.ok(l.every(f => f.fx.zeal > 9)); run(w, 0.8, does('brace'), back({})); assert.ok(l.every(f => f.fx.zeal > 8)); assert.equal(l.filter(f => f.fx.brace > 4).length, 5);
  const v = foot(20, {}, {}, 4); run(v, 0.8, does('brace'), back({})); run(v, 1, does('cheer'), back({})); assert.ok(v.all.filter(f => !f.team).every(f => f.fx.zeal > 9 && !(f.fx.brace > 0)));
});
test('鬨の声: 自分と味方の足軽の攻撃が強くなる。敵には効かない', () => {
  const w = foot(20, {}, {}, 2); for (const f of w.all) f.mind = null; const atk = S.atkOf(w.a), rest = S.restTime(w.a); run(w, 1.1, does('cheer')); for (const f of w.all) assert.equal(f.fx.zeal > 0, !f.team, f.id); assert.ok(S.atkOf(w.a) > atk * 1.2 && S.restTime(w.a) < rest * 0.8);
});
test('鬨の声: 味方の足軽が、順番を待たずに一斉に攻める', () => {
  const go = k => { let n = 0; for (let s = 1; s <= 10; s++) { const w = S.createFight(seeded(s), { kind: 'ashigaru', weapon: 'spear' }, {}, 4); for (const f of w.all) if (f.team && !f.lead) f.mind = null; Object.assign(w.b, { z: -3, floor: 1 }); w.b.out = true; n += run(w, 7, i => ({ yaw: 0, rite: i ? undefined : k }), () => ({ yaw: Math.PI })).filter(e => e.type === 'swing' && /^f/.test(e.by)).length; } return n; }, a = go('cheer'), b = go(); assert.ok(a > b * 1.5, `鬨の声${a} なし${b}`);
});
test('練習場の味方は、鬨の声の間だけ戦う', () => { const w = foot(6, {}, {}, 1), f = w.all.find(f => f.id === 'f0'), e = w.all.find(f => f.id === 'e0'); e.mind = null; e.floor = 1; f.mind.idle = true; const n = () => run(w, 5, () => ({ yaw: 0 })).filter(q => q.type === 'swing' && q.by === 'f0').length; assert.equal(n(), 0); f.fx.zeal = 8; assert.ok(n() > 0); });
test('雨の間、鉄砲の使い手は刀に持ち替える。刀がなければ離れて待つ', () => {
  const go = arms => { const r = seeded(3), w = S.createFight(r, { kind: 'noumin' }, { weapon: 'gun' }), b = S.brain('normal', arms, true); w.rain = 9; w.rainTeam = 0; Object.assign(w.a, { x: 0, z: 2 }); Object.assign(w.b, { x: 0, z: -2 }); for (let i = 0; i < 60 * 3; i++) { S.step(w, {}, S.think(b, w.b, w.a, r, 1 / 60, w), 1 / 60); w.a.hp = 124; w.events.length = 0; } return w; }; assert.equal(go(['gun', 'katana']).b.weapon, 'katana'); const w = go(undefined); assert.equal(w.b.weapon, 'gun'); assert.ok(S.dist(w.a, w.b) > 3.5, S.dist(w.a, w.b));
});
test('広い戦場でも、公家は下がり続けて逃げ切れない。刀で追えば間合いに入る', () => {
  let near = 0; for (let s = 0; s < 12; s++) { const r = seeded(s + 5), w = S.createFight(r, { kind: 'samurai', weapon: 'katana' }, { kind: 'kuge', weapon: 'fan' }), A = S.brain('normal'), B = S.brain('normal', undefined, true); let n = 0, k = 0; while (!w.over && n++ < 60 * 60) { S.step(w, S.think(A, w.a, w.b, r, 1 / 60, w), S.think(B, w.b, w.a, r, 1 / 60, w), 1 / 60); w.events.length = 0; k += S.dist(w.a, w.b) < 2.4; } assert.ok(w.over, `${s} 終わらない`); near += k / n; } assert.ok(near / 12 > 0.3, String(near / 12));
});
/* 敵の大将の飛び道具 */
// 敵の大将と一騎打ち。me(w, i) が自分の動き。each(w, 秒) で様子を見る
const hunt = (kind, weapon, sec, me, { level = 'normal', seed = 3, each = () => {}, setup = () => {} } = {}) => { const r = seeded(seed), w = S.createFight(r, { kind: 'samurai', weapon: 'katana' }, { kind, weapon }), b = S.brain(level, S.kitOf(kind, weapon), true); setup(w); for (let i = 0; i < sec * 60 && !w.over; i++) { S.step(w, me(w, i / 60), S.think(b, w.b, w.a, r, 1 / 60, w), 1 / 60); each(w, i / 60, w.events.splice(0)); } return w; };
// 背を向けて走る。ふちに来たら、ふちに沿って回る
const flee = w => { const a = w.a, R = Math.hypot(a.x, a.z); let dx = a.x - w.b.x, dz = a.z - w.b.z; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n; if (R > w.arena - 2) { const tx = -a.z / R, tz = a.x / R, g = tx * dx + tz * dz < 0 ? -1 : 1; dx = tx * g - a.x / R * 0.3; dz = tz * g - a.z / R * 0.3; } return { yaw: Math.atan2(-dx, -dz), mz: 1 }; };
test('大将の持ち物: 斬る武器の者は弓か火縄銃も、撃つ武器の者は刀も持つ。公家は扇子だけ', () => {
  for (const k of ['samurai', 'ashigaru', 'noumin']) { const l = S.kitOf(k, 'spear'); assert.equal(l[0], 'spear'); assert.ok(S.WEAPONS[l[1]].shot, k); }
  assert.deepEqual(S.kitOf('samurai', 'gun'), ['gun', 'katana']); assert.equal(S.kitOf('kuge', 'fan'), undefined);
});
test('大将は、逃げ続ける相手には飛び道具に持ち替えて撃ち、仕留める', () => {
  for (const [k, m] of [['samurai', 'katana'], ['ashigaru', 'spear'], ['noumin', 'hoe']]) { let at = null, shots = 0; const w = hunt(k, m, 110, flee, { each: (w, t, ev) => { if (at === null && S.WEAPONS[w.b.weapon].shot) at = t; shots += ev.filter(e => e.type === 'shoot').length; } }); assert.ok(at > 1 && at < 6, `${k} ${at}`); assert.ok(shots >= 2, `${k} ${shots}`); assert.equal(w.winner, 'enemy', k); }
});
test('大将は、相手が近くに戻ると、元の武器に持ち替える', () => {
  let bow = false; const w = hunt('samurai', 'spear', 30, (w, t) => t < 5 ? flee(w) : { yaw: S.wrap(w.a.yaw - S.bearing(w.a, w.b)), mz: S.dist(w.a, w.b) > 2 ? 1 : 0 }, { setup: w => { w.a.floor = 1; }, each: w => { bow ||= w.b.weapon === 'bow'; } }); assert.ok(bow); assert.equal(w.b.weapon, 'spear'); assert.ok(S.dist(w.a, w.b) < 5);
});
test('大将は、斬り合っている間は飛び道具を抜かない', () => {
  for (let s = 0; s < 10; s++) { const A = S.brain('normal'), r = seeded(s + 40); hunt('samurai', 'katana', 40, w => S.think(A, w.a, w.b, r, 1 / 60, w), { seed: s, each: w => assert.equal(w.b.weapon, 'katana', String(s)) }); }
});
test('雨の間、足軽の大将は火縄銃に持ち替えない', () => { const w = hunt('ashigaru', 'katana', 8, flee, { setup: w => { w.rain = 9; w.rainTeam = 0; }, each: w => assert.equal(w.b.weapon, 'katana') }); assert.ok(w.b.wet); });
test('足軽の後ろに控えている間、大将は飛び道具を抜かない', () => {
  const r = seeded(6), w = S.createFight(r, { kind: 'samurai', weapon: 'katana' }, { weapon: 'katana' }, 4), b = S.brain('hard', S.kitOf('samurai', 'katana'), true); let n = 0; for (let i = 0; i < 60 * 15 && !w.over; i++) { S.step(w, flee(w), S.think(b, w.b, w.a, r, 1 / 60, w), 1 / 60); w.events.length = 0; w.a.hp = w.a.stats.hp; if (!w.b.out) { n++; assert.equal(w.b.weapon, 'katana'); } } assert.ok(n > 60, String(n));
});

/* ---------- 侍: 武芸 ---------- */
const bushi = (gap = 2.2, o = {}, e = {}, army = 0) => foot(gap, { kind: 'samurai', weapon: 'katana', ...o }, { kind: 'samurai', ...e }, army), numb = (w, ...l) => { for (const f of l) f.mind = null; return w; };
const once = (k, more = {}) => i => ({ yaw: 0, rite: i ? undefined : k, ...more });
test('武芸は侍の大将だけが使える。続けては使えない', () => {
  const w = bushi(6, {}, {}, 2); for (const k in S.FEATS) { assert.equal(S.refuseRite(w.a, k), null); assert.equal(S.refuseRite(foot().a, k), 'none'); assert.equal(S.refuseRite(farm().a, k), 'none'); assert.equal(S.refuseRite(w.all.find(m => !m.lead), k), 'none'); }
  const v = bushi(12); for (const k in S.FEATS) { run(v, S.FEATS[k].cast + 1.2, once(k)); assert.equal(S.refuseRite(v.a, k), 'rest'); assert.deepEqual(types(run(v, 0.2, once(k))), ['refuse']); }
});
test('居合: 納めてから一瞬で抜き、刀の届かない相手も斬る。どの武器を持っていてもよく、終われば元の武器に戻る', () => {
  for (const weapon of ['katana', 'spear', 'bow', 'gun']) { const w = bushi(3.9, { weapon }), ev = run(w, 0.13, once('iai'), back({})); assert.equal(ev.filter(e => e.type === 'hit').length, 0); const h = run(w, 0.5, { yaw: 0 }, back({})).filter(e => e.type === 'hit'); assert.equal(h.length, 1, weapon); assert.ok(h[0].feat === 'iai' && h[0].amount > 32 && h[0].amount < 60, `傷${h[0].amount}`); assert.equal(w.a.weapon, weapon); run(w, 0.6, { yaw: 0 }, back({})); assert.equal(w.a.skill, null); assert.equal(w.a.state, 'idle'); }
});
test('居合: 前の敵をまとめて斬る。空を斬ると、当てたときよりずっと長い隙ができる', () => {
  const w = bushi(2, {}, {}, 2), foes = w.all.filter(f => f.team && !f.lead); w.all = [w.a, w.b, ...foes]; numb(w, ...foes); foes.forEach((f, i) => Object.assign(f, { x: i ? 1.5 : -1.5, z: -0.6 })); const h = run(w, 0.4, once('iai'), back({})).filter(e => e.type === 'hit' || e.type === 'fall'); assert.equal(h.length, 3);
  const busy = gap => { const w = bushi(gap); run(w, 0.3, once('iai'), back({})); let n = 0; while (w.a.state !== 'idle' && n < 400) { S.step(w, { yaw: 0 }, { yaw: Math.PI }, DT); n++; } return n * DT; }; const hit = busy(2), miss = busy(9); assert.ok(miss > hit + 0.4, `当て${hit} 空振り${miss}`);
});
test('居合: 受けられ、弾かれ、避けられる。受けた相手の守りは大きく削る', () => {
  const go = fb => { const w = bushi(2.2); return [w, run(w, 0.4, once('iai'), back(fb))]; }; const [w, ev] = go({ guard: true, parry: false }); assert.ok(ev.some(e => e.type === 'block') && !ev.some(e => e.type === 'hit')); assert.equal(w.b.blocks.length, 2); assert.equal(w.b.hp, 160);
  const at = Math.round((S.FEATS.iai.cast - 0.03) / DT), [p, pe] = go(i => ({ guard: i >= at })); assert.ok(pe.some(e => e.type === 'parry')); assert.equal(p.a.state, 'stagger'); const [, de] = go(i => ({ dodge: i === at, mx: 1 })); assert.ok(!de.some(e => e.type === 'hit'));
});
test('居合: 敵が使うときは、納めている時間が長く、見てからよけられる', () => { const w = bushi(2.2); w.b.slowHand = true; const ev = run(w, 0.6, {}, i => ({ yaw: Math.PI, rite: i ? undefined : 'iai' })); assert.ok(ev.some(e => e.type === 'rite') && !ev.some(e => e.type === 'rited')); });
test('突き: 深く踏み込み、刀や槍の届かない相手を一直線に貫いて突き飛ばす。どの武器を持っていても使える', () => {
  for (const weapon of ['katana', 'spear', 'bow', 'gun']) { const w = bushi(4.3, { weapon }), h = run(w, 0.5, once('thrust'), back({})).filter(e => e.type === 'hit'); assert.equal(h.length, 1, weapon); assert.ok(h[0].feat === 'thrust' && h[0].amount > 25 && h[0].amount < 65, `傷${h[0].amount}`); run(w, 0.6, { yaw: 0 }, back({})); assert.ok(w.b.z < -3.4, `押された先${w.b.z}`); assert.ok(w.a.z < 1.2, `踏み込み${w.a.z}`); assert.ok(S.dist(w.a, w.b) > 1.5); assert.equal(w.a.weapon, weapon); assert.equal(w.a.skill, null); }
  const w = bushi(3, {}, {}, 2), foes = w.all.filter(f => f.team && !f.lead); w.all = [w.a, w.b, ...foes]; numb(w, ...foes); foes.forEach((f, i) => Object.assign(f, { x: 0, z: i ? -2.4 : 0.2 })); const h = run(w, 0.5, once('thrust'), back({})).filter(e => e.feat === 'thrust' && e.type === 'hit'); assert.ok(h.length >= 2, `貫いた数${h.length}`);
});
test('武器を封じられている間は、居合も突きも出せない。一喝と不動は使える', () => { const w = bushi(6); w.a.fx.seal = 3; assert.deepEqual(Object.keys(S.FEATS).map(k => S.refuseRite(w.a, k)), ['seal', 'seal', null, null]); });
test('居合と突きは、続けては出せない。片方のあと、もう片方も8秒待つ。一喝と不動は待たない', () => {
  for (const [k, other] of [['iai', 'thrust'], ['thrust', 'iai']]) { const w = bushi(9); run(w, 1.5, once(k), back({})); assert.equal(S.refuseRite(w.a, other), 'rest'); for (const q of ['roar', 'firm']) assert.equal(S.refuseRite(w.a, q), null); run(w, S.SHEATH - 1.2, { yaw: 0 }, back({})); assert.equal(S.refuseRite(w.a, other), null); assert.equal(S.refuseRite(w.a, k), 'rest'); }
  const v = bushi(9); v.a.rites.thrust = 12; run(v, 0.6, once('iai'), back({})); assert.ok(v.a.rites.thrust > 11);      // もとの待ち時間のほうが長ければ、縮めない
});
test('突き: 横にいる相手には届かない（居合は届く）。横へ避けられ、受けられる。空を突くと長い隙', () => {
  const side = k => { const w = bushi(2); Object.assign(w.b, { x: 1.6, z: w.a.z - 1.6 }); return run(w, 0.5, once(k), back({})).some(e => e.type === 'hit'); }; assert.ok(side('iai')); assert.ok(!side('thrust'));
  const go = fb => { const w = bushi(3.4); return [w, run(w, 0.6, once('thrust'), back(fb))]; }; const [w, ev] = go({ guard: true, parry: false }); assert.ok(ev.some(e => e.type === 'block') && !ev.some(e => e.type === 'hit')); assert.equal(w.b.hp, 160); const [, de] = go(i => ({ dodge: i === 10, mx: 1 })); assert.ok(!de.some(e => e.type === 'hit'));
  const busy = gap => { const w = bushi(gap); run(w, 0.36, once('thrust'), back({})); let n = 0; while (w.a.state !== 'idle' && n < 400) { S.step(w, { yaw: 0 }, { yaw: Math.PI }, DT); n++; } return n * DT; }; assert.ok(busy(12) > busy(3) + 0.3);
});
test('居合は速い: 押してから斬るまでが、ふつうの一振りより長くない。間合いは刀の倍', () => {
  const at = (inp, gap) => { const w = bushi(gap); for (let i = 0; i < 60; i++) { S.step(w, inp(i), { yaw: Math.PI }, DT); if (w.events.splice(0).some(e => e.type === 'hit')) return i; } return 99; }, cut = at(i => ({ yaw: 0, pressed: i === 0, released: true }), 1.6), iai = at(once('iai'), 1.6); assert.ok(iai <= cut, `居合${iai} 斬り${cut}`); assert.ok(S.FEATS.iai.reach >= S.CFG.reach * 2); assert.ok(at(once('iai'), 3.9) < 28);
});
test('一喝: まわりの足軽を大きくのけぞらせて押し返す。傷は付かない。大将は短くひるみ、受けていれば耐える', () => {
  const w = bushi(3, {}, {}, 2), foes = w.all.filter(f => f.team && !f.lead); numb(w, ...w.all.filter(f => !f.lead)); foes.forEach((f, i) => Object.assign(f, { x: i ? 2 : -2, z: 1.5 })); const ev = run(w, 0.5, once('roar'), back({})); assert.equal(ev.find(e => e.type === 'rited').hits.length, 3); assert.ok(foes.every(f => f.state === 'stagger' && f.stun === S.FEATS.roar.awe && Math.abs(f.x) > 2.4 && f.hp === 140)); assert.equal(w.b.stun, S.FEATS.roar.flinch); assert.equal(w.b.hp, 160);
  const g = bushi(3); run(g, 0.5, once('roar'), back({ guard: true })); assert.ok(g.b.guard && g.b.state !== 'stagger'); const far = bushi(S.FEATS.roar.r + 1); run(far, 0.5, once('roar'), back({})); assert.equal(far.b.state, 'idle');
});
test('不動: 斬られてもひるまず、押されない。傷は受ける。足は遅くなる', () => {
  const go = firm => { const w = bushi(1.8); w.a.floor = 1; if (firm) w.a.fx.firm = 6; let reel = 0; const z = w.a.z, ev = run(w, 3, { yaw: 0 }, i => { reel += w.a.state === 'stagger'; return { yaw: Math.PI, pressed: i % 60 === 0, released: true }; }); return { reel, moved: w.a.z - z, hits: ev.filter(e => e.type === 'hit').length, hp: w.a.hp }; }; const p = go(false), q = go(true);
  assert.ok(p.reel > 10); assert.equal(q.reel, 0); assert.ok(q.hits >= 3 && q.hp < 100); assert.ok(q.moved < 0.35 && p.moved > 0.5, `${p.moved} ${q.moved}`); const w = bushi(20); w.a.fx.firm = 5; run(w, 1, { yaw: 0, mz: 1 }); const v = bushi(20); run(v, 1, { yaw: 0, mz: 1 }); assert.ok((10 - w.a.z) / (10 - v.a.z) < 0.8);
});
test('不動: 振っている途中で斬られても、振り抜ける。弾かれたときは、ふつうによろめく', () => {
  const w = bushi(1.8); w.a.fx.firm = 6; const ev = run(w, 0.6, i => ({ yaw: 0, pressed: i === 8, released: true }), i => ({ yaw: Math.PI, pressed: i === 0, released: true })); assert.ok(ev.some(e => e.type === 'hit' && e.by === 'enemy') && ev.some(e => e.type === 'hit' && e.by === 'player'));
  const v = bushi(1.8); v.a.fx.firm = 6; run(v, 0.5, i => ({ yaw: 0, pressed: i === 0, released: true }), i => ({ yaw: Math.PI, guard: i >= 10 })); assert.equal(v.a.state, 'stagger');
});
test('不動: 槍の四連続技・火薬・油・一喝にも動じない', () => {
  const w = foot(2.4, { weapon: 'spear' }, { kind: 'samurai' }); w.b.fx.firm = 9; w.b.floor = 1; let reel = 0; const ev = run(w, 2, does('brace'), () => { reel += w.b.state === 'stagger'; return { yaw: Math.PI }; }); assert.equal(ev.filter(e => e.type === 'hit').length, 4); assert.equal(reel, 0); assert.ok(S.dist(w.a, w.b) < 2.4 && w.b.y === 0);
  const v = bushi(3); v.b.fx.firm = 5; run(v, 0.5, once('roar'), back({})); assert.notEqual(v.b.state, 'stagger');
});
test('居合に備える: 腕のある敵ほど、刀を納めたのを見て、抜く直前に受ける（突きも同じ）', () => {
  const caught = lv => { let n = 0; for (let s = 1; s <= 40; s++) { const r = seeded(s), w = bushi(2.2), b = S.brain(lv, undefined, true); b.wait = 9; for (let i = 0; i < 80; i++) { S.step(w, { yaw: 0, rite: i ? undefined : 'iai' }, S.think(b, w.b, w.a, r, 1 / 60, w), 1 / 60); n += w.events.splice(0).some(e => e.by === 'player' && (e.type === 'block' || e.type === 'parry')); } } return n; }, e = caught('easy'), h = caught('hard'); assert.ok(e < 25 && h > e + 5 && h < 40, `易${e} 難${h}`);
});
test('敵の侍は、近い相手には居合、離れた相手には突きを選ぶ', () => {
  const pick = gap => { const n = { iai: 0, thrust: 0 }; for (let s = 1; s <= 60; s++) { const r = seeded(s), w = bushi(gap), b = S.brain('hard', undefined, true); b.artT = 0; for (let i = 0; i < 240; i++) { b.wait = 9; Object.assign(w.a, { x: 0, z: gap / 2 }); if (w.b.state !== 'rite') Object.assign(w.b, { x: 0, z: -gap / 2 }); S.step(w, { yaw: 0 }, S.think(b, w.b, w.a, r, DT, w), DT); for (const e of w.events.splice(0)) if (e.type === 'rite' && e.rite in n) { n[e.rite]++; i = 999; } } } return n; };
  const near = pick(1.9), far = pick(4); assert.ok(near.iai > 3 && near.iai > near.thrust, JSON.stringify(near)); assert.ok(far.thrust > 3 && far.iai === 0, JSON.stringify(far));
});
test('不動: 油の上で構えはじめても滑らず、効いている間は滑らない。切れると滑る。油の火にもよろけない', () => {
  const walk = (firm, kind) => { const w = bushi(30); w.zones.push({ id: 99, kind, by: 'enemy', x: 0, z: w.a.z, r: 60, t: 0, life: 60 }); w.a.floor = 1; run(w, 0.1, { yaw: 0 }); const ev = run(w, S.FEATS.firm.time, i => ({ yaw: 0, mz: 1, rite: firm && !i ? 'firm' : undefined }), back({})); let reel = w.a.state === 'stagger'; const late = run(w, 1.5, { yaw: 0, mz: 1 }, back({})); return { slip: ev.some(e => e.type === 'slip'), did: ev.some(e => e.type === 'rited'), late: late.some(e => e.type === 'slip'), reel }; };
  assert.ok(walk(false, 'oil').slip); const p = walk(true, 'oil'); assert.ok(p.did && !p.slip && p.late, JSON.stringify(p)); assert.ok(walk(true, 'fire').did);
  const w = bushi(30); w.zones.push({ id: 99, kind: 'oil', by: 'enemy', x: 0, z: w.a.z, r: 60, t: 0, life: 60 }); run(w, 0.3, { yaw: 0, mz: 1 }, back({})); assert.ok(w.a.state === 'stagger' && w.a.slid); const ev = run(w, 0.4, i => ({ yaw: 0, mz: 1, rite: i ? undefined : 'firm' }), back({})); assert.ok(ev.some(e => e.type === 'rited') && w.a.fx.firm > 0 && w.a.state === 'idle');      // 滑ってから押しても、踏みとどまる
  const q = bushi(1.8); run(q, 0.3, { yaw: 0 }, i => ({ yaw: Math.PI, pressed: i === 0, released: true })); assert.equal(q.a.state, 'stagger'); run(q, 0.05, once('firm')); assert.equal(q.a.state, 'stagger');      // 斬られてひるんだときは、待つ
});
/* ---------- 方針: ルールは両軍とも本物。手加減は、敵の判断にだけ入れる ---------- */
test('同じ操作をすれば、どちらの軍でも結果は同じ（全身分・全武器の攻撃と、受け・歩き・道具）', () => {
  const swap = q => ({ ...q, yaw: q.yaw + Math.PI }), play = (me, you, mine, yours, gap, flip) => {      // flip: 敵の側が、同じことをする
    const w = flip ? S.createFight(() => 0.5, you, me) : S.createFight(() => 0.5, me, you), p = flip ? w.b : w.a, q = flip ? w.a : w.b, g = flip ? -1 : 1; p.z = g * gap / 2; q.z = -g * gap / 2; let hurt = 0;
    for (let i = 0; i < 420; i++) { const a = { yaw: 0, ...mine(i) }, b = { yaw: Math.PI, ...yours(i) }; S.step(w, flip ? swap(b) : a, flip ? swap(a) : b, DT); if (!hurt && q.hp < q.stats.hp) hurt = i; }
    return { hp: [p.hp, q.hp], at: hurt, place: [p.x * g, p.z * g, q.x * g, q.z * g] };
  }, none = () => ({}), hit = i => ({ pressed: i === 0, released: i === 300, pitch: -0.05 });
  const same = (name, ...o) => { const m = play(...o, false), n = play(...o, true); assert.deepEqual(m.hp, n.hp, name); assert.ok(Math.abs(m.at - n.at) <= 1, `${name} 当たる時刻 ${m.at} ${n.at}`); m.place.forEach((v, i) => assert.ok(Math.abs(v - n.place[i]) < 0.05, `${name} 場所 ${m.place} / ${n.place}`)); return m; };
  let landed = 0; for (const kind of Object.keys(S.CLASSES)) for (const weapon of Object.keys(S.WEAPONS)) landed += same(`${kind} ${weapon}`, { kind, weapon }, {}, hit, none, S.WEAPONS[weapon].range ? 4 : 1.5).at > 0; assert.ok(landed > 20, `当たった組 ${landed}`);
  same('受け', {}, {}, hit, () => ({ guard: true }), 1.5); same('歩き', { heavy: true }, {}, () => ({ mz: 1, mx: 0.4 }), none, 9); same('食べ物', { items: { hyoro: 1 } }, {}, i => ({ item: i === 200 ? 'hyoro' : undefined }), hit, 1.5); same('火薬', { items: { powder: 1 } }, {}, i => ({ item: i === 0 ? 'powder' : undefined, pitch: -Math.atan2(1.6, 4) }), none, 4.5);
});
