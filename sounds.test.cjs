// 音源のテスト。  node --test sounds.test.cjs
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const data = fs.readFileSync(path.join(__dirname, 'sounds.data.js'), 'utf8'), html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'), get = () => { const w = {}; new Function('window', data)(w); return w.soundData; };
test('画面が切り替わる音は、同梱ファイルから元の mp3 に戻せる', () => { for (let i = 0; i < 2; i++) { const b = get()('clack'); assert.ok(b.length > 10000); assert.deepEqual([b[0], b[1] & 0xe0], [0xff, 0xe0]); } });
test('規約: 音源は、そのまま開ける形では入れない。制作者とサイトの名前を出す', () => {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name); assert.deepEqual(walk(__dirname).filter(f => /\.(mp3|wav|ogg|m4a|flac)$/i.test(f)), []);
  assert.ok(!data.includes(Buffer.from(get()('clack')).toString('base64').slice(0, 60))); assert.match(html, /NaruIDEA/); assert.match(html, /OpenTracks/); assert.ok(html.includes('https://opentracks.com/se/detail/1252'));
});
