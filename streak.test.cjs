// 勝ち抜き戦のテスト: node --test streak.test.cjs
const test = require('node:test'), assert = require('node:assert/strict'), S = require('./sim.js'), K = require('./streak.js');
const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ARMS = { kuge: ['fan'], samurai: ['katana', 'spear', 'bow', 'gun'], ashigaru: ['spear', 'katana', 'hoe', 'sickle', 'bow', 'gun'], noumin: ['hoe', 'sickle', 'spear', 'katana', 'bow'] }, STAGES = ['plains', 'forest', 'castle', 'river', 'village'];
const many = f => { for (let s = 0; s < 300; s++) f(K.create(seeded(s), ARMS, STAGES, STAGES[s % 5]), STAGES[s % 5]); };

test('相手は10人。持てる武器だけを持ち、同じ身分・同じ戦場は2回続かない', () => many(({ foes }) => {
  assert.equal(foes.length, 10);
  foes.forEach((f, i) => { assert.ok(ARMS[f.kind].includes(f.weapon)); assert.ok(STAGES.includes(f.stage)); if (i) { assert.notEqual(f.kind, foes[i - 1].kind); assert.notEqual(f.stage, foes[i - 1].stage); } });
}));
test('どの身分とも2回以上戦い、最初の戦場は選んだ所になる', () => many(({ foes }, first) => {
  for (const k in ARMS) assert.ok(foes.filter(f => f.kind === k).length >= 2); assert.equal(foes[0].stage, first); assert.equal(new Set(foes.map(f => f.stage)).size, 5);
}));
test('敵の強さは下がらず、やさしい所から始まって難しい所で終わる', () => many(({ foes }) => {
  const at = foes.map(f => ['easy', 'normal', 'hard'].indexOf(f.level)); assert.equal(at[0], 0); assert.equal(at[9], 2); assert.ok(at.every((n, i) => !i || n >= at[i - 1])); assert.ok(at.includes(1)); assert.ok(foes.every(f => S.LEVELS[f.level]));
}));
test('勝つと体力が半分戻り、満タンは超えない。道具は残りだけを持ち越す', () => {
  const run = K.create(seeded(1), ARMS, STAGES, 'plains'), f = S.fighter('player', 0, 0, 0, { kind: 'samurai', items: { hyoro: 2, oil: 1 } }), full = f.stats.hp;
  K.enter(run, f); assert.equal(f.hp, full);      // 1戦目は満タン
  f.hp = full * 0.2; f.items.hyoro = 1; assert.equal(K.win(run, f), Math.round(full * 0.7) - Math.ceil(full * 0.2)); assert.equal(run.won, 1); assert.deepEqual(run.items, { hyoro: 1, oil: 1 });
  const g = S.fighter('player', 0, 0, 0, { kind: 'samurai', items: run.items }); K.enter(run, g); assert.equal(g.hp, Math.round(full * 0.7));
  g.hp = full * 0.9; K.win(run, g); assert.equal(run.hp, full);
});
test('10人に勝つと終わり', () => {
  const run = K.create(seeded(2), ARMS, STAGES, 'plains'), f = S.fighter('player', 0, 0, 0, {}); for (let i = 0; i < 10; i++) { assert.equal(K.done(run), false); assert.equal(K.now(run), run.foes[i]); K.win(run, f); } assert.equal(K.done(run), true); assert.ok(K.now(run));
});
