/* 銃撃戦。両軍が塀をはさんで弓と火縄銃で撃ち合い、どちらかが全滅するまで続く。
   画面に依存しない。ブラウザでは window.Volley、Node では require で使う。1人ずつの動きと弾の飛び方は sim.js のものを使い、ここでは、戦場・頭脳・乗り移り・勝ち負けを決める */
(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.Sim, { clamp, wrap, lerp, alive, dist } = S;
  /* n: 片方の軍の人数（自分も入れて）  gap: 両軍の列の間（m）  wide: 塀1枚の幅  front: 塀は列のこれだけ前にある  tall・thick: 塀の高さと厚み（半分）  rubble: 崩れた後の高さ
     room: 動ける広さ（左右の端、列の後ろ、前の順）  next: 倒れてから次の味方に移るまでの秒数  up・down: 立つ速さと伏せる速さ（1秒あたり） */
  const RULE = { n: 8, gap: 100, wide: 2, space: 2.25, front: 1, tall: 1.15, thick: 0.16, hp: 320, rubble: 0.35, room: [11, 5, 0.25], next: 1.5, up: 5, down: 4 };
  /* 遠くへ届く弾。火縄銃は速くまっすぐ飛び、塀を崩す。弓は山なりに飛んで塀の裏へ落ちるので、隠れた相手にも届くが、着くまでに間がある
     wild: 狙いどおりに撃っても散る大きさ（ラジアン）  chip: 塀に与える傷の割合 */
  const SHOT = {
    gun: { kind: 'ball', speed: 260, g: 0, push: 1.2, pierce: true, wild: 0.0022, chip: 1 },
    bow: { kind: 'arrow', speed: 40, g: 9.8, push: 0.6, wild: 0.0026, chip: 0.35, sway: 0.004 },
  };
  /* 頭脳。強さが変わるのは判断だけで、弾の決まりは全員同じ
     miss: 狙いのずれ（敵の列での m）  rest: 次に立つまでの秒数  hold: 構えてから放つまで  heed: 降ってくる矢に気づいて動く割合  mob: 敵が、いちどに何人まで自分を狙うか */
  const LEVELS = {
    easy:   { miss: 1.5, rest: [2.6, 5], hold: [0.9, 1.8], heed: 0.25, mob: 1 },
    normal: { miss: 1.1, rest: [1.8, 3.8], hold: [0.7, 1.5], heed: 0.45, mob: 2 },
    hard:   { miss: 1, rest: [1.6, 3.5], hold: [0.6, 1.3], heed: 0.6, mob: 2 },
  };
  // 持ち物は回復の食べ物と煙玉だけ。両軍とも同じで、多めに持つのは、自分と敵の組頭の1人ずつ
  const CREW = LEVELS.normal, KINDS = ['samurai', 'ashigaru'], BAG = { lead: { hyoro: 2, ume: 2, hoshii: 1, smoke: 3 }, crew: { hyoro: 1, smoke: 1 } }, WEAK = 0.55;      // WEAK: 体力がこの割合を切ったら、塀の陰で食べる
  const side = team => team ? -1 : 1, postX = i => (i - (RULE.n - 1) / 2) * RULE.space, left = (w, team) => w.all.filter(f => f.team === team && alive(f)).length;

  // 塀。両軍の前に1人1枚ずつ並ぶ。竹束（弾よけの竹の束）と、漆喰の塀。守る強さは同じ
  const field = (gap = RULE.gap) => ({ key: 'siege', gap, solids: [0, 1].flatMap(team => Array.from({ length: RULE.n }, (_, i) => ({ id: `${team ? 'E' : 'P'}${i}`, team, i, kind: i % 3 === 1 ? 'bamboo' : 'plaster', x: side(team) * postX(i), z: side(team) * (gap / 2 - RULE.front), hx: RULE.wide / 2, hz: RULE.thick, h: RULE.tall, hp: RULE.hp, full: RULE.hp, rubble: RULE.rubble }))) });

  // kind: 身分。体力と強さが公平になるよう、両軍の全員が同じ身分になる  arm: 自分がはじめに持つ武器  level: 敵の強さ
  function create(rng, { kind = 'samurai', arm = 'gun', level = 'normal', gap = RULE.gap } = {}) {
    const P = field(gap), w = S.createFight(rng, { kind, weapon: arm, items: { ...BAG.lead } }, { kind, weapon: 'gun', items: { ...BAG.lead } }, RULE.n - 1);
    Object.assign(w, { war: true, solids: P.solids, sight: gap / 2, arena: gap / 2 + 20, far: gap / 2 + 40, fly: 6, shot: SHOT, smokes: [], mind, level: LEVELS[level], nextT: 0, fallen: 0 });
    for (const team of [0, 1]) {
      const l = w.all.filter(f => f.team === team), mid = RULE.n / 2 | 0; l.sort((p, q) => (q === w.a || q === w.b) - (p === w.a || p === w.b)); const spots = [mid, ...Array.from({ length: RULE.n }, (_, i) => i).filter(i => i !== mid)];
      l.forEach((f, k) => { const i = spots[k]; f.lead = false; f.x = side(team) * postX(i); f.z = side(team) * gap / 2; f.yaw = team ? Math.PI : 0; f.low = 1;
        if (f !== w.a && f !== w.b) { const q = S.fighter(f.id, f.x, f.z, f.yaw, { kind, weapon: k % 2 ? 'gun' : 'bow', items: { ...BAG.crew }, team, lead: false }); Object.assign(f, q, { low: 1 }); }
        f.windup = S.WEAPONS[f.weapon].windup; f.dir = 'shoot'; f.mind = { post: i, off: 0, wait: 1 + w.rng() * 2.5, err: [0, 0], hold: 0, mark: null, heedT: 0 }; });
    }
    return w;
  }
  const shots = f => (f.state === 'ready' || f.state === 'strike' || (f.state === 'recover' && f.t < 0.25)) && f.dir === 'shoot';      // 立ち上がっている間
  const wallOf = (w, team, i) => w.solids.find(b => b.team === team && b.i === i), stands = b => b && b.hp > 0;
  const bare = (w, f) => !w.solids.some(b => b.team === f.team && b.hp > 0 && Math.abs(b.x - f.x) < b.hx + 0.1);      // 前に塀がなく、伏せても体が見えているか

  // 塀が崩れたら、近くの、まだ立っている塀へ移る。1枚の陰に入るのは2人まで
  function settle(w, f, b) {
    if (stands(wallOf(w, f.team, b.post))) return; const load = i => w.all.filter(m => m !== f && m.team === f.team && alive(m) && m.mind?.post === i).length; let best = null, min = 1e9;
    for (const q of w.solids) if (q.team === f.team && q.hp > 0) { const n = load(q.i), v = Math.abs(q.x - f.x) + n * 1.5; if (n < 2 && v < min) { min = v; best = q; } }
    if (best) { b.off = load(best.i) ? (f.x > best.x ? 0.5 : -0.5) : 0; for (const m of w.all) if (m !== f && m.mind?.post === best.i && m.team === f.team && alive(m)) m.mind.off = -b.off; b.post = best.i; b.ran = true; }
  }
  // 狙う相手。立っている敵と、塀を失った敵を先に選ぶ。弓は、隠れている敵も狙える。同じ敵に集まりすぎないようにする
  function pick(w, f, b, lv) {
    let best = null, min = 1e9;
    for (const o of S.foesOf(w, f)) {
      if (S.veiled(w, f, o)) continue; const n = w.all.filter(m => m !== f && m.team === f.team && alive(m) && m.mind?.mark === o.id).length; if (o === w.a && n >= lv.mob) continue;
      const open = o.low < 0.5 || bare(w, o), v = (open ? 0 : f.weapon === 'gun' ? 2.4 : 1) + n * 1.1 + Math.abs(o.x - f.x) * 0.06 + w.rng() * 2; if (v < min) { min = v; best = o; }
    }
    return best;
  }
  const lands = (w, s, f) => { const t = (f.z - s.z) / s.vz; return t > 0 && t < 0.9 && Math.abs(s.x + s.vx * t - f.x) < 0.7; };      // この矢が、まもなく自分のあたりに落ちるか
  function mind(w, f, dt) {
    const b = f.mind; if (!b || w.over || !alive(f)) return {}; const lv = f.team ? w.level : CREW, g = side(f.team), inp = { yaw: f.yaw, pitch: f.pitch }, home = wrap(f.team ? Math.PI : 0);
    b.wait -= dt; settle(w, f, b); const post = wallOf(w, f.team, b.post), X = post.x + b.off + (b.dodge || 0), Z = g * w.sight, dx = X - f.x, dz = Z - f.z, n = Math.abs(dx) + Math.abs(dz);
    if ((b.heedT -= dt) <= 0) { b.heedT = 0.2; const s = !shots(f) && w.shots.find(s => s.kind === 'arrow' && s.by !== b.seen && S.foesOf(w, f).some(o => o.id === s.by) && lands(w, s, f)); if (s) { b.seen = s.by; if (w.rng() < lv.heed) b.dodge = b.dodge ? 0 : (w.rng() < 0.5 ? -1 : 1) * 0.65; } else if (!w.shots.length) b.seen = null; }
    if (n > 0.12 && f.state !== 'ready') { const k = clamp(n * 3, 0.2, 1), l = Math.hypot(dx, dz) || 1, s = Math.sin(f.yaw), c = Math.cos(f.yaw); inp.mx = (dx * c - dz * s) / l * k; inp.mz = (-dx * s - dz * c) / l * k; }
    if (f.state === 'use') { inp.yaw = home; inp.pitch = -0.34; return inp; }
    // 塀を失って走るときは、煙玉で隠れる
    if (b.ran) { if (f.state === 'idle') { b.ran = false; if (f.items.smoke > 0 && n > 1.5 && w.rng() < 0.7) { inp.item = 'smoke'; return inp; } } }
    if (f.state === 'idle' && f.hp < f.stats.hp * WEAK && f.foodT <= 0 && !bare(w, f)) { const k = ['hyoro', 'hoshii', 'ume'].find(k => f.items[k] > 0); if (k) { inp.item = k; return inp; } }
    const o = b.mark && w.all.find(q => q.id === b.mark);
    if (f.state === 'ready') {
      if (!o || !alive(o)) { const q = pick(w, f, b, lv); b.mark = q ? q.id : null; if (!q) inp.yaw = wrap(f.yaw - clamp(wrap(f.yaw - home), -3 * dt, 3 * dt)); if (!q) { inp.released = f.t > S.readyTime(f) + 1.5; return inp; } return inp; }
      const d = dist(f, o), D = Math.max(1, d), y = o.y + (f.weapon === 'bow' ? 1.05 : S.MARK - S.DUCK.body * o.low), want = Math.atan2(f.x - o.x, f.z - o.z) + b.err[0] / D, off = wrap(f.yaw - want);
      inp.yaw = wrap(f.yaw - clamp(off, -3 * dt, 3 * dt)); inp.pitch = Math.atan2(y - S.eyeOf(f) - f.y, D) + b.err[1] / D; const T = S.readyTime(f) + b.hold;
      if (f.t >= T && Math.abs(off) < 0.004) { inp.released = !(f.weapon === 'gun' && o.low > 0.6 && !bare(w, o) && f.t < T + b.patience); }      // 銃は、相手が顔を出すまで少し待つ。出てこなければ、塀を撃つ
      return inp;
    }
    b.mark = f.state === 'strike' ? b.mark : null; inp.yaw = wrap(f.yaw - clamp(wrap(f.yaw - home), -3 * dt, 3 * dt));
    if (f.state === 'idle' && b.wait <= 0 && n < 0.3 && S.loaded(f)) {
      const q = pick(w, f, b, lv); if (!q) { b.wait = 0.4; return inp; }
      b.mark = q.id; b.hold = lerp(...lv.hold, w.rng()); b.patience = w.rng() * 2; b.err = [(w.rng() + w.rng() - 1) * lv.miss, (w.rng() + w.rng() - 1) * lv.miss * 0.6]; b.wait = lerp(...lv.rest, w.rng()); inp.pressed = true;
    }
    return inp;
  }

  // 倒れた自分に代わって、生き残った味方のひとりになる。近い者から選ぶ。体・持ち物・居場所を、その味方から受け継ぐ
  const TAKE = ['x', 'y', 'z', 'g', 'yaw', 'pitch', 'hp', 'stats', 'kind', 'pace', 'weapon', 'windup', 'loads', 'items', 'low', 'mind'];
  function takeOver(w) {
    const a = w.a, l = w.all.filter(f => f !== a && !f.team && alive(f)).sort((p, q) => dist(p, a) - dist(q, a)), m = l[0]; if (!m) return null; const ev = { type: 'takeover', from: m.id, x: a.x, z: a.z };
    for (const k of TAKE) a[k] = m[k]; Object.assign(a, { state: 'idle', t: 0, vx: 0, vz: 0, vy: 0, kx: 0, kz: 0, stun: 0, sway: 0, guard: false, burnT: 0, regenT: 0, slowT: 0, wantReady: false, wantRelease: false, swapTo: null, itemQ: null, using: null, flinchT: 9, dir: 'shoot' });
    w.all.splice(w.all.indexOf(m), 1); w.fallen++; w.events.push(ev); return m;
  }
  // 1歩進める。ia は自分の入力
  function step(w, ia, dt) {
    S.step(w, { ...ia, guard: false, jump: false }, null, dt); const [X, back, front] = RULE.room;
    for (const f of w.all) {
      if (!alive(f)) continue; const up = shots(f) || w.over; f.low = clamp(f.low + (up ? -RULE.up : RULE.down) * dt, 0, 1); if (f.state === 'ready' && f.low > 0.05) f.t = Math.min(f.t, S.readyTime(f) - 0.02);      // 立ち上がりきるまでは、放てない
      f.x = clamp(f.x, -X, X); const g = side(f.team); f.z = g * clamp(g * f.z, w.sight - front, w.sight + back);
    }
    if (w.over) return; const l0 = left(w, 0), l1 = left(w, 1);
    if (!l1 || !l0) { w.over = true; w.winner = l1 ? 'enemy' : 'player'; w.events.push({ type: 'end', winner: w.winner }); return; }
    if (!alive(w.a)) { if ((w.nextT += dt) >= RULE.next) { w.nextT = 0; takeOver(w); } }
  }
  /* 視点の補助で追う相手。いまの向きにいちばん近い敵を、立っている者を優先して選ぶ。隠れた相手を追っている間に、すぐ横の敵が立てば、そちらへ替える */
  function aim(w, look, now) {
    const f = w.a, off = o => Math.abs(wrap(look.yaw - Math.atan2(f.x - o.x, f.z - o.z))) * dist(f, o); let best = null, min = 1e9;
    for (const o of S.foesOf(w, f)) { if (S.veiled(w, f, o)) continue; const v = off(o) + (o.low < 0.5 || bare(w, o) ? 0 : 5) - (o.id === now ? 2.5 : 0); if (v < min) { min = v; best = o; } }
    return best?.id || null;
  }
  const Volley = { RULE, SHOT, LEVELS, KINDS, BAG, field, create, step, aim, left, takeOver, bare, side, postX };
  if (typeof module !== 'undefined' && module.exports) module.exports = Volley; else root.Volley = Volley;
})(typeof window !== 'undefined' ? window : globalThis);
