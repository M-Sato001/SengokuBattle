// 負けたあとの助言のテスト: node --test tips.test.cjs
const test = require('node:test'), assert = require('node:assert/strict'), S = require('./sim.js'), T = require('./tips.js'), K = require('./keys.js');
const hurt = (o, by = { lead: true, weapon: 'katana' }, r = T.create()) => { T.see(r, { type: 'hit', by: 'enemy', to: 'player', amount: 20, ...o }, by); return r; };

test('傷のもとを見分ける', () => {
  const fire = S.WAKA.findIndex(w => w.pierce), ice = S.WAKA.findIndex(w => w.speed && !w.pierce);
  for (const [o, by, want] of [[{}, { lead: true, weapon: 'hoe' }, 'hoe'], [{}, { lead: false, weapon: 'spear' }, 'crew'], [{ shot: 'arrow' }, null, 'bow'], [{ shot: 'ball' }, null, 'gun'], [{ shot: 'card', waka: fire }, null, 'pierce'], [{ shot: 'card', waka: ice }, null, 'waka'], [{ feat: 'iai' }, { lead: true, weapon: 'bow' }, 'feat'], [{ shot: 'blast' }, null, 'blast']]) assert.equal(T.worst(hurt(o, by)), want);
});
test('いちばん多く傷を受けたものに合わせる。自分が与えた傷は数えない', () => {
  const r = hurt({ amount: 30 }, { lead: true, weapon: 'spear' }); hurt({ amount: 10 }, { lead: true, weapon: 'hoe' }, r); T.see(r, { type: 'hit', by: 'player', to: 'enemy', amount: 99, shot: 'ball' }); assert.equal(T.worst(r), 'spear');
});
test('守らずに負けたら、まず守り方。食べ物や技が残っていれば、次はそれ', () => {
  const r = hurt({}), o = { food: 'ume', arts: 'iai thrust' }, a = T.advice(r, o), b = T.advice(r, o, a), c = T.advice(r, o, b);
  assert.match(a, /\{guard\}.*\{dodge\}/); assert.match(b, /\{ume\}/); assert.match(c, /\{iai thrust\}/);
  T.see(r, { type: 'dodge', by: 'player' }); T.see(r, { type: 'eat', by: 'player' }); T.see(r, { type: 'rited', by: 'player' }); assert.equal(T.advice(r, o), T.ON.katana);
});
test('続けて同じ助言を出さない（ほかに言うことがある間は）', () => { const r = hurt({}), o = { none: true, army: true }; let old; for (let i = 0; i < 12; i++) { const t = T.advice(r, o, old); assert.notEqual(t, old); old = t; } });
test('銃撃戦では、塀の使い方を順に教える', () => { let old; const l = T.WAR.map(() => old = T.advice(T.create(), { war: true }, old)); assert.deepEqual(l, T.WAR); });
test('助言の中のキーは、どれも実在する操作', () => { for (const t of [...Object.values(T.ON), ...T.WAR]) for (const [, ids] of t.matchAll(/\{(.+?)\}/g)) for (const id of ids.split(' ')) assert.ok(K.has(id), id); });
test('助言の内容が、いまのルールと合っている', () => {
  for (const n of ['Fire', 'Thunder']) assert.ok(S.WAKA.find(w => w.name === n).pierce, n); for (const n of ['Ice', 'Blast']) assert.ok(!S.WAKA.find(w => w.name === n).pierce, n);
  assert.ok(S.WEAPONS.hoe.chip > 0); assert.ok(S.WEAPONS.spear.nearK < 1); assert.equal(S.ITEMS.ume.name, 'Pickled Plum');
});
test('2回続けて負けたら1つ下、3回続けて勝ったら1つ上を勧める', () => {
  let n = 0; n = T.streak(n, false); assert.equal(T.suggest(n, 'normal'), null); n = T.streak(n, false); assert.equal(T.suggest(n, 'normal'), 'easy'); assert.equal(T.suggest(n, 'easy'), null);
  n = T.streak(n, true); assert.equal(n, 1); n = T.streak(T.streak(n, true), true); assert.equal(T.suggest(n, 'normal'), 'hard'); assert.equal(T.suggest(n, 'hard'), null); assert.equal(T.streak(n, false), -1);
});
