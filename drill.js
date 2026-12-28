/* 練習場。課題の一覧、相手の動き、できたかどうかの判定。画面には触らない（表示は index.html）
   使い方: d = Drill.create(身分, 視点の補助, 相手の身分) → w = Drill.field(d) → 毎回 Drill.adversary(…) の入力で S.step → Drill.see(出来事) と Drill.tick(…) */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports, S = node ? require('./sim.js') : root.Sim;

  // need: 必要な回数（move は歩いた m、look は向きを変えたラジアン）  slow: 相手がゆっくり攻めてくる  ring: 押す瞬間を輪で見せる
  // key は keys.js の操作の名前（画面では、いま割り当てているキーで出る）。文の中の {swap} も同じ
  const LESSONS = [
    { id: 'move', key: ['forward', 'left', 'back', 'right'], name: 'Move', how: 'Move in all four directions.{arrowsToo}', need: 4 },
    { id: 'look', key: ['Mouse'], name: 'Look around', how: 'Look left and right with the mouse or touchpad.', need: 2.2 },
    { id: 'cut', key: ['Left click', 'attack'], name: 'Attack', how: 'Get close to your adversary and land 3 hits.', need: 3, not: 'kuge' },
    { id: 'slap', key: ['Left click', 'attack'], name: 'Fan slap', how: 'Get close and land 5 hits. They hurt little, but no weapon is faster.', need: 5, only: 'kuge' },
    { id: 'waka0', key: ['waka0'], name: 'Attack waka', how: 'Fire, Thunder, Ice, then Blast, with a 1.5-second breath after each. Land 4.', need: 4, only: 'kuge' },
    { id: 'waka1', key: ['waka1'], name: 'Debuff waka', how: 'Lower your adversary’s speed, attack and defense, then disarm them. Land 4.', need: 4, only: 'kuge' },
    { id: 'waka2', key: ['waka2'], name: 'Buff waka', how: 'Raise your speed, attack and defense, then call the mist that ignores defense. Recite 4.', need: 4, only: 'kuge' },
    { id: 'waka3', key: ['waka3'], name: 'Protection waka', how: 'First raise a wall of light that only you and your allies can pass. Then heal, as your HP was cut in half. Recite 2.', need: 2, only: 'kuge' },
    { id: 'repeat', key: ['waka0'], name: 'Repeat a waka', how: 'Recite once, then hold the same key. You recite that poem again instead of the next one. Repeat 2.', need: 2, only: 'kuge' },
    { id: 'jump', key: ['jump'], name: 'Jump', how: 'Jump once.', need: 1 },
    { id: 'swap', key: ['swap'], name: 'Switch weapons', how: 'Each press moves to the next weapon. Press twice.', need: 2, not: 'kuge' },
    { id: 'shoot', key: ['Left click', 'attack'], name: 'Aim and shoot', how: 'Press {swap} until you hold a ranged weapon. Hold to aim, release to shoot. With the bow, stand still or the arrow strays. Land 1.', need: 1, not: 'kuge' },
    { id: 'guard', key: ['guard'], name: 'Guard', how: 'Face your adversary and hold the key. Block 2 hits.', need: 2, slow: true },
    { id: 'parry', key: ['guard'], name: 'Parry', how: 'Press when the shrinking ring meets the inner ring. Do it twice.', need: 2, slow: true, ring: true },
    { id: 'dodge', key: ['dodge'], name: 'Dodge', how: 'Press when the rings meet. You slide the way you are moving. Do it twice.', need: 2, slow: true, ring: true },
    { id: 'eat', key: ['hyoro', 'ume', 'hoshii'], name: 'Eat', how: 'Your HP was lowered. Eat something to recover.', need: 1, not: 'kuge' },
    { id: 'oil', key: ['oil'], name: 'Throw oil', how: 'It lands where you aim. Anyone who steps in it slips.', need: 1, not: 'kuge' },
    { id: 'fire', key: ['flint'], name: 'Light a fire', how: 'Lights the ground in front of you. Use it from outside the oil for a big blaze.', need: 1, not: 'kuge' },
    { id: 'bomb', key: ['powder'], name: 'Throw gunpowder', how: 'It explodes after a moment. Throw it and get away.', need: 1, not: 'kuge' },
    { id: 'rain', key: ['rain'], name: 'Rain Prayer', how: 'Puts out fire, stops matchlocks and halves enemy speed. If you are hit, start again.', need: 1, only: 'noumin' },
    { id: 'torch', key: ['torch'], name: 'Torch Rite', how: 'Use it near your adversary and land 1 hit. A great ring of fire burns and pushes back enemies.', need: 1, only: 'noumin' },
    { id: 'dance', key: ['dance'], name: 'Harvest Dance', how: 'Your HP was lowered. Heal yourself and nearby allies.', need: 1, only: 'noumin' },
    { id: 'oath', key: ['oath'], name: 'Oath Water', how: 'Greatly raises your attack and defense for 8 seconds. Nearby allies get a smaller boost.', need: 1, only: 'noumin' },
    { id: 'stone', key: ['stone'], name: 'Stone Throw', how: 'Look at your adversary and throw a handful of pebbles. More hit up close. They make the enemy flinch. Land 1.', need: 1, only: 'ashigaru' },
    { id: 'brace', key: ['brace'], name: 'Spear Combo', how: 'Four allies gather around you and sweep at nearby enemies. Stay close to your adversary until they land 4 hits.', need: 4, only: 'ashigaru' },
    { id: 'chain', key: ['brace'], name: 'Spear Combo, alone', how: 'With no allies near, you attack four times in a row by yourself. Get close and land all 4 hits.', need: 4, only: 'ashigaru', alone: true },
    { id: 'dash', key: ['dash'], name: 'Sprint', how: 'Run 12 m while you are fast.', need: 12, only: 'ashigaru' },
    { id: 'cheer', key: ['cheer'], name: 'War Cry', how: 'You and your allies hit harder, and your allies attack all at once.', need: 1, only: 'ashigaru' },
    { id: 'iai', key: ['iai'], name: 'Iai Draw', how: 'Cut everyone in front of you in one flash. It reaches twice as far as a normal cut. Land 1.', need: 1, only: 'samurai' },
    { id: 'thrust', key: ['thrust'], name: 'Thrust', how: 'Lunge straight ahead and stab. Face your adversary and use it from a few steps away. Land 1.', need: 1, only: 'samurai' },
    { id: 'roar', key: ['roar'], name: 'Roar', how: 'Get within 5 m of an enemy and roar to knock them back.', need: 1, only: 'samurai' },
    { id: 'firm', key: ['firm'], name: 'Stand Firm', how: 'Use it, then let your adversary hit you. You won’t flinch or slip, but it still hurts.', need: 1, slow: true, only: 'samurai' },
    { id: 'tab', key: ['target'], name: 'Switch lock-on', how: 'Press 3 times: the general, off, then back to the nearest enemy.', need: 3, aid: true },
    { id: 'loot', key: ['Walk'], name: 'Pick up a bundle', how: 'Defeat the marked ashigaru, then walk over the bundle they drop.', need: 1, not: 'kuge' },
  ];
  const KIT = { hyoro: 2, ume: 2, hoshii: 2, oil: 1, flint: 1, powder: 1 };      // 使っても、すぐここまで戻る
  const ARM = { kuge: 'fan', samurai: 'katana', ashigaru: 'spear', noumin: 'hoe' };      // 相手が持つ武器。身分ごとに1つ
  // ゆっくり攻めるとき。aim は、輪が重なってから刃が届くまでの時間（弾き返しの猶予 0.2 秒の真ん中）  far: どんなに長い武器でも、これより近づいてから攻める
  const SLOW = { windup: 0.95, rest: 1.1, first: 1.2, far: 2.2, aim: 0.1, cuts: { katana: ['diag', 'left', 'right'], spear: ['thrust', 'thrust', 'sweep'], hoe: ['down', 'down', 'right'], fan: ['right', 'left'] } };
  const gapOf = f => Math.min(S.WEAPONS[f.weapon].reach - 0.15, SLOW.far);      // 攻めるときの、相手との間
  const REST = { hold: 0.9, heal: 4, crew: 3, rite: 3 };      // 次の課題へ移るまで／相手の体力が戻るまで／足軽が戻るまで／同じ儀式や戦法を次に行えるまで

  const lessonsFor = (kind, aid = true) => LESSONS.filter(l => (!l.only || l.only === kind) && l.not !== kind && (!l.aid || aid));
  // 構えを解いてから、刃が正面の相手に届くまでの時間。武器・振る向き・間で変わるので、本物の当たり判定で測る
  function lands(f, o) {
    const T = S.strikeTime(f), n = 60, a = { x: 0, y: 0, z: 0, g: 0, yaw: 0, weapon: f.weapon, dir: f.dir }, b = { x: 0, y: 0, z: -Math.min(S.dist(f, o), S.WEAPONS[f.weapon].reach), g: 0 };
    for (let i = 1; i <= n; i++) if (S.sweepHits(a, b, (i - 1) / n, i / n)) return T * i / n; return T;
  }

  // style: auto は課題に合わせる、still は立っている、slow はゆっくり攻める、real は本気
  function create(kind, aid = true, foe = 'samurai') { return { kind, foe, list: lessonsFor(kind, aid), got: {}, done: {}, now: null, hold: 0, all: false, style: 'auto', wait: SLOW.first, turn: 0, press: -9, miss: -9, calm: 0, empty: 0 }; }
  const crewOf = rng => S.createFight(rng, {}, {}, 3).all.filter(f => f.team && !f.lead).map((f, i) => Object.assign(f, { mind: null }, [{ x: -4.6, z: -5.4 }, { x: 4.6, z: -5.4 }, { x: 3.1, z: -7 }][i]));      // mind がなければ、立っているだけ
  // 足軽の練習では、味方の足軽が4人、後ろに控える。鬨の声の間だけ戦い、槍の連携ではまわりに付く。alone の課題の間は、いなくなる
  const PALS_X = [-1.8, 1.8, -3.2, 3.2];
  const palsFor = (d, rng) => d.kind !== 'ashigaru' ? [] : S.createFight(rng, {}, {}, PALS_X.length).all.filter(f => !f.team && !f.lead).map((f, i) => { f.mind.idle = true; return Object.assign(f, { floor: 1, items: {}, x: PALS_X[i], z: 4.6 }); });
  function field(d, rng, weapon) {
    const w = S.createFight(rng, { kind: d.kind, weapon, items: d.kind === 'kuge' ? {} : { ...KIT } }, { kind: d.foe, weapon: ARM[d.foe] }, 3);
    w.all = [w.a, w.b, ...palsFor(d, w.rng), ...crewOf(w.rng)]; Object.assign(w.a, { z: 3, floor: 1 }); Object.assign(w.b, { z: -1.6, floor: 1, out: true }); d.hp = w.b.hp; return w;
  }

  const left = d => d.list.filter(l => !d.done[l.id]);
  const current = d => d.now;
  const styleOf = d => d.style !== 'auto' ? d.style : d.now?.slow ? 'slow' : d.all ? 'slow' : 'still';

  /* 相手の動き。brain は、本気のときに使う頭脳 */
  function adversary(d, w, dt, brain) {
    const f = w.b, o = w.a, how = styleOf(d); if (how === 'real' && brain) return S.think(brain, f, o, w.rng, dt, w);
    const D = S.dist(f, o), rel = S.bearing(f, o), turn = f.state === 'strike' ? 1 : 5, inp = { mx: 0, mz: 0, yaw: S.wrap(f.yaw - S.clamp(rel, -turn * dt, turn * dt)) };
    if (how === 'still') {      // 押されてずれたら、離れたすきに元の場所へ戻る
      const x = -f.x, z = -1.6 - f.z, n = Math.hypot(x, z); d.wait = SLOW.first; if (D < 3 || n < 0.5) return inp;
      const s = Math.sin(f.yaw), c = Math.cos(f.yaw), v = Math.min(0.5, n); inp.mx = (x * c - z * s) / n * v; inp.mz = (-x * s - z * c) / n * v; return inp;
    }
    f.windup = SLOW.windup; const gap = gapOf(f), cuts = SLOW.cuts[f.weapon];
    if (f.state === 'ready') { inp.mz = D > gap - 0.1 ? 0.8 : 0; inp.released = f.t >= SLOW.windup; return inp; }
    if (f.state !== 'idle') return inp;
    if (w.bars[f.team].length && !S.open(w, f, o)) { const p = S.route(w, f, o); if (p && p !== o) { inp.yaw = S.wrap(f.yaw - S.clamp(S.bearing(f, p), -turn * dt, turn * dt)); inp.mz = 0.9; return inp; } }      // 光の壁は、脇を回ってくる
    inp.mz = S.clamp((D - gap + 0.1) * 1.6, -0.3, 0.9);
    if (D < gap + 0.3 && Math.abs(rel) < 0.3) { d.wait -= dt; if (d.wait <= 0) { inp.pressed = true; inp.dir = cuts[Math.floor(w.rng() * cuts.length)]; d.wait = SLOW.rest; } }
    return inp;
  }
  // 輪が重なるまでの秒数。出さないときは null
  function ringT(d, w) {
    const f = w.b; if (!(f.state === 'ready' || f.state === 'strike') || f.dir === 'shoot') return null;
    const t = (f.state === 'ready' ? Math.max(0, SLOW.windup - f.t) : -f.t) + lands(f, w.a) - SLOW.aim; return t < -SLOW.aim ? null : t;
  }
  // 輪の大きさ。0 で重なり、1 でいちばん大きい
  function ring(d, w) {
    if (styleOf(d) !== 'slow' || (d.now && !d.now.ring)) return null; const t = ringT(d, w); return t === null ? null : t / (SLOW.windup + lands(w.b, w.a) - SLOW.aim);
  }

  // 包みを拾う課題で、先に倒す足軽。包みが落ちたら、もう印は出さない
  const hunt = d => d.now?.id === 'loot' && !d.done.loot;
  function mark(d, w) { if (!hunt(d) || w.loot.length) return null; const l = w.all.filter(f => f.team && !f.lead && S.alive(f)); return l.length ? l.reduce((p, q) => S.dist(w.a, q) < S.dist(w.a, p) ? q : p) : null; }

  function gain(d, id, n = 1) {
    const l = d.list.find(l => l.id === id); if (!l || d.done[id]) return; d.got[id] = Math.min(l.need, (d.got[id] || 0) + n);
    if (d.got[id] >= l.need) { d.done[id] = 'ok'; (d.news ??= []).push({ type: 'done', lesson: l }); if (d.now === l) d.hold = REST.hold; }
  }
  // 戦いの出来事から、できたかどうかを見る
  function see(d, w, e) {
    const mine = e.by === 'player', me = e.to === 'player', tip = text => (d.news ??= []).push({ type: 'tip', text }), timing = d.now?.ring && d.hold <= 0;
    if (mine && (e.type === 'hit' || e.type === 'fall')) { if (e.shot === 'torch' || e.shot === 'stone') gain(d, e.shot); else if (e.shot === 'card') { if (e.waka !== d.last) gain(d, 'waka0'); d.last = e.waka; } else if (e.shot === 'arrow' || e.shot === 'ball') gain(d, 'shoot'); else if (!e.shot) { gain(d, 'cut'); gain(d, 'slap'); if (e.feat) gain(d, e.feat, e.to === 'enemy' || e.feat !== 'chain' ? 1 : 0); } }
    if (mine && e.type === 'hex') gain(d, 'waka1'); if (mine && e.type === 'cast' && e.key > 1) gain(d, 'waka' + e.key);      // 氷は3つに分かれて当たるので、同じ歌は1回と数える
    if (mine && e.type === 'rited' && !['torch', 'stone', 'brace', 'dash', 'iai', 'thrust', 'firm'].includes(e.rite) && (e.hits || [0]).length) gain(d, e.rite); if (e.jab && e.type === 'hit' && !w.all.find(f => f.id === e.by)?.team) gain(d, 'brace');      // 味方の攻撃が当たったら、できたと数える
    if (mine) { const id = { swap: 'swap', eat: 'eat', spark: 'fire', loot: 'loot' }[e.type]; if (id) gain(d, id); if (e.type === 'dodge') d.slid = w.time; if (e.type === 'cast' && e.again) gain(d, 'repeat'); }
    if (e.type === 'spill') gain(d, 'oil'); if (e.type === 'boom') gain(d, 'bomb');
    if (!me || e.shot) return;
    if (e.type === 'block' || e.type === 'break') { gain(d, 'guard'); if (timing && d.now.id === 'parry') tip(w.a.canParry ? 'Too early' : 'Let go, wait a moment, then press'); }
    if (e.type === 'parry') { gain(d, 'guard'); gain(d, 'parry'); }
    if (e.type === 'hit') { d.struck = true; if (w.a.fx.firm > 0) gain(d, 'firm'); if (timing) d.miss = w.time; }
  }
  // 毎回の後始末。画面に伝えることを返す
  function tick(d, w, inp, dt) {
    const a = w.a, b = w.b, news = d.news = d.news || [], push = (inp.guard && !d.held && d.now?.id === 'parry') || (inp.dodge && d.now?.id === 'dodge'); d.held = !!inp.guard;
    if (a.state !== 'dodge') gain(d, 'move', (inp.mx || inp.mz) ? Math.hypot(a.vx, a.vz) * dt : 0); if (a.fx.dash > 0 && d.now?.id === 'dash') gain(d, 'dash', Math.hypot(a.vx, a.vz) * dt); if (d.turn) { gain(d, 'look', d.turn); d.turn = 0; } if (a.y > 0.2 && inp.jump) gain(d, 'jump');
    // 押す瞬間がずれたときは、早いか遅いかを教える
    if (d.miss > 0) { if (push) { news.push({ type: 'tip', text: 'Too late' }); d.miss = -9; } else if (w.time - d.miss > 0.35) { if (d.miss - d.press < 1) news.push({ type: 'tip', text: 'Too early' }); d.miss = -9; } }
    if (push) d.press = w.time;
    // 振り終わりまで当たらず、その前に回避していれば、かわせた
    if (b.state === 'strike' && d.was !== 'strike') d.struck = false; if (d.was === 'strike' && b.state === 'recover' && !d.struck && w.time - (d.slid ?? -9) < 0.7) gain(d, 'dodge'); d.was = b.state;

    // 倒れない代わりに、体力が尽きたら一本。すぐ元気に戻る
    for (const f of [a, b]) if (f.hp <= 1) { f.hp = f.stats.hp; S.cure(f); f.guard = false; f.state = 'stagger'; f.t = 0; f.stun = f === a ? 0.6 : 1.3; news.push({ type: 'point', by: f === a ? 'enemy' : 'player' }); }
    if (b.hp < d.hp) d.calm = 0; else if (b.hp < b.stats.hp && (d.calm += dt) > REST.heal) b.hp = b.stats.hp; d.hp = b.hp;
    for (const k in a.rites) a.rites[k] = Math.min(a.rites[k], REST.rite);
    if (d.kind !== 'kuge') for (const k in KIT) { a.items[k] = Math.max(a.items[k] || 0, KIT[k]); if (d.now?.id === 'loot' && !d.got.loot) a.items[k] = KIT[k]; }
    const pals = w.all.filter(f => !f.team && !f.lead); for (const f of pals) if (f.hp < 40) f.hp = f.stats.hp;
    if (w.all.some(f => f.team && !f.lead && S.alive(f))) d.empty = 0; else if ((d.empty += dt) > REST.crew) { d.empty = 0; w.all = [a, b, ...pals, ...crewOf(w.rng)]; news.push({ type: 'again' }); }

    // 次の課題へ
    if (d.hold > 0) d.hold -= dt;
    if (d.hold <= 0 && !d.all && (!d.now || d.done[d.now.id])) {
      d.now = left(d)[0] || null; d.wait = SLOW.first; d.miss = -9;
      if (d.now?.alone) { d.away = pals; w.all = w.all.filter(f => !pals.includes(f)); news.push({ type: 'crew' }); }      // 1人でやる課題の間、味方は下がる
      else if (d.away) { d.away.forEach((f, i) => Object.assign(f, { x: a.x + PALS_X[i], z: a.z + 1.6 })); w.all.push(...d.away); d.away = null; news.push({ type: 'crew' }); }
      if (!d.now) { d.all = true; news.push({ type: 'all' }); } else { if (d.now.id === 'eat' && a.hp > a.stats.hp * 0.5) { a.hp = Math.round(a.stats.hp * 0.5); a.foodT = 0; } if (d.now.id === 'dance') a.hp = Math.min(a.hp, Math.round(a.stats.hp * 0.5)); if (d.now.id === 'waka3') { a.hp = Math.round(a.stats.hp * 0.5); a.turn[3] = 0; } news.push({ type: 'next', lesson: d.now }); }
    }
    d.news = null; return news;
  }
  function skip(d) { if (d.now && !d.done[d.now.id]) { d.done[d.now.id] = 'skip'; d.hold = 0; } }      // 飛ばした課題には、印を付けない

  const Drill = { LESSONS, KIT, SLOW, ARM, lessonsFor, create, field, adversary, ring, ringT, hunt, mark, see, tick, skip, gain, current, styleOf };
  if (node) module.exports = Drill; else root.Drill = Drill;
})(typeof window !== 'undefined' ? window : globalThis);
