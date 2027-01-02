// 同梱した形（shapes.data.js）のテスト。実行: node --test
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const Shapes = require('./shapes.js');
const read = (file, name) => fs.readFileSync(path.join(__dirname, file), 'utf8').match(new RegExp(name + " = '([^']+)'"))[1], open = t => Shapes.unpack(new Uint8Array(zlib.gunzipSync(Buffer.from(t, 'base64'))));
const text = read('shapes.data.js', 'SHAPES_DATA'), more = read('shapes.iai.js', 'SHAPES_IAI'), first = open(text), later = open(more), kept = { sign: first.sign, all: { ...first.all, ...later.all } };      // more: 居合の勝負だけで使う形
const far = (a, b) => { assert.equal(a.length, b.length); let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

test('同梱の形は、いまの shapes.js から作ったものである（失敗したら node bake.cjs を実行する）', () => { assert.equal(first.sign, Shapes.sign); assert.equal(later.sign, Shapes.sign); });
test('同梱の形に、全部の部品がそろっている', () => { assert.deepEqual(Object.keys(kept.all).sort(), [...Shapes.NAMES].sort()); assert.deepEqual(Object.keys(later.all), Shapes.LATER); });
test('どの形も、数がそろっていて、大きさがおかしくない', () => {
  for (const [name, s] of Object.entries(kept.all)) {
    const n = s.position.length; assert.ok(n > 1000 && s.normal.length === n && s.color.length === n, name); assert.equal(s.index.length % 3, 0, name);
    assert.ok(s.index.every(i => i < n / 3), `${name}: 面が、ない点を指している`); assert.ok(s.position.every(v => Math.abs(v) < 0.2), `${name}: 20cmより遠い点がある`); assert.ok(s.color.every(v => v >= 0 && v < 1.5), `${name}: 色がおかしい`);
    let bad = 0; for (let i = 0; i < n; i += 3) if (Math.abs(Math.hypot(s.normal[i], s.normal[i + 1], s.normal[i + 2]) - 1) > 0.01) bad++; assert.equal(bad, 0, `${name}: 面の向きの長さが1でない`);
  }
});
test('顔には7つの表情が入っていて、手足には入っていない', () => { for (const [name, s] of Object.entries(kept.all)) { assert.equal(s.morphs.length, name.startsWith('head') ? Shapes.MORPHS.length : 0, name); for (const m of s.morphs) assert.equal(m.length, s.position.length); } });
test('手ぬぐいには、模様を貼る位置も入っている', () => { const s = kept.all.tenugui; assert.equal(s.uv.length / 2, s.position.length / 3); assert.equal(kept.all.foot.uv, undefined); });
for (const name of ['headcrowd', 'handRcrowd', 'handR', 'kutsu']) test(`${name}: 計算し直した形と、0.01mmもずれない`, () => {
  const a = Shapes.make(name), b = kept.all[name]; assert.ok(far(a.position, b.position) < 1e-5); assert.ok(far(a.normal, b.normal) < 1e-3); assert.ok(far(a.color, b.color) < 0.005); assert.equal(far(a.index, b.index), 0); a.morphs.forEach((m, i) => assert.ok(far(m, b.morphs[i]) < 1e-5));
});
test('同梱の形が壊れていても、止まらずに計算し直す', async () => { const w = console.warn; console.warn = () => {}; try { assert.equal(await Shapes.load('AAAA'), false); assert.equal(await Shapes.load(undefined), false); assert.equal(Shapes.has('handRcrowd'), false); assert.ok(Shapes.get('handRcrowd').position.length > 1000); } finally { console.warn = w; } });
test('同梱の形を読み込むと、計算せずに使える', async () => { assert.equal(await Shapes.load(text), true); assert.ok(!Shapes.has('headkenshi')); assert.equal(await Shapes.load(more), true); for (const n of Shapes.NAMES) assert.ok(Shapes.has(n), n); const t = Date.now(); assert.equal(Shapes.get('headsamurai').position.length, kept.all.headsamurai.position.length); assert.ok(Date.now() - t < 20); });
