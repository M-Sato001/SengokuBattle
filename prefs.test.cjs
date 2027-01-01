// 残しておく設定のテスト: node --test prefs.test.cjs
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), P = require('./prefs.js');

test('変えた設定が、そのまま戻る', () => { for (const p of [{ sens: 0.2, volume: 0, level: 'easy' }, { sens: 3, volume: 1, level: 'hard' }, { sens: 1.35, volume: 0.45, level: 'normal' }, { sens: 1.8, volume: 0.6, level: 'hard' }]) assert.deepEqual(P.unpack(P.pack(p)), p); });
test('つまみの目盛りは、どれも誤差なく戻る', () => { for (const [k, r] of Object.entries(P.RANGE)) for (let i = 0; i <= Math.round((r.max - r.min) / r.step); i++) { const v = +(r.min + i * r.step).toFixed(2); assert.equal(P.unpack(P.pack({ ...P.create(), [k]: v }))[k], v); } });
test('はじめの設定のままなら、何も保存しない', () => { assert.equal(P.pack(P.create()), null); assert.deepEqual(P.unpack(null), P.create()); });
test('変えたものだけを書く', () => assert.equal(P.pack({ ...P.create(), volume: 0.3 }), '{"volume":0.3}'));
test('壊れた保存でも、開ける', () => { for (const s of ['', '{', 'null', '[]', '3', '"a"', '{"sens":"2"}', '{"sens":null,"volume":{},"level":"god"}', '{"level":5}']) assert.deepEqual(P.unpack(s), P.create(), s); });
test('範囲の外は端に収め、正しい所は生かす', () => assert.deepEqual(P.unpack('{"sens":99,"volume":-4,"level":"hard","x":1}'), { sens: 3, volume: 0, level: 'hard' }));
test('範囲とはじめの値が、Setting の画面と同じ', () => {
  const html = fs.readFileSync(__dirname + '/index.html', 'utf8'); for (const [id, k] of [['sens', 'sens'], ['vol', 'volume']]) { const tag = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))[0], of = a => +tag.match(new RegExp(`${a}="([^"]+)"`))[1], r = P.RANGE[k]; assert.deepEqual([of('min'), of('max'), of('step'), of('value')], [r.min, r.max, r.step, r.first]); }
  assert.deepEqual([...html.match(/id="levels">.*?<\/div>/)[0].matchAll(/data-l="(\w+)"/g)].map(m => m[1]), P.LEVELS);
});
