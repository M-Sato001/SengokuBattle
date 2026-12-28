const test = require('node:test'), assert = require('node:assert');
const S = require('./sim.js'), D = require('./drill.js'), DT = 1 / 120;
const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// 練習場を動かす。hand は、いまの様子を見て押すものを返す
function dojo(kind = 'samurai', { weapon = { kuge: 'fan', noumin: 'hoe', ashigaru: 'spear' }[kind] || 'katana', seed = 3, aid = true, foe = 'samurai', skipTo } = {}) {
  const d = D.create(kind, aid, foe), w = D.field(d, seeded(seed), weapon), g = { d, w, news: [], ev: [], brain: S.brain('hard', undefined, true) };
  if (skipTo) for (const l of d.list) { if (l.id === skipTo) break; d.done[l.id] = 'ok'; }
  g.run = (sec, hand = () => ({})) => { for (let i = 0; i < Math.round(sec / DT); i++) {
    const a = w.a, b = w.b, inp = { yaw: Math.atan2(a.x - b.x, a.z - b.z), combo: true, released: true, ...hand(g, i) }; S.step(w, inp, D.adversary(d, w, DT, g.brain), DT);
    for (const e of w.events.splice(0)) { g.ev.push({ ...e, at: w.time }); D.see(d, w, e); } g.news.push(...D.tick(d, w, inp, DT).map(n => ({ ...n, at: w.time }))); if (hand.stop?.(g)) return g; } return g; };
  return g;
}
const said = (g, type) => g.news.filter(n => n.type === type), tips = g => said(g, 'tip').map(n => n.text);
// 輪が off 秒ずれたところで、一度だけ押す
const onRing = (key, off = 0) => { let last = 9, on = 0; return g => { const t = D.ring(g.d, g.w) === null ? null : D.ringT(g.d, g.w); const hit = t !== null && last > off && t <= off; last = t === null ? 9 : t; if (hit) on = key === 'guard' ? 30 : 1; return on-- > 0 ? { [key]: true } : {}; }; };

test('課題は身分に合ったものだけが並ぶ', () => {
  const ids = (k, a) => D.lessonsFor(k, a).map(l => l.id); assert.ok(ids('samurai').includes('shoot') && !ids('samurai').some(i => i.startsWith('waka'))); for (const k of ['ashigaru', 'noumin']) assert.ok(ids(k).includes('shoot')); assert.ok(!ids('kuge').includes('shoot'));
  assert.deepEqual(ids('kuge'), ['move', 'look', 'slap', 'waka0', 'waka1', 'waka2', 'waka3', 'repeat', 'jump', 'guard', 'parry', 'dodge', 'tab']); assert.ok(!ids('samurai', false).includes('tab'));
});
test('課題は上から順に出て、できると少し間をおいて次へ進む', () => {
  const g = dojo(); g.run(0.1); assert.equal(g.d.now.id, 'move'); g.run(1.6, () => ({ mx: 1 })); assert.equal(g.d.done.move, 'ok'); g.run(1); assert.equal(g.d.now.id, 'look'); g.d.turn = 3; g.run(1.1); assert.equal(g.d.now.id, 'cut');
});
test('先にできた課題は、順番が来る前に済みになる', () => { const g = dojo(); g.run(0.5, () => ({ jump: true })); assert.equal(g.d.done.jump, 'ok'); assert.equal(g.d.now.id, 'move'); });
test('とばすと次の課題へ移り、できた印は付かない', () => { const g = dojo(); g.run(0.1); D.skip(g.d); g.run(0.1); assert.equal(g.d.now.id, 'look'); assert.equal(g.d.done.move, 'skip'); });

test('斬る課題の間、相手は立っているだけ。3回当てると済む', () => {
  const g = dojo('samurai', { skipTo: 'cut' }); g.run(6, (g, i) => ({ mz: S.dist(g.w.a, g.w.b) > 1.6 ? 1 : 0, pressed: i % 60 === 0 })); assert.equal(g.d.done.cut, 'ok'); assert.equal(g.ev.filter(e => e.type === 'swing' && e.by === 'enemy').length, 0);
});
test('輪が重なる瞬間に E を押せば、いつも弾き返せる', () => { for (let seed = 1; seed <= 12; seed++) { const g = dojo('samurai', { skipTo: 'parry', seed }); g.run(9, onRing('guard')); const n = g.ev.filter(e => e.type === 'parry').length, m = g.ev.filter(e => e.to === 'player' && ['hit', 'block'].includes(e.type)).length; assert.ok(n >= 2 && m === 0, `${seed}: 弾き${n} 失敗${m}`); assert.equal(g.d.done.parry, 'ok'); } });
test('輪から前後に 0.08 秒ずれても弾き返せる', () => { for (const off of [0.08, -0.08]) for (let seed = 1; seed <= 8; seed++) { const g = dojo('samurai', { skipTo: 'parry', seed }).run(8, onRing('guard', off)); assert.ok(g.ev.some(e => e.type === 'parry') && !g.ev.some(e => e.to === 'player' && ['hit', 'block'].includes(e.type)), `${off} ${seed}`); } });
test('早く押しすぎると「早すぎる」、遅いと「遅すぎる」と教える', () => {
  const e = dojo('samurai', { skipTo: 'parry' }).run(6, onRing('guard', 0.35)); assert.ok(tips(e).includes('Too early') && !e.d.done.parry, tips(e).join()); assert.ok(!tips(e).includes('Too late'));
  let k = 0; const late = dojo('samurai', { skipTo: 'parry' }).run(6, g => { const h = g.ev.at(-1); return h?.type === 'hit' && h.to === 'player' && g.w.time - h.at > 0.15 && g.w.time - h.at < 0.3 ? { guard: true } : {}; }); assert.ok(tips(late).includes('Too late') && !tips(late).includes('Too early'), tips(late).join());
});
test('何も押さなければ、早い遅いとは言わない', () => { const g = dojo('samurai', { skipTo: 'parry' }).run(8); assert.ok(g.ev.some(e => e.type === 'hit' && e.to === 'player')); assert.deepEqual(tips(g), []); });
test('輪が重なる瞬間に Q を押せば、どの向きへ滑ってもかわせる', () => { for (const [mx, mz] of [[0, 0], [1, 0], [-1, 0], [0, 1]]) for (let seed = 1; seed <= 6; seed++) { const g = dojo('samurai', { skipTo: 'dodge', seed }), r = onRing('dodge'); g.run(10, g => { const i = r(g); return i.dodge ? { ...i, mx, mz } : i; }); assert.equal(g.d.done.dodge, 'ok', `${mx},${mz} ${seed}`); assert.ok(!g.ev.some(e => e.type === 'hit' && e.to === 'player'), `${mx},${mz} ${seed}`); } });
const FOES = { kuge: 'fan', samurai: 'katana', ashigaru: 'spear', noumin: 'hoe' }, clean = g => !g.ev.some(e => e.to === 'player' && ['hit', 'block', 'break'].includes(e.type));
test('相手の身分を選べる。身分に合った武器を持ち、選ばなければ侍', () => {
  assert.equal(dojo().w.b.kind, 'samurai'); for (const foe in FOES) { const { w } = dojo('kuge', { foe }); assert.deepEqual([w.a.kind, w.b.kind, w.b.weapon, w.b.stats.hp], ['kuge', foe, FOES[foe], S.CLASSES[foe].hp]); }
});
test('どの身分が相手でも、輪が重なる瞬間に弾き返せる。前後に 0.08 秒ずれても、密着していても同じ', () => {
  for (const foe in FOES) for (const off of [0, 0.08, -0.08]) for (const mz of [0, 1]) for (const seed of [1, 2]) { const r = onRing('guard', off), g = dojo('samurai', { skipTo: 'parry', seed, foe }).run(8, g => ({ ...r(g), mz })), at = `${foe} ${off} ${mz} ${seed}`; assert.equal(g.d.done.parry, 'ok', at); assert.ok(clean(g), at); }
});
test('どの身分が相手でも、輪が重なる瞬間に押せばかわせて、受ける課題も済む', () => {
  for (const foe in FOES) { for (const mx of [0, 1, -1]) { const r = onRing('dodge'), g = dojo('ashigaru', { skipTo: 'dodge', seed: 2 + mx, foe }).run(10, g => { const i = r(g); return i.dodge ? { ...i, mx } : i; }); assert.equal(g.d.done.dodge, 'ok', `${foe} ${mx}`); assert.ok(clean(g), `${foe} ${mx}`); } assert.equal(dojo('noumin', { skipTo: 'guard', foe }).run(9, () => ({ guard: true })).d.done.guard, 'ok', foe); }
});
test('ただ離れているだけでは、かわしたことにならない', () => { const g = dojo('samurai', { skipTo: 'dodge' }).run(8, () => ({ mz: -1, mx: 0.6 })); assert.ok(!g.d.done.dodge); });
test('E を押し続ければ、受ける課題が済む', () => { const g = dojo('samurai', { skipTo: 'guard' }).run(9, () => ({ guard: true })); assert.equal(g.d.done.guard, 'ok'); });

test('練習では、どちらも倒れない。体力が尽きたら一本になって、元に戻る', () => {
  const g = dojo('samurai', { skipTo: 'guard' }); g.d.style = 'slow'; g.run(30); assert.ok(said(g, 'point').some(n => n.by === 'enemy')); assert.ok(!g.w.over && g.w.a.hp > 1);
  const h = dojo('samurai', { skipTo: 'cut' }); h.run(12, (g, i) => ({ mz: S.dist(g.w.a, g.w.b) > 1.6 ? 1 : 0, pressed: i % 50 === 0 })); assert.ok(said(h, 'point').some(n => n.by === 'player')); assert.ok(!h.w.over);
});
test('相手の体力は、しばらく斬らなければ戻る', () => { const g = dojo(); g.run(0.1); g.w.b.hp = 40; g.run(3); assert.equal(g.w.b.hp, 40); g.run(1.6); assert.equal(g.w.b.hp, 160); });
test('道具は使ってもすぐに戻り、4つの課題が済む', () => {
  const g = dojo('samurai', { skipTo: 'eat' }); g.run(0.1); assert.equal(g.w.a.hp, 80); const use = (k, s) => g.run(s, (g, i) => ({ item: i === 0 ? k : undefined, pitch: -0.4 }));
  use('hyoro', 2.1); assert.equal(g.d.done.eat, 'ok'); assert.ok(g.w.a.hp > 120); assert.equal(g.d.now.id, 'oil'); use('oil', 2.5); assert.equal(g.d.now.id, 'fire'); use('flint', 2); assert.equal(g.d.now.id, 'bomb'); use('powder', 3.5); assert.equal(g.d.now.id, 'iai'); assert.deepEqual({ ...g.w.a.items }, D.KIT);
});
test('足軽は立っているだけで、倒すと包みを落とし、拾うと済む。全員倒れたら、しばらくして戻る', () => {
  const g = dojo('samurai', { skipTo: 'loot' }), foe = g => g.w.loot[0] || g.w.all.find(f => !f.lead && S.alive(f)) || g.w.b; let got = 0;
  g.run(60, (g, i) => { const t = foe(g), a = g.w.a, d = S.dist(a, t); return { yaw: Math.atan2(a.x - t.x, a.z - t.z), mz: d > (t.lead === false ? 1.5 : 0.1) ? 1 : 0, pressed: i % 50 === 0 && t.lead === false }; });
  assert.equal(g.d.done.loot, 'ok'); assert.ok(!g.ev.some(e => /^e\d/.test(e.by) && e.type === 'swing')); assert.ok(said(g, 'again').length >= 1); assert.ok(g.w.all.some(f => !f.lead && S.alive(f)) || g.d.empty > 0);
});
test('包みを拾う課題では、いちばん近い足軽に印が付き、視点もそちらへ向く。包みが落ちると消える', () => {
  const g = dojo('samurai', { skipTo: 'loot' }), look = { yaw: 0, pitch: 0 }, s = {}; g.run(0.1); const m = D.mark(g.d, g.w); assert.ok(m && !m.lead); s.pick = m.id; for (let i = 0; i < 240; i++) S.gaze(s, g.w, g.w.a, look, DT); assert.equal(s.mark, m.id); assert.ok(Math.abs(S.wrap(look.yaw - Math.atan2(g.w.a.x - m.x, g.w.a.z - m.z))) < 0.05);
  g.w.loot.push({}); assert.equal(D.mark(g.d, g.w), null); assert.equal(D.mark(dojo().run(0.1).d, g.w), null);
});
test('公家は、番号を押すだけで4つの和歌の課題が順に済み、14首を一通り詠む', () => {
  const g = dojo('kuge', { skipTo: 'waka0' }), at = []; g.run(40, (g, i) => { const k = g.d.now?.id.startsWith('waka') ? +g.d.now.id.slice(4) : undefined; if (k !== at.at(-1)) at.push(k); return { spell: k !== undefined && i % 20 === 0 ? k : undefined, pitch: -0.08 }; });
  for (let k = 0; k < 4; k++) assert.equal(g.d.done['waka' + k], 'ok', String(k)); assert.deepEqual(at.filter(k => k !== undefined), [0, 1, 2, 3]); assert.equal(new Set(g.ev.filter(e => e.type === 'cast').map(e => e.waka)).size, 14);
});
test('同じ和歌を繰り返す課題は、長押しで2回詠むとできたことになる', () => { const g = dojo('kuge', { skipTo: 'repeat' }); g.run(0.2); assert.equal(g.d.now.id, 'repeat'); g.run(6.5, (g, i) => ({ spell: i === 0 ? 0 : undefined, held: 0, yaw: 0 })); assert.equal(g.d.done.repeat, 'ok'); });
test('氷は3つに分かれて当たっても、1回と数える', () => { const g = dojo('kuge', { skipTo: 'waka0' }); g.run(0.1); g.w.a.turn[0] = 2; g.run(1.2, (g, i) => ({ spell: i === 0 ? 0 : undefined, pitch: -0.08 })); assert.equal(g.ev.filter(e => e.type === 'hit' && e.shot).length, 3); assert.equal(g.d.got.waka0, 1); });
test('扇子で5回叩くと済む', () => {
  const g = dojo('kuge', { skipTo: 'slap' }); g.run(5, g => ({ mz: S.dist(g.w.a, g.w.b) > 1.3 ? 1 : 0, pressed: true })); assert.equal(g.d.done.slap, 'ok');
});
test('火縄銃か長弓を当てると、放つ課題が済む', () => { for (const [kind, weapon] of [['samurai', 'bow'], ['samurai', 'gun'], ['ashigaru', 'bow'], ['ashigaru', 'gun'], ['noumin', 'bow']]) { const g = dojo(kind, { skipTo: 'shoot', weapon }); g.run(8, (g, i) => ({ pressed: i % 200 === 10, released: g.w.a.state === 'ready' && g.w.a.t > 1, pitch: -0.05 })); assert.equal(g.d.done.shoot, 'ok', weapon); } });
test('全部済むと知らせが1回出て、相手はゆっくり攻めてくる', () => { const g = dojo(); g.run(0.1); for (const l of g.d.list) { g.d.done[l.id] = 'ok'; } g.run(6); assert.equal(said(g, 'all').length, 1); assert.ok(g.ev.some(e => e.type === 'swing' && e.by === 'enemy')); assert.ok(D.styleOf(g.d) === 'slow'); });
test('相手の動きを選べる。立っている・ゆっくり・本気', () => {
  const n = style => { const g = dojo(); g.d.style = style; g.run(20); return g.ev.filter(e => e.type === 'swing' && e.by === 'enemy').length; }; assert.equal(n('still'), 0); const s = n('slow'), r = n('real'); assert.ok(s >= 5 && r > s, `ゆっくり${s} 本気${r}`);
});
test('ふつうの合戦では、これまでどおり倒れる', () => { const w = S.createFight(() => 0.5); w.a.z = 0.8; w.b.z = -0.8; w.b.hp = 5; for (let i = 0; i < 90; i++) S.step(w, { pressed: i === 0, released: true, dir: 'diag' }, {}, DT); assert.ok(w.over && w.winner === 'player' && w.b.hp === 0); });
test('農民には儀式の課題が4つ並び、番号を押すだけで順に済む。同じ儀式も、すぐまたできる', () => {
  const ids = D.lessonsFor('noumin').map(l => l.id); assert.deepEqual(ids.filter(i => S.RITES[i]), ['rain', 'torch', 'dance', 'oath']); assert.ok(!D.lessonsFor('ashigaru').some(l => S.RITES[l.id]));
  const g = dojo('noumin', { skipTo: 'rain' }); g.run(16, (g, i) => { const n = g.d.now?.id, far = S.dist(g.w.a, g.w.b); return { mz: n === 'torch' && far > 2.2 ? 1 : 0, rite: S.RITES[n] && i % 60 === 0 && g.w.a.state === 'idle' && (n !== 'torch' || far < 3) ? n : undefined }; });
  for (const k in S.RITES) assert.equal(g.d.done[k], 'ok', k); assert.ok(Object.values(g.w.a.rites).every(t => t <= 3));
});
test('足軽には戦法の課題が4つ並び、番号を押すだけで順に済む', () => {
  const ids = D.lessonsFor('ashigaru').map(l => l.id); assert.deepEqual(ids.filter(i => S.TACTICS[i]), ['stone', 'brace', 'dash', 'cheer']); for (const k of ['samurai', 'noumin', 'kuge']) assert.ok(!D.lessonsFor(k).some(l => S.TACTICS[l.id]), k);
  for (const weapon of ['spear', 'katana']) { const g = dojo('ashigaru', { skipTo: 'stone', weapon }), order = []; g.run(30, (g, i) => { const n = g.d.now?.id, k = n === 'chain' ? 'brace' : n, far = S.dist(g.w.a, g.w.b); if (n !== order.at(-1)) order.push(n); return { rite: S.TACTICS[k] && i % 60 === 0 && g.w.a.state === 'idle' && (n !== 'chain' || far < 2.6) ? k : undefined, pressed: n === 'brace' && i % 120 === 0, released: n === 'brace' && i % 120 === 0, mz: n === 'dash' ? Math.sin(i / 60) > 0 ? 1 : -1 : ['brace', 'chain'].includes(n) && far > 1.6 ? 1 : 0, pitch: 0 }; });
    for (const k of [...Object.keys(S.TACTICS), 'chain']) assert.equal(g.d.done[k], 'ok', `${weapon} ${k}`); assert.deepEqual(order.slice(0, 6), ['stone', 'brace', 'chain', 'dash', 'cheer', 'tab']); assert.ok(Object.values(g.w.a.rites).every(t => t <= 3)); }
});
test('侍には武芸の課題が4つ並び、番号を押すだけで順に済む', () => {
  const ids = D.lessonsFor('samurai').map(l => l.id); assert.deepEqual(ids.filter(i => S.FEATS[i]), ['iai', 'thrust', 'roar', 'firm']); for (const k of ['ashigaru', 'noumin', 'kuge']) assert.ok(!D.lessonsFor(k).some(l => S.FEATS[l.id]), k);
  for (const weapon of ['katana', 'bow']) { const g = dojo('samurai', { skipTo: 'iai', weapon }), order = []; g.run(26, (g, i) => { const n = g.d.now?.id, far = S.dist(g.w.a, g.w.b); if (n !== order.at(-1)) order.push(n); return { mz: ['iai', 'thrust', 'roar'].includes(n) && far > 2 ? 1 : 0, rite: S.FEATS[n] && i % 60 === 0 && g.w.a.state === 'idle' && (!['iai', 'thrust'].includes(n) || far < 2.8) ? n : undefined }; }); for (const k in S.FEATS) assert.equal(g.d.done[k], 'ok', `${weapon} ${k}`); assert.deepEqual(order.slice(0, 5), ['iai', 'thrust', 'roar', 'firm', 'tab']); }
});
test('武芸の課題は、空振りでは済まない', () => {
  for (const k of ['iai', 'thrust', 'roar']) { const g = dojo('samurai', { skipTo: k }); g.w.a.z = 20; g.run(3.4, (g, i) => ({ rite: i ? undefined : k })); assert.ok(g.ev.some(e => e.type === 'rited')); assert.ok(!g.d.done[k], k); }
  const f = dojo('samurai', { skipTo: 'firm' }); f.run(1, (g, i) => ({ rite: i ? undefined : 'firm' })); assert.ok(!f.d.done.firm); f.run(5); assert.equal(f.d.done.firm, 'ok');
});
test('槍の連携の課題: 味方が4人まわりに付き、近くの相手を攻める。一人の課題の間だけ味方が下がり、終わると戻る', () => {
  const g = dojo('ashigaru', { skipTo: 'brace' }), pals = () => g.w.all.filter(f => !f.team && !f.lead); assert.equal(pals().length, 4); g.run(3); assert.ok(!g.d.done.brace); g.run(1, (g, i) => ({ rite: i ? undefined : 'brace' })); assert.ok(pals().every(f => f.fx.brace > 0));
  g.run(7, g => ({ mz: S.dist(g.w.a, g.w.b) > 1.8 ? 1 : 0 })); assert.equal(g.d.done.brace, 'ok'); assert.equal(g.d.now.id, 'chain'); assert.equal(pals().length, 0); D.skip(g.d); g.run(0.2); assert.equal(g.d.now.id, 'dash'); assert.equal(pals().length, 4); assert.ok(pals().every(f => S.dist(f, g.w.a) < 5));
});
test('練習場の味方は、ふだんは戦わず、鬨の声の間だけ攻める。倒れず、相手の足軽が戻るときも残る', () => {
  const g = dojo('ashigaru', { skipTo: 'dash' }), n = () => g.ev.filter(e => e.type === 'swing' && /^f/.test(e.by)).length; g.run(5); assert.equal(n(), 0); g.run(9, (g, i) => ({ rite: i ? undefined : 'cheer' })); assert.ok(n() >= 3, String(n()));
  for (const f of g.w.all) if (f.team && !f.lead) { f.hp = 0; f.state = 'dead'; } g.run(3.4); assert.equal(g.w.all.filter(f => !f.team && !f.lead).length, 4); assert.equal(g.w.all.filter(f => f.team && !f.lead && S.alive(f)).length, 3);
});
test('豊年踊りの課題では、体力が半分に減ってから始まる', () => { const g = dojo('noumin', { skipTo: 'dance' }); g.run(0.1); assert.equal(g.w.a.hp, 62); g.run(1.6, (g, i) => ({ rite: i === 0 ? 'dance' : undefined })); assert.equal(g.d.done.dance, 'ok'); assert.equal(g.w.a.hp, 62 + S.RITES.dance.heal); });
test('画面に出す名前と説明は英語。和歌の文だけは日本語', () => { const s = JSON.stringify([D.lessonsFor('kuge'), ...['samurai', 'ashigaru', 'noumin'].map(k => D.lessonsFor(k)), S.WAKA.map(({ uta, ...k }) => k), S.ITEMS, S.ARTS]); assert.ok(!/[\u3000-\u30ff\u3400-\u9fff\uff01-\uff5e]/.test(s), s.match(/.{0,20}[\u3000-\u30ff\u3400-\u9fff].{0,20}/)?.[0]);
  for (const k of S.WAKA) for (const u of k.uta) assert.match(u, /^[\u3040-\u309f\u3005\u4e00-\u9fff]{3,8}$/, k.name); });
