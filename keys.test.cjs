// キーの割り当てのテスト。 node --test keys.test.cjs
const test = require('node:test'), assert = require('node:assert');
const K = require('./keys.js'), S = require('./sim.js'), D = require('./drill.js');
const all = K.LIST.map(a => a.id);
// どの身分でも、1つのキーが2つの操作を起こさないこと
const clean = b => { for (const kind of K.KINDS) { const seen = {}; for (const id of all) if (K.usable(id, kind)) { const c = b.keys[id]; assert.ok(!seen[c], `${kind}: ${c} が ${seen[c]} と ${id} で重なっている`); seen[c] = id; } } };

test('C は武器の持ち替え。扇子しか持たない公家では、何も起きない', () => {
  const b = K.create(); assert.deepEqual(K.ids(b, 'KeyC', 'kuge'), []); for (const k of ['samurai', 'ashigaru', 'noumin']) assert.deepEqual(K.ids(b, 'KeyC', k), ['swap']);
  assert.deepEqual(K.assign(b, 'jump', 'KeyB'), []); const o = JSON.parse(K.pack(b)); o.keys.pass = 'KeyX'; const c = K.unpack(JSON.stringify(o)); clean(c); assert.equal(c.keys.jump, 'KeyB'); assert.equal(c.keys.pass, undefined);      // 前の版の「和歌を飛ばす」を保存していた人の割り当ても読める
});
test('はじめの割り当ては、ユーザーが指を動かして決めたもの', () => {
  const b = K.create(), f = (c, k = 'samurai') => K.ids(b, c, k).join(); clean(b);
  assert.deepEqual(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyV', 'Space', 'KeyC', 'Tab', 'KeyR', 'Enter', 'KeyL', 'KeyT'].map(c => f(c)), ['forward', 'left', 'back', 'right', 'attack', 'guard', 'dodge', 'jump', 'swap', 'target', 'again', 'skip', 'list', 'tune']);
  assert.deepEqual(['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].map(c => f(c)), ['forward', 'left', 'back', 'right']);
  assert.deepEqual([5, 6, 7, 8, 9, 0].map(n => f('Digit' + n)), ['hyoro', 'ume', 'hoshii', 'oil', 'flint', 'powder']); assert.deepEqual([1, 2, 3, 4, 5, 7].map(n => f('Digit' + n, 'kuge')), ['waka0', 'waka1', 'waka2', 'waka3', '', '']);
  assert.deepEqual([1, 2, 3, 4, 5, 0].map(n => f('Digit' + n, 'noumin')), ['rain', 'torch', 'dance', 'oath', 'hyoro', 'powder']); assert.deepEqual([1, 2, 3, 4, 5].map(n => f('Digit' + n, 'ashigaru')), ['stone', 'brace', 'dash', 'cheer', 'hyoro']); assert.deepEqual([1, 2, 3, 4, 5].map(n => f('Digit' + n)), ['iai', 'thrust', 'roar', 'firm', 'hyoro']); assert.equal(f('KeyQ') + f('KeyE'), ''); assert.equal(f('Numpad8'), 'oil'); assert.equal(f('Numpad1', 'kuge'), 'waka0');
});
test('空いているキーに変えると、前のキーは働かなくなる', () => {
  const b = K.create(); assert.deepEqual(K.assign(b, 'dodge', 'KeyX'), []); assert.deepEqual(K.ids(b, 'KeyX', 'kuge'), ['dodge']); assert.deepEqual(K.ids(b, 'KeyV', 'kuge'), []); clean(b); assert.ok(!K.isDefault(b));
  assert.deepEqual(K.assign(b, 'dodge', 'KeyX'), []); K.reset(b); assert.ok(K.isDefault(b)); assert.deepEqual(K.ids(b, 'KeyV', 'kuge'), ['dodge']);
});
test('使用中のキーを選ぶと、相手と入れ替わる', () => {
  const b = K.create(); assert.deepEqual(K.assign(b, 'dodge', 'KeyG'), ['guard']); assert.equal(b.keys.dodge, 'KeyG'); assert.equal(b.keys.guard, 'KeyV'); clean(b);
});
test('儀式どうし・道具と儀式の入れ替えは、同じ番号の和歌を動かさない', () => {
  const b = K.create(); assert.deepEqual(K.assign(b, 'rain', 'Digit2'), ['torch']); assert.equal(b.keys.waka0, 'Digit1'); assert.equal(b.keys.waka1, 'Digit2'); clean(b);
  assert.deepEqual(K.assign(b, 'oil', 'Digit4').sort(), ['cheer', 'firm', 'oath']); assert.equal(b.keys.oath, 'Digit8'); assert.equal(b.keys.cheer, 'Digit8'); assert.equal(b.keys.waka3, 'Digit4'); clean(b);
});
test('儀式と和歌で共用の番号を、全員が使う操作と入れ替えても重ならない', () => {
  const b = K.create(); assert.deepEqual(K.assign(b, 'rain', 'KeyV').sort(), ['dodge', 'iai', 'stone', 'waka0']); assert.equal(b.keys.dodge, 'Digit1'); assert.equal(b.keys.waka0, 'KeyV'); clean(b);
  const c = K.create(); assert.deepEqual(K.assign(c, 'dodge', 'Digit1').sort(), ['iai', 'rain', 'stone', 'waka0']); assert.equal(c.keys.rain, 'KeyV'); assert.equal(c.keys.waka0, 'KeyV'); clean(c);
});
test('でたらめに何度変えても、どの身分でも重ならず、全部の操作が残る', () => {
  let s = 7; const rnd = n => (s = (s * 48271) % 2147483647) % n, codes = [...new Set(K.LIST.map(a => a.code)), 'KeyX', 'KeyZ', 'ArrowUp', 'ArrowLeft', 'Numpad1', 'Mouse2', 'ShiftLeft', 'Slash'];
  for (let r = 0; r < 60; r++) { const b = K.create(); for (let i = 0; i < 80; i++) { const id = all[rnd(all.length)], c = codes[rnd(codes.length)]; assert.ok(K.assign(b, id, c)); assert.equal(b.keys[id], c); clean(b); } for (const id of all) { const k = K.KINDS.find(k => K.usable(id, k)); assert.ok(K.ids(b, b.keys[id], k).includes(id)); } }
});
test('ブラウザや Windows、日本語入力が使うキーは断る', () => {
  const b = K.create(); for (const c of ['ControlLeft', 'AltLeft', 'MetaLeft', 'Escape', 'F5', 'F11', 'CapsLock', 'Convert', 'NonConvert', 'KanaMode', 'PrintScreen', 'Unidentified', '', 'constructor', 'Mouse0']) assert.equal(K.assign(b, 'dodge', c), null, c);
  assert.equal(K.assign(b, 'dodge', 'Backquote', 'ZenkakuHankaku'), null); assert.equal(K.assign(b, 'dodge', 'Backquote', 'Process'), null); assert.ok(K.isDefault(b)); assert.deepEqual(K.assign(b, 'dodge', 'Backquote', '`'), []);
});
test('矢印とテンキーは、ほかに割り当てると、そちらが優先される', () => {
  const b = K.create(); assert.ok(K.arrowsFree(b)); K.assign(b, 'guard', 'ArrowUp'); assert.deepEqual(K.ids(b, 'ArrowUp', 'samurai'), ['guard']); assert.deepEqual(K.ids(b, 'ArrowDown', 'samurai'), ['back']); assert.ok(!K.arrowsFree(b)); assert.equal(K.text(b, ['arrows']), '');
  K.assign(b, 'dodge', 'Numpad1'); assert.deepEqual(K.ids(b, 'Numpad1', 'samurai'), ['dodge']); assert.deepEqual(K.ids(b, 'Numpad6', 'samurai'), ['ume']);
});
test('足軽の戦法が増える前に保存した割り当ても、そのまま使える', () => {
  const b = K.create(); K.assign(b, 'dodge', 'KeyX'); const o = JSON.parse(K.pack(b)); for (const k of ['stone', 'brace', 'dash', 'cheer']) delete o.keys[k]; const c = K.unpack(JSON.stringify(o)); assert.equal(c.keys.dodge, 'KeyX'); assert.deepEqual(K.ids(c, 'Digit2', 'ashigaru'), ['brace']); clean(c);
  K.assign(b, 'dodge', 'Digit3'); const p = JSON.parse(K.pack(b)); for (const k of ['stone', 'brace', 'dash', 'cheer']) delete p.keys[k]; const e = K.unpack(JSON.stringify(p)); clean(e); assert.equal(e.keys.dodge, 'Digit3'); assert.notEqual(e.keys.dash, 'Digit3');
});
test('画面に出すキーの名前', () => {
  const b = K.create(), items = ['hyoro', 'ume', 'hoshii', 'oil', 'flint', 'powder'], rites = ['rain', 'torch', 'dance', 'oath'], move = ['forward', 'left', 'back', 'right'];
  assert.equal(K.text(b, items), '5–0'); assert.equal(K.text(b, rites), '1–4'); assert.equal(K.text(b, move), 'WASD'); assert.equal(K.text(b, ['jump']), 'Space'); assert.equal(K.text(b, ['arrows']), ' / Arrow keys');
  K.assign(b, 'oil', 'KeyZ'); assert.equal(K.text(b, items), '5 6 7 Z 9 0'); K.assign(b, 'forward', 'ShiftLeft'); assert.equal(K.text(b, move), 'L Shift A S D');
  K.assign(b, 'guard', 'Mouse2'); assert.equal(K.text(b, ['guard']), 'Right click'); K.assign(b, 'dodge', 'BracketLeft', '@'); assert.equal(K.text(b, ['dodge']), '@'); K.assign(b, 'jump', 'Semicolon', 'Process'); assert.equal(K.text(b, ['jump']), ';');
});
test('名前は、ゲームの道具・儀式と同じ。設定の画面には全部の操作が1度ずつ出る', () => {
  for (const k in S.ITEMS) if (k !== 'smoke') assert.equal(K.nameOf(k), S.ITEMS[k].name);      // 煙玉は銃撃戦だけの道具で、油と同じキーを使う
  for (const k in S.RITES) assert.equal(K.nameOf(k), S.RITES[k].name);
  assert.deepEqual(K.GROUPS.flatMap(g => g[1]).sort(), [...all].sort());
});
test('練習場の課題のキーは、割り当てのある操作か、決まった言葉', () => {
  for (const l of D.LESSONS) { for (const k of l.key) assert.ok(K.has(k) || ['Left click', 'Mouse', 'Walk'].includes(k), `${l.id}: ${k}`); for (const m of l.how.matchAll(/\{(.+?)\}/g)) assert.ok(K.has(m[1]) || m[1] === 'arrowsToo', m[1]); }
});
test('保存して読み込むと、同じ割り当てに戻る', () => {
  const b = K.create(); assert.equal(K.pack(b), ''); K.assign(b, 'dodge', 'KeyG'); K.assign(b, 'jump', 'Mouse2'); K.assign(b, 'swap', 'BracketLeft', '@'); K.assign(b, 'hyoro', 'KeyF'); K.assign(b, 'tune', 'Backquote', '`');
  const c = K.unpack(K.pack(b)); assert.deepEqual(c, b); assert.equal(K.text(c, ['swap']), '@'); clean(c); K.reset(c); assert.equal(K.pack(c), '');
});
test('保存したものが無い・壊れている・重なっているときは、はじめの割り当てになる', () => {
  const pair = K.create(); pair.keys.dodge = 'KeyG'; const ctrl = K.create(); ctrl.keys.dodge = 'ControlLeft'; const num = K.create(); num.keys.dodge = 5;
  for (const s of [null, undefined, '', '{', 'null', '5', '[]', '{}', '{"v":1}', '{"v":1,"keys":5}', '{"v":2,"keys":{"dodge":"KeyX"}}', '{"v":1,"keys":{"dodge":null}}', ...[pair, ctrl, num].map(b => JSON.stringify({ v: 1, ...b }))]) assert.deepEqual(K.unpack(s).keys, K.create().keys, String(s));
  assert.deepEqual(K.unpack('{"v":1,"keys":{"dodge":"KeyX","nothing":"KeyZ"},"caps":{"Slash":"long","Nope":"a"}}'), { keys: { ...K.create().keys, dodge: 'KeyX' }, caps: {} });
});
test('あとから操作が増えても、保存した割り当ては残り、重ならない', () => {
  const b = K.create(); K.assign(b, 'dodge', 'KeyZ'); const o = JSON.parse(K.pack(b)); o.keys.dodge = 'KeyT'; delete o.keys.tune;      // 調整の画面が、あとから増えた操作だったとする
  const c = K.unpack(JSON.stringify(o)); assert.equal(c.keys.dodge, 'KeyT'); assert.notEqual(c.keys.tune, 'KeyT'); clean(c);
});
test('操作説明の文に出すキーは、どれも実際にある操作で、名前が出る', () => {
  // 文の中の {guard} などは、いまの割り当てから名前を作る。書き間違えると、ページを開いたときに止まってしまう
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, 'index.html'), 'utf8'), guide = html.slice(html.indexOf('const guide = '), html.indexOf('let guideAt = ')), b = K.create();
  const l = [...guide.matchAll(/\{([a-z]+\d?(?: [a-z]+\d?)*)\}/g)].map(m => m[1].split(' ')); assert.ok(l.length > 14, String(l.length));
  for (const ids of l) { for (const id of ids) assert.ok(id === 'arrows' || K.has(id), id); assert.ok(K.text(b, ids), ids.join(' ')); }
  const used = new Set(l.flat()); for (const id of [...K.GROUPS[0][1], ...K.LIST.filter(a => ['waka', 'rite', 'tactic', 'feat', 'item'].includes(a.use)).map(a => a.id)]) assert.ok(used.has(id), `${id} の説明がない`);
});
test('前の初期設定から変えて保存していた人の割り当ては、そのまま残る', () => {
  const old = { forward: 'KeyW', left: 'KeyA', back: 'KeyS', right: 'KeyD', attack: 'KeyF', guard: 'KeyE', dodge: 'KeyX', jump: 'Space', swap: 'KeyC', target: 'Tab', hyoro: 'Digit1', ume: 'Digit2', hoshii: 'Digit3', oil: 'Digit4', flint: 'Digit5', powder: 'Digit6', waka0: 'Digit1', waka1: 'Digit2', waka2: 'Digit3', waka3: 'Digit4', rain: 'Digit7', torch: 'Digit8', dance: 'Digit9', oath: 'Digit0', again: 'KeyR', skip: 'Enter', tune: 'KeyT' };
  const added = ['stone', 'brace', 'dash', 'cheer', 'iai', 'thrust', 'roar', 'firm', 'list']; assert.deepEqual([...Object.keys(old), ...added].sort(), [...all].sort()); const b = K.unpack(JSON.stringify({ v: 1, keys: old, caps: {} })); for (const id in old) assert.equal(b.keys[id], old[id], id); assert.deepEqual(added.map(id => b.keys[id]), ['Digit7', 'Digit8', 'Digit9', 'Digit0', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'KeyL']); clean(b);      // 1〜4 が道具なら、足軽の戦法と侍の武芸は空いている 7〜0 へ
  K.reset(b); assert.equal(b.keys.guard, 'KeyG'); assert.ok(K.isDefault(K.unpack(JSON.stringify({ v: 1, keys: K.create().keys, caps: {} }))));      // 新しい初期設定と同じものを保存していた人は、初期設定と見なされる
});
