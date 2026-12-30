/* 勝ち抜き戦（十人抜き）。一騎打ちを10回続け、負けたらそこで終わり。
   画面に依存しない。ブラウザでは window.Streak、Node では require で使う。1戦ずつの戦いは sim.js のもので、ここでは、相手の順番・強さの上がり方・次の戦いへ持ち越すものを決める */
(function (root) {
  'use strict';
  /* n: 相手の人数  steps: 敵の強さが上がる境目（ここまでは easy、次は normal、あとは hard）。強くなるのは敵の判断だけで、体力や威力は変えない
     heal: 1戦ごとに戻る体力（最大の体力に対する割合） */
  const RULE = { n: 10, steps: [4, 8], heal: 0.5 };
  const levelOf = i => i < RULE.steps[0] ? 'easy' : i < RULE.steps[1] ? 'normal' : 'hard';
  const mix = (l, rng) => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = rng() * (i + 1) | 0; [l[i], l[j]] = [l[j], l[i]]; } return l; };
  // 山札をくじ引きの順に配る。使い切ったら混ぜ直し、同じものを2回続けて出さない
  const dealer = (list, rng) => { let deck = [], last; return () => { if (!deck.length) { deck = mix(list, rng); if (deck.length > 1 && deck[0] === last) deck.push(deck.shift()); } return last = deck.shift(); }; };
  /* arms: 身分ごとの、持てる武器の一覧  stages: 戦場の一覧  first: 最初の戦場 */
  function create(rng, arms, stages, first) {
    const kind = dealer(Object.keys(arms), rng), arm = Object.fromEntries(Object.keys(arms).map(k => [k, dealer(arms[k], rng)])), rest = dealer(stages.filter(s => s !== first), rng), foes = [];
    for (let i = 0; i < RULE.n; i++) { const k = kind(); foes.push({ kind: k, weapon: arm[k](), level: levelOf(i), stage: i % stages.length ? rest() : first }); }
    return { foes, won: 0, hp: null, items: null };
  }
  const now = run => run.foes[Math.min(run.won, RULE.n - 1)], done = run => run.won >= RULE.n;
  // 勝った。体力を少し戻し、残った道具と一緒に次へ持ち越す。戻った体力を返す
  function win(run, f) { const hp = Math.min(f.stats.hp, Math.max(1, Math.round(f.hp + f.stats.hp * RULE.heal))), got = hp - Math.ceil(f.hp); run.won++; run.hp = hp; run.items = { ...f.items }; return got; }
  // 次の戦いの始めに、持ち越したものを渡す
  function enter(run, f) { if (run.hp !== null) f.hp = run.hp; }
  const Streak = { RULE, levelOf, create, now, done, win, enter };
  if (typeof module !== 'undefined' && module.exports) module.exports = Streak; else root.Streak = Streak;
})(typeof window !== 'undefined' ? window : globalThis);
