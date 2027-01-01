/* 負けたあとの助言と、強さの勧め。画面に依存しない。ブラウザでは window.Tips、Node では require で使う
   使い方: r = Tips.create() → 戦いの出来事を Tips.see(r, 出来事, 相手の情報) に渡し続ける → 負けたら Tips.advice(r, 持ち物など, 前に出した助言) で1つ選ぶ
   文の中の {guard} などは、画面の側でキーの名前に替わる */
(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.Sim;
  const create = () => ({ by: {}, saved: 0, ate: 0, arts: 0 });      // by: 何で受けた傷か → 合計  saved: 受け・弾き・回避の回数  ate: 食べた回数  arts: 技を使った回数
  // 傷のもと。by は攻めた人
  function sourceOf(e, by) {
    if (e.shot === 'card') return S.WAKA[e.waka].pierce ? 'pierce' : 'waka';
    if (e.shot) return { arrow: 'bow', ball: 'gun' }[e.shot] || e.shot;      // fire: 燃え続ける火  blast: 火薬  torch: 虫送り  stone: 石つぶて
    return !by || !by.lead ? 'crew' : e.feat ? 'feat' : by.weapon;
  }
  function see(r, e, by) {
    const me = e.by === 'player'; if (me && e.type === 'dodge' || e.to === 'player' && ['block', 'parry', 'deflect'].includes(e.type)) r.saved++;
    if (me && e.type === 'eat') r.ate++; if (me && ['rited', 'cast', 'rite', 'chant'].includes(e.type)) r.arts++;
    if (e.to === 'player' && e.amount > 0 && ['hit', 'kill', 'fall', 'scald'].includes(e.type)) { const k = sourceOf(e, by); r.by[k] = (r.by[k] || 0) + e.amount; }
  }
  const worst = r => Object.keys(r.by).sort((a, b) => r.by[b] - r.by[a])[0];
  const ON = {      // 傷のもとごとの助言
    katana: 'Press {guard} just before a hit lands to parry it, then strike back at once.', fan: 'Press {guard} just before a hit lands to parry it, then strike back at once.',
    spear: 'A spear is weak up close. Get inside its reach.', hoe: 'A hoe hurts through guards and breaks them. Dodge with {dodge}, or parry.', sickle: 'A sickle is fast but short. Keep your distance, or parry it.',
    bow: 'Arrows can be guarded with {guard}. Trees, rocks and walls stop them too.', gun: 'Matchlock shots go through guards. Hide behind cover, then close in while they reload.',
    pierce: 'Fire and Thunder can’t be guarded. Dodge them with {dodge}.', waka: 'Ice and Blast can be guarded with {guard}, or dodged with {dodge}.',
    fire: 'Get out of the flames quickly. A Pickled Plum puts out the fire on you.', blast: 'Gunpowder explodes a moment after it lands. Run as soon as you see it.',
    torch: 'Torch Rite burns everyone nearby. Back away, or hit them before they finish.', stone: 'Pebbles can be guarded with {guard}.', feat: 'Martial arts can be guarded or dodged. Watch for the warning on the screen.',
    crew: 'Ashigaru hurt you the most. Fight next to your allies so you aren’t surrounded.',
  }, MELEE = ['katana', 'spear', 'hoe', 'sickle', 'crew', 'feat', 'bow'];
  const WAR = ['Press {guard} to get down without shooting when they aim at you.', 'Stay down during an enemy volley, then shoot back while they reload.', 'If your cover breaks, move behind another one.', 'Throw a Smoke Ball with {oil}. Enemies can’t aim at you through the smoke.'];
  /* いちばん役に立ちそうな助言を1つ選ぶ。基本（守る・食べる・技を使う）をしていなければそれを先に、できていれば、傷のもとに合わせる
     o: { food: まだ持っている食べ物の操作名, arts: 技のキー, none: 道具を1つも持たずに来た, army: 足軽がいる, war: 銃撃戦 }  old: 続けて同じことを言わないよう、直前に出した助言 */
  function advice(r, o = {}, old) {
    const w = worst(r), l = o.war ? WAR : [
      !r.saved && MELEE.includes(w) && 'Hold {guard} to guard, or press {dodge} to dodge.', !r.ate && o.food && `You still had food. Press {${o.food}} to eat when no enemy is near.`, !r.arts && o.arts && `Use your techniques with {${o.arts}}. They become ready again after a while.`,
      ON[w], o.none && 'Bring some food next time. Choose Change Setup, then pick it in Item Select.', o.army && 'Go for the enemy general. Press {target} to target them.',
    ].filter(Boolean);
    return l.length ? l[(l.indexOf(old) + 1) % l.length] : '';
  }
  // 続けて負けたら1つ下、続けて勝ったら1つ上の強さを勧める。row: 続いている勝ち（正）か負け（負）の数
  const LEVELS = ['easy', 'normal', 'hard'], SPAN = { lose: 2, win: 3 }, streak = (row, won) => won ? Math.max(0, row) + 1 : Math.min(0, row) - 1;
  const suggest = (row, level) => LEVELS[LEVELS.indexOf(level) + (row <= -SPAN.lose ? -1 : row >= SPAN.win ? 1 : NaN)] || null;
  const Tips = { create, see, worst, sourceOf, advice, streak, suggest, SPAN, ON, WAR };
  if (typeof module !== 'undefined' && module.exports) module.exports = Tips; else root.Tips = Tips;
})(typeof window !== 'undefined' ? window : globalThis);
