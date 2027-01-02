/* 居合の勝負（Iai Duel）。刀を鞘に納めたまま向かい合い、一太刀で決まる。押すのは攻撃のキー1つだけ
   画面に依存しない。ブラウザでは window.Iai、Node では require で使う
   抜いてよいのは2つの時だけ:  draw 相手の刃が鞘から見えたとき（後の先）  gaze 相手が目をそらしたとき（先の先）
   それ以外で抜くと、見切られて斬られる。feint は、手や足や腰だけを動かす誘い。刃は見えない
   決まりはどの強さでも同じ。変わるのは、相手の動きの速さと、誘いの多さだけ
   使い方: m = Iai.create(rng, { level, need }) → Iai.step(m, dt) を呼び続け、m.events を読む → 抜くときに Iai.press(m, 前のコマからの秒数) → 決着のあと Iai.next(m) で次の勝負へ */
(function (root) {
  'use strict';
  /* cut: 押してから刃が届くまでの秒数  tie: 2人の刃がこの差より近ければ、相打ち（鍔ぜり合いになり、仕切り直し）
     late: 相手が目を戻してから、気を張り直すまでの秒数  first: 始まってから、相手が最初に動くまで  rest: 動きと動きの間
     turn: 早まって抜いたとき、相手に斬られるまで  gap: 2人の間（m。だんだん詰まる）  near: 詰まりきるまでの秒数 */
  const RULE = { needs: [1, 2, 3], need: 2, cut: 0.1, tie: 0.03, late: 0.1, first: [2.2, 4.6], rest: [1.1, 2.9], turn: 0.34, gap: [3.7, 2.75], near: 13 };
  /* draw: 刃が見えてから届くまで  gaze: 目をそらしている長さ  open: 1本の勝負で目をそらす見込み  feints: 誘いの数（少なくて・多くて）
     mercy: 早まって抜いても、斬らずに受けるだけで済ませてくれる回数（1本ごと） */
  const LEVELS = {
    easy: { draw: 0.85, gaze: 1.1, open: 0.6, feints: [0, 1], mercy: 1 },
    normal: { draw: 0.6, gaze: 0.85, open: 0.45, feints: [0, 2], mercy: 0 },
    hard: { draw: 0.48, gaze: 0.62, open: 0.35, feints: [1, 3], mercy: 0 },
  };
  const FEINTS = { hand: 0.55, step: 0.55, dip: 0.55 };      // 誘いの種類と長さ。柄に手を掛ける、踏み込みかける、腰を沈める
  const pick = (rng, l) => l[Math.min(l.length - 1, rng() * l.length | 0)], span = (rng, [a, b]) => a + rng() * (b - a);

  // 1本の勝負で、相手が順に行うこと。最後は必ず、自分から抜く
  function plan(rng, v) {
    const n = v.feints[0] + Math.round(rng() * (v.feints[1] - v.feints[0])), l = Array.from({ length: n }, () => ({ kind: 'feint', how: pick(rng, Object.keys(FEINTS)) }));
    if (rng() < v.open) l.splice(rng() * (l.length + 1) | 0, 0, { kind: 'gaze', side: rng() < 0.5 ? -1 : 1 }); l.push({ kind: 'draw' }); return l;
  }
  function begin(m) {
    m.t = 0; m.pt = 0; m.phase = 'calm'; m.moves = plan(m.rng, m.v); m.wait = span(m.rng, RULE.first); m.mercy = m.v.mercy; m.pressed = null; m.now = null; m.result = null; m.bout++; m.events.push({ type: 'bout', n: m.bout }); return m;
  }
  function create(rng = Math.random, { level = 'normal', need = RULE.need } = {}) { return begin({ rng, level, need, v: LEVELS[level], score: [0, 0], bout: 0, times: [], events: [], winner: null }); }
  const over = m => m.score.some(n => n >= m.need), gap = m => { const k = Math.min(1, m.t / RULE.near); return RULE.gap[0] + (RULE.gap[1] - RULE.gap[0]) * k; };

  function calm(m, wait) { m.phase = 'calm'; m.pt = 0; m.now = null; m.pressed = null; m.wait = wait; }
  function settle(m, won, why, time, by) {
    m.phase = 'done'; m.pt = 0; m.result = { won, why, time, by }; m.score[won ? 0 : 1]++; if (won && why === 'draw') m.times.push(time); if (over(m)) m.winner = won ? 'player' : 'enemy'; m.events.push({ type: 'end', ...m.result });
  }
  // 2人の刃が噛み合った。離れて、もう一度はじめから間をはかる
  function clash(m, why) { m.events.push({ type: 'clash', why }); m.moves = plan(m.rng, m.v); calm(m, 1.2 + span(m.rng, RULE.first)); }

  /* 抜く。since は、前に step を呼んでから押すまでの秒数（画面のコマの間に押した分を、正しく計る。負なら、step より前に押していた）
     返すのは、何に合わせて抜いたか。'draw' と 'gaze' が正しい機、'early' は早まり */
  function press(m, since = 0) {
    if (m.phase === 'done' || m.pressed) return null; const at = Math.max(0, m.pt + Math.min(0.05, Math.max(-0.05, since))), on = m.phase === 'draw' ? 'draw' : m.phase === 'gaze' || (m.phase === 'calm' && m.slip > 0) ? 'gaze' : 'early';
    m.pressed = { on, at, hit: at + RULE.cut, how: m.phase === 'feint' ? 'feint' : 'calm', time: m.phase === 'calm' && on === 'gaze' ? m.v.gaze + at : at };
    m.events.push({ type: 'press', on }); return on;
  }
  function step(m, dt) {
    m.t += dt; m.pt += dt; m.slip = Math.max(0, (m.slip || 0) - dt); const p = m.pressed, v = m.v;
    if (m.phase === 'done') return m;
    if (m.phase === 'draw') {      // 両方とも抜いた。先に届いたほうの勝ち
      const mine = p ? p.hit : Infinity; if (p && Math.abs(mine - v.draw) <= RULE.tie) { if (m.pt >= Math.min(mine, v.draw)) clash(m, 'tie'); }
      else if (mine < v.draw) { if (m.pt >= mine) settle(m, true, 'draw', p.time); } else if (m.pt >= v.draw) settle(m, false, 'slow', p?.time, p ? mine - v.draw : undefined); return m;
    }
    if (p) {
      if (p.on === 'gaze') { if (m.pt >= p.hit) settle(m, true, 'gaze', p.time); return m; }
      if (m.mercy > 0) { if (m.pt >= p.hit) { m.mercy--; clash(m, p.how); } } else if (m.pt >= p.at + RULE.turn) settle(m, false, p.how === 'feint' ? 'feint' : 'early'); return m;
    }
    if (m.phase === 'calm' && m.pt >= m.wait) {
      const q = m.now = m.moves.shift(); m.phase = q.kind; m.pt = 0; m.slip = 0; m.events.push({ type: q.kind, how: q.how, side: q.side });
    } else if (m.phase === 'feint' && m.pt >= FEINTS[m.now.how]) calm(m, span(m.rng, RULE.rest));
    else if (m.phase === 'gaze' && m.pt >= v.gaze) { m.events.push({ type: 'back' }); calm(m, span(m.rng, RULE.rest)); m.slip = RULE.late; }
    return m;
  }
  const next = m => over(m) ? m : begin(m);
  function breathe(m) { if (m.phase !== 'done') { m.moves = plan(m.rng, m.v); calm(m, 1 + span(m.rng, RULE.first)); m.slip = 0; } }      // 一時停止から戻ったとき。戻った瞬間に斬られないよう、間をはかるところからやり直す

  // 負けたわけと、次にどうするか。{attack} は、画面の側でキーの名前に替わる
  function reason(r) {
    if (r.won) return r.why === 'gaze' ? 'You struck while they looked away' : 'You drew faster';
    if (r.why === 'feint') return 'That was a feint. Wait until you see the blade';
    if (r.why === 'early') return 'You drew too early. Wait for the blade, or for their eyes to leave you';
    return r.by === undefined ? 'You didn’t draw. Press {attack} as soon as you see the blade' : `Too slow by ${Math.max(0.01, r.by).toFixed(2)} seconds`;
  }
  const Iai = { RULE, LEVELS, FEINTS, create, step, press, next, breathe, over, gap, reason, plan };
  if (typeof module !== 'undefined' && module.exports) module.exports = Iai; else root.Iai = Iai;
})(typeof window !== 'undefined' ? window : globalThis);
