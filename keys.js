/* キーの割り当て。画面には触らない、計算だけの部品（Node でもテストできる）。
   操作には id があり、b.keys[id] にいま割り当てているキー（KeyboardEvent.code。マウスは Mouse1=中ボタン、Mouse2=右ボタン）が入る。
   左クリックの攻撃、ホイールの持ち替え、Esc は、操作できなくなるのを防ぐために固定で、ここでは扱わない */
(function (root) {
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), node = typeof module !== 'undefined' && module.exports;
  // use: その操作を使う身分。all は全員、item と arm は公家以外（公家は扇子だけなので、持ち替えもしない）、waka は公家、rite は農民、tactic は足軽、feat は侍。使う身分が重ならない操作どうしは、同じキーでよい
  // はじめの割り当ては、ユーザーが実際に指を動かして決めたもの（2026-12-26）。身分ごとの技（和歌・儀式・戦法・武芸）は 1〜4、道具は 5〜0
  const LIST = [
    ['forward', 'Move forward', 'KeyW'], ['left', 'Move left', 'KeyA'], ['back', 'Move back', 'KeyS'], ['right', 'Move right', 'KeyD'],
    ['attack', 'Attack', 'KeyF'], ['guard', 'Guard', 'KeyG'], ['dodge', 'Dodge', 'KeyV'], ['jump', 'Jump', 'Space'], ['swap', 'Switch weapons', 'KeyC', 'arm'], ['target', 'Switch lock-on', 'Tab'],
    ['hyoro', 'Ration Ball', 'Digit5', 'item'], ['ume', 'Pickled Plum', 'Digit6', 'item'], ['hoshii', 'Dried Rice', 'Digit7', 'item'], ['oil', 'Oil', 'Digit8', 'item'], ['flint', 'Flint', 'Digit9', 'item'], ['powder', 'Gunpowder', 'Digit0', 'item'],
    ['waka0', 'Attack waka', 'Digit1', 'waka'], ['waka1', 'Debuff waka', 'Digit2', 'waka'], ['waka2', 'Buff waka', 'Digit3', 'waka'], ['waka3', 'Protection waka', 'Digit4', 'waka'],
    ['rain', 'Rain Prayer', 'Digit1', 'rite'], ['torch', 'Torch Rite', 'Digit2', 'rite'], ['dance', 'Harvest Dance', 'Digit3', 'rite'], ['oath', 'Oath Water', 'Digit4', 'rite'],
    ['stone', 'Stone Throw', 'Digit1', 'tactic'], ['brace', 'Spear Combo', 'Digit2', 'tactic'], ['dash', 'Sprint', 'Digit3', 'tactic'], ['cheer', 'War Cry', 'Digit4', 'tactic'],
    ['iai', 'Iai Draw', 'Digit1', 'feat'], ['thrust', 'Thrust', 'Digit2', 'feat'], ['roar', 'Roar', 'Digit3', 'feat'], ['firm', 'Stand Firm', 'Digit4', 'feat'],
    ['again', 'Rematch after a battle', 'KeyR'], ['skip', 'Skip a lesson', 'Enter'], ['list', 'Show / hide lessons', 'KeyL'], ['tune', 'Tuning panel', 'KeyT'],
  ].map(([id, name, code, use = 'all']) => ({ id, name, code, use }));
  const BY = Object.fromEntries(LIST.map(a => [a.id, a])), KINDS = ['kuge', 'samurai', 'ashigaru', 'noumin'], pick = f => LIST.filter(f).map(a => a.id);
  const GROUPS = [['Basics', LIST.slice(0, 10).map(a => a.id)], ['Items', pick(a => a.use === 'item')], ['Other', ['again', 'skip', 'list', 'tune']], ['Waka (Kuge)', pick(a => a.use === 'waka')], ['Rituals (Noumin)', pick(a => a.use === 'rite')], ['Tactics (Ashigaru)', pick(a => a.use === 'tactic')], ['Martial Arts (Samurai)', pick(a => a.use === 'feat')]];
  const ARROWS = { ArrowUp: 'forward', ArrowLeft: 'left', ArrowDown: 'back', ArrowRight: 'right' };      // ほかに割り当てていなければ、矢印でも動ける

  const OWNER = { waka: 'kuge', rite: 'noumin', tactic: 'ashigaru', feat: 'samurai' }, usable = (id, kind) => { const u = BY[id].use; return u === 'all' || (u === 'item' || u === 'arm' ? kind !== 'kuge' : kind === OWNER[u]); };
  const clash = (a, b) => a !== b && KINDS.some(k => usable(a, k) && usable(b, k));      // 同じキーにすると、どちらか分からなくなる組
  const has = id => own(BY, id), create = () => ({ keys: Object.fromEntries(LIST.map(a => [a.id, a.code])), caps: {} });
  const reset = b => { for (const a of LIST) b.keys[a.id] = a.code; }, isDefault = b => LIST.every(a => b.keys[a.id] === a.code);

  // 使えるキーだけを並べる。Ctrl・Alt・F1 などはブラウザや Windows が使い（Ctrl+W で閉じてしまう）、変換キーは日本語入力を切り替えてしまう
  const MARK = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`', IntlBackslash: '\\', IntlRo: '\\', IntlYen: '¥' };
  const NAME = { Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter', Mouse1: 'Middle click', Mouse2: 'Right click' };
  const allowed = (code, key = '') => /^(Key[A-Z]|(Digit|Numpad)\d)$/.test(code) || own(NAME, code) || (code === 'Backquote' ? key.length === 1 : own(MARK, code));      // 日本語キーボードの Backquote は 半角/全角

  // id に code を割り当てる。ぶつかった相手には、id が使っていたキーを渡す。戻り値は、代わりに動いた操作（使えないキーなら null）
  function assign(b, id, code, key = '') {
    if (!allowed(code, key)) return null;
    if (key.length === 1 && code in MARK) b.caps[code] = key;      // 記号は、キーボードに刷られている文字で見せる
    const old = b.keys[id]; if (old === code) return [];
    const hit = LIST.map(a => a.id).filter(o => b.keys[o] === code && clash(o, id)); b.keys[id] = code; for (const o of hit) b.keys[o] = old;
    const more = LIST.map(a => a.id).filter(o => b.keys[o] === old && !hit.includes(o) && hit.some(h => clash(o, h))); for (const o of more) b.keys[o] = code;      // 1 のように、道具と和歌で共用していたキーを渡したとき
    return [...hit, ...more];
  }
  // 押したキーで行う操作。身分によって変わる。数字キーに割り当てた操作は、テンキーの同じ数字でも行える
  function ids(b, code, kind) {
    const l = pick(a => b.keys[a.id] === code && usable(a.id, kind)); if (l.length) return l;
    return ARROWS[code] ? [ARROWS[code]] : /^Numpad\d$/.test(code) ? ids(b, 'Digit' + code.slice(-1), kind) : [];
  }
  // 保存用の文字列にする。はじめのままなら、保存するものはない（空の文字列）
  const pack = b => isDefault(b) ? '' : JSON.stringify({ v: 1, keys: b.keys, caps: b.caps });
  // 保存した文字列から戻す。壊れていたり、キーが重なっていたりしたら、はじめの割り当てにする
  function unpack(text) {
    let o; try { o = JSON.parse(text); } catch { return create(); }
    if (!o || o.v !== 1 || !o.keys || typeof o.keys !== 'object') return create();
    const b = create(), caps = o.caps && typeof o.caps === 'object' ? o.caps : {}; for (const c in MARK) if (own(caps, c) && typeof caps[c] === 'string' && caps[c].length === 1) b.caps[c] = caps[c];
    const kept = LIST.filter(a => own(o.keys, a.id)).map(a => a.id), added = LIST.filter(a => !own(o.keys, a.id)).map(a => a.id), taken = (id, code, list) => list.some(o => b.keys[o] === code && clash(o, id));
    for (const id of kept) { const c = o.keys[id]; if (typeof c !== 'string' || !allowed(c, b.caps[c] || '`')) return create(); b.keys[id] = c; }
    if (kept.some(id => taken(id, b.keys[id], kept))) return create();
    for (const id of added) if (taken(id, b.keys[id], LIST.map(a => a.id))) b.keys[id] = [...[...'1234567890'].map(c => 'Digit' + c), ...[...'ZXVBGHNYUIOPJKLM'].map(c => 'Key' + c)].find(c => !taken(id, c, LIST.map(a => a.id))) || b.keys[id];      // 保存したあとで増えた操作が、使用中のキーとぶつかったら、空いているキーへ
    return b;
  }
  const arrowsFree = b => !LIST.some(a => b.keys[a.id] in ARROWS);

  const label = (b, code) => /^(Key|Digit).$/.test(code) ? code.slice(-1) : /^Numpad\d$/.test(code) ? 'Num ' + code.slice(-1) : b.caps[code] || MARK[code] || NAME[code] || code;
  // 画面に出すキーの名前。続き番号は 1–6 のように縮める。移動の4つは WASD のようにつなぐ
  function text(b, list) {
    if (list[0] === 'arrows') return arrowsFree(b) ? ' / Arrow keys' : ''; if (list[0] === 'arrowsToo') return arrowsFree(b) ? ' The arrow keys work too.' : '';
    const l = list.map(id => label(b, b.keys[id])), n = l.map(s => '1234567890'.indexOf(s)); if (l.length > 2 && l.every((s, i) => s.length === 1 && n[i] >= 0 && n[i] === n[0] + i)) return `${l[0]}–${l.at(-1)}`;
    return l.join(list[0] === 'forward' && l.every(s => s.length === 1) ? '' : ' ');
  }

  const Keys = { LIST, GROUPS, KINDS, has, usable, clash, create, reset, isDefault, allowed, assign, ids, pack, unpack, arrowsFree, label, text, nameOf: id => BY[id].name };
  if (node) module.exports = Keys; else root.Keys = Keys;
})(typeof window !== 'undefined' ? window : globalThis);
