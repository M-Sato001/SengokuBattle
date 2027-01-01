const test = require('node:test'), assert = require('node:assert');
const S = require('./sim.js'), D = require('./drill.js'), DT = 1 / 120;
const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// 練習場を動かす。hand は、いまの様子を見て押すものを返す
function dojo(kind = 'samurai', { weapon = { kuge: 'fan', noumin: 'hoe', ashigaru: 'spear' }[kind] || 'katana', seed = 3, aid = true, foe = 'samurai', skipTo, free } = {}) {
  const d = D.create(kind, aid, foe), w = D.field(d, seeded(seed), weapon), g = { d, w, news: [], ev: [], brain: S.brain('hard', undefined, true) };
  if (free) for (const l of d.list) d.done[l.id] = 'ok';      // 課題を済ませて、自由に試すところから
  if (skipTo) for (const l of d.list) { if (l.id === skipTo) break; d.done[l.id] = 'ok'; }
  g.run = (sec, hand = () => ({})) => { for (let i = 0; i < Math.round(sec / DT); i++) {
    const a = w.a, b = w.b, inp = { yaw: Math.atan2(a.x - b.x, a.z - b.z), combo: true, released: true, ...hand(g, i) }; S.step(w, inp, D.adversary(d, w, DT, g.brain), DT);
    for (const e of w.events.splice(0)) { g.ev.push({ ...e, at: w.time }); D.see(d, w, e); } g.news.push(...D.tick(d, w, inp, DT).map(n => ({ ...n, at: w.time }))); if (hand.stop?.(g)) return g; } return g; };
  return g;
}
const said = (g, type) => g.news.filter(n => n.type === type), tips = g => said(g, 'tip').map(n => n.text);
// 輪が off 秒ずれたところで、一度だけ押す
const onRing = (key, off = 0) => { let last = 9, on = 0; return g => { const t = D.ring(g.d, g.w) === null ? null : D.ringT(g.d, g.w); const hit = t !== null && last > off && t <= off; last = t === null ? 9 : t; if (hit) on = key === 'guard' ? 30 : 1; return on-- > 0 ? { [key]: true } : {}; }; };

test('どの身分も、同じ6つの短いコース。攻撃だけ、公家は和歌になる', () => {
  const ids = (k, a) => D.lessonsFor(k, a).map(l => l.id), names = k => D.lessonsFor(k).map(l => l.name); for (const k of ['samurai', 'ashigaru', 'noumin']) assert.deepEqual(ids(k), ['move', 'look', 'cut', 'guard', 'dodge', 'tab']);
  assert.deepEqual(ids('kuge'), ['move', 'look', 'waka0', 'guard', 'dodge', 'tab']); assert.deepEqual(names('kuge'), names('samurai')); assert.ok(!ids('samurai', false).includes('tab'));      // 視点の補助を切っていれば、狙いの切り替えは出さない
});
test('課題は上から順に出て、できると少し間をおいて次へ進む', () => {
  const g = dojo(); g.run(0.1); assert.equal(g.d.now.id, 'move'); g.run(1.6, () => ({ mx: 1 })); assert.equal(g.d.done.move, 'ok'); g.run(1); assert.equal(g.d.now.id, 'look'); g.d.turn = 3; g.run(1.1); assert.equal(g.d.now.id, 'cut');
});
test('先にできた課題は、順番が来る前に済みになる', () => { const g = dojo(); g.run(0.1); g.d.turn = 3; g.run(0.1); assert.equal(g.d.done.look, 'ok'); assert.equal(g.d.now.id, 'move'); });
test('とばすと次の課題へ移り、できた印は付かない', () => { const g = dojo(); g.run(0.1); D.skip(g.d); g.run(0.1); assert.equal(g.d.now.id, 'look'); assert.equal(g.d.done.move, 'skip'); });

test('斬る課題の間、相手は立っているだけ。3回当てると済む', () => {
  const g = dojo('samurai', { skipTo: 'cut' }); g.run(6, (g, i) => ({ mz: S.dist(g.w.a, g.w.b) > 1.6 ? 1 : 0, pressed: i % 60 === 0 })); assert.equal(g.d.done.cut, 'ok'); assert.equal(g.ev.filter(e => e.type === 'swing' && e.by === 'enemy').length, 0);
});
test('弓や銃に持ち替えて当てても、攻撃の課題は済む', () => { for (const [kind, weapon] of [['samurai', 'bow'], ['samurai', 'gun'], ['ashigaru', 'gun'], ['noumin', 'bow']]) { const g = dojo(kind, { skipTo: 'cut', weapon }); g.run(20, (g, i) => ({ pressed: i % 200 === 10, released: g.w.a.state === 'ready' && g.w.a.t > 1, pitch: -0.05 })); assert.equal(g.d.done.cut, 'ok', `${kind} ${weapon}`); } });
test('受ける課題では、輪が重なる瞬間に押せば、いつも弾き返せる。弾くと、そう知らせる', () => { for (let seed = 1; seed <= 12; seed++) { const g = dojo('samurai', { skipTo: 'guard', seed }); g.run(9, onRing('guard')); const n = g.ev.filter(e => e.type === 'parry').length, m = g.ev.filter(e => e.to === 'player' && ['hit', 'block'].includes(e.type)).length; assert.ok(n >= 2 && m === 0, `${seed}: 弾き${n} 失敗${m}`); assert.equal(g.d.done.guard, 'ok'); assert.ok(tips(g).length && tips(g).every(t => t === 'Parry!')); } });
test('輪から前後に 0.08 秒ずれても弾き返せる', () => { for (const off of [0.08, -0.08]) for (let seed = 1; seed <= 8; seed++) { const g = dojo('samurai', { skipTo: 'guard', seed }).run(8, onRing('guard', off)); assert.ok(g.ev.some(e => e.type === 'parry') && !g.ev.some(e => e.to === 'player' && ['hit', 'block'].includes(e.type)), `${off} ${seed}`); } });
test('かわす課題では、早く押しすぎると「早すぎる」、遅いと「遅すぎる」と教える', () => {
  const e = dojo('samurai', { skipTo: 'dodge' }).run(6, onRing('dodge', 0.75)); assert.ok(tips(e).includes('Too early') && !e.d.done.dodge, tips(e).join()); assert.ok(!tips(e).includes('Too late'));
  const late = dojo('samurai', { skipTo: 'dodge' }).run(6, g => { const h = g.ev.at(-1); return h?.type === 'hit' && h.to === 'player' && g.w.time - h.at > 0.15 && g.w.time - h.at < 0.17 ? { dodge: true } : {}; }); assert.ok(tips(late).includes('Too late') && !tips(late).includes('Too early'), tips(late).join());
});
test('何も押さなければ、早い遅いとは言わない', () => { for (const skipTo of ['guard', 'dodge']) { const g = dojo('samurai', { skipTo }).run(8); assert.ok(g.ev.some(e => e.type === 'hit' && e.to === 'player')); assert.deepEqual(tips(g), []); } });
test('輪が重なる瞬間に Q を押せば、どの向きへ滑ってもかわせる', () => { for (const [mx, mz] of [[0, 0], [1, 0], [-1, 0], [0, 1]]) for (let seed = 1; seed <= 6; seed++) { const g = dojo('samurai', { skipTo: 'dodge', seed }), r = onRing('dodge'); g.run(10, g => { const i = r(g); return i.dodge ? { ...i, mx, mz } : i; }); assert.equal(g.d.done.dodge, 'ok', `${mx},${mz} ${seed}`); assert.ok(!g.ev.some(e => e.type === 'hit' && e.to === 'player'), `${mx},${mz} ${seed}`); } });
const FOES = { kuge: 'fan', samurai: 'katana', ashigaru: 'spear', noumin: 'hoe' }, clean = g => !g.ev.some(e => e.to === 'player' && ['hit', 'block', 'break'].includes(e.type));
test('相手の身分を選べる。身分に合った武器を持ち、選ばなければ侍', () => {
  assert.equal(dojo().w.b.kind, 'samurai'); for (const foe in FOES) { const { w } = dojo('kuge', { foe }); assert.deepEqual([w.a.kind, w.b.kind, w.b.weapon, w.b.stats.hp], ['kuge', foe, FOES[foe], S.CLASSES[foe].hp]); }
});
test('どの身分が相手でも、輪が重なる瞬間に弾き返せる。前後に 0.08 秒ずれても、密着していても同じ', () => {
  for (const foe in FOES) for (const off of [0, 0.08, -0.08]) for (const mz of [0, 1]) for (const seed of [1, 2]) { const r = onRing('guard', off), g = dojo('samurai', { skipTo: 'guard', seed, foe }).run(8, g => ({ ...r(g), mz })), at = `${foe} ${off} ${mz} ${seed}`; assert.equal(g.d.done.guard, 'ok', at); assert.ok(g.ev.some(e => e.type === 'parry'), at); assert.ok(clean(g), at); }
});
test('どの身分が相手でも、輪が重なる瞬間に押せばかわせて、受ける課題も済む', () => {
  for (const foe in FOES) { for (const mx of [0, 1, -1]) { const r = onRing('dodge'), g = dojo('ashigaru', { skipTo: 'dodge', seed: 2 + mx, foe }).run(10, g => { const i = r(g); return i.dodge ? { ...i, mx } : i; }); assert.equal(g.d.done.dodge, 'ok', `${foe} ${mx}`); assert.ok(clean(g), `${foe} ${mx}`); } assert.equal(dojo('noumin', { skipTo: 'guard', foe }).run(9, () => ({ guard: true })).d.done.guard, 'ok', foe); }
});
test('ただ離れているだけでは、かわしたことにならない', () => { const g = dojo('samurai', { skipTo: 'dodge' }).run(8, () => ({ mz: -1, mx: 0.6 })); assert.ok(!g.d.done.dodge); });
test('押し続けて受けるだけでも、受ける課題が済む', () => { const g = dojo('samurai', { skipTo: 'guard' }).run(9, () => ({ guard: true })); assert.equal(g.d.done.guard, 'ok'); });

test('練習では、どちらも倒れない。体力が尽きたら一本になって、元に戻る', () => {
  const g = dojo('samurai', { skipTo: 'guard' }); g.d.style = 'slow'; g.run(30); assert.ok(said(g, 'point').some(n => n.by === 'enemy')); assert.ok(!g.w.over && g.w.a.hp > 1);
  const h = dojo('samurai', { skipTo: 'cut' }); h.run(12, (g, i) => ({ mz: S.dist(g.w.a, g.w.b) > 1.6 ? 1 : 0, pressed: i % 50 === 0 })); assert.ok(said(h, 'point').some(n => n.by === 'player')); assert.ok(!h.w.over);
});
test('相手の体力は、しばらく斬らなければ戻る', () => { const g = dojo(); g.run(0.1); g.w.b.hp = 40; g.run(3); assert.equal(g.w.b.hp, 40); g.run(1.6); assert.equal(g.w.b.hp, 160); });
test('済んだあとは、道具を好きなだけ試せる。使ってもすぐに戻る', () => {
  const g = dojo('samurai', { free: true }); g.d.style = 'still'; g.run(0.1); g.w.a.hp = 40; for (const k of Object.keys(D.KIT)) { const n = g.ev.length; g.w.a.hp = Math.min(g.w.a.hp, 60); g.run(4, (g, i) => ({ item: i === 0 ? k : undefined, pitch: -0.4 })); assert.ok(g.ev.slice(n).some(e => ['eat', 'spill', 'spark', 'boom'].includes(e.type)), k); } assert.ok(g.w.a.hp > 40); assert.deepEqual({ ...g.w.a.items }, D.KIT);
});
test('済んだあとは、どの身分も技を好きなだけ試せる。同じ技も、3秒ほどでまた使える', () => {
  for (const kind of ['samurai', 'ashigaru', 'noumin']) for (const k of S.artsOf(kind)) { const g = dojo(kind, { free: true }); g.d.style = 'still'; g.run(14, (g, i) => ({ rite: i % 60 === 0 && g.w.a.state === 'idle' ? k : undefined })); assert.ok(g.ev.filter(e => e.type === 'rited' && e.rite === k).length >= 2, k); assert.ok(Object.values(g.w.a.rites).every(t => t <= 3), k); }
  const g = dojo('kuge', { free: true }); g.d.style = 'still'; g.run(34, (g, i) => ({ spell: i % 20 === 0 ? Math.min(3, Math.floor(i / 960)) : undefined })); assert.equal(new Set(g.ev.filter(e => e.type === 'cast').map(e => e.waka)).size, 14);
});
test('足軽は立っているだけで、倒すと包みを落とす。全員倒れたら、しばらくして戻る', () => {
  const g = dojo('samurai', { free: true }); g.d.style = 'still';
  g.run(60, (g, i) => { const a = g.w.a, t = g.w.loot[0] || g.w.all.find(f => !f.lead && S.alive(f)) || g.w.b, d = S.dist(a, t); return { yaw: Math.atan2(a.x - t.x, a.z - t.z), mz: d > (t.lead === false ? 1.5 : 0.1) ? 1 : 0, pressed: i % 50 === 0 && t.lead === false }; });
  assert.ok(g.ev.some(e => e.type === 'loot' && e.by === 'player')); assert.ok(!g.ev.some(e => /^e\d/.test(e.by) && e.type === 'swing')); assert.ok(said(g, 'again').length >= 1); assert.ok(g.w.all.some(f => !f.lead && S.alive(f)) || g.d.empty > 0);
});
test('公家の攻撃の課題は、和歌を3回当てると済む。氷は3つに分かれて当たっても、1回と数える', () => { const g = dojo('kuge', { skipTo: 'waka0' }); g.run(0.1); g.w.a.turn[0] = 2; g.run(1.2, (g, i) => ({ spell: i === 0 ? 0 : undefined, pitch: -0.08 })); assert.equal(g.ev.filter(e => e.type === 'hit' && e.shot).length, 3); assert.equal(g.d.got.waka0, 1); g.run(8, (g, i) => ({ spell: i % 20 === 0 ? 0 : undefined, pitch: -0.08 })); assert.equal(g.d.done.waka0, 'ok'); });
test('同じ和歌を長押しで繰り返しても、1回ずつ数える', () => { const g = dojo('kuge', { skipTo: 'waka0' }); g.run(9, (g, i) => ({ spell: i === 0 ? 0 : undefined, held: 0, pitch: -0.08 })); assert.equal(new Set(g.ev.filter(e => e.type === 'cast').map(e => e.waka)).size, 1); assert.equal(g.d.done.waka0, 'ok'); });
test('全部済むと知らせが1回出て、相手はゆっくり攻めてくる', () => { const g = dojo(); g.run(0.1); for (const l of g.d.list) { g.d.done[l.id] = 'ok'; } g.run(6); assert.equal(said(g, 'all').length, 1); assert.ok(g.ev.some(e => e.type === 'swing' && e.by === 'enemy')); assert.ok(D.styleOf(g.d) === 'slow'); });
test('相手の動きを選べる。立っている・ゆっくり・本気', () => {
  const n = style => { const g = dojo(); g.d.style = style; g.run(20); return g.ev.filter(e => e.type === 'swing' && e.by === 'enemy').length; }; assert.equal(n('still'), 0); const s = n('slow'), r = n('real'); assert.ok(s >= 5 && r > s, `ゆっくり${s} 本気${r}`);
});
test('ふつうの合戦では、これまでどおり倒れる', () => { const w = S.createFight(() => 0.5); w.a.z = 0.8; w.b.z = -0.8; w.b.hp = 5; for (let i = 0; i < 90; i++) S.step(w, { pressed: i === 0, released: true, dir: 'diag' }, {}, DT); assert.ok(w.over && w.winner === 'player' && w.b.hp === 0); });
test('練習場でも、槍の連携では味方が4人まわりに付き、近くの相手を攻める', () => { const g = dojo('ashigaru', { free: true }), pals = () => g.w.all.filter(f => !f.team && !f.lead); g.d.style = 'still'; assert.equal(pals().length, 4); g.run(1, (g, i) => ({ rite: i ? undefined : 'brace' })); assert.ok(pals().every(f => f.fx.brace > 0)); g.run(7, g => ({ mz: S.dist(g.w.a, g.w.b) > 1.8 ? 1 : 0 })); assert.ok(g.ev.filter(e => e.jab && e.type === 'hit').length >= 2); });
test('練習場の味方は、ふだんは戦わず、鬨の声の間だけ攻める。倒れず、相手の足軽が戻るときも残る', () => {
  const g = dojo('ashigaru', { free: true }); g.d.style = 'still'; const n = () => g.ev.filter(e => e.type === 'swing' && /^f/.test(e.by)).length; g.run(5); assert.equal(n(), 0); g.run(9, (g, i) => ({ rite: i ? undefined : 'cheer' })); assert.ok(n() >= 3, String(n()));
  for (const f of g.w.all) if (f.team && !f.lead) { f.hp = 0; f.state = 'dead'; } g.run(3.4); assert.equal(g.w.all.filter(f => !f.team && !f.lead).length, 4); assert.equal(g.w.all.filter(f => f.team && !f.lead && S.alive(f)).length, 3);
});
test('画面に出す名前と説明は英語。和歌の文だけは日本語', () => { const s = JSON.stringify([D.lessonsFor('kuge'), ...['samurai', 'ashigaru', 'noumin'].map(k => D.lessonsFor(k)), S.WAKA.map(({ uta, ...k }) => k), S.ITEMS, S.ARTS]); assert.ok(!/[\u3000-\u30ff\u3400-\u9fff\uff01-\uff5e]/.test(s), s.match(/.{0,20}[\u3000-\u30ff\u3400-\u9fff].{0,20}/)?.[0]);
  for (const k of S.WAKA) for (const u of k.uta) assert.match(u, /^[\u3040-\u309f\u3005\u4e00-\u9fff]{3,8}$/, k.name); });
