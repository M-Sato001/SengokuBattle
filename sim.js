/* 戦闘ルール（画面に依存しない）。ブラウザでは window.Sim、Node では require で使う。
   向きの約束: yaw=0 で -z を向く。刀の yaw は「+が右」、pitch は「+が上」（度）。 */
(function (root) {
  'use strict';

  const CFG = {
    speed: 4.72,        // 侍の移動速度 m/s = 4.5 * sqrt(110/100)
    reach: 1.8,         // 刀の間合い m
    radius: 0.35,       // 体の半径
    power: 25,          // 刀の威力
    windup: 0.1,        // 構えてから斬れるまでの最短
    strike: 0.2,        // 振っている時間
    recover: 0.2,       // 振り終わりの隙
    guardArc: 60,       // 受けられる角度（左右それぞれ）
    parryWindow: 0.2,   // 弾き返しの猶予
    parryRest: 0.4,     // 受けを離してから次に弾けるまで
    breakCount: 3, breakSpan: 3, breakTime: 1.0,
    parryStun: 0.8,
    riposteWindup: 0.04, // 弾き返した直後の斬撃の出の速さ
    flinch: 0.22, flinchRest: 1.5,
    arena: 24,          // 動ける広さ。真ん中からの半径 m（一騎打ちも合戦も同じ）
    dodgeTime: 0.28,    // 回避で滑る時間
    dodgeSpeed: 12,     // 回避の初速 m/s（約2m動く）
    dodgeSafe: 0.2,     // 回避中、攻撃が当たらない時間
    dodgeRest: 0.6,     // 次に回避できるまで
    swap: 0.35,         // 武器の持ち替えにかかる時間
    comboRest: 1.2,     // この時間あくと連続技が最初に戻る
    crit: 0.1,
  };
  // 身分ごとの能力。合計はどれも720（農民だけ端数をそろえてある）
  const CLASSES = {
    kuge:     { hp: 90,  atk: 45,  mat: 200, dfe: 100, mdf: 200, spd: 85 },
    samurai:  { hp: 160, atk: 200, mat: 60,  dfe: 140, mdf: 50,  spd: 110 },
    ashigaru: { hp: 140, atk: 165, mat: 30,  dfe: 130, mdf: 25,  spd: 230 },
    noumin:   { hp: 124, atk: 124, mat: 124, dfe: 124, mdf: 124, spd: 100 },
  };
  const SAMURAI = CLASSES.samurai, HEAVY = 0.95;      // 武器を3つ持つと、足がこの割合に落ちる
  const LEVELS = {      // cry: 足軽の大将が鬨の声を使い始める時刻（秒）。alone: 味方のいない足軽が戦法を使う頻度の割合。show: 敵の侍が武芸を使う頻度の割合（味方のいないときは、その4割）
    // lull: 敵の大将が、技か道具を使い終わってから、次を使うまで待つ秒数。uses: 敵の大将が1戦に使う道具の回数の上限。どちらも判断だけの手加減で、決まりはプレイヤーと同じ
    easy:   { windup: 0.7, guard: 0.15, parry: 0,    rest: [0.9, 1.8], aim: 0.08, wary: 0.25, bag: [4, 7], still: 0.38, lead: 0.3, read: 0.28, cry: 11, alone: 0.25, show: 0.35, lull: 8, uses: 2 },
    normal: { windup: 0.5, guard: 0.35, parry: 0.03, rest: [0.6, 1.3], aim: 0.045, wary: 0.5, bag: [2.2, 3.8], still: 0.28, lead: 0.55, read: 0.52, cry: 8, alone: 0.25, show: 0.5, lull: 6, uses: 3 },
    hard:   { windup: 0.4, guard: 0.6,  parry: 0.12, rest: [0.3, 0.9], aim: 0.02, wary: 0.8, bag: [1.4, 2.6], still: 0.18, lead: 0.95, read: 0.64, cry: 6, alone: 0.5, show: 0.45, lull: 4, uses: 4 },
  };

  // a=振り始め, b=振り終わり : [yaw, pitch, 手のx, y, z]（胸が原点）
  const SWING = {
    left:  { mult: 1.0, a: [100, 14, 0.30, -0.06, -0.30],  b: [-100, -4, -0.24, -0.16, -0.34] },
    right: { mult: 1.0, a: [-100, 14, -0.22, -0.06, -0.32], b: [100, -4, 0.30, -0.16, -0.32] },
    down:  { mult: 1.3, a: [6, 128, 0.06, 0.24, -0.28],    b: [0, -42, 0.04, -0.24, -0.42], slow: 0.06 },
    up:    { mult: 0.8, a: [12, -62, 0.12, -0.26, -0.34],  b: [-4, 88, 0.04, 0.12, -0.42] },
    diag:  { mult: 1.0, a: [62, 74, 0.24, 0.10, -0.30],    b: [-72, -34, -0.16, -0.24, -0.36] },
    // 槍。手の位置は後ろ側の手（柄の元）
    shoot:  { mult: 1.0, a: [0, 0, 0.1, -0.2, -0.3],        b: [0, 0, 0.1, -0.2, -0.4] },      // 射る・撃つ・札を放つ（姿勢は画面側で作る）
    thrust: { mult: 1.0, a: [-4, 3, 0.22, -0.26, 0.16],     b: [-3, 3, 0.08, -0.18, -0.46] },
    sweep:  { mult: 0.7, a: [54, 5, 0.02, -0.20, -0.12],    b: [-54, 1, 0.26, -0.24, -0.20], slow: 0.08, push: 2 },      // 威力は低いが、大きく押し返す
    back:   { mult: 0.7, a: [-54, 1, 0.26, -0.24, -0.20],   b: [54, 5, 0.02, -0.20, -0.12] },      // 逆向きの薙ぎ払い（槍の四連続技だけ）
    butt:   { mult: 0.7, a: [160, 14, 0.32, -0.22, 0.05],   b: [170, 14, 0.20, -0.15, -0.52] },    // 穂先を後ろへ回し、柄の尻で突く（同じく）
  };

  const hyp = (x, y) => Math.sqrt(x * x + y * y);      // Math.hypot は遅い。1歩に何千回も使うので、これで計算する
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);

  function swingDir(dx, dy, threshold) {
    if (hyp(dx, dy) < threshold) return null;
    if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right';
    return dy < 0 ? 'up' : 'down';
  }
  // クリックだけで斬るときの連続技: 袈裟 → 横なぎ → 振り下ろし
  // 槍は、突き → 突き → 払い
  const WEAPONS = {      // 刀の数値は CFG のもの（調整画面で変えられる）
    katana: { get reach() { return CFG.reach; }, get power() { return CFG.power; }, get windup() { return CFG.windup; }, get strike() { return CFG.strike; }, get recover() { return CFG.recover; }, near: 0, combo: ['diag', 'right', 'down'] },
    spear:  { reach: 2.9, power: 28, windup: 0.2, strike: 0.17, recover: 0.46, near: 1.3, nearK: 0.4, full: 2.1, haft: { windup: 0.1, recover: 0.25 }, combo: ['thrust', 'thrust', 'sweep'] },      // full より近いと威力が落ち始め、near より内側は柄しか当たらない。haft: 柄の打撃は軽いが、突きより速い
  };
  // 武器を選ぶ画面に出す数値。speed: 続けて攻撃したときの、1秒あたりの回数（火縄銃は弾込めも含む）  reach: 届く距離（m）。飛び道具は null
  const specOf = n => { const g = WEAPONS[n]; return { power: g.power, speed: 1 / (g.windup + g.strike + Math.max(g.recover, g.load || 0)), reach: g.shot ? null : g.reach }; };
  Object.assign(WEAPONS, {
    // 鍬: 遅いが重い。受けられても2回分として数えるので、2回で受けを崩せる
    // chip: 受けた相手にも、この割合の傷が入る（受けたまま倒れることはない）  shove: 当たっても受けられても、この速さで後ろへ押し飛ばす（約1.8m）
    hoe:    { reach: 2.0, power: 38, windup: 0.2, strike: 0.2, recover: 0.3, heavy: 2, chip: 0.2, shove: 12.5, combo: ['down', 'down', 'right'] },
    // 鎌: 短くて速い。急所に入りやすい
    sickle: { reach: 1.65, power: 18, windup: 0.05, strike: 0.11, recover: 0.07, crit: 0.25, combo: ['diag', 'right', 'left', 'down'] },
    // 飛び道具。range は敵の頭脳が使う距離、move は構えている間の足の速さ。sway は、足の速さ 1 m/s あたりの矢のぶれ（ラジアン）
    bow:    { reach: 1, range: 13, power: 22, windup: 0.8, strike: 0.1, recover: 0.4, move: 0.5, combo: ['shoot'], shot: { kind: 'arrow', speed: 34, g: 5, push: 1, sway: 0.05 } },
    // 火縄銃: 受けを貫く。撃つたびに弾込めが要り、手に持っている間だけ進む
    gun:    { reach: 1, range: 13, power: 60, windup: 0.35, strike: 0.1, recover: 0.5, move: 0.45, load: 4, loadMove: 0.65, combo: ['shoot'], shot: { kind: 'ball', speed: 110, g: 0, push: 2.2, pierce: true } },
    // 扇子: 叩くダメージは必ず1で、速さは一番。和歌は、これを持ったまま番号で詠む
    fan:    { reach: 1.4, range: 10, fixed: 1, power: 1, windup: 0.03, strike: 0.09, recover: 0.06, cast: true, move: 0.7, flinch: 0.16, flinchRest: 0.9, combo: ['right', 'left'] },
  });
  /* 和歌。公家が詠む。番号は 0 攻撃・1 デバフ・2 バフ・3 回復で、詠むたびに同じ番号の次の歌へ替わる
     speed があれば札が飛び、なければ自分に効く。威力は MAT と MDF で決まる。cast: 詠み終わるまでの秒数。詠み終わると、どの番号も BREATH 秒は詠めない（息継ぎ）
     sky: 札を飛ばさず、離れた所に空から落とす。詠み終わった瞬間に、狙った先へ必ず落ちる
     pierce: 受けても弾いても防げない。避けるか、光の壁でなら防げる（火球と雷。ユーザー指定）
     fat: 弾の大きさ。当たる範囲（ふつうは 0.12 m）を、この分だけ広げる
     pop: 人に当たると小さく爆発し、r m 以内の敵を押しのける（ダメージは増えない）
     luck: この割合で、もう1発出る  gap: 次の1発までの間（秒）。毎回くじで決まり、放つたびに、そのとき向いている方へ飛ぶ。途中でよろめくと、残りは出ない
     fx: 当たった相手か自分に付く効き目（time 秒）。uta は歌の全文で、画面には上の句を出す。画面の文字は英語だが、和歌と札だけは日本語（ユーザー指定） */
  const BREATH = 1.5;      // 息継ぎ。どの和歌も、詠み終わってから次を詠み始められるまでの秒数
  const FX = { haste: 1.35, might: 1.4, ward: 1.6, vow: { might: 1.7, ward: 2 }, weak: 0.6, frail: 0.6, bare: 50, slow: 0.5, dash: 1.5, charge: 1.4, zeal: 1.25, brisk: 0.7, surge: 1.25, firm: 0.75, sway: 0.12 };      // 倍率。vow: 誓いを立てた農民の大将の、攻撃力と守り（might・ward は公家の歌）。dash: 早駆けの足の速さ。charge: 早駆け中に、手の武器で当てた攻撃の威力。zeal・brisk・surge: 鬨の声での、攻撃力・次の攻撃までの時間・足軽の足の速さ。firm・sway: 不動での、足の速さと、押される量。mud: 雨のぬかるみ。bare: 霧の間は、相手の守りをこの値までしか数えない
  const WAKA = [
    { key: 0, name: 'Fire', note: 'Can’t be guarded, explodes', cast: 0.3, power: 13, speed: 32, fat: 0.12, pierce: true, burn: 2, pop: { r: 1.6, push: 3 }, uta: ['ちはやぶる', '神代も聞かず', '竜田川', 'からくれなゐに', '水くくるとは'], by: 'Ariwara no Narihira' },
    { key: 0, name: 'Thunder', note: 'Can’t be guarded, spreads', cast: 0.3, power: 16, speed: 45, sky: true, pierce: true, arc: 2.8, flinch: 0.5, flinchRest: 0.8, uta: ['鳴る神の', '少しとよみて', 'さし曇り', '雨も降らぬか', '君を留めむ'], by: 'Man’yoshu, Book 11' },
    { key: 0, name: 'Ice', note: 'Splits in 3 and slows', cast: 0.3, power: 7.5, speed: 36, fat: 0.12, n: 3, spread: 0.07, slow: 2, uta: ['田子の浦に', 'うち出でてみれば', '白妙の', '富士の高嶺に', '雪は降りつつ'], by: 'Yamabe no Akahito' },
    { key: 0, name: 'Blast', note: '2 or 3 shots, knocks back', cast: 0.3, power: 8, speed: 28, push: 4, fat: 0.3, n: 2, luck: 0.35, gap: [0.12, 0.42], uta: ['吹くからに', '秋の草木の', 'しをるれば', 'むべ山風を', '嵐といふらむ'], by: 'Fun’ya no Yasuhide' },
    { key: 1, name: 'Slow', note: 'Slows the enemy', cast: 0.3, speed: 32, home: 6, fx: 'slow', time: 9, uta: ['瀬を早み', '岩にせかるる', '滝川の', 'われても末に', '逢はむとぞ思ふ'], by: 'Emperor Sutoku' },
    { key: 1, name: 'Attack Down', note: 'Lowers enemy attack', cast: 0.3, speed: 32, home: 6, fx: 'weak', time: 12, uta: ['花の色は', '移りにけりな', 'いたづらに', 'わが身世にふる', 'ながめせしまに'], by: 'Ono no Komachi' },
    { key: 1, name: 'Defense Down', note: 'Lowers enemy defense', cast: 0.3, speed: 32, home: 6, fx: 'frail', time: 12, uta: ['風をいたみ', '岩うつ波の', 'おのれのみ', 'くだけて物を', '思ふころかな'], by: 'Minamoto no Shigeyuki' },
    { key: 1, name: 'Disarm', note: 'Stops weapon use', cast: 0.3, speed: 32, home: 6, fx: 'seal', time: 4, uta: ['滝の音は', '絶えて久しく', 'なりぬれど', '名こそ流れて', 'なほ聞こえけれ'], by: 'Fujiwara no Kinto' },
    { key: 2, name: 'Speed Up', note: 'Makes you faster', cast: 0.35, fx: 'haste', time: 15, uta: ['わたの原', '八十島かけて', '漕ぎ出でぬと', '人には告げよ', '海人の釣舟'], by: 'Ono no Takamura' },
    { key: 2, name: 'Attack Up', note: 'Raises your attack', cast: 0.35, fx: 'might', time: 15, uta: ['みかきもり', '衛士のたく火の', '夜は燃え', '昼は消えつつ', '物をこそ思へ'], by: 'Onakatomi no Yoshinobu' },
    { key: 2, name: 'Defense Up', note: 'Raises your defense', cast: 0.35, fx: 'ward', time: 15, uta: ['夜をこめて', '鳥のそら音は', 'はかるとも', 'よに逢坂の', '関はゆるさじ'], by: 'Sei Shonagon' },
    { key: 2, name: 'Mist', note: 'Ignores enemy defense', cast: 0.35, fx: 'mist', time: 12, uta: ['朝ぼらけ', '宇治の川霧', 'たえだえに', 'あらはれわたる', '瀬々の網代木'], by: 'Fujiwara no Sadayori' },
    { key: 3, name: 'Barrier', note: 'Raises a wall of light', cast: 0.5, wall: true, uta: ['八雲立つ', '出雲八重垣', '妻籠みに', '八重垣作る', 'その八重垣を'], by: 'Susanoo (Kojiki)' },
    { key: 3, name: 'Heal', note: 'Restores 40 HP', cast: 0.6, heal: 40, uta: ['君がため', '春の野に出でて', '若菜摘む', 'わが衣手に', '雪は降りつつ'], by: 'Emperor Koko' },
  ];
  const SPELLS = [0, 1, 2, 3].map(k => WAKA.filter(s => s.key === k));      // 番号ごとの、替わっていく順番
  const spellOf = (f, k) => SPELLS[k][f.turn[k]];      // その番号で、次に詠む歌
  const arm = f => WEAPONS[f.weapon];
  const loaded = f => !arm(f).load || (f.loads[f.weapon] ?? 1) >= 1;
  const shoots = f => !!arm(f).shot;      // いま押したら飛び道具が出るか
  const sealed = f => f.fx.seal > 0, ailing = f => f.burnT > 0 || f.slowT > 0 || f.fx.weak > 0 || f.fx.frail > 0 || sealed(f);
  // 強めと弱めを入れた、攻撃力と防御力。mist: 相手の守りを無視しているか
  const atkOf = (f, mag) => (mag ? f.stats.mat : f.stats.atk) * (f.fx.might > 0 ? (f.vow ? FX.vow : FX).might : 1) * (f.fx.zeal > 0 ? FX.zeal : 1) * (f.fx.weak > 0 ? FX.weak : 1);
  const defOf = (f, mag, mist) => { const v = (mag ? f.stats.mdf : f.stats.dfe) * (f.fx.ward > 0 ? (f.vow ? FX.vow : FX).ward : 1) * (f.fx.frail > 0 ? FX.frail : 1); return mist ? Math.min(v, FX.bare) : v; };
  const comboDir = (n, idle, weapon = 'katana') => { const c = WEAPONS[weapon].combo; return c[idle > CFG.comboRest ? 0 : n % c.length]; };

  function swingPose(dir, p) {
    const s = SWING[dir], e = ease(clamp(p, 0, 1));
    return s.a.map((v, i) => lerp(v, s.b[i], e));
  }
  function damage(power, atk, dfe, impact, mult, rng, chance = CFG.crit) {
    const crit = rng() < chance;
    const d = power * (atk / dfe) * clamp(impact, 0.7, 1.3) * mult * lerp(0.8, 1.2, rng()) * (crit ? 1.5 : 1);
    return { amount: Math.max(1, Math.round(d)), crit };
  }

  /* 道具。use は使い終わるまでの秒数、rest は次に使えるまでの秒数（食べ物は3種で共通） */
  const ITEMS = {
    hyoro:  { name: 'Ration Ball', food: true, use: 0.9,  rest: 5, heal: 60 },
    ume:    { name: 'Pickled Plum', food: true, use: 0.3,  rest: 2.5, heal: 24, cure: true },
    hoshii: { name: 'Dried Rice', food: true, use: 0.55, rest: 5, heal: 80, span: 8 },
    oil:    { name: 'Oil',     throws: true, use: 0.25, r: 1.8, life: 25, fire: 2.1, burns: 7 },
    flint:  { name: 'Flint', use: 0.2, rest: 4, keep: true, reach: 2.6, r: 0.8, life: 3.5 },      // 使ってもなくならない
    smoke:  { name: 'Smoke Ball', throws: true, use: 0.25, r: 3.2, life: 9 },      // 煙玉。銃撃戦だけで使う（volley.js）。煙の向こうは狙えない
    powder: { name: 'Gunpowder', throws: true, use: 0.25, fuse: 1.6, near: 0.3, r: 2.8, power: 90, self: 0.4 },      // near: 体に当たってから爆発するまで。self: 投げた本人が受ける割合
  };
  const HOLD = { food: 10, trick: 4 };      // 持てる数の上限（選ぶときも、拾うときも同じ）
  // 道具の名人。hold: 持てる数の倍率  use: 食べ終わる・投げ終わるまでの時間の割合  rest: 次に使えるまでの時間の割合  sure: 油で足を取られない
  const KNACK = { noumin: { hold: 2, use: 0.6, rest: 0.6, sure: true } }, PLAIN = { hold: 1, use: 1, rest: 1, sure: false };
  const knack = f => KNACK[f.kind] || PLAIN, holdOf = (kind, food) => (food ? HOLD.food : HOLD.trick) * (KNACK[kind] || PLAIN).hold;
  /* 儀式。農民が行う、村の風習。cast: 行い終わるまでの秒数  rest: 同じ儀式を次に行えるまでの秒数  r: 届く広さ（m）
     行っている間に斬られると、やり直しになる（待ち時間は要らない） */
  const RITES = {
    rain:  { name: 'Rain Prayer', cast: 0.9, rest: 30, time: 12 },      // 雨の間は、火がつかず、火縄銃が撃てず、敵の足の速さが半分になる（公家の歌の「足を遅くする」と同じ。重なっても、それより遅くはならない）
    torch: { name: 'Torch Rite', cast: 0.65, rest: 14, r: 5, power: 16, push: 2.6, burn: 1.6, flinch: 0.5, flinchRest: 0 },
    dance: { name: 'Harvest Dance', cast: 0.9, rest: 20, r: 8, heal: 40 },
    oath:  { name: 'Oath Water', cast: 0.9, rest: 34, r: 8, time: 8 },      // 強さは FX.vow。誓いの間は、農民の攻撃力も守りも侍を上回る
  };
  /* 戦法。足軽の大将の技。仕組みは儀式と同じ（行う・待つ・斬られるとやり直し）。move: 行っている間の足の速さの割合  tell: 敵が使うときに、かかる時間が何倍になるか（見てからよけられるように）
     stone 投石: 5、6個の石つぶてを、散弾のように一度に投げる。近いほど多く当たる。1つの傷は浅いが、必ずひるませる。狙い・和歌・儀式・食事を止められる
     brace 槍の連携: いちばん近い味方の足軽が4人まで、大将のまわりに付く。大将から離れない範囲で、近くの敵へ自分から踏み込み、おもに薙ぎ払う（JAB）。
           大将が斬ったときと、受けた・弾いた・かわしたときは、次の攻撃を早めて、それに合わせる。
           味方が r m 以内にいなければ、どの武器を持っていても槍を取り、1人で四連続技を出す（CHAIN）。
           名前が brace なのは、もとが槍衾だったから。遊ぶ人のブラウザに保存したキーの割り当てが、この名前を使っているので変えない
     dash  早駆け: 少しの間、足がとても速くなる。その間に手の武器で当てた攻撃は、威力が FX.charge 倍になる
     cheer 鬨の声: 自分と味方の足軽が勢いづく。攻撃が強く、次の攻撃までが短くなる。足軽は順番を待たず、一斉に攻める */
  const TACTICS = {
    stone: { name: 'Stone Throw', cast: 0.22, rest: 2.5, move: 0.9, tell: 2.4, power: 7.92, shot: { kind: 'stone', n: 5, luck: 0.5, spread: 0.16, speed: 24, g: 6, push: 0.25, block: 0.3, flinch: 0.5, flinchRest: 0 } },      // power は1つ分（大きな石1つだったときの12の、0.66倍）。luck: もう1つ増える見込み  spread: 広がり（ラジアン）
    brace: { name: 'Spear Combo', cast: 0.4, rest: 22, time: 10, r: 16 },
    dash:  { name: 'Sprint', cast: 0.12, rest: 14, time: 6, move: 1 },
    cheer: { name: 'War Cry', cast: 0.7, rest: 32, time: 11, r: 18 },
  };
  /* 武芸。侍の大将の技。仕組みは儀式や戦法と同じ
     iai   居合: 腰の刀を納めるなり抜いて、前を大きく斬る。広いが、踏み込みは浅い
     thrust 突き: 腰だめに引いた刀で、一直線に深く踏み込んで突く。並んだ敵をまとめて貫き、突き飛ばす。いちばん遠くまで届くが、横にはまったく届かない
           居合と突きは、どの武器を持っていても腰の刀で行う。受けられ、弾かれる。空を切ると、長い隙ができる。
           片方を使うと、もう片方も SHEATH 秒は使えない（続けて当てて一気に倒せると、侍だけが強くなりすぎるため）
     roar  一喝: まわりの敵をのけぞらせて押し返す。傷は付かない。足軽は awe 秒、大将は flinch 秒。大将は受けていれば耐えられる
     firm  不動: 斬られても撃たれてもひるまず、押されない。油でも滑らない（構えはじめた時から。滑っている途中でも踏みとどまれる）。傷はふつうに受け、足は遅い */
  const FEATS = {
    iai:   { name: 'Iai Draw', cast: 0.15, rest: 15, move: 0.5, tell: 4.5, dir: 'right', power: 30, reach: 3.6, push: 1.5, strike: 0.06, recover: 0.3, miss: 0.9, lunge: 6, heavy: 2, flinch: 0.35, flinchRest: 0 },
    thrust: { name: 'Thrust', cast: 0.18, rest: 13, move: 0.5, tell: 3.6, dir: 'thrust', power: 26, reach: 2.8, push: 3, strike: 0.16, recover: 0.35, miss: 0.8, lunge: 20, flinch: 0.35, flinchRest: 0 },
    roar:  { name: 'Roar', cast: 0.3, rest: 18, r: 5, push: 2, flinch: 0.4, awe: 1.1 },
    firm:  { name: 'Stand Firm', cast: 0.2, tell: 2, rest: 26, time: 6 },
  }, SHEATH = 8, skillOf = f => f.skill === 'chain' ? CHAIN[f.step] : FEATS[f.skill], farOf = k => FEATS[k].reach + FEATS[k].lunge / 7 * (1 - Math.exp(-7 * FEATS[k].strike));      // skillOf: いま腰の刀で繰り出している技（居合か突き）  farOf: 踏み込みも入れて、どこまで届くか
  const ARTS = { ...RITES, ...TACTICS, ...FEATS }, ARTS_OF = { noumin: Object.keys(RITES), ashigaru: Object.keys(TACTICS), samurai: Object.keys(FEATS) }, artsOf = kind => ARTS_OF[kind] || [];      // 身分ごとの、1〜4 のキーの技
  /* 槍の連携での、味方の足軽の攻撃。sweep: 薙ぎ払い。まわりの敵をまとめて払う、主力の技  stab: 突き。届く距離は長いが、1人にしか当たらない補助の技（足軽の長い槍は、突くよりも叩き、払うものだった）
     n: 加わる人数  leash: 大将から離れてよい距離  gap・ahead・back: 並ぶ位置（横の間隔、前へ出る分、外側の者が下がる分）  run: 足の速さ  mix: 薙ぎ払いを選ぶ割合
     every: 次に攻めるまで  least: 大将に合わせて早めても、これより短くはならない  lag: 合わせるまで（1人ごとに遅らせる）  keep: この秒数を過ぎた合図には応じない  early: 攻める前に、これだけ早く近づき始める
     windup: 構えてから出るまで。tell は敵の足軽の場合（見てから防げるように）  mob: 敵の足軽が、いちどに何人まで自分へ攻めかかるか
     close: どこまで近づいてから出すか  arc: 突ける角度（左右それぞれ）  lunge: 踏み込みの勢い */
  const JAB = { n: 4, leash: 3.6, gap: 1.05, ahead: 0.3, back: 0.7, run: 1.8, mix: 0.8, every: [1.2, 1.8], least: 0.9, lag: 0.08, keep: 0.5, early: 0.5, windup: 0.18, tell: 0.45, mob: 2, recover: 0.25,
    sweep: { power: 14, reach: 2.7, close: 1.9, lunge: 3, push: 1, flinch: 0.3, flinchRest: 0.9 }, stab: { power: 10, reach: 2.9, close: 2.4, lunge: 4, arc: 30, push: 1.2, flinch: 0.3, flinchRest: 0.9 } }, jabOf = f => f.jab ? JAB[f.jab] : null;
  /* 槍の四連続技。突き → 薙ぎ払い → 返しの薙ぎ払い → 柄で腹を突いて吹き飛ばす。当たるたびにひるむので、最初が当たれば続きも当たりやすい
     受けられても、空を切っても最後まで続くが、弾かれるか、斬られてひるむと止まる。技と技の間（recover）には、受けと回避で切り上げられる
     cast: 出るまで  tell: 敵が使うときに、それが何倍になるか  link: よろめいている相手も、もう一度ひるませる  pop: 浮き上がる速さ */
  const CHAIN = [
    { dir: 'thrust', power: 16, reach: 2.9, lunge: 9, push: 0.4, strike: 0.15, recover: 0.1 },
    { dir: 'sweep', power: 12, reach: 2.7, lunge: 5, push: 0.3, strike: 0.2, recover: 0.08 },
    { dir: 'back', power: 12, reach: 2.7, lunge: 5, push: 0.3, strike: 0.2, recover: 0.12 },
    { dir: 'butt', power: 14, reach: 2.2, lunge: 10, push: 7.5, pop: 3.4, strike: 0.18, recover: 0.35, miss: 0.7, flinch: 0.9 },
  ].map(g => ({ flinch: 0.45, flinchRest: 0, link: true, ...g })), ALONE = { cast: 0.22, tell: 2.4 };
  const BURN = { left: 2, every: 0.4, amount: 4 }, SLIP = { time: 1.1, rest: 3 };      // 燃え移ると left 秒続く

  // low: 塀の陰に身を低くしている度合い（0 で立ち、1 で隠れきる）。銃撃戦だけで使い、ふだんは 0
  // team は 0 が自軍、1 が敵軍。lead は、倒れたら勝負が決まる者（自分と敵の大将）
  function fighter(id, x, z, yaw, { kind = 'samurai', heavy = false, weapon = 'katana', items = {}, team = id === 'enemy' ? 1 : 0, lead = true } = {}) {
    const stats = CLASSES[kind];
    return { id, kind, team, lead, floor: 0, taken: 0, downs: 0, struck: [], burnBy: null, x, z, y: 0, g: 0, vx: 0, vz: 0, vy: 0, kx: 0, kz: 0, sway: 0, low: 0, yaw, hp: stats.hp, stats, pace: Math.sqrt(stats.spd / SAMURAI.spd) * (heavy ? HEAVY : 1),
      state: 'idle', t: 0, stun: 0, short: false, dir: WEAPONS[weapon].combo[0], pitch: 0, loads: {}, slowT: 0, fx: { haste: 0, might: 0, ward: 0, mist: 0, weak: 0, frail: 0, seal: 0, brace: 0, dash: 0, zeal: 0, firm: 0 },
      turn: [0, 0, 0, 0], breath: 0, chant: null, spellQ: null, spellT: 0, last: [null, null, null, null], heldK: undefined, holdT: 0, repeat: false, rites: Object.fromEntries(artsOf(kind).map(k => [k, 0])), jab: false, jabAt: 0, jabbed: -9, move: 'sweep', back: false, heard: 0, call: null, slot: 0, skill: null, step: 0, solo: false, slid: false, rite: null, riteQ: null, riteQT: 0, wet: false, mud: false, wade: false, weapon, swapTo: null, swapT: 0, windup: WEAPONS[weapon].windup, hitDone: false,
      wantReady: false, wantRelease: false, queueT: 0,
      lock: 0, riposte: 0, counter: false, guardKey: false, through: false, dodgeQ: 0, dodgeCd: 0, dodgeX: 0, dodgeZ: 0, combo: 0, comboT: 9,
      guard: false, guardT: 0, guardOffT: 9, canParry: false, blocks: [], flinchT: 9, hits: 0,
      items: { ...items }, using: null, itemQ: null, itemQT: 0, foodT: 0, flintT: 0, regenT: 0, regen: 0, bank: 0, burnT: 0, burnTick: 0, slipT: 0 };
  }
  // foe から見た角度。+ が右
  const bearing = (f, o) => wrap(f.yaw - Math.atan2(-(o.x - f.x), -(o.z - f.z)));
  const dist = (a, b) => hyp(a.x - b.x, a.z - b.z);
  const alive = f => f.state !== 'dead';      // floor があると、体力はそこで止まる（練習場では倒れない）
  const who = (w, id) => w.all.find(f => f.id === id) || w.a, foesOf = (w, f) => w.all.filter(o => o.team !== f.team && alive(o));
  const chief = (w, f) => f.team ? w.a : w.b;      // 相手の軍の大将（自軍から見れば敵の大将、敵軍から見れば自分）
  function nearest(w, f) { let best = chief(w, f), d = alive(best) ? dist(f, best) : 1e9; for (const o of w.all) if (o.team !== f.team && alive(o)) { const e = dist(f, o); if (e < d) { d = e; best = o; } } return best; }
  const strikeTime = f => f.skill ? skillOf(f).strike : arm(f).strike + (SWING[f.dir].slow || 0);

  const readyTime = f => { if (f.jab && f.state === 'ready') return f.team ? JAB.tell : JAB.windup; const g = arm(f), t = f.dir === 'shoot' ? Math.max(f.chant ? f.chant.cast : g.windup, f.windup) : f.short ? Math.min(f.windup, g.haft.windup) : f.windup; return f.counter && !g.shot ? Math.min(t, CFG.riposteWindup) : t; };      // 構えてから出るまで
  const restTime = f => f.jab ? JAB.recover : f.skill ? (!f.struck.length && skillOf(f).miss || skillOf(f).recover) : (f.short ? arm(f).haft : arm(f)).recover * (f.fx.zeal > 0 ? FX.brisk : 1);      // 振り終えてから動けるまで。short: 懐の相手を柄で打っているか
  /* 障害物と川。w.solids は、円 { x, z, r, h } か、軸に沿った箱 { x, z, hx, hz, h }。w.river は川（stages.js の形）。どちらもなければ、ただの平原 */
  /* 地面の高さ。f.y は体の高さ（平らなステージの地面が 0）、f.g は足元の地面の高さ。平らなステージでは、w.land はなく、どこも 0
     SLOPE: 坂 1（45度）を登るときに遅くなる割合。登りは最も遅くて 0.75 倍、下りは最も速くて 1.12 倍 */
  const SLOPE = { up: 0.7, min: 0.75, max: 1.12 };
  const levelAt = (w, x, z) => w.land ? w.land(x, z) : 0, hop = f => f.y - f.g;      // hop: 足が地面から離れている高さ
  const gradeAt = (w, x, z, dx, dz) => w.land ? (w.land(x + dx * 0.3, z + dz * 0.3) - w.land(x - dx * 0.3, z - dz * 0.3)) / 0.6 : 0;      // (dx, dz) へ進むときの坂。登りが +
  const lob = (w, f, yaw, d) => Math.atan2(levelAt(w, f.x - Math.sin(yaw) * d, f.z - Math.cos(yaw) * d) - levelAt(w, f.x, f.z) - EYE, d);      // yaw の向きの、d だけ先の地面を見る角度
  const WADE = 0.68, SIGHT = 1.25;      // WADE: 川の中での足の速さの割合  SIGHT: 刃や視線の高さ。これより低い物は、さえぎらない
  /* 公家の光の壁。w.walls に、立てた順に並ぶ。{ id, by, team, x, z, yaw, hx, hz, h, t } で、向きは自由（c・s は yaw の余弦と正弦）
     敵の体・刃・飛び道具・和歌・爆風をさえぎり、味方は通り抜ける。壊れず、時間でも消えない。1人が立てられるのは max 枚までで、次を立てると、いちばん古い壁が消える
     w.bars[team] は、その組の者をさえぎる壁（相手の組が立てた壁）。ahead: 詠んだ者から壁までの距離  rise: せり上がる時間。その間、詠んだ者と壁の間にいる敵を shove の速さで外へ押し出す */
  const LIGHT = { max: 2, ahead: 1.5, hx: 1.7, hz: 0.1, h: 2.4, rise: 0.25, shove: 7 };
  const inWall = (b, x, z) => [(x - b.x) * b.c - (z - b.z) * b.s, (x - b.x) * b.s + (z - b.z) * b.c];      // 壁から見た位置。[横, 奥行き]。奥行きは、詠んだ者のいる側が +
  const topOf = b => b.h * Math.min(1, b.t / LIGHT.rise);
  function raise(w, f) {      // 立てた壁と、代わりに消えた壁
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw), old = w.walls.filter(b => b.by === f.id), gone = old.length >= LIGHT.max ? old[0] : null;
    const b = { id: w.nextId++, by: f.id, team: f.team, x: f.x - s * LIGHT.ahead, z: f.z - c * LIGHT.ahead, yaw: f.yaw, c, s, hx: LIGHT.hx, hz: LIGHT.hz, h: LIGHT.h, t: 0, box: { x: 0, z: 0, hx: LIGHT.hx, hz: LIGHT.hz } };
    setWalls(w, [...w.walls.filter(q => q !== gone), b]); return [b, gone];
  }
  function setWalls(w, l) { w.walls = l; w.bars = [0, 1].map(t => l.filter(b => b.team !== t)); w.nets = [null, null]; }
  function stepWalls(w, dt) {
    for (const b of w.walls) { if (b.t >= LIGHT.rise) continue; b.t += dt; const R = CFG.radius + 0.1 + b.hz;
      for (const f of w.all) { if (f.team === b.team || !alive(f)) continue; const [u, v] = inWall(b, f.x, f.z); if (Math.abs(u) >= b.hx + CFG.radius || v <= -R || v >= LIGHT.ahead) continue; const m = Math.min(LIGHT.shove * dt, v + R); f.x -= b.s * m; f.z -= b.c * m; settle(w, f); } }
  }
  // p から q までの間に、team の者をさえぎる光の壁があるか。y は足元からの高さ
  function barred(w, team, p, q, y = SIGHT, pad = 0) {
    const l = w.bars[team]; if (!l.length) return false; const Y = levelAt(w, p.x, p.z) + y, D = levelAt(w, q.x, q.z) + y - Y;
    return l.some(b => { const u = meet(b, p.x, p.z, q.x, q.z, pad); return u <= 1 && levelAt(w, p.x + (q.x - p.x) * u, p.z + (q.z - p.z) * u) + topOf(b) > Y + D * u; });
  }
  // f の攻撃が q に届くか。霧をまとっていれば、光の壁はすり抜ける
  const free = (w, f, q, y, pad) => (f.fx.mist > 0 || !barred(w, f.team, f, q, y, pad)) && clear(w, f, q, y, pad);
  const gapTo = (b, x, z) => { if (b.box) return gapTo(b.box, ...inWall(b, x, z)); if (b.r) return hyp(x - b.x, z - b.z) - b.r; const dx = Math.abs(x - b.x) - b.hx, dz = Math.abs(z - b.z) - b.hz; return dx > 0 && dz > 0 ? hyp(dx, dz) : Math.max(dx, dz); };
  // 線分が障害物に入る所（0〜1）。当たらなければ 2。pad だけ太らせて調べる
  function meet(b, x0, z0, x1, z1, pad = 0) {
    if (b.box) return meet(b.box, ...inWall(b, x0, z0), ...inWall(b, x1, z1), pad);
    const dx = x1 - x0, dz = z1 - z0;
    if (b.r) { const R = b.r + pad, fx = x0 - b.x, fz = z0 - b.z, A = dx * dx + dz * dz || 1e-9, B = fx * dx + fz * dz, K = fx * fx + fz * fz - R * R; if (K <= 0) return 0; const D = B * B - A * K; if (D < 0) return 2; const t = (-B - Math.sqrt(D)) / A; return t >= 0 && t <= 1 ? t : 2; }
    let lo = 0, hi = 1; for (const [p, d, c, e] of [[x0, dx, b.x, b.hx + pad], [z0, dz, b.z, b.hz + pad]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(p - c) >= e) return 2; continue; } const u = (c - e - p) / d, v = (c + e - p) / d; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
    return lo < hi ? lo : 2;
  }
  // p から q まで、高さ y でさえぎる物がないか。only を渡すと、その条件の物だけを見る
  const veiled = (w, p, q) => !!w.smokes?.some(s => hyp(p.x - s.x, p.z - s.z) < s.r || hyp(q.x - s.x, q.z - s.z) < s.r || meet({ x: s.x, z: s.z, r: s.r }, p.x, p.z, q.x, q.z) <= 1);      // 間に煙があるか
  function clear(w, p, q, y = SIGHT, pad = 0, only) {
    if (veiled(w, p, q)) return false;
    if (!w.land) return !w.solids.some(b => b.h > y && (!only || only(b)) && meet(b, p.x, p.z, q.x, q.z, pad) <= 1);
    const Y = levelAt(w, p.x, p.z) + y, D = levelAt(w, q.x, q.z) + y - Y, dx = q.x - p.x, dz = q.z - p.z;      // 坂では、両方の足元から y の高さを結ぶ線で見る。丘の頂もさえぎる
    if (w.solids.some(b => { if (only && !only(b)) return false; const u = meet(b, p.x, p.z, q.x, q.z, pad); return u <= 1 && levelAt(w, p.x + dx * u, p.z + dz * u) + b.h > Y + D * u; })) return false;
    const n = Math.ceil(hyp(dx, dz) / 1.5); for (let i = 1; i < n; i++) if (levelAt(w, p.x + dx * i / n, p.z + dz * i / n) > Y + D * i / n) return false; return true;
  }
  const thick = b => !b.r;
  function press(w, o, r, team) {      // 障害物にめり込んだ分だけ、外へ押し出す。押したら true。team を渡すと、その組をさえぎる光の壁にも当たる
    let hit = false; for (const b of w.solids) {
      const dx = o.x - b.x, dz = o.z - b.z, X = (b.r || b.hx) + r, Z = (b.r || b.hz) + r; if (dx >= X || dx <= -X || dz >= Z || dz <= -Z || o.y >= b.h + levelAt(w, o.x, o.z)) continue;      // 遠い物は、足元の高さを調べる前に外す
      if (b.r) { const n = hyp(dx, dz), m = b.r + r - n; if (m > 0) { o.x += (n ? dx / n : 1) * m; o.z += (n ? dz / n : 0) * m; hit = true; } continue; }
      const ax = Math.abs(dx) - b.hx, az = Math.abs(dz) - b.hz; if (ax >= r || az >= r) continue; const sx = dx < 0 ? -1 : 1, sz = dz < 0 ? -1 : 1;
      if (ax > 0 && az > 0) { const n = hyp(ax, az); if (n >= r) continue; o.x += sx * ax / n * (r - n); o.z += sz * az / n * (r - n); } else if (ax > az) o.x += sx * (r - ax); else o.z += sz * (r - az); hit = true;
    }
    if (team !== undefined) for (const b of w.bars[team]) {
      if (b.t < LIGHT.rise) continue; const [u, v] = inWall(b, o.x, o.z), au = Math.abs(u) - b.hx, av = Math.abs(v) - b.hz; if (au >= r || av >= r || o.y >= b.h + levelAt(w, o.x, o.z)) continue;
      const su = u < 0 ? -1 : 1, sv = v < 0 ? -1 : 1; let pu = 0, pv = 0; if (au > 0 && av > 0) { const n = hyp(au, av); if (n >= r) continue; pu = su * au / n * (r - n); pv = sv * av / n * (r - n); } else if (au > av) pu = su * (r - au); else pv = sv * (r - av);
      o.x += pu * b.c + pv * b.s; o.z += pv * b.c - pu * b.s; hit = true;
    }
    return hit;
  }
  const inRiver = (w, f) => { const q = w.river; return !!q && Math.abs(f.x - q.x - q.amp * Math.sin(f.z * q.freq)) < q.half; };
  function setState(f, s, stun) { f.state = s; f.t = 0; f.slid = false; if (s !== 'strike' && s !== 'recover') f.skill = null; if (s !== 'ready' && s !== 'strike') f.chant = null; if (stun !== undefined) f.stun = stun; }
  const sway = f => f.fx.firm > 0 ? FX.sway : 1, steady = f => f.fx.firm > 0, rooted = f => steady(f) || (f.state === 'rite' && f.rite === 'firm');      // 不動の間は、ほとんど押されず、ひるまない。弾かれたときと、受けを崩されたときだけは別。rooted: 足元の油と火には、構えはじめた時から動じない
  function stagger(f, time) {
    f.guard = false; f.wantReady = f.wantRelease = false; setState(f, 'stagger', time);
  }

  // 今回の刻みで刃が相手を通ったか
  function sweepHits(f, o, p0, p1) {
    const d = dist(f, o); if (f.jab === 'stab') { const g = JAB.stab; return d <= g.reach + CFG.radius && Math.abs(hop(f) - hop(o)) <= 1.4 && Math.abs(bearing(f, o)) * 180 / Math.PI <= g.arc + 8 && g.reach * (0.35 + 0.65 * ease(p1)) + CFG.radius >= d; }
    if (f.dir === 'shoot' || d > (jabOf(f) || skillOf(f) || arm(f)).reach + CFG.radius || Math.abs(hop(f) - hop(o)) > 1.4) return false;
    const deg = bearing(f, o) * 180 / Math.PI;
    const half = Math.atan2(CFG.radius, Math.max(d, 0.4)) * 180 / Math.PI;
    if (f.dir === 'thrust' || f.dir === 'butt') return Math.abs(deg) <= half + 5 && (skillOf(f) || arm(f)).reach * (f.dir === 'butt' ? ease(p1) : 0.35 + 0.65 * ease(p1)) + CFG.radius >= d;      // 穂先が伸びて届いた瞬間
    const A = swingPose(f.dir, p0), B = swingPose(f.dir, p1);
    if (f.dir === 'down' || f.dir === 'up') {
      const crossed = (A[1] - 25) * (B[1] - 25) <= 0 && A[1] !== B[1];
      return crossed && Math.abs(deg) <= half + 5;
    }
    const lo = Math.min(A[0], B[0]) - half * 0.5, hi = Math.max(A[0], B[0]) + half * 0.5;
    return deg >= lo && deg <= hi;
  }

  // 槍の連携。partners: 大将に付く足軽  signal: 大将が斬った・防いだことを、皆に知らせる（to は、防いだ相手か、斬りかかった先の敵）  prey: 大将 l のまわりにいる敵から、狙う相手を選ぶ。近い敵がよいが、ほかの者が向かっている敵は後回しにし、大将が知らせた敵は先にする
  const partners = (w, f) => w.all.filter(m => m.team === f.team && !m.lead && alive(m) && dist(m, f) < TACTICS.brace.r).sort((p, q) => dist(p, f) - dist(q, f)).slice(0, JAB.n);
  const signal = (w, f, to) => { if (!f.lead || !(f.fx.brace > 0)) return; if (!to) { let min = JAB.leash; for (const e of foesOf(w, f)) { const n = dist(f, e); if (n < min && Math.abs(bearing(f, e)) < 0.9) { min = n; to = e.id; } } } f.call = { t: w.time, to }; };
  function prey(w, f, l) {
    const to = l.call && w.time - l.call.t < JAB.every[1] ? l.call.to : null; let best = null, min = 1e9; for (const e of foesOf(w, f)) {
      if (dist(l, e) > JAB.leash + JAB.sweep.close) continue; const v = dist(f, e) + mateN(w, f, e) * 0.9 - (e.id === to ? 2.5 : 0) - (e.id === f.mind.mark ? 0.6 : 0); if (v < min) { min = v; best = e; }
    } f.mind.mark = best ? best.id : null; return best;
  }
  const closeK = (f, d) => { const g = arm(f); return g.nearK !== undefined ? lerp(g.nearK, 1, clamp((d - g.near + 0.4) / (g.full - g.near + 0.4), 0, 1)) : 1; };
  // 大将が倒れたら、その場で勝負が決まる。足軽なら、戦いは続く。a は倒した者
  function fell(w, a, d) { spillBag(w, d); d.guard = false; setState(d, 'dead'); if (a && a.team !== d.team && !d.lead) a.downs++; if (d.lead && !w.over) { w.over = true; w.winner = chief(w, d).id; } }
  const fate = d => d.hp > 0 ? 'hit' : d.lead ? 'kill' : 'fall';
  function hurt(w, a, d, by) {      // 倒れるか、ひるむか
    d.taken++; if (d.hp <= 0) fell(w, a, d);
    else if (!steady(d) && d.flinchT >= (by.flinchRest ?? CFG.flinchRest) && (d.state !== 'stagger' || by.link)) { stagger(d, by.flinch ?? CFG.flinch); d.flinchT = 0; }
  }

  /* 飛び道具。w.shots に入れて、相手か地面に当たるまで飛ばす */
  const EYE = 1.6, DUCK = { eye: 0.33, body: 0.75 }, eyeOf = f => EYE - DUCK.eye * f.low, tallOf = f => 1.85 - DUCK.body * f.low;      // DUCK: 身を低くしたとき、目と、弾の当たる高さが、これだけ下がる（m）。目だけは塀の上にのぞく
  /* 弓は、動きながら放つと矢がぶれる。f.sway は足の速さに追いつき、止まると静まる（敵も同じ）
     up: 追いつく速さ  calm: 静まる速さ（止まって0.4秒ほどで、まっすぐ飛ぶ）  least: これより遅ければぶれない（m/s）  hop: 宙にいる間は、この速さで動いているものとする  max: ぶれの上限（ラジアン） */
  const SWAY = { up: 14, calm: 7, least: 0.2, hop: 6, max: 0.28 };
  const swayOf = f => { const k = arm(f).shot?.sway; return k ? clamp((f.sway - SWAY.least) * k, 0, SWAY.max) : 0; };      // 矢は、狙いを中心にこの角度の円の中へ飛ぶ
  const aimed = (f, v, off = 0, up = 0) => { const c = Math.cos(f.pitch + up), yaw = f.yaw + off; return { x: f.x, y: eyeOf(f) + f.y, z: f.z, vx: -Math.sin(yaw) * c * v, vy: Math.sin(f.pitch + up) * v, vz: -Math.cos(yaw) * c * v }; };      // いま向いている方へ、目の高さから飛ばす
  // 銃撃戦では、遠くまで届く弾の決まり（w.shot）に替わる。w.sight は真ん中から両軍の列までの距離（m）で、向いている先の敵の列で狙いどおりの所に落ちるよう、仰角が自動で付く
  const shotOf = (w, f) => w.shot?.[f.weapon] || arm(f).shot, riseOf = (w, k, f) => w.sight && k.g ? 0.5 * Math.asin(Math.min(1, k.g * Math.abs(f.z - (f.team ? 1 : -1) * w.sight) / Math.max(0.5, Math.abs(Math.cos(f.yaw))) / k.speed ** 2)) : 0;
  function shoot(w, f) {
    const g = arm(f), k = f.chant || shotOf(w, f), up = f.chant ? 0 : riseOf(w, k, f), wild = (k.wild || 0) * Math.sqrt(k.wild ? w.rng() : 0), wq = wild && w.rng() * Math.PI * 2, n = (k.n || 1) + (k.luck && w.rng() < k.luck ? 1 : 0), waka = f.chant ? WAKA.indexOf(k) : undefined, R = f.chant ? 0 : swayOf(f), q = R && w.rng() * Math.PI * 2, m = R && Math.sqrt(w.rng()) * R; let wait = 0;
    for (let i = 0; i < n; i++) {
      if (i && k.gap) wait += lerp(...k.gap, w.rng());
      w.shots.push({ id: w.nextId++, by: f.id, missed: [], kind: k.kind || 'card', waka, spec: k, power: f.chant ? k.power : g.power, mag: !!f.chant, mist: f.fx.mist > 0, wait, t: 0, ...aimed(f, k.speed, (k.spread ? (i - (n - 1) / 2) * k.spread : 0) + Math.cos(q) * m + Math.cos(wq) * wild, up + Math.sin(q) * m + Math.sin(wq) * wild) });
    }
    if (f.chant) return n; w.events.push({ type: 'shoot', by: f.id, kind: k.kind });
    if (g.load) f.loads[f.weapon] = 0;
  }
  function hurl(w, f, k) {      // 投石。弓のように狙った先へ、少し落ちながら飛ぶ。1つ目は狙ったとおりに、残りはそのまわりに散る
    const g = TACTICS[k], n = g.shot.n + (w.rng() < g.shot.luck ? 1 : 0), got = {};      // got: 相手ごとの、当たった数
    for (let i = 0; i < n; i++) {
      const q = (i + w.rng() * 0.7) / (n - 1) * Math.PI * 2, r = i ? g.shot.spread * lerp(0.4, 1, w.rng()) : 0, yaw = f.yaw + Math.cos(q) * r, pitch = f.pitch + Math.sin(q) * r * 0.6, v = g.shot.speed * (i ? lerp(0.95, 1.05, w.rng()) : 1), c = Math.cos(pitch);
      w.shots.push({ id: w.nextId++, by: f.id, missed: [], kind: g.shot.kind, spec: g.shot, power: g.power, got, mag: false, mist: f.fx.mist > 0, wait: 0, t: 0, x: f.x, y: EYE + f.y, z: f.z, vx: -Math.sin(yaw) * c * v, vy: Math.sin(pitch) * v, vz: -Math.cos(yaw) * c * v });
    }
  }
  // 詠めないときは、その理由
  const refuseSpell = f => !arm(f).cast ? 'none' : sealed(f) ? 'seal' : f.breath > 0 ? 'rest' : null;
  /* 長押し。和歌のキーを LINGER 秒押し続けると、その番号で直前に詠んだ歌を、離すまで息継ぎのたびに繰り返す。順番は進まない。敵の頭脳は使わない
     押した瞬間に次の歌を詠み始め、長押しだと分かったところで直前の歌へ替える。だから、短く押したときに遅れは出ない */
  const LINGER = 0.22, again = (f, k) => f.heldK === k && f.holdT >= LINGER && !!f.last[k];
  // 詠み終わったとき。ここで息継ぎが始まり、同じ番号の次の歌へ替わる（長押しなら替わらない）
  function recite(w, f) {
    const k = f.chant, ev = { type: 'cast', by: f.id, waka: WAKA.indexOf(k), key: k.key, again: f.repeat }; f.breath = BREATH; f.last[k.key] = k; if (!f.repeat) f.turn[k.key] = (f.turn[k.key] + 1) % SPELLS[k.key].length;
    if (k.speed) ev.n = shoot(w, f);
    else if (k.heal) { const h = f.hp; f.hp = Math.min(f.stats.hp, f.hp + k.heal); ev.amount = Math.round(f.hp - h); }
    else if (k.wall) { const [b, gone] = raise(w, f); ev.wall = b.id; if (gone) ev.gone = gone.id; }
    else f.fx[k.fx] = k.time;
    w.events.push(ev);
  }
  function hex(d, k) {      // 弱らせる札が当たった
    if (k.fx === 'slow') d.slowT = Math.max(d.slowT, k.time); else d.fx[k.fx] = k.time;
    if (k.fx === 'seal') { d.wantReady = d.wantRelease = false; d.spellQ = null; if (d.state === 'ready') setState(d, 'idle'); }
  }
  const cure = f => { f.burnT = f.slowT = f.fx.weak = f.fx.frail = f.fx.seal = 0; };
  const kindle = (w, x, z, by) => { for (const q of w.zones) if (q.kind === 'oil' && hyp(q.x - x, q.z - z) < q.r) ignite(w, q, by); };      // 炎の札は、油に火をつける
  const fallAt = (w, s, x, z) => w.events.push({ type: 'land', by: s.by, shot: s.kind, waka: s.waka, x, y: levelAt(w, x, z), z, vx: s.vx, vy: s.vy, vz: s.vz });      // だれにも当たらなかった雷が落ちる
  function pop(w, s, a, d, ux, uz) {      // 火球が弾けて、まわりを押しのける。油にも火がつく
    const k = s.spec.pop; if (!k) return; kindle(w, s.x, s.z, a.id); d.kx += ux * k.push * 0.5 * sway(d); d.kz += uz * k.push * 0.5 * sway(d);
    for (const e of foesOf(w, a)) { const n = hyp(e.x - s.x, e.z - s.z) || 1; if (e === d || n > k.r || barred(w, a.team, s, e)) continue; const v = k.push * (1 - 0.5 * n / k.r) * sway(e); e.kx += (e.x - s.x) / n * v; e.kz += (e.z - s.z) / n * v; }
  }
  function strikeShot(w, s, a, d) {      // 当たったときの処理。false なら、そのまま飛んでいく
    const v = hyp(s.vx, s.vz) || 1, ux = s.vx / v, uz = s.vz / v, ev = { by: a.id, to: d.id, dir: 'shoot', shot: s.kind, waka: s.waka, x: s.x, y: s.y, z: s.z, ux, uz };
    if (d.state === 'dodge' && d.t <= CFG.dodgeSafe) { s.missed.push(d.id); w.events.push({ type: 'evade', ...ev }); if (s.spec.sky) fallAt(w, s, s.x, s.z); return !!s.spec.sky; }      // 雷は、避けた所に落ちる
    const from = Math.abs(wrap(d.yaw - Math.atan2(ux, uz))) * 180 / Math.PI;      // 飛んできた方を向いているか
    if (s.got) ev.nth = s.got[d.id] = (s.got[d.id] ?? -1) + 1;      // 石つぶての何個目か。2個目からは、手応えの演出を小さくする
    const held = d.guard && from <= CFG.guardArc; if (held && s.spec.pierce) ev.pierced = true;      // 受けていたのに、貫かれた
    if (held && !s.spec.pierce && !s.mist) {
      const p = d.canParry && d.guardT <= CFG.parryWindow; if (p) { d.lock = 0; d.dodgeCd = 0; } else { const b = s.spec.block ?? 1.2; d.kx += ux * b; d.kz += uz * b; }
      w.events.push({ type: p ? 'deflect' : 'block', ...ev }); return true;
    }
    if (s.spec.fx) { hex(d, s.spec); d.kx += ux * 1.2; d.kz += uz * 1.2; w.events.push({ type: 'hex', waka: s.waka, ...ev }); return true; }
    const head = s.y - d.y > 1.5, r = damage(s.power, atkOf(a, s.mag), defOf(d, s.mag, s.mist), 1, 1, w.rng, head ? 1 : 0);      // 頭に当たれば必ず会心
    d.hp = Math.max(d.floor || 0, d.hp - r.amount); if (!ev.nth) a.hits++; const push = 3.4 * (s.spec.push ?? 1) * sway(d); d.kx += ux * push; d.kz += uz * push; if (s.spec.slow) d.slowT = Math.max(d.slowT, s.spec.slow);
    if (s.spec.burn) { if (d.burnT <= 0) d.burnTick = BURN.every; d.burnT = Math.max(d.burnT, s.spec.burn); d.burnBy = a.id; kindle(w, d.x, d.z, a.id); }
    pop(w, s, a, d, ux, uz); hurt(w, a, d, s.spec); w.events.push({ type: fate(d), amount: r.amount, crit: r.crit, head, waka: s.waka, ...ev });
    if (s.spec.arc && !w.over) for (const e of foesOf(w, a).filter(e => e !== d && dist(e, d) < s.spec.arc && !(e.state === 'dodge' && e.t <= CFG.dodgeSafe) && (s.mist || !barred(w, a.team, d, e))).sort((p, q) => dist(p, d) - dist(q, d)).slice(0, 2)) {      // 雷は、近くの敵2人まで伝わる（威力は半分）
      const n = dist(e, d) || 1, q = damage(s.power * 0.5, atkOf(a, true), defOf(e, true, s.mist), 1, 1, w.rng, 0), far = { waka: s.waka, by: a.id, to: e.id, dir: 'shoot', shot: 'card', from2: d.id, x: e.x, y: 1.2 + e.y, z: e.z, ux: (e.x - d.x) / n, uz: (e.z - d.z) / n };
      e.hp = Math.max(e.floor || 0, e.hp - q.amount); hurt(w, a, e, s.spec);
      w.events.push({ type: fate(e), amount: q.amount, crit: false, ...far }); if (w.over) break;
    }
    return true;
  }
  // 壊れる塀（hp のある障害物）に弾が当たった。もたなくなると、崩れて低い瓦礫になる
  function chip(w, b, s) {
    const was = b.hp; b.hp -= s.power * (s.spec.chip ?? 1); const ev = { solid: b.id, x: s.x, y: s.y, z: s.z, by: s.by };
    if (b.hp <= 0) { b.hp = 0; b.h = b.rubble; w.events.push({ type: 'crumble', ...ev }); } else if (was > b.full / 2 && b.hp <= b.full / 2) w.events.push({ type: 'crack', ...ev });
  }
  // 雷は、放った瞬間に、狙った線の先（人・木・壁・地面・戦場の端）まで一気にたどって、そこへ落とす
  const flyOn = (w, dt) => w.shots.flatMap(s => s.spec.sky ? Array(150).fill([s, 1 / 60]) : [[s, dt]]);
  function stepShots(w, dt0) {
    for (const [s, dt] of flyOn(w, dt0)) {
      const a = who(w, s.by); if (s.done) continue;
      if (s.wait > 0) { if (a.state === 'dead' || a.state === 'stagger' || sealed(a)) { s.done = true; continue; } if ((s.wait -= dt) <= 0) { Object.assign(s, aimed(a, s.spec.speed)); w.events.push({ type: 'loose', by: s.by, waka: s.waka }); } continue; }
      const foes = foesOf(w, a); s.t += dt; s.missed ??= [];
      if (s.spec.home && foes.length && s.t > 0.06) {      // 追いかける札は、飛んでいく先にいちばん近い相手を選ぶ
        const v = hyp(s.vx, s.vz), now = Math.atan2(s.vx, s.vz), k = s.spec.home * dt, off = o => Math.abs(wrap(Math.atan2(o.x - s.x, o.z - s.z) - now));
        let d = foes.find(o => o.id === s.mark); if (!d) { d = foes.reduce((p, q) => off(q) < off(p) ? q : p); s.mark = d.id; }
        const y = now + clamp(wrap(Math.atan2(d.x - s.x, d.z - s.z) - now), -k, k); s.vx = Math.sin(y) * v; s.vz = Math.cos(y) * v; s.vy += clamp((d.y + 1.15 - s.y) * 12 - s.vy, -32 * dt, 32 * dt); }
      s.vy -= (s.spec.g || 0) * dt; const mx = s.vx * dt, my = s.vy * dt, mz = s.vz * dt;
      let wall = 2, solid = null; for (const b of w.solids) { const u = meet(b, s.x, s.z, s.x + mx, s.z + mz, s.mag ? 0.06 : 0); if (u < wall && s.y + my * u < b.h + levelAt(w, s.x + mx * u, s.z + mz * u)) { wall = u; solid = b; } }      // 木や壁に当たる所
      let light = null; if (!s.mist) for (const b of w.bars[a.team]) { const u = meet(b, s.x, s.z, s.x + mx, s.z + mz, s.mag ? 0.06 : 0); if (u < wall && s.y + my * u < topOf(b) + levelAt(w, s.x + mx * u, s.z + mz * u)) { wall = u; light = b; solid = null; } }      // 敵の光の壁に当たる所
      if (!w.over) {
        const L = mx * mx + mz * mz || 1e-9, on = [];
        for (const d of foes) { if (s.missed.includes(d.id)) continue; const u = clamp(((d.x - s.x) * mx + (d.z - s.z) * mz) / L, 0, 1), y = s.y + my * u - d.y; if (hyp(s.x + mx * u - d.x, s.z + mz * u - d.z) <= CFG.radius + (s.mag ? 0.12 + (s.spec.fat || 0) : 0.02) && y > 0 && y < tallOf(d) && u <= wall) on.push([u, d]); }
        on.sort((p, q) => p[0] - q[0]);
        for (const [u, d] of on) { const p = { x: s.x, y: s.y, z: s.z }; s.x += mx * u; s.y += my * u; s.z += mz * u; if (strikeShot(w, s, a, d)) { s.done = true; break; } Object.assign(s, p); }
        if (s.done) continue;
      }
      if (wall <= 1) { s.x += mx * wall; s.y += my * wall; s.z += mz * wall; if (s.y > levelAt(w, s.x, s.z)) { s.done = true; if (solid?.hp > 0) chip(w, solid, s); if (s.spec.burn) kindle(w, s.x, s.z, s.by); w.events.push({ type: light ? 'soak' : 'land', wall: light ? light.id : true, by: s.by, shot: s.kind, waka: s.waka, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz }); continue; } }
      else { s.x += mx; s.y += my; s.z += mz; }
      if (s.y <= levelAt(w, s.x, s.z)) {
        if (w.land) { let lo = 0, hi = 1; const k = Math.min(1, wall), x = s.x - mx * k, y = s.y - my * k, z = s.z - mz * k; for (let i = 0; i < 7; i++) { const u = (lo + hi) / 2; if (y + my * k * u <= levelAt(w, x + mx * k * u, z + mz * k * u)) hi = u; else lo = u; } s.x = x + mx * k * hi; s.z = z + mz * k * hi; }      // 地面にちょうど当たった所まで戻す
        s.y = levelAt(w, s.x, s.z); s.done = true; if (s.spec.burn) kindle(w, s.x, s.z, s.by); w.events.push({ type: 'land', by: s.by, shot: s.kind, waka: s.waka, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz }); }
      else if (s.spec.sky ? hyp(s.x, s.z) > w.arena : s.t > (w.fly || 3) || hyp(s.x, s.z) > (w.far || 45)) { s.done = true; if (s.spec.sky) { const k = w.arena / hyp(s.x, s.z); fallAt(w, s, s.x * k, s.z * k); } }
    }
    w.shots = w.shots.filter(s => !s.done);
  }
  /* 倒れた者の道具。ひとつの包みにまとまって地面に転がり、大将が上を通ると拾える（公家は道具を使わない） */
  const LOOT = { reach: 0.95, wait: 0.45 };      // wait: 転がり出てから拾えるようになるまで
  const count = (items, food) => Object.keys(items).reduce((n, k) => n + (!!ITEMS[k].food === food ? items[k] : 0), 0);
  const room = (f, k) => { const g = ITEMS[k]; return g.keep && f.items[k] > 0 ? 0 : Math.max(0, Math.min(g.keep ? 1 : 99, holdOf(f.kind, !!g.food) - count(f.items, !!g.food))); };      // あといくつ持てるか
  const wants = (f, l) => f.kind !== 'kuge' && Object.keys(l.items).some(k => l.items[k] > 0 && room(f, k) > 0);
  function spillBag(w, d) {
    if (w.war) return;      // 銃撃戦では、持ち物の数を両軍で同じにするため、落とさない
    const items = {}; for (const k in d.items) if (d.items[k] > 0) items[k] = d.items[k]; if (!Object.keys(items).length) return;
    d.items = {}; const a = w.rng() * 6.283, v = 1 + w.rng();
    w.loot.push({ id: w.nextId++, of: d.id, items, t: 0, x: d.x, y: 0.9 + d.y, z: d.z, vx: d.kx * 0.3 + Math.cos(a) * v, vy: 3 + w.rng(), vz: d.kz * 0.3 + Math.sin(a) * v, down: false, near: {} });
  }
  function stepLoot(w, dt) {
    for (const l of w.loot) {
      l.t += dt;
      if (!l.down) {
        l.vy -= 13 * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt; if (w.solids.length) press(w, { get x() { return l.x; }, set x(v) { l.x = v; }, get z() { return l.z; }, set z(v) { l.z = v; }, y: -99 }, 0.5); const r = hyp(l.x, l.z), R = w.arena - 0.4; if (r > R) { l.x *= R / r; l.z *= R / r; }
        const g = levelAt(w, l.x, l.z); if (l.y <= g) { l.y = g; if (l.vy < -1.4) { w.events.push({ type: 'thump', x: l.x, z: l.z, v: -l.vy }); l.vy *= -0.38; l.vx *= 0.6; l.vz *= 0.6; } else { l.down = true; l.vx = l.vy = l.vz = 0; } }
      }
      if (w.over || l.t < LOOT.wait) continue;
      for (const f of dist(w.a, l) <= dist(w.b, l) ? [w.a, w.b] : [w.b, w.a]) {
        const on = alive(f) && f.kind !== 'kuge' && hop(f) < 0.6 && dist(f, l) < LOOT.reach, first = on && !l.near[f.id]; l.near[f.id] = on; if (!on) continue; const got = {};
        for (const k in l.items) { const n = Math.min(l.items[k], room(f, k)); if (n > 0) { got[k] = n; f.items[k] = (f.items[k] || 0) + n; if (!(l.items[k] -= n)) delete l.items[k]; } }
        l.done = !Object.keys(l.items).length; if (Object.keys(got).length) w.events.push({ type: 'loot', by: f.id, got, left: !l.done, x: l.x, z: l.z }); else if (first) w.events.push({ type: 'full', by: f.id }); if (l.done) break;
      }
    }
    if (w.loot.some(l => l.done)) w.loot = w.loot.filter(l => !l.done);
  }
  // 足軽の持ち物。食べ物を1つか2つと、ときどき仕掛け。自分では使わない
  function pouch(rng) { const bag = {}, put = l => { const k = l[Math.min(l.length - 1, rng() * l.length | 0)]; bag[k] = (bag[k] || 0) + 1; }; put(['hyoro', 'ume', 'hoshii']); if (rng() < 0.35) put(['ume', 'hyoro']); if (rng() < 0.45) put(['powder', 'powder', 'oil', 'oil', 'flint']); return bag; }
  /* 道具の効き目 */
  const useTime = f => ITEMS[f.using].use * (f.slowHand && !ITEMS[f.using].food ? 2.6 : knack(f).use);      // 敵は大きく振りかぶるので、見てからよけられる
  // 敵の持ち物。食べ物と仕掛けの数だけを決め、中身はその場で選ぶ。火打石は1つまでで、燃やす油と一緒に持つ
  function pack(food, tricks, rng) {
    const bag = {}, put = k => { bag[k] = (bag[k] || 0) + 1; }, any = l => l[Math.min(l.length - 1, rng() * l.length | 0)];
    for (let i = 0; i < food; i++) put(any(['hyoro', 'ume', 'hoshii']));
    if (tricks >= 2 && rng() < 0.6) { put('flint'); put('oil'); tricks -= 2; } while (tricks-- > 0) put(any(['oil', 'powder', 'powder'])); return bag;
  }
  function refuse(f, k) {      // 使えないときは、その理由
    const g = ITEMS[k]; if (!(f.items[k] > 0)) return 'none';
    if (g.food) return f.foodT > 0 ? 'sated' : f.hp >= f.stats.hp && !(g.cure && ailing(f)) ? 'full' : null;
    return f.wet && (g.keep || g.fuse) ? 'wet' : k === 'flint' && f.flintT > 0 ? 'wait' : null;
  }
  function useItem(w, f, k) {
    const g = ITEMS[k], ev = { by: f.id, item: k }; if (!g.keep) f.items[k]--;
    if (g.food) {
      f.foodT = g.rest * knack(f).rest; if (g.cure) cure(f);
      if (g.span) { f.regenT = g.span; f.regen = g.heal / g.span; f.bank = 0; } else { const h = f.hp; f.hp = Math.min(f.stats.hp, f.hp + g.heal); ev.amount = f.hp - h; }
      return w.events.push({ type: 'eat', ...ev });
    }
    const s = -Math.sin(f.yaw), c = -Math.cos(f.yaw);
    if (g.throws) {
      // 照準の先の地面に落ちるように投げる（遠くを見ているときは8m先）
      let far = clamp(f.pitch < -0.05 ? EYE / Math.tan(-f.pitch) : 8, 1.2, 8), up = 0;
      if (w.land) { const g = levelAt(w, f.x, f.z), k = Math.tan(clamp(f.pitch, -1.4, 1.4)); for (far = 1.2; far < 8 && g + EYE + k * far > levelAt(w, f.x + s * far, f.z + c * far); far += 0.1); up = levelAt(w, f.x + s * far, f.z + c * far) - g; }      // 坂では、視線が地面に届く所を探す
      const D = far - 0.3, T = clamp(D / 11, 0.3, 0.75), h = D / T;
      w.things.push({ id: w.nextId++, kind: k, by: f.id, t: 0, x: f.x + s * 0.3, y: 1.5 + f.y, z: f.z + c * 0.3, vx: s * h, vy: (6.5 * T * T - 1.45 + up) / T, vz: c * h, down: false });
      return w.events.push({ type: 'throw', ...ev });
    }
    // 火打石: 前にある油と火薬に火をつける。なければ、足元の少し先の枯れ草を燃やす
    f.flintT = g.rest * knack(f).rest; const front = (x, z, r) => { const dx = x - f.x, dz = z - f.z, d = hyp(dx, dz); return d - r < g.reach && (d < r || (dx * s + dz * c) / d > 0.5); }; let lit = false;
    for (const z of w.zones) if (z.kind === 'oil' && front(z.x, z.z, z.r)) { ignite(w, z, f.id); lit = true; }
    for (const t of w.things) if (t.kind === 'powder' && front(t.x, t.z, 0)) { t.t = 99; lit = true; }
    for (const o of foesOf(w, f)) if (dist(f, o) < 1.9 && front(o.x, o.z, 0) && !barred(w, f.team, f, o)) { o.burnT = Math.max(o.burnT, 1); o.burnBy = f.id; if (o.state !== 'stagger' && !steady(o)) stagger(o, 0.4); }
    if (!lit) w.zones.push({ id: w.nextId++, kind: 'fire', by: f.id, x: f.x + s * 1.7, z: f.z + c * 1.7, r: g.r, t: 0, life: g.life });
    w.events.push({ type: 'spark', lit, ...ev });
  }
  function ignite(w, z, by) { if (z.kind !== 'oil' || w.rain > 0) return; Object.assign(z, { by: by || z.by, kind: 'fire', r: ITEMS.oil.fire, t: 0, life: ITEMS.oil.burns }); w.events.push({ type: 'ignite', x: z.x, z: z.z, r: z.r }); }
  function wound(w, d, amount, how, x, z, by) {      // 火と爆発の傷。使った本人にも、味方にも効く。by は使った者
    if (w.over || d.state === 'dead') return; const a = chief(w, d), L = hyp(d.x - x, d.z - z) || 1;
    const ev = { by: a.id, from: by, to: d.id, dir: 'shoot', shot: how, x: d.x, y: 1.1 + d.y, z: d.z, ux: (d.x - x) / L, uz: (d.z - z) / L };
    amount = Math.round(amount); d.hp = Math.max(d.floor || 0, d.hp - amount); const dead = d.hp <= 0; if (dead) fell(w, by && who(w, by), d);
    w.events.push({ type: dead ? fate(d) : 'scald', amount, ...ev });
  }
  function explode(w, t) {
    const g = ITEMS.powder; t.done = true; w.events.push({ type: 'boom', x: t.x, y: t.y, z: t.z });
    for (const z of w.zones) if (hyp(z.x - t.x, z.z - t.z) < z.r + g.r) ignite(w, z, t.by);
    for (const q of w.things) if (!q.done && q.kind === 'powder' && hyp(q.x - t.x, q.z - t.z) < g.r) q.t = Math.max(q.t, g.fuse - 0.12);
    for (const f of w.all) { const dx = f.x - t.x, dz = f.z - t.z, d = hyp(dx, dz); if (d > g.r || f.state === 'dead' || !clear(w, t, f, SIGHT, 0, thick) || barred(w, who(w, t.by).team, t, f)) continue;      // 壁や建物の向こうには届かない
      if (f.state === 'dodge' && f.t <= CFG.dodgeSafe) { w.events.push({ type: 'evade', by: chief(w, f).id, to: f.id, dir: 'shoot', shot: 'blast' }); continue; }
      const k = 1 - d / g.r, n = d || 1, v = (4 + 7 * k) * sway(f); f.kx += dx / n * v; f.kz += dz / n * v; if (!steady(f)) { f.vy = 2 + 3 * k; if (!w.over) stagger(f, 0.5 + 0.4 * k); }
      wound(w, f, lerp(24, g.power, k) * lerp(0.9, 1.1, w.rng()) * (f.id === t.by ? g.self : 1), 'blast', t.x, t.z, t.by); }
  }
  // 儀式や戦法ができないときは、その理由。使えるのは、その身分の大将だけ
  const alone = f => f.solo && f.rite === 'brace';      // 1人で四連続技を出そうとしているか
  const refuseRite = (f, k) => !f.lead || !(k in f.rites) ? 'none' : f.rites[k] > 0 ? 'rest' : (FEATS[k]?.strike || (k === 'brace' && f.solo)) && sealed(f) ? 'seal' : null;
  const castTime = f => { const g = alone(f) ? ALONE : ARTS[f.rite]; return g.cast * (f.slowHand && g.tell || 1); };
  const jammed = f => f.wet && !!arm(f).load;      // 雨で火縄がしめっている
  const palsOf = (w, f, r) => w.all.filter(m => m.team === f.team && alive(m) && (m === f || dist(m, f) < r));
  // 戦法を行ったとき
  function order(w, f, k) {
    const g = TACTICS[k], ev = { type: 'rited', by: f.id, rite: k, x: f.x, z: f.z }; f.rites[k] = g.rest;
    if (k === 'stone') hurl(w, f, k); if (k === 'dash') f.fx.dash = g.time;
    if (k === 'cheer') {
      const pals = palsOf(w, f, g.r).filter(m => m === f || !m.lead); ev.pals = pals.map(m => m.id);
      for (const m of pals) { m.fx.zeal = g.time; m.fx.brace = 0; if (m.mind) m.mind.wait = Math.min(m.mind.wait ?? 0, w.rng() * 0.4); }
    }
    if (k === 'brace') {
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw), side = m => (m.x - f.x) * c - (m.z - f.z) * s, l = f.solo ? [] : partners(w, f).sort((p, q) => side(p) - side(q)); ev.pals = [f.id, ...l.map(m => m.id)]; ev.solo = !l.length;
      if (ev.solo) { w.events.push(ev); return link(w, f, 0); }
      const L = clamp(l.filter(m => side(m) < 0).length, Math.floor(l.length / 2), Math.ceil(l.length / 2));      // 左に付く人数。半分ずつに分ける
      f.fx.brace = g.time; f.call = null; l.forEach((m, i) => { m.fx.brace = g.time; m.slot = i < L ? i - L : i - L + 1; m.heard = w.time; m.jabAt = w.time + 0.2 + w.rng() * 0.5; m.jabbed = -9; m.move = 'sweep'; m.guard = false; m.wantReady = m.wantRelease = false; if (m.state === 'ready') setState(m, 'idle'); });      // いま居る側へ並ぶので、すれ違わない
    }
    w.events.push(ev);
  }
  // 四連続技の i 番目を出す
  function link(w, f, i) {
    const g = CHAIN[i]; f.jab = f.short = f.counter = f.hitDone = f.stopped = false; f.struck = []; f.combo = 0; f.dir = g.dir; f.step = i; setState(f, 'strike'); f.skill = 'chain';
    f.kx -= Math.sin(f.yaw) * g.lunge; f.kz -= Math.cos(f.yaw) * g.lunge; w.events.push({ type: 'swing', by: f.id, dir: f.dir, step: i });
  }
  // 武芸を行ったとき
  function feat(w, f, k) {
    const g = FEATS[k], ev = { type: 'rited', by: f.id, rite: k, x: f.x, z: f.z }; f.rites[k] = g.rest;
    if (g.strike) { f.jab = f.short = f.counter = f.hitDone = f.stopped = false; f.struck = []; f.combo = 0; f.dir = g.dir; setState(f, 'strike'); f.skill = k; f.kx -= Math.sin(f.yaw) * g.lunge; f.kz -= Math.cos(f.yaw) * g.lunge; for (const q in FEATS) if (q !== k && FEATS[q].strike) f.rites[q] = Math.max(f.rites[q], SHEATH); }
    if (k === 'firm') f.fx.firm = g.time;
    if (k === 'roar') { ev.hits = []; for (const d of foesOf(w, f)) {
      const n = dist(f, d) || 1; if (n > g.r || (d.state === 'dodge' && d.t <= CFG.dodgeSafe) || (d.lead && d.guard) || barred(w, f.team, f, d)) continue; ev.hits.push(d.id); const v = 3.4 * g.push * sway(d) * (d.lead ? 0.6 : 1); d.kx += (d.x - f.x) / n * v; d.kz += (d.z - f.z) / n * v;
      if (!steady(d)) { stagger(d, d.lead ? g.flinch : g.awe); d.flinchT = 0; } if (d.mind) d.mind.wait = (d.mind.wait ?? 0) + 0.8; } }
    w.events.push(ev);
  }
  function perform(w, f, k) {      // 儀式をやり終えたとき
    if (TACTICS[k]) return order(w, f, k); if (FEATS[k]) return feat(w, f, k);
    const g = RITES[k], ev = { type: 'rited', by: f.id, rite: k, x: f.x, z: f.z }, pals = palsOf(w, f, g.r || 0); f.rites[k] = g.rest;
    if (k === 'rain') { w.rain = g.time; w.rainTeam = f.team; }
    if (k === 'dance') ev.heals = pals.map(m => { const n = Math.min(m.stats.hp - m.hp, g.heal); m.hp += n; return [m.id, Math.round(n)]; });
    if (k === 'oath') { for (const m of pals) { m.fx.might = m.fx.ward = g.time; m.vow = m.lead; } ev.pals = pals.map(m => m.id); }      // 味方の足軽には、公家の歌と同じ強さで効く（全員に強く効かせると、合戦で勝ちすぎる）
    if (k !== 'torch') return w.events.push(ev);
    // 虫送り: 悪いものを追い払い、まわりの敵を松明の火で押し返す。威力は MAT と MDF で決まる
    for (const m of pals) cure(m); w.events.push(ev);
    for (const z of w.zones) { const e = hyp(z.x - f.x, z.z - f.z); if (z.kind === 'oil' && e > z.r && e < z.r + g.r) ignite(w, z, f.id); }      // 自分が立っている油には、火をつけない
    for (const d of foesOf(w, f)) {
      const n = dist(f, d) || 1, ux = (d.x - f.x) / n, uz = (d.z - f.z) / n, hit = { by: f.id, to: d.id, dir: 'shoot', shot: 'torch', x: d.x, y: 1.1 + d.y, z: d.z, ux, uz }; if (n > g.r || w.over || barred(w, f.team, f, d)) continue;
      if (d.state === 'dodge' && d.t <= CFG.dodgeSafe) { w.events.push({ type: 'evade', ...hit }); continue; }
      const r = damage(g.power, atkOf(f, true), defOf(d, true), 1, 1, w.rng, 0);
      d.hp = Math.max(d.floor || 0, d.hp - r.amount); f.hits++; d.kx += ux * 3.4 * g.push * sway(d); d.kz += uz * 3.4 * g.push * sway(d);
      if (!(w.rain > 0)) { if (d.burnT <= 0) d.burnTick = BURN.every; d.burnT = Math.max(d.burnT, g.burn); d.burnBy = f.id; }
      hurt(w, f, d, g); w.events.push({ type: fate(d), amount: r.amount, crit: false, ...hit });
    }
  }
  function stepRain(w, dt) {      // 雨。火が消え、火薬の火も消え、火縄銃は構えが解ける
    w.rain = Math.max(0, w.rain - dt); const on = w.rain > 0;
    for (const f of w.all) { f.wet = on; f.mud = on && f.team !== w.rainTeam; if (!on) continue; f.burnT = 0; if (f.state === 'ready' && f.dir === 'shoot' && arm(f).load) { f.wantReady = f.wantRelease = false; setState(f, 'idle'); } }
    if (!on) return;
    for (const z of w.zones) if (z.kind === 'fire') z.life = Math.min(z.life, z.t + 0.6);
    for (const t of w.things) if (t.kind === 'powder' && t.down && !t.done) { t.done = true; w.events.push({ type: 'fizz', x: t.x, z: t.z }); }
  }
  function stepWorld(w, dt) {
    stepRain(w, dt); if (w.smokes?.length) { for (const s of w.smokes) { s.t += dt; s.r = ITEMS.smoke.r * Math.min(1, 0.2 + s.t / 0.9); } w.smokes = w.smokes.filter(s => s.t < ITEMS.smoke.life); }
    for (const t of w.things) {
      t.t += dt;
      if (!t.down) {
        t.vy -= 13 * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt; if (press(w, t, 0.08, who(w, t.by).team)) { t.vx *= -0.2; t.vz *= -0.2; }      // 木や壁に当たると、手前に落ちる
        if (!t.hit && foesOf(w, who(w, t.by)).some(d => hyp(t.x - d.x, t.z - d.z) < CFG.radius + 0.1 && t.y > d.y && t.y < d.y + 1.8)) { t.hit = true; t.vx *= -0.1; t.vz *= -0.1; if (t.kind === 'oil') t.y = levelAt(w, t.x, t.z); else t.t = Math.max(t.t, ITEMS.powder.fuse - ITEMS.powder.near); }      // 体に当たると、足元に落ちる
        if (t.y <= levelAt(w, t.x, t.z) + 0.06) { const r = hyp(t.x, t.z); if (r > w.arena) { t.x *= w.arena / r; t.z *= w.arena / r; } t.y = levelAt(w, t.x, t.z) + 0.06;
          if (t.kind === 'oil') { const g = ITEMS.oil, z = { id: w.nextId++, kind: 'oil', by: t.by, x: t.x, z: t.z, r: g.r, t: 0, life: g.life }; t.done = true; w.zones.push(z); w.events.push({ type: 'spill', x: t.x, z: t.z }); const lit = w.zones.find(q => q.kind === 'fire' && hyp(q.x - z.x, q.z - z.z) < q.r + z.r); if (lit) ignite(w, z, t.by); }
          else if (t.kind === 'smoke' && w.smokes) { t.done = true; w.smokes.push({ id: w.nextId++, x: t.x, z: t.z, r: 0.6, t: 0 }); w.events.push({ type: 'smoke', by: t.by, x: t.x, z: t.z }); }
          else if (Math.abs(t.vy) > 1.2) { t.vy *= -0.3; t.vx *= 0.45; t.vz *= 0.45; } else { t.down = true; t.vx = t.vz = 0; } }
      }
      if (t.kind === 'powder' && !t.done && (t.t >= ITEMS.powder.fuse || (t.down && w.zones.some(z => z.kind === 'fire' && hyp(z.x - t.x, z.z - t.z) < z.r)))) explode(w, t);
    }
    if (w.things.length) w.things = w.things.filter(t => !t.done);
    for (const z of w.zones) { z.t += dt; if (z.kind === 'fire') for (const q of w.zones) if (q.kind === 'oil' && hyp(q.x - z.x, q.z - z.z) < q.r + z.r * 0.8) ignite(w, q, z.by); }
    if (w.zones.length) w.zones = w.zones.filter(z => z.t < z.life);
    for (const f of w.all) {
      if (f.state === 'dead' || w.over) continue;
      for (const k of ['foodT', 'flintT', 'slipT']) f[k] = Math.max(0, f[k] - dt); for (const k in f.rites) if (f.rites[k] > 0) f.rites[k] = Math.max(0, f.rites[k] - dt);
      if (f.regenT > 0) { f.regenT -= dt; f.bank += f.regen * dt; const n = Math.floor(f.bank); f.bank -= n; f.hp = Math.min(f.stats.hp, f.hp + n); }
      for (const z of w.zones) { if (hyp(f.x - z.x, f.z - z.z) > z.r || hop(f) > 0.4) continue;
        if (z.kind === 'fire') { if (f.burnT <= 0) { f.burnTick = 0; if (f.state !== 'stagger' && !rooted(f)) stagger(f, 0.35); } f.burnT = BURN.left; f.burnBy = z.by; }
        else if (!knack(f).sure && !rooted(f) && f.slipT <= 0 && hyp(f.vx, f.vz) > 1.5) { const n = hyp(f.vx, f.vz); f.slipT = SLIP.rest; f.kx += f.vx / n * 5; f.kz += f.vz / n * 5; stagger(f, SLIP.time); f.slid = true; w.events.push({ type: 'slip', to: f.id }); } }
      if (f.burnT > 0) { f.burnT -= dt; f.burnTick -= dt; if (f.burnTick <= 0) { f.burnTick = BURN.every; wound(w, f, BURN.amount, 'fire', f.x, f.z + 1, f.burnBy); } }
    }
  }
  function resolve(w, a, d) {
    const ev = { by: a.id, to: d.id, dir: a.dir };
    const dx = d.x - a.x, dz = d.z - a.z, n = hyp(dx, dz) || 1, ux = dx / n, uz = dz / n;
    const facing = Math.abs(bearing(d, a)) * 180 / Math.PI <= CFG.guardArc;
    if (d.guard && facing && !(a.fx.mist > 0)) {
      if (d.canParry && d.guardT <= CFG.parryWindow) {
        stagger(a, CFG.parryStun); a.kx -= ux * 1.2; a.kz -= uz * 1.2;   // 反撃が届くよう、押し戻しは小さく
        d.lock = 0; d.dodgeCd = 0; d.riposte = CFG.parryStun;                  // 弾いた側は隙なしで動ける
        d.blocks = []; signal(w, d, a.id); w.events.push({ type: 'parry', ...ev }); return true;
      }
      d.blocks = d.blocks.filter(t => w.time - t < CFG.breakSpan); for (let i = 0; i < ((skillOf(a) || arm(a)).heavy || 1); i++) d.blocks.push(w.time);
      const g = skillOf(a) || a.jab ? {} : arm(a), broke = d.blocks.length >= CFG.breakCount, back = (!broke && g.shove || 2.2) * sway(d); d.kx += ux * back; d.kz += uz * back;      // 受けが崩れたときは、追い打ちが届くように、あまり飛ばさない
      if (g.chip) { ev.ux = ux; ev.uz = uz; ev.amount = Math.min(d.hp - 1, Math.max(1, Math.round(damage(g.power, atkOf(a), defOf(d), 1, SWING[a.dir].mult * (a.fx.dash > 0 ? FX.charge : 1), w.rng, 0).amount * g.chip))); if (ev.amount > 0) d.hp = Math.max(d.floor || 0, d.hp - ev.amount); }
      if (broke) {
        d.blocks = []; stagger(d, CFG.breakTime); w.events.push({ type: 'break', ...ev });
      } else { signal(w, d, a.id); w.events.push({ type: 'block', ...ev }); }
      return true;
    }
    const closing = (a.vx - d.vx) * ux + (a.vz - d.vz) * uz;
    const J = jabOf(a) || skillOf(a) || null, near = !J && n < arm(a).near; if (near) ev.near = true; if (a.jab) ev.jab = a.jab; if (a.skill) ev.feat = a.skill; if (a.skill === 'chain') ev.step = a.step;      // J: 武器によらず、決まった強さの技
    const r = damage((J || arm(a)).power, atkOf(a), defOf(d, false, a.fx.mist > 0), 1 + 0.3 * closing / CFG.speed, (J ? 1 : SWING[a.dir].mult * closeK(a, n)) * (a.fx.dash > 0 && !a.jab ? FX.charge : 1), w.rng, J ? 0 : arm(a).crit); if (!J && arm(a).fixed) Object.assign(r, { amount: arm(a).fixed, crit: false });
    d.hp = Math.max(d.floor || 0, d.hp - r.amount); a.hits++;
    const push = Math.max(3.4 * (J ? J.push : SWING[a.dir].push || 1), !J && arm(a).shove || 0) * sway(d); d.kx += ux * push; d.kz += uz * push;
    if ((a.dir === 'up' || J?.pop) && !steady(d)) d.vy = J?.pop || 3;
    hurt(w, a, d, J || arm(a));
    w.events.push({ type: fate(d), amount: r.amount, crit: r.crit, ux, uz, ...ev });
  }

  /* 入力: { mx, mz（右・前が+、-1〜1）, yaw, jump, pressed, released, guard, dodge, dir, combo } */
  function stepFighter(w, f, o, inp, dt) {
    f.t += dt; f.flinchT += dt; if (!['ready', 'strike', 'recover'].includes(f.state)) f.queueT += dt; f.comboT += dt; f.lock = Math.max(0, f.lock - dt); f.riposte = Math.max(0, f.riposte - dt); f.dodgeCd = Math.max(0, f.dodgeCd - dt); f.dodgeQ = Math.max(0, f.dodgeQ - dt);
    if (f.state === 'dead') { inp = {}; }
    if (inp.yaw !== undefined) f.yaw = inp.yaw;
    if (inp.pitch !== undefined) f.pitch = inp.pitch; f.slowT = Math.max(0, f.slowT - dt); for (const k in f.fx) if (f.fx[k] > 0) f.fx[k] = Math.max(0, f.fx[k] - dt);
    f.breath = Math.max(0, f.breath - dt);
    const g0 = arm(f); if (g0.load && !loaded(f) && ['idle', 'recover'].includes(f.state) && !f.guard) f.loads[f.weapon] = Math.min(1, f.loads[f.weapon] + dt / g0.load);
    if (inp.pressed && g0.shot && !loaded(f) && (1 - f.loads[f.weapon]) * g0.load > 0.5) w.events.push({ type: 'dry', by: f.id });

    if (inp.pressed) { f.wantReady = true; f.wantRelease = false; f.queueT = 0; }
    if (inp.released) f.wantRelease = true;
    if (f.state === 'stagger' && f.t >= f.stun) setState(f, 'idle');
    if (f.state === 'recover' && f.t >= restTime(f)) { if (f.skill === 'chain' && f.step < CHAIN.length - 1 && !w.over && !sealed(f) && !f.dodgeQ && !inp.dodge) link(w, f, f.step + 1); else setState(f, 'idle'); }
    // 持ち替え。斬っている間とよろめき中に押した分は、終わったら替える。押してあったクリックは、替えた後に出る
    if (inp.weapon) { f.swapTo = inp.weapon === f.weapon ? null : inp.weapon; f.swapT = 1; } else f.swapT -= dt;
    if (f.swapTo && f.swapT <= 0) f.swapTo = null;
    if (f.swapTo && (['idle', 'recover'].includes(f.state) || (f.state === 'ready' && f.dir === 'shoot'))) { if (f.state === 'ready') f.wantReady = f.wantRelease = false; f.weapon = f.swapTo; f.swapTo = null; f.windup = arm(f).windup; f.combo = 0; f.guard = false; f.queueT = 0; f.short = false; setState(f, 'swap'); w.events.push({ type: 'swap', by: f.id }); }
    if (f.state === 'swap' && f.t >= CFG.swap) setState(f, 'idle');
    // 道具。使い終わる前に斬られたり、回避や受けを出したりすると、使わずに終わる（数は減らない）
    if (inp.item) { const why = refuse(f, inp.item); if (why) w.events.push({ type: 'refuse', by: f.id, item: inp.item, why }); else { f.itemQ = inp.item; f.itemQT = 0.5; } } else f.itemQT -= dt;
    if (f.itemQ && (f.itemQT <= 0 || refuse(f, f.itemQ))) f.itemQ = null;      // 待っている間に使い切ったときも、ここで消える
    if (f.itemQ && (['idle', 'recover'].includes(f.state) || (f.state === 'ready' && f.dir === 'shoot'))) { f.using = f.itemQ; f.itemQ = null; f.guard = false; f.wantReady = f.wantRelease = false; setState(f, 'use'); w.events.push({ type: 'use', by: f.id, item: f.using }); }
    if (f.state === 'use' && f.t >= useTime(f)) { setState(f, 'idle'); useItem(w, f, f.using); }
    // 儀式。やり終える前に斬られたり、回避や受けを出したりすると、やり直しになる
    if (f.lead && f.kind === 'ashigaru' && f.state !== 'rite') f.solo = !partners(w, f).length;
    if (inp.rite) { const why = refuseRite(f, inp.rite); if (why && !(why === 'rest' && f.rites[inp.rite] < 0.4)) w.events.push({ type: 'refuse', by: f.id, rite: inp.rite, why }); else { f.riteQ = inp.rite; f.riteQT = 0.5; } } else f.riteQT -= dt;
    if (f.riteQ && f.riteQT <= 0) f.riteQ = null;
    if (f.riteQ && (['idle', 'recover'].includes(f.state) || (f.slid && f.riteQ === 'firm')) && !refuseRite(f, f.riteQ)) { if (f.slid) { f.kx *= 0.2; f.kz *= 0.2; }      // 油で滑っている途中でも、不動なら踏みとどまれる
      f.rite = f.riteQ; f.riteQ = null; f.guard = false; f.wantReady = f.wantRelease = false; setState(f, 'rite'); w.events.push({ type: 'rite', by: f.id, rite: f.rite }); }
    if (f.state === 'rite' && f.t >= castTime(f)) { setState(f, 'idle'); perform(w, f, f.rite); }
    // 和歌。詠み終わる前に斬られたり、回避や受けを出したりすると、詠めずに終わる（息継ぎはいらず、歌も替わらない）
    if (f.heldK !== inp.held) { f.heldK = inp.held; f.holdT = 0; } else if (inp.held !== undefined) f.holdT += dt;
    const keep = inp.held !== undefined && again(f, inp.held) ? inp.held : null;
    if (keep !== null && f.state === 'ready' && f.chant && f.chant.key === keep && !f.repeat) { f.chant = f.last[keep]; f.repeat = true; f.t = Math.min(f.t, readyTime(f) - 0.15); w.events.push({ type: 'again', by: f.id, key: keep, waka: WAKA.indexOf(f.chant) }); }
    if (inp.spell !== undefined) { const why = refuseSpell(f); if (why && !(why === 'rest' && f.breath < 0.4)) w.events.push({ type: 'refuse', by: f.id, spell: inp.spell, why }); else { f.spellQ = inp.spell; f.spellT = 0.5; } } else f.spellT -= dt;
    if (f.spellQ !== null && f.spellT <= 0) f.spellQ = null;
    if (keep !== null && f.spellQ === null && !inp.guard && !inp.dodge && !w.over && ['idle', 'recover'].includes(f.state) && !refuseSpell(f)) { f.spellQ = keep; f.spellT = 0.5; }
    if (f.spellQ !== null && ['idle', 'recover'].includes(f.state) && !refuseSpell(f)) { f.repeat = f.spellQ === keep; f.chant = f.repeat ? f.last[keep] : spellOf(f, f.spellQ); f.spellQ = null; f.guard = false; f.wantReady = f.wantRelease = f.counter = false; f.through = !!inp.guard; f.dir = 'shoot'; setState(f, 'ready'); w.events.push({ type: 'chant', by: f.id, waka: WAKA.indexOf(f.chant), key: f.chant.key, again: f.repeat }); }
    if (inp.pressed && (sealed(f) || jammed(f)) && w.time - (f.sealAt ?? -9) > 0.7) { f.sealAt = w.time; w.events.push({ type: 'refuse', by: f.id, why: sealed(f) ? 'seal' : 'jam' }); }      // 武器を封じられている
    // 早押しは覚えておく。斬っている間に押した分は必ず次の一撃になり、よろめき中や回避中の分は0.5秒まで有効
    if (f.wantReady && f.wantRelease && f.queueT > 0.5 && f.state !== 'ready') f.wantReady = f.wantRelease = false;

    // 回避: 入力の向き（なければ真後ろ）へ素早く滑る。斬っている最中とよろめき中は出せない
    if (inp.dodge) f.dodgeQ = 0.2;
    if (f.state === 'dodge' && f.t >= CFG.dodgeTime) setState(f, 'idle');
    if (f.dodgeQ > 0 && f.dodgeCd <= 0 && f.y <= f.g && ['idle', 'ready', 'recover', 'swap', 'use', 'rite'].includes(f.state)) {
      let dx = inp.mx || 0, dz = inp.mz || 0; if (!dx && !dz) dz = -1;
      const n = hyp(dx, dz), s = Math.sin(f.yaw), c = Math.cos(f.yaw); dx /= n; dz /= n;
      f.dodgeX = dx * c - dz * s; f.dodgeZ = -dx * s - dz * c;
      f.dodgeQ = 0; f.dodgeCd = CFG.dodgeRest; f.wantReady = f.wantRelease = false; setState(f, 'dodge');
      if (f.fx.brace > 0) { const e = foesOf(w, f).find(e => ['ready', 'strike'].includes(e.state) && e.dir !== 'shoot' && dist(e, f) < JAB.stab.reach); if (e) signal(w, f, e.id); }      // 斬りかかってきた敵から跳びのいたとき
      w.events.push({ type: 'dodge', by: f.id, side: dx });
    }

    // 振り終わりの隙は受けで打ち消せる（ただし次に斬れるまでの時間は縮まない）
    // 受けのキーを押したままでも、クリックしたら受けを解いて斬る。構えた後にキーを押し直せば、受けに切り替わる
    const guardNew = !!inp.guard && !f.guardKey; f.guardKey = !!inp.guard;
    const canGuard = f.state === 'idle' || f.state === 'ready' || (f.state === 'recover' && (f.skill !== 'chain' || guardNew || f.guard)) || ((f.state === 'use' || f.state === 'rite') && guardNew);
    if (guardNew || !inp.guard) f.through = false;
    const canFire = (!arm(f).shot || loaded(f)) && !sealed(f) && !jammed(f), strikingBack = (f.wantReady && canFire && f.state === 'idle' && f.lock <= 0) || (f.through && f.state === 'ready');
    const g = !!inp.guard && canGuard && !strikingBack;
    if (g && !f.guard) {
      f.canParry = inp.parry !== undefined ? inp.parry : f.guardOffT >= CFG.parryRest;
      f.guardT = 0;
      if (f.state !== 'idle') setState(f, 'idle');
      if (guardNew) f.wantReady = f.wantRelease = false;
    } else if (g) f.guardT += dt;
    if (!g) f.guardOffT = f.guard ? 0 : f.guardOffT + dt;
    f.guard = g;

    // 槍の連携での攻撃。構えて（ready）、少し置いて繰り出す
    if (inp.jab && f.state === 'idle' && f.fx.brace > 0 && !f.guard && !w.over) {
      f.jab = inp.jab; f.short = f.counter = f.wantReady = f.wantRelease = false; if (f.jab === 'sweep') f.back = !f.back; f.dir = f.jab === 'stab' ? 'thrust' : f.back ? 'back' : 'sweep'; setState(f, 'ready');      // 薙ぎ払いは、右からと左からを交互に
      f.jabbed = w.time; f.jabAt = w.time + lerp(...JAB.every, w.rng()); f.move = w.rng() < JAB.mix ? 'sweep' : 'stab';
    }
    if (f.state === 'idle' && !f.guard) {
      if (f.wantReady) {
        if (f.lock <= 0 && canFire) {
          f.wantReady = f.jab = false; f.counter = f.riposte > 0; f.riposte = 0; f.through = !!inp.guard;
          if (inp.combo) { if (f.comboT > CFG.comboRest) f.combo = 0; f.dir = comboDir(f.combo, f.comboT, f.weapon); }
          else f.dir = inp.dir || arm(f).combo[0];
          if (shoots(f)) f.dir = 'shoot';
          setState(f, 'ready');
        }
      }
      else f.wantRelease = false;
    }
    if (f.state === 'ready' && f.jab) {
      if (f.t >= readyTime(f)) { const g = jabOf(f); f.hitDone = f.stopped = false; f.struck = []; setState(f, 'strike'); f.kx -= Math.sin(f.yaw) * g.lunge; f.kz -= Math.cos(f.yaw) * g.lunge; w.events.push({ type: 'swing', by: f.id, dir: f.dir, jab: f.jab }); }
    } else if (f.state === 'ready') {
      if (inp.dir && f.dir !== 'shoot') f.dir = inp.dir;
      f.short = !!arm(f).haft && dist(f, o) < arm(f).near; if (f.short) f.dir = 'sweep';      // 近すぎる相手には、突かずに柄で素早く払って押し返す
      if ((f.chant || f.wantRelease) && f.t >= readyTime(f)) {
        f.wantRelease = f.wantReady; f.counter = f.jab = false; f.hitDone = f.stopped = false; f.struck = [];      // 構えの間に次を押していたら、その分は残す
        f.combo++; f.comboT = 0; setState(f, 'strike'); signal(w, f);
        if (f.dir === 'shoot') { f.hitDone = true; f.chant ? recite(w, f) : shoot(w, f); return move(w, f, inp, dt); }
        f.kx += -Math.sin(f.yaw) * 1.3; f.kz += -Math.cos(f.yaw) * 1.3;
        w.events.push({ type: 'swing', by: f.id, dir: f.dir });
      }
    } else if (f.state === 'strike') {
      const T = strikeTime(f), p0 = clamp((f.t - dt) / T, 0, 1), p1 = clamp(f.t / T, 0, 1);
      // 横に振る技は、通り道にいる敵をまとめて斬る。突きと縦の振りは1人だけ（侍の技の突きは、並んだ敵を貫く）。受けられたら、そこで刃が止まる
      const wide = f.skill || !['thrust', 'down', 'up'].includes(f.dir);
      if (!w.over && !f.stopped && (wide || !f.struck.length)) for (const e of foesOf(w, f).sort((p, q) => dist(f, p) - dist(f, q))) {
        if (f.struck.includes(e.id) || !sweepHits(f, e, p0, p1) || !free(w, f, e, SIGHT, -0.12)) continue; f.hitDone = true; f.struck.push(e.id);
        if (e.state === 'dodge' && e.t <= CFG.dodgeSafe) w.events.push({ type: 'evade', by: f.id, to: e.id, dir: f.dir });
        else { if (f.skill) { f.kx *= 0.3; f.kz *= 0.3; } if (resolve(w, f, e)) f.stopped = true; }      // 踏み込みは、相手に当たると止まる
        if (f.stopped || !wide || w.over || f.state !== 'strike') break;
      }
      if (p0 < 0.5 && p1 >= 0.5 && !(f.fx.mist > 0) && w.bars[f.team].length) {      // 刃が光の壁に当たった。音と火花のためだけの知らせ
        const r = (skillOf(f) || arm(f)).reach, q = { x: f.x - Math.sin(f.yaw) * r, z: f.z - Math.cos(f.yaw) * r }; let u = 2, hit = null; for (const b of w.bars[f.team]) { const v = meet(b, f.x, f.z, q.x, q.z); if (v < u) { u = v; hit = b; } }
        if (hit) w.events.push({ type: 'soak', wall: hit.id, by: f.id, dir: f.dir, x: lerp(f.x, q.x, u), y: 1.2 + f.y, z: lerp(f.z, q.z, u) });
      }
      if (f.state === 'strike' && f.t >= T) { setState(f, 'recover'); f.lock = restTime(f); }
    }

    move(w, f, inp, dt);
  }
  function move(w, f, inp, dt) {
    let mx = inp.mx || 0, mz = inp.mz || 0; const n = hyp(mx, mz); if (n > 1) { mx /= n; mz /= n; }
    const g = arm(f); let sp = CFG.speed * f.pace * (mz < 0 ? 0.8 : 1) * (f.slowT > 0 || f.mud ? FX.slow : 1) * (f.fx.haste > 0 ? FX.haste : 1) * (f.fx.dash > 0 ? FX.dash : 1) * (f.fx.firm > 0 ? FX.firm : 1) * (f.fx.brace > 0 && !f.lead ? JAB.run : 1) * (f.fx.zeal > 0 && !f.lead ? FX.surge : 1) * (1 - 0.35 * f.low) * (f.wade ? WADE : 1) * (g.loadMove && !loaded(f) ? g.loadMove : 1);
    if (f.guard) sp *= 0.5; else sp *= f.state === 'ready' && f.dir === 'shoot' ? g.move : { ready: 0.75, strike: 0.6, stagger: 0.15, use: 0.8, rite: ARTS[f.rite]?.move ?? 0.5, dead: 0 }[f.state] ?? 1;
    const s = Math.sin(f.yaw), c = Math.cos(f.yaw); if (w.land && (mx || mz)) { const q = hyp(mx, mz); sp *= clamp(1 - SLOPE.up * gradeAt(w, f.x, f.z, (mx * c - mz * s) / q, (-mx * s - mz * c) / q), SLOPE.min, SLOPE.max); }      // 登りは遅く、下りは少し速い
    const tx = (mx * c - mz * s) * sp, tz = (-mx * s - mz * c) * sp, k = 1 - Math.exp(-14 * dt), stand = f.y <= f.g;
    f.vx += (tx - f.vx) * k; f.vz += (tz - f.vz) * k;
    if (f.state === 'dodge') { const v = CFG.dodgeSpeed * (1 - 0.6 * clamp(f.t / CFG.dodgeTime, 0, 1)); f.vx = f.dodgeX * v; f.vz = f.dodgeZ * v; }
    { const v = stand ? hyp(f.vx, f.vz) : SWAY.hop; f.sway += (v - f.sway) * (1 - Math.exp(-(v > f.sway ? SWAY.up : SWAY.calm) * dt)); }
    const kd = Math.exp(-7 * dt); f.kx *= kd; f.kz *= kd;
    f.x += (f.vx + f.kx) * dt; f.z += (f.vz + f.kz) * dt;
    if (inp.jump && stand && f.state !== 'stagger' && f.state !== 'dodge') f.vy = 4.4;
    f.vy -= 13 * dt; f.y += f.vy * dt; if (!w.land && f.y <= 0) { f.y = 0; f.vy = 0; }
    press(w, f, CFG.radius + 0.1, f.team);
    const r = hyp(f.x, f.z); if (r > w.arena) { f.x *= w.arena / r; f.z *= w.arena / r; }
    if (w.land) { f.g = levelAt(w, f.x, f.z); if (f.y <= f.g || (stand && f.vy <= 0)) { f.y = f.g; f.vy = 0; } }      // 坂を下るときも、足は地面から離れない
    f.wade = f.y < 0.1 && inRiver(w, f); if (f.wade) f.burnT = 0;      // 川の中では遅くなるが、体についた火は消える
  }

  // 敵が使うときの、前ぶれの長さと休みの長さ（難易度の値に掛ける）。書いていない武器は1倍
  const TELL = { sickle: [0.85, 0.85], hoe: [1, 0.8], bow: [2, 1], gun: [2.3, 1], fan: [1.2, 1] };
  // foe: 敵として動かす。前ぶれを武器ごとに変え、放つ直前は狙いを止めて、動けばかわせるようにする
  function brain(level, arms, foe) { return { arms, foe: !!foe, duck: 0, err: [0, 0], lv: LEVELS[level], wait: null, side: 1, sideT: 0, mode: 'close', modeT: 0, seen: 'idle', guardT: 0, parry: false, lullT: 0, used: 0, busy: null }; }
  // 敵の大将が技か道具を使っているかを見て、終わってから lv.lull 秒の間は次を使わせない。途中で止められたら、使ったことにはせず、FLUB 秒でやり直せる。公家の和歌は攻撃そのものなので、数えない
  const FLUB = 0.5;
  function tally(b, f, w) {
    const now = f.state === 'rite' ? f.rite : f.state === 'use' ? f.using : null, was = b.busy; if (now && now !== was) b.had = f.items[now];
    if (was && was !== now) { const item = !(was in ARTS), done = item ? (f.items[was] || 0) < b.had : f.rites[was] > 0; b.last = done ? was : null; b.lullT = w.time + (done ? b.lv.lull : FLUB); if (done && item) b.used++; } b.busy = now;
  }
  const resting = (b, w) => b.foe && w.time < b.lullT;
  /* 合戦。大将の後ろ盾になる足軽の数と、その動かし方 */
  // 足軽の頭脳。両軍とも同じ強さで、大将よりゆっくり突く。pace は足の速さの割合（隊列がばらけないように抑える）
  const SIZE = { min: 3, max: 20, row: 8 };      // 合戦で選べる、片方の軍の足軽の数。row: 始まりのときに、横1列に並ぶ最大の人数。それより多ければ、後ろに列を重ねる
  const CREW = { windup: 0.7, guard: 0.2, parry: 0, rest: [0.9, 1.9], aim: 0.06, wary: 0.6, still: 0.3, lead: 0.4, pace: 0.7, gang: 2, awe: 1.8, zeal: 0.6, mob: 2, pack: 3, near: 3.6, late: 22, hunt: 7 };
  const mates = (w, f, o) => w.all.filter(m => m !== f && m.team === f.team && alive(m) && m.mind?.mark === o.id);
  const mateN = (w, f, o) => { let n = 0; for (const m of w.all) if (m.team === f.team && m !== f && m.mind?.mark === o.id && alive(m)) n++; return n; };      // mates の人数だけ
  // 狙う相手を選ぶ。近い敵がよいが、味方がもう向かっている敵は後回しにする。大将は相手の大将を、足軽は飛び道具の使い手を優先する
  function target(w, f, b, dt) {
    const now = b.mark && w.all.find(o => o.id === b.mark); b.markT = (b.markT ?? 0) - dt; if (now && alive(now) && b.markT > 0) return now;
    b.markT = 0.5 + w.rng() * 0.5; let best = chief(w, f), min = 1e9;
    for (const o of foesOf(w, f)) { const v = dist(f, o) + (f.lead ? (o.lead ? -3 : 0) : mateN(w, f, o) * (o.lead ? 2.8 : 1.7) - (o.lead && arm(o).range ? CREW.hunt : 0)) - (o === now ? 1.2 : 0); if (v < min) { min = v; best = o; } }
    b.mark = best.id; return best;
  }
  // 槍の連携での、足軽の頭脳。ふだんは大将のまわりの決まった位置（slot）に付き、大将が動けば付いていく。近くに敵が来れば、自分から踏み込んで払い、また元の位置へ戻る
  function rank(w, f, dt) {
    const l = f.team ? w.b : w.a, s = Math.sin(l.yaw), c = Math.cos(l.yaw), h = JAB.ahead - (Math.abs(f.slot) - 1) * JAB.back, e = prey(w, f, l), d = e ? dist(f, e) || 1 : 9, on = f.jab && (f.state === 'ready' || f.state === 'strike');      // on: 構えてから振り終わるまで。この間は、元の位置へ戻らない
    let x = l.x + c * f.slot * JAB.gap - s * h, z = l.z - s * f.slot * JAB.gap - c * h;
    if (l.call && l.call.t > f.heard) { f.heard = l.call.t; if (w.time - l.call.t < JAB.keep) f.jabAt = Math.min(f.jabAt, Math.max(w.time + JAB.lag * (f.slot < 0 ? -2 * f.slot - 1 : 2 * f.slot), f.jabbed + JAB.least)); }
    const wait = f.team && e?.lead && w.all.filter(m => m !== f && m.team === f.team && m.jab && (m.state === 'ready' || m.state === 'strike')).length >= JAB.mob;      // 敵の足軽は、自分へは2人ずつしか攻めかからない
    if (e && (on || !wait && w.time > f.jabAt - JAB.early)) { const r = JAB[on ? f.jab : f.move].close; x = e.x + (f.x - e.x) / d * r; z = e.z + (f.z - e.z) / d * r; const q = hyp(x - l.x, z - l.z); if (q > JAB.leash) { x = l.x + (x - l.x) * JAB.leash / q; z = l.z + (z - l.z) * JAB.leash / q; } }
    for (const m of w.all) if (m !== f && !m.lead && m.team === f.team && alive(m)) { const q = dist(f, m); if (q < 1) { x += (f.x - m.x) / (q || 1) * (1 - q); z += (f.z - m.z) / (q || 1) * (1 - q); } }      // 重ならないように、間を空ける
    const dx = x - f.x, dz = z - f.z, n = hyp(dx, dz) || 1, v = clamp(n * 2.5 - 0.1, 0, 1), want = e ? Math.atan2(f.x - e.x, f.z - e.z) : l.yaw, turn = f.state === 'strike' ? 2 : 9, yaw = wrap(f.yaw - clamp(wrap(f.yaw - want), -turn * dt, turn * dt)), S = Math.sin(yaw), C = Math.cos(yaw);
    const inp = { yaw, mx: (dx * C - dz * S) / n * v, mz: (-dx * S - dz * C) / n * v }; if (e && !wait && f.state === 'idle' && w.time >= f.jabAt && !sealed(f) && d <= JAB[f.move].close + 0.45 && Math.abs(wrap(yaw - want)) < 0.35 && free(w, f, e, SIGHT, -0.12)) inp.jab = f.move;
    return steer(f.mind, f, e || l, w, inp, dt, true);
  }
  function soldier(w, f, dt) {
    const b = f.mind; if (!b || w.over || !alive(f)) return {};
    if (f.fx.brace > 0 && f.slot) { const inp = rank(w, f, dt); return w.zones.length || w.things.length ? avoid(b, f, w.rng, inp, w) : inp; }
    if (b.idle && !(f.fx.zeal > 0)) return {}; const o = target(w, f, b, dt), zeal = f.fx.zeal > 0; if (!alive(o)) return {};      // idle: 練習場の味方。鬨の声の間だけ戦う
    const inp = decide(b, f, o, w.rng, dt), d = dist(f, o), pals = mates(w, f, o);
    if (inp.pressed && zeal) b.wait *= CREW.zeal; else if (inp.pressed && o.lead) b.wait *= CREW.awe;      // 大将が相手だと腰が引けて、間があく
    // 1人の敵に、いちどに突きかかるのは1人だけ。3人目からは、少し離れて順番を待つ。鬨の声の間は、いちどに mob 人までが突きかかり、pack 人までが囲む
    if (inp.pressed && (f.team ? [...pals, w.b] : pals).filter(m => (m.state === 'ready' || m.state === 'strike') && dist(m, o) < 4).length >= (zeal ? CREW.mob : 1)) { delete inp.pressed; b.wait = 0.3 + w.rng() * 0.6; }
    if (pals.filter(m => dist(m, o) < d).length >= (zeal ? CREW.pack : CREW.gang) && f.state === 'idle') { delete inp.pressed; inp.mz = clamp((d - 4.6) * 1.6, -0.8, 1); }
    let ax = 0, az = 0; for (const m of w.all) if (m !== f && m.team === f.team && alive(m)) { const e = dist(f, m); if (e < 1.5) { ax += (f.x - m.x) / (e || 1) * (1.5 - e); az += (f.z - m.z) / (e || 1) * (1.5 - e); } }      // 味方とは少し間を空ける
    if (ax || az) { const s = Math.sin(f.yaw), c = Math.cos(f.yaw); inp.mx = (inp.mx || 0) + (ax * c - az * s) * 1.4; inp.mz = (inp.mz || 0) + (-ax * s - az * c) * 1.4; }
    steer(b, f, o, w, inp, dt);
    return w.zones.length || w.things.length ? avoid(b, f, w.rng, inp, w) : inp;
  }
  // 敵の大将は、はじめは足軽の後ろに控える。近寄られるか、手下が半分になるか、しばらくたつと出てくる
  function holding(w, f) {
    if (f.out || !f.team) return false; const crew = w.all.filter(m => m.team === f.team && !m.lead);
    f.out = !crew.length || w.time > CREW.late || f.hp < f.stats.hp || crew.filter(alive).length <= crew.length / 2 || foesOf(w, f).some(o => dist(o, f) < CREW.near); return !f.out;
  }
  // 落ちている包みを拾いに行く。傷ついて食べ物がないときは少し遠くても、そうでなければ近くにあって手が空いているときだけ
  function forage(b, f, o, rng, dt, w, inp) {
    if (!['idle', 'recover'].includes(f.state) || f.guard || b.guardT > 0) return; const hungry = f.hp < f.stats.hp * 0.65 && !count(f.items, true), d = dist(f, o); let best = null, min = hungry ? 7 : 3;
    for (const l of w.loot) { if (l.t < LOOT.wait || !wants(f, l)) continue; const e = dist(f, l); if (hungry && !count(l.items, true)) continue; if (e < min && (hungry ? e < dist(o, l) + 0.5 : d > 3.4)) { b.spot ??= {}; if (b.spot[l.id] ??= rng() < 0.35 + b.lv.wary * 0.7) { min = e; best = l; } } }
    if (!best) return; const ax = best.x - f.x, az = best.z - f.z, n = hyp(ax, az) || 1, s = Math.sin(f.yaw), c = Math.cos(f.yaw); inp.mx = (ax * c - az * s) / n; inp.mz = (-ax * s - az * c) / n; if (d > 2.6) delete inp.pressed;
  }
  function think(b, f, o, rng, dt, w) {
    if (w && b.foe) tally(b, f, w); const army = w && w.all.length > 2; if (army) o = target(w, f, b, dt); if (w && f.kind === 'kuge') shelter(b, f, o, rng, w); const inp = decide(b, f, o, rng, dt); if (b.cue) { if (w) w.events.push({ type: 'read', by: f.id, to: o.id, how: b.cue }); b.cue = null; } const back = army && holding(w, f); if (back) { b.chase = 0; inp.mz = Math.min(0, inp.mz || 0); inp.mx = (inp.mx || 0) * 0.5; if (inp.mz < 0) inp.mz *= 0.4; } if (w && f.state !== 'dead' && o.state !== 'dead' && !(f.kind === 'noumin' && pray(b, f, o, rng, dt, w, inp)) && !(f.kind === 'ashigaru' && command(b, f, o, rng, dt, w, inp)) && !(f.kind === 'samurai' && boast(b, f, o, rng, dt, w, inp)) && (b.foe || b.tools)) scheme(b, f, o, rng, dt, w, inp); if (w && w.loot.length && !back && !w.over && !inp.item && !inp.rite && f.state !== 'rite' && alive(f)) forage(b, f, o, rng, dt, w, inp);
    if (w) steer(b, f, o, w, inp, dt, back);
    return w && (w.zones.length || w.things.length) && f.state !== 'dead' ? avoid(b, f, rng, inp, w) : inp; }
  /* 公家の頭脳が、自分の光の壁を盾にする。cover: 相手との間に壁があるか  den: 隠れる場所。壁をはさんで相手の反対側で、相手が回り込んでくれば、壁を通り抜けた向こう側に変わる
     盾にして動くかどうかは、壁を立てるたびに難易度で決まる（しなければ、立てるだけ） */
  const DEN = { off: 1.1, near: 6.5, far: 5 };      // off: 壁から離れて立つ距離  near: 相手がこれより近ければ隠れる  far: これより遠い壁へは戻らない
  function shelter(b, f, o, rng, w) {
    b.cover = false; b.den = null; let min = DEN.far; for (const k of w.walls) {
      if (k.by !== f.id) continue; if (meet(k, f.x, f.z, o.x, o.z) <= 1) b.cover = true; const n = dist(f, k); b.shy ??= {}; if (n >= min || !(b.shy[k.id] ??= rng() < b.lv.wary)) continue;
      const [u, v] = inWall(k, o.x, o.z), side = v > 0 ? -1 : 1, q = clamp(-u * 0.4, -k.hx * 0.6, k.hx * 0.6), r = side * DEN.off; min = n; b.den = { x: k.x + q * k.c + r * k.s, z: k.z + r * k.c - q * k.s };
    }
    if (b.den && dist(f, o) > DEN.near && !arm(o).range) b.den = null;
  }
  const hide = (b, f, inp) => { const x = b.den.x - f.x, z = b.den.z - f.z, n = hyp(x, z) || 1, v = clamp(n * 2.5 - 0.2, 0, 1), yaw = inp.yaw ?? f.yaw, s = Math.sin(yaw), c = Math.cos(yaw); inp.mx = (x * c - z * s) / n * v; inp.mz = (-x * s - z * c) / n * v; };
  // 農民の頭脳が、儀式を選ぶ。どれを行うかを決めたら true（その間は、斬りかかりも道具もなし）
  function pray(b, f, o, rng, dt, w, inp) {
    const calm = () => { for (const q of ['pressed', 'weapon', 'dodge', 'guard', 'parry']) delete inp[q]; return true; };
    if (f.state === 'rite') { inp.mz = f.rite === 'torch' ? 0.5 : -0.7; inp.mx = b.side * 0.4; return calm(); }
    b.riteT = (b.riteT ?? 0.3 + rng() * 0.8) - dt; if (f.state !== 'idle' || f.guard || b.guardT > 0 || hop(f) > 0 || b.riteT > 0 || resting(b, w)) return false; b.riteT = 0.2;
    const can = k => !refuseRite(f, k), foes = foesOf(w, f).map(e => dist(e, f)), d = Math.min(...foes), mob = foes.filter(e => e < RITES.torch.r - 0.4).length, keen = 0.3 + b.lv.wary * 0.6;
    const safe = d > 3.3 || (o.state === 'stagger' && o.stun - o.t > 0.6 && d === dist(f, o)), lost = palsOf(w, f, RITES.dance.r).reduce((n, m) => n + Math.min(RITES.dance.heal, m.stats.hp - m.hp), 0), fire = w.zones.some(z => z.kind === 'fire' && hyp(z.x - f.x, z.z - f.z) < z.r + 1); let k = null;
    b.save = b.foe && can('torch') && d < 6.5;      // もうすぐ囲まれる。虫送りに備えて、ほかの儀式や投げる道具を控える
    if (can('torch') && mob && (d > 1.7 || mob > 1) && rng() < keen * (mob > 1 || ailing(f) ? 0.9 : 0.5)) k = 'torch';
    else if (d > 2.6 && arm(o).load && can('rain') && !(w.rain > 0) && rng() < keen) k = 'rain';      // 火縄銃が相手なら、まず雨
    else if (!b.save && (safe || d > 2.7) && can('dance') && lost > RITES.dance.heal * (b.foe ? 1.6 : 0.8) && rng() < keen) k = 'dance';      // 敵は、だいぶ減ってから踊る。待ち時間を、囲まれたときの虫送りに残す
    else if (!b.save && safe && can('oath') && d < 11 && (b.vow ??= !b.foe || rng() < 0.45) && rng() < keen) k = 'oath';
    else if ((!b.save || f.burnT > 1) && safe && can('rain') && !(w.rain > 0) && (f.burnT > 1 || fire || rng() < (b.foe ? 0.08 : 0.25)) && rng() < keen) k = 'rain';
    if (k) { b.riteT = k === 'torch' ? 0.1 : 0.8 + rng() * 1.2; inp.rite = k;      // 虫送りで押し返したら、すぐ次を考える
      return calm(); }
    if (!safe && rng() < keen * (can('dance') && lost > RITES.dance.heal ? 0.3 : can('oath') ? 0.12 : 0)) { b.mode = 'back'; b.modeT = 1.2; if (f.dodgeCd <= 0) { calm(); inp.dodge = true; inp.mx = b.side * 0.3; inp.mz = -1; } }      // 近すぎるときは、跳びのいて間を作る
    return false;
  }
  // 足軽の大将の頭脳が、戦法を選ぶ。どれを使うかを決めたら true
  function command(b, f, o, rng, dt, w, inp) {
    const calm = () => { for (const q of ['pressed', 'weapon', 'dodge', 'guard', 'parry']) delete inp[q]; return true; }, d = dist(f, o); f.slowHand = !!b.foe;
    if (f.skill === 'chain') { inp.mz = d > 1.7 ? 1 : 0; inp.mx = 0; return calm(); }
    if (f.state === 'rite') {
      if (f.rite === 'brace') { inp.mz = d > 2 ? 0.7 : 0; inp.mx = 0; if (f.solo && f.t > castTime(f) - b.lv.still * 0.5) inp.yaw = f.yaw; return calm(); }
      if (f.rite !== 'stone') { inp.mz = f.rite === 'dash' ? inp.mz : d < 5 ? -0.7 : 0; return calm(); }
      if (f.t > castTime(f) - b.lv.still * 0.5) { inp.yaw = f.yaw; inp.pitch = f.pitch; return calm(); }      // 投げる直前は狙いを止める
      const g = TACTICS.stone.shot, T = d / g.speed, L = (T + castTime(f) - f.t) * b.lv.lead; inp.yaw = wrap(f.yaw - clamp(wrap(f.yaw - Math.atan2(f.x - o.x - o.vx * L, f.z - o.z - o.vz * L)) + b.slant, -6 * dt, 6 * dt)); inp.pitch = Math.atan2(o.y + 1.2 - EYE - f.y + 0.5 * g.g * T * T, d); return calm();
    }
    b.artT = (b.artT ?? 0.4 + rng() * 0.8) - dt; if (f.state !== 'idle' || f.guard || b.guardT > 0 || hop(f) > 0 || b.artT > 0 || resting(b, w)) return false; b.artT = 0.2;
    const can = k => !refuseRite(f, k), foes = foesOf(w, f), min = Math.min(...foes.map(e => dist(e, f))), pals = palsOf(w, f, TACTICS.cheer.r).filter(m => !m.lead), keen = (0.3 + b.lv.wary * 0.6) * (b.foe && !pals.length ? b.lv.alone : 1), seen = free(w, f, o);
    const busy = (o.state === 'ready' && o.dir === 'shoot') || o.state === 'rite' || o.state === 'use', open_ = ['recover', 'stagger', 'use', 'rite'].includes(o.state); let k = null;
    b.plan ??= rng() < 0.6; b.save = b.foe && b.plan && pals.length > 1 && f.rites.cheer <= 0 && w.time > b.lv.cry - b.lv.lull && w.time < b.lv.cry + 5;      // 鬨の声の頃合いが近い。ほかの技や道具で、待ち時間を使ってしまわない。狙うかどうかは、合戦ごとに決める
    if (can('stone') && seen && !b.save && d > (b.foe ? 4 : 2) && d < 12 && rng() < (busy ? keen * 0.8 : (0.04 + b.lv.wary * 0.08) * (b.foe ? 0.3 : 1))) { k = 'stone'; b.slant = (rng() - 0.5) * 2 * b.lv.aim; }      // 敵の大将は、間近では投げない。全部当たると、公家が一度に体力の8割を失う
    else if (can('brace') && seen && (f.solo ? d > 1 && d < CHAIN[0].reach + 0.5 && !o.guard && rng() < keen * (open_ ? 0.8 : 0.22) : d < 3.6 && rng() < keen * 0.5)) k = 'brace';      // 味方がいれば、斬り合いが始まったら呼ぶ。1人なら、間合いに入った隙に四連続技を出す
    else if (can('cheer') && min > 4 && f.fx.brace <= 0 && (!b.foe || !pals.length || w.time > b.lv.cry) && (pals.length ? pals.filter(m => foes.some(e => dist(e, m) < 9)).length * 2 >= pals.length : d < 9) && rng() < keen * 0.5) k = 'cheer';
    else if (can('dash') && !b.save && ((d > 4.5 && (arm(o).range || ((b.chase || 0) > 0.6 && !(b.arms || []).some(m => WEAPONS[m].range)))) || (f.hp < f.stats.hp * 0.45 && d < 3.2 && count(f.items, true) > 0)) && rng() < keen) { k = 'dash'; if (d < 4) { b.mode = 'back'; b.modeT = 1.6; } }      // 飛び道具の相手へ詰める。傷ついたら、離れて食べる。逃げる相手には、弓か銃があればそちらを使う
    if (!k) return false; b.artT = 0.5 + rng() * 0.8; inp.rite = k; return calm();
  }
  // 侍の頭脳が、武芸を選ぶ。どれを使うかを決めたら true
  function boast(b, f, o, rng, dt, w, inp) {
    const calm = () => { for (const q of ['pressed', 'weapon', 'dodge', 'guard', 'parry']) delete inp[q]; return true; }, d = dist(f, o); f.slowHand = !!b.foe;
    if (f.state === 'rite') {
      if (FEATS[f.rite].strike) { inp.mz = d > 1.8 ? 1 : 0; inp.mx = 0; if (f.t > castTime(f) - b.lv.still * 0.5) inp.yaw = f.yaw; } else { inp.mz = f.rite === 'firm' ? 0.4 : 0; inp.mx = 0; }      // 抜く直前は狙いを止める
      return calm();
    }
    b.artT = (b.artT ?? 0.4 + rng() * 0.8) - dt; if (f.state !== 'idle' || f.guard || b.guardT > 0 || hop(f) > 0 || b.artT > 0 || resting(b, w)) return false; b.artT = 0.2;
    b.plan ??= rng() < 0.6; b.save = b.foe && b.plan && d < 9;      // 道具から入る合戦と、武芸で攻める合戦がある
    const can = k => !refuseRite(f, k), foes = foesOf(w, f), gaps = foes.map(e => dist(e, f)), within = r => gaps.filter(g => g < r).length, sore = f.flinchT < 1.3, keen = (0.3 + b.lv.wary * 0.6) * (b.foe ? b.lv.show * (w.all.some(e => e !== f && e.team === f.team && alive(e)) ? 1 : 0.4) : 1);
    const open_ = ['recover', 'stagger', 'use', 'rite'].includes(o.state); let k = null;
    const cut = !arm(f).range && d > 1 && !o.guard && free(w, f, o) && rng() < keen * (open_ ? 0.8 : 0.22), far = farOf('thrust') - 0.5;      // 近くて囲まれているなら居合、離れているなら突き
    if (cut && d < farOf('iai') && can('iai') && (d < 2.4 || !can('thrust') || within(3.4) > 1)) k = 'iai'; else if (cut && d > 1.6 && d < far && can('thrust')) k = 'thrust';
    else if (can('roar') && (within(FEATS.roar.r - 1) > 2 || (within(3) > 1 && sore) || (within(2.4) && sore && f.hp < f.stats.hp * 0.6)) && rng() < keen * 0.6) k = 'roar';
    else if (can('firm') && within(3.2) && (sore || within(3.6) > 1) && f.hp > f.stats.hp * 0.3 && rng() < keen * 0.3) k = 'firm';
    if (!k) return false; b.artT = 0.5 + rng() * 0.8; inp.rite = k; return calm();
  }
  // 敵が道具を使う判断。使ったあとはしばらく間をおく（lv.bag 秒）
  function scheme(b, f, o, rng, dt, w, inp) {
    f.slowHand = !!b.foe; b.itemT = (b.itemT ?? 0.4 + rng() * 1.2) - dt; const d = dist(f, o);
    if (f.state === 'use') {
      const g = ITEMS[f.using]; if (g.food) { inp.mz = -0.8; inp.mx = b.side * 0.4; return; }
      inp.mx = inp.mz = 0; if (!g.throws) return; if (f.t > useTime(f) - b.lv.still) { inp.yaw = f.yaw; inp.pitch = f.pitch; return; }      // 投げる直前は狙いを止める
      const L = (useTime(f) - f.t + clamp(d / 11, 0.3, 0.75)) * b.lv.lead, x = o.x + o.vx * L - f.x, z = o.z + o.vz * L - f.z, D = hyp(x, z) + b.miss - (g.fuse ? 0.5 : 0);      // 火薬は少し手前に転がす
      inp.yaw = wrap(f.yaw - clamp(wrap(f.yaw - Math.atan2(-x, -z)), -6 * dt, 6 * dt)); inp.pitch = lob(w, f, inp.yaw, clamp(D, 1.4, 7.8)); return;
    }
    if (o.slipT > SLIP.rest - 0.2 && o.state === 'stagger') { b.wait = Math.min(b.wait, 0); b.mode = 'close'; }      // 滑った相手には、すぐ斬りかかる
    const chain = b.foe && b.last === 'oil', wait = resting(b, w); if (f.state !== 'idle' || f.guard || b.guardT > 0 || hop(f) > 0 || b.itemT > 0 || (wait && !chain)) return; b.itemT = 0.25;      // chain: 自分がまいた油に火をつける続き技だけは、待たず、回数の上限も超えてよい
    const has = k => !refuse(f, k) && (!b.foe || (k === 'flint' && chain) || (!wait && b.used < b.lv.uses && !(b.save && ITEMS[k].throws))), lost = f.stats.hp - f.hp, food = has('hyoro') ? 'hyoro' : has('hoshii') ? 'hoshii' : null, near = (z, p, r) => hyp(z.x - p.x, z.z - p.z) < r; let k = null;
    if ((f.burnT > 0.8 || f.slowT > 2 || f.fx.weak > 3 || f.fx.frail > 3 || f.fx.seal > 1) && has('ume') && rng() < b.lv.wary) k = 'ume';
    else if (lost > f.stats.hp * 0.35 && food) { if (d > 2.9 || (o.state === 'stagger' && o.stun - o.t > 0.5)) k = food; else if (rng() < b.lv.wary * 0.5) { b.mode = 'back'; b.modeT = 1.2; if (f.dodgeCd <= 0 && rng() < 0.6) { inp.dodge = true; inp.mx = 0; inp.mz = -1; delete inp.pressed; } return; } }      // 間を空けてから食べる
    if (!k && lost > 40 && d > 2.4 && has('ume')) k = 'ume';
    if (!k && has('flint') && w.zones.some(z => z.kind === 'oil' && near(z, o, z.r + 0.3) && near(z, f, z.r + ITEMS.flint.reach - 0.3) && !near(z, f, z.r + 0.4))) k = 'flint';
    if (!k && !wait && has('flint') && d < 1.75 && rng() < b.lv.wary * 0.45) k = 'flint';
    if (!k && d > 2.3 && d < 7.5 && !w.things.length && rng() < 0.3 + b.lv.wary * 0.6) { const oily = w.zones.some(z => near(z, o, z.r + 1)); k = has('powder') && d > 2.8 && (oily || !has('oil') || rng() < 0.5) ? 'powder' : has('oil') && !oily && !rooted(o) ? 'oil' : null; }      // 不動の相手に、油は投げない
    if (!k) { if (d < 2.3 && (has('oil') || has('powder')) && rng() < b.lv.wary * 0.12) { b.mode = 'back'; b.modeT = 1; if (f.dodgeCd <= 0) { inp.dodge = true; inp.mx = b.side * 0.4; inp.mz = -1; delete inp.pressed; } } return; }      // 近すぎるときは、跳びのいて間を作る
    b.itemT = lerp(b.lv.bag[0], b.lv.bag[1], rng()) * clamp(5 / Object.values(f.items).reduce((x, y) => x + y, 0), 0.35, 1);      // 多く持っているほど、惜しまず使う
    if (k === 'oil' && has('flint')) b.itemT = 0.3; b.miss = (rng() - 0.5) * 32 * b.lv.aim; inp.item = k; for (const q of ['pressed', 'weapon', 'dodge']) delete inp[q];
  }
  // 火・油・火薬をよける。油と火薬に気づくかどうかは、難易度で変わる
  function avoid(b, f, rng, inp, w) {
    let ax = 0, az = 0, run = false; b.care ??= {};
    const away = (x, z, k, turn) => { const dx = f.x - x, dz = f.z - z, n = hyp(dx, dz) || 0.01; ax += (dx - dz * turn * b.side) / n * k; az += (dz + dx * turn * b.side) / n * k; };
    for (const z of w.zones) { const gap = hyp(f.x - z.x, f.z - z.z) - z.r, fire = z.kind === 'fire'; if (!fire && knack(f).sure) continue; b.care[z.id + z.kind] ??= rng() < (fire ? 0.97 : b.lv.wary); if (!b.care[z.id + z.kind] || gap > (fire ? 0.9 : 0.7)) continue; away(z.x, z.z, 1, gap < 0 ? 0 : 1.1); if (fire && gap < 0.05) run = true; }
    for (const t of w.things) { if (t.kind !== 'powder') continue; const r = b.care[t.id] ??= rng() < b.lv.wary ? 0.35 + rng() * 0.45 : 9, d = hyp(f.x - t.x, f.z - t.z); if (t.t < r || d > ITEMS.powder.r + 0.5) continue; away(t.x, t.z, 2, 0); if (d < ITEMS.powder.r - 0.4) run = true; }
    if (!ax && !az) return inp;
    const s = Math.sin(f.yaw), c = Math.cos(f.yaw), n = hyp(ax, az); inp.mx = (ax * c - az * s) / n; inp.mz = (-ax * s - az * c) / n;
    if (run) { inp.guard = false; if (f.dodgeCd <= 0) inp.dodge = true; } return inp;
  }
  /* 切り返し。休まず振り続ける相手は、3回目から拍子を読んで、弾くか、避けて斬り返す（lv.read は読める確率。敵の大将だけ）
     from: 何回目から読むか  more: 続けるほど、また一度読んだあとほど、読みやすくなる割合（cap 倍まで）  gap: 武器の1回分の時間に、これを足した間があけば、続けたとは数えない  inside: 槍を持って懐に入られているときの、読みやすさの割合（柄の打撃が速い分、慌てさせて釣り合いを取る） */
  const READ = { from: 3, more: 0.15, cap: 1.4, quick: 0.5, gap: 0.35, parry: 0.6, swift: 0.45, span: 1.1, inside: 0.75 };
  function foresee(b, f, o, rng, dt, inp, d) {
    const g = arm(o), beat = g.windup + g.strike + g.recover; if (b.rival !== o.id) { b.rival = o.id; b.heat = 0; b.gap = 9; }
    b.swiftT = Math.max(0, (b.swiftT || 0) - dt); if (o.state !== 'stagger' || b.swiftT <= 0) b.gap += dt;      // 切り返されてよろめいた後、すぐ振れば「続けた」と数える
    if (o.state === 'stagger' && b.swiftT > 0) { b.wait = 0; b.mode = 'close'; }
    if (o.state !== 'strike' || b.seen === 'strike' || o.dir === 'shoot' || o.skill === 'chain' || g.fixed || d > g.reach + 0.9) return false;
    b.heat = (b.gap < beat + READ.gap ? b.heat : 0) + Math.min(1, beat / 0.5); b.gap = 0;      // 鎌のように速い武器は、1回を軽く数える
    if (b.heat < READ.from - 0.01 || !['idle', 'ready', 'recover'].includes(f.state) || hop(f) > 0) return false;
    if (rng() >= b.lv.read * Math.min(READ.cap, 1 + READ.more * (b.heat - READ.from + (b.wise || 0))) * Math.min(1, READ.quick / beat) * (d < arm(f).full ? READ.inside : 1)) return false;      // 槍や鍬のように遅い武器は、もともと隙が大きいので読みにくくする
    const slip = f.dodgeCd <= 0 && rng() >= READ.parry; b.wise = Math.min(3, (b.wise || 0) + 1); b.swiftT = READ.span; b.wait = 0; b.mode = 'close'; b.cue = slip ? 'dodge' : 'parry';
    if (slip) { b.side = rng() < 0.5 ? -1 : 1; inp.dodge = true; inp.mx = b.side; inp.mz = arm(f).range ? -1 : 0.25; } else { b.guardT = 0.22; b.parry = true; inp.guard = inp.parry = true; }
    return true;
  }
  /* 追いつけない相手への飛び道具。敵の大将は、手に持つ武器のほかに弓か火縄銃も持っている。
     near: これより離れた相手を「追いつけない」と数える（m）  run: 相手が遠ざかる速さ（m/s）  calm: 相手が逃げるのをやめたとき、数えた時間が減る割合  range: 追うときに撃ち始める距離（m）
     learn: 逃げ続ける相手には、1本撃つごとに、先読みがこれだけ正確になる。逃げるのをやめれば、元に戻る */
  const SIDEARM = { samurai: 'bow', ashigaru: 'gun', noumin: 'bow' }, CHASE = { near: 4.5, run: 1, calm: 0.6, range: 26, learn: 0.07 };
  const kitOf = (kind, weapon) => WEAPONS[weapon].cast ? undefined : [weapon, WEAPONS[weapon].range ? 'katana' : SIDEARM[kind]];
  const farArm = b => b.arms && !WEAPONS[b.arms[0]].range ? b.arms.find(w => WEAPONS[w].range) : null;
  function chase(b, f, o, d, dt, inp) {
    const far = farArm(b); if (!far) return false; const away = ((o.x - f.x) * o.vx + (o.z - f.z) * o.vz) / (d || 1), limit = 2.6 - 1.6 * b.lv.wary;      // 難しいほど、早く見切りをつける
    b.chase = clamp((b.chase || 0) + (d > CHASE.near && (away > CHASE.run || (arm(o).range && d > 6)) ? dt : -dt * CHASE.calm), 0, limit + 0.8); if (!b.chase) b.track = 0;
    if (arm(f).range || b.chase < limit || f.state !== 'idle' || (f.wet && WEAPONS[far].load)) return false;
    inp.weapon = far; b.wait = 0.1; return true;
  }
  /* 道さがし。箱の形の障害物の角を結んだ網を、配置ごとに一度だけ作る。円い物（木や岩）は、歩きながら脇へよける
     光の壁があるあいだは、元の網から壁に切られた線を外し、壁の端を足した網を、組ごとに使う。壁は次々に立つので、全部の組み合わせは計算せず、聞かれるたびに1本だけ道を探す */
  const nets = new WeakMap(), BODY = CFG.radius + 0.14, PAD = BODY + 0.2, FAR = 1e8;
  const cut = (l, p, q, pad) => l.some(b => meet(b, p.x, p.z, q.x, q.z, pad) <= 1);
  const open = (w, p, q, pad = BODY, team = p.team) => !w.solids.some(b => thick(b) && meet(b, p.x, p.z, q.x, q.z, pad) <= 1) && !(team !== undefined && cut(w.bars[team], p, q, pad));
  const cornersOf = b => [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]) => { const u = i * (b.hx + PAD), v = j * (b.hz + PAD); return b.box ? { x: b.x + u * b.c + v * b.s, z: b.z + v * b.c - u * b.s } : { x: b.x + u, z: b.z + v }; });
  const stands = (w, p) => hyp(p.x, p.z) < w.arena - 0.2 && !w.solids.some(q => gapTo(q, p.x, p.z) < BODY);
  function net(w) {
    let n = nets.get(w.solids); if (n) return n; const pts = w.solids.filter(thick).flatMap(cornersOf).filter(p => stands(w, p));
    const N = pts.length, E = pts.map((p, i) => pts.map((q, j) => i === j ? 0 : open(w, p, q) ? dist(p, q) : 1e9)), D = E.map(l => l.slice()), to = pts.map((_, i) => pts.map((_, j) => j));
    for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (D[i][k] + D[k][j] < D[i][j]) { D[i][j] = D[i][k] + D[k][j]; to[i][j] = to[i][k]; }
    n = { pts, D, to, E }; nets.set(w.solids, n); return n;
  }
  function netAround(w, team) {
    if (w.nets[team]) return w.nets[team]; const bars = w.bars[team], base = net(w), old = base.pts.map((p, i) => i).filter(i => !bars.some(b => gapTo(b, base.pts[i].x, base.pts[i].z) < BODY));
    const pts = [...old.map(i => base.pts[i]), ...bars.flatMap(cornersOf).filter(p => stands(w, p) && !bars.some(q => gapTo(q, p.x, p.z) < BODY))], M = old.length;
    const E = pts.map(() => new Array(pts.length).fill(1e9)); for (let i = 0; i < pts.length; i++) for (let j = 0; j < i; j++) E[i][j] = E[j][i] = i < M ? (base.E[old[i]][old[j]] < FAR && !cut(bars, pts[i], pts[j], BODY) ? base.E[old[i]][old[j]] : 1e9) : open(w, pts[i], pts[j], BODY, team) ? dist(pts[i], pts[j]) : 1e9;
    return w.nets[team] = { pts, E };
  }
  function route(w, f, o) {      // f から o へ行くとき、まず向かう所
    if (open(w, f, o)) return o; const bars = w.bars[f.team]; if (bars.length) return around(w, f, o); const { pts, D, to } = net(w), A = [], B = []; pts.forEach((p, i) => { if (open(w, f, p, BODY - 0.1)) A.push(i); if (open(w, p, o, BODY - 0.1)) B.push(i); });
    let best = null, min = FAR; for (const i of A) for (const j of B) { const v = dist(f, pts[i]) + D[i][j] + dist(pts[j], o); if (v < min) { min = v; best = [i, j]; } }
    if (!best) return null; const [i, j] = best; return dist(f, pts[i]) > 0.55 ? pts[i] : i === j ? o : pts[to[i][j]];
  }
  function around(w, f, o) {      // 光の壁があるとき。o から逆にたどって、近い順に広げる
    const { pts, E } = netAround(w, f.team), N = pts.length, V = pts.map(p => open(w, p, o, BODY - 0.1, f.team) ? dist(p, o) : 1e9), next = new Array(N).fill(-1), done = new Array(N).fill(false);
    for (let n = 0; n < N; n++) { let k = -1; for (let i = 0; i < N; i++) if (!done[i] && V[i] < FAR && (k < 0 || V[i] < V[k])) k = i; if (k < 0) break; done[k] = true; for (let i = 0; i < N; i++) if (E[k][i] + V[k] < V[i]) { V[i] = E[k][i] + V[k]; next[i] = k; } }
    let k = -1, min = FAR; for (let i = 0; i < N; i++) { const v = dist(f, pts[i]) + V[i]; if (v < min && open(w, f, pts[i], BODY - 0.1)) { min = v; k = i; } }
    return k < 0 ? null : dist(f, pts[k]) > 0.55 ? pts[k] : next[k] < 0 ? o : pts[next[k]];
  }
  const spot = (b, w, f, o, dt) => { b.eyeT = (b.eyeT || 0) - dt; if (b.eyeT <= 0 || b.eyeO !== o.id) { b.eyeT = 1 / 30; b.eyeO = o.id; b.eye = free(w, f, o); } return b.eye; };      // 足軽が相手を見通せるか。人数が多いので、1秒に30回だけ調べる
  // 頭脳が決めた動きを、障害物に合わせて直す。見えない相手には回り込み、目の前の木や岩は脇へよける。hold なら自分からは近づかない
  function steer(b, f, o, w, inp, dt, hold) {
    if (!(w.solids.length || w.bars[f.team].length) || !alive(f) || w.over) return inp; const seen = f.lead ? free(w, f, o) : spot(b, w, f, o, dt), d = dist(f, o);
    if (!seen) { delete inp.pressed; if (inp.spell < 2) delete inp.spell; if (inp.item && ITEMS[inp.item].throws) delete inp.item; if (inp.released && f.state === 'ready' && f.t < readyTime(f) + 1.5) inp.released = false; }
    if (f.state === 'dodge' || inp.dodge) return inp;
    let s = Math.sin(inp.yaw ?? f.yaw), c = Math.cos(inp.yaw ?? f.yaw), dx = (inp.mx || 0) * c - (inp.mz || 0) * s, dz = -(inp.mx || 0) * s - (inp.mz || 0) * c, go = hyp(dx, dz);
    const lost = !seen || (d > 1.2 && inp.mz > 0.3 && !open(w, f, o)), chaseIt = lost && !hold && !(b.mode === 'back' && b.modeT > 0 && d < 5) && f.state !== 'rite' && !(f.state === 'use' && ITEMS[f.using].food);
    if (chaseIt) {
      b.wayT = (b.wayT || 0) - dt; if (b.wayT <= 0 || !b.way) { b.way = route(w, f, o); b.wayT = 0.2; } const p = b.way && b.way !== o ? b.way : o, n = dist(f, p) || 1; dx = (p.x - f.x) / n; dz = (p.z - f.z) / n; go = 1;
      if (f.state === 'idle' && !inp.guard) { inp.yaw = wrap(f.yaw - clamp(wrap(f.yaw - Math.atan2(-dx, -dz)), -5 * dt, 5 * dt)); s = Math.sin(inp.yaw); c = Math.cos(inp.yaw); }
    } else b.way = null;
    if (go < 0.05) return inp; dx /= go; dz /= go;
    // 行く手 1.6m の中で、いちばん手前の物を、近い側へよける
    let hit = null, near = Math.min(1.6, chaseIt || seen && inp.mz > 0 ? Math.max(0.4, d - 0.5) : 1.6); for (const q of w.solids) { if (thick(q)) continue; const t = meet(q, f.x, f.z, f.x + dx * near, f.z + dz * near, BODY + 0.05); if (t <= 1) { near *= t; hit = q; if (!near) break; } }
    if (hit) { const ox = hit.x - f.x, oz = hit.z - f.z, across = dx * oz - dz * ox; if (b.dodging !== hit) { b.dodging = hit; b.hand = Math.abs(across) < 0.06 ? b.side : across > 0 ? -1 : 1; }
      const n = hyp(ox, oz) || 1, k = clamp((hit.r + BODY + 0.12) / n, 0, 1), turn = Math.asin(k), a = Math.atan2(oz, ox) + b.hand * turn; dx = Math.cos(a); dz = Math.sin(a); } else b.dodging = null;
    // 進めていなければ、少しのあいだ横へ動いてみる
    b.jamT = (b.jamT || 0) + dt; if (b.jamT > 0.5) { if (b.jam && go > 0.5 && f.state === 'idle' && hyp(f.x - b.jam.x, f.z - b.jam.z) < 0.25 && (chaseIt || hit)) { b.slide = 0.5; b.slideS = -(b.slideS || b.side); } b.jam = { x: f.x, z: f.z }; b.jamT = 0; }
    if (b.slide > 0) { b.slide -= dt; const t = dx; dx = -dz * b.slideS; dz = t * b.slideS; }
    inp.mx = (dx * c - dz * s) * go; inp.mz = (-dx * s - dz * c) * go; return inp;
  }
  function decide(b, f, o, rng, dt) {
    const inp = { mx: 0, mz: 0 }, d = dist(f, o), rel = bearing(f, o);
    const turn = f.state === 'strike' ? 1 : f.state === 'stagger' ? 0.5 : 5;
    inp.yaw = wrap(f.yaw - clamp(rel, -turn * dt, turn * dt));
    if (o.state === 'dead') return inp;
    f.windup = !b.foe ? (arm(f).cast ? arm(f).windup : b.lv.windup) : b.lv.windup * (f.weapon === 'fan' && f.dir !== 'shoot' ? 0.35 : TELL[f.weapon]?.[0] ?? 1) * (b.swiftT > 0 && f.dir !== 'shoot' ? READ.swift : 1); if (f.fx.zeal > 0 && b.foe) f.windup *= FX.brisk;
    if (b.lv.read && foresee(b, f, o, rng, dt, inp, d)) { b.seen = o.state; return inp; }

    if (b.foe && (sealed(f) || (jammed(f) && !b.arms))) { b.mode = 'back'; b.modeT = Math.max(b.modeT, 0.3); b.wait = Math.max(b.wait ?? 0, 0.25); }      // 武器を封じられたら、離れて待つ
    const shot = o.dir === 'shoot' && !(o.chant && !o.chant.speed), far0 = shot ? arm(o).range : (o.skill === 'chain' ? CHAIN[o.step] : arm(o)).reach + 0.9;
    // 飛び道具で狙われたら、少し間をおいて横へ跳ぶ。放たれてからは受ける
    if (shot && o.state === 'ready' && b.seen !== 'ready' && rng() < b.lv.guard * 1.2) { b.duck = 0.2 + rng() * 0.5; b.side = rng() < 0.5 ? -1 : 1; }
    if (b.duck > 0 && (b.duck -= dt) <= 0 && f.state !== 'strike') { inp.dodge = true; inp.mx = b.side; inp.mz = 0.4; b.seen = o.state; return inp; }
    // 相手が振った瞬間に、受けるかどうかを一度だけ決める
    if (o.state === 'strike' && b.seen !== 'strike' && d < far0 && !(shot && (d < 1.6 || o.weapon === 'gun' || o.chant?.sky)) && f.state === 'idle' && rng() < b.lv.guard) {
      if (shot && o.chant?.pierce) { b.duck = Math.max(0.01, d / o.chant.speed - 0.12); b.side = rng() < 0.5 ? -1 : 1; }      // 火球は受けられないので、届く直前に横へ跳ぶ
      else { b.guardT = 0.35 + rng() * 0.35; b.parry = rng() < b.lv.parry; }
    }
    // 雷は、放たれてからでは間に合わず、受けられもしない。詠んでいるのに気づいた者は、落ちる直前に横へ跳ぶ
    if (!(o.state === 'ready' && o.chant?.sky)) b.hark = undefined; else if ((b.hark ??= rng() < b.lv.guard) && f.state === 'idle' && b.guardT <= 0 && readyTime(o) - o.t < 0.12 && f.dodgeCd <= 0) { b.duck = 0; b.seen = o.state; b.side = rng() < 0.5 ? -1 : 1; inp.dodge = true; inp.mx = b.side; inp.mz = 0.4; return inp; }
    // 居合と突き、槍の四連続技は、放たれてからでは間に合わない。納めた・引いたのを見て気づいた者は、手を止めて下がり、放つ直前に受ける
    const lunge = o.state !== 'rite' ? 0 : FEATS[o.rite]?.strike ? farOf(o.rite) : alone(o) ? CHAIN[0].reach + 0.8 : 0;
    if (!lunge) b.wary = undefined; else if (d < lunge + 0.6 && (b.wary ??= rng() < b.lv.guard * 0.8) && f.state === 'idle' && b.guardT <= 0) { b.seen = o.state; if (castTime(o) - o.t > 0.1) { inp.mz = -0.5; return inp; } b.guardT = 0.4; b.parry = rng() < b.lv.parry; }
    b.seen = o.state;
    if (b.guardT > 0) { b.guardT -= dt; inp.guard = true; inp.parry = b.parry; return inp; }

    if (b.wait === null) b.wait = (b.foe && arm(f).shot ? 1.4 : 0.5) + rng();
    b.wait -= dt; b.sideT -= dt; b.modeT -= dt;
    if (b.sideT <= 0) { b.side = rng() < 0.5 ? -1 : 1; b.sideT = 0.8 + rng() * 1.6; }
    if (b.mode === 'back' && b.modeT <= 0) b.mode = 'close';
    const busy = o.state === 'use' || o.state === 'rite'; if (busy && !b.sawUse && rng() < b.lv.wary) { b.wait = Math.min(b.wait, 0.1); b.mode = 'close'; }      // 食べている隙や、儀式の隙を突く
    b.sawUse = busy;

    if (chase(b, f, o, d, dt, inp)) return inp;
    if (arm(f).range) return snipe(b, f, o, rng, dt, inp, d, rel);
    if (b.arms && b.arms[0] !== f.weapon && f.state === 'idle' && d > 5 && !(f.wet && WEAPONS[b.arms[0]].load)) inp.weapon = b.arms[0];
    const mine = arm(f), attackAt = mine.reach + 0.05, inside = (arm(o).near || arm(o).range) && !mine.near;      // 相手だけが長い武器なら、懐に入りたい
    if (f.state === 'ready') {               // 振りかぶり中は間合いを保って追う
      inp.mz = d > attackAt - 0.3 ? 0.8 : 0; inp.released = f.t >= f.windup; return inp;
    }
    if (f.state === 'idle' && b.wait <= 0 && d < attackAt + 0.4) {
      const r = rng();
      inp.pressed = true; inp.dir = f.weapon === 'spear' ? (r < 0.72 ? 'thrust' : 'sweep') : f.weapon === 'hoe' ? (r < 0.65 ? 'down' : r < 0.85 ? 'right' : 'left') : r < 0.28 ? 'left' : r < 0.56 ? 'right' : r < 0.78 ? 'down' : r < 0.88 ? 'up' : 'diag';
      const press = !!arm(o).shot;      // 飛び道具の相手には、休まず詰め寄る
      b.wait = lerp(b.lv.rest[0], b.lv.rest[1], rng()) * (press ? 0.65 : 1) * (b.foe ? TELL[f.weapon]?.[1] ?? 1 : 1);
      if (rng() < (press ? 0.05 : inside ? 0.15 : 0.4)) { b.mode = 'back'; b.modeT = b.lv.windup + 0.9; }
      return inp;
    }
    const far = Math.max(mine.reach, arm(o).reach), want = b.wait <= 0 ? attackAt - 0.1 : b.mode === 'back' ? far + 1.4 : inside && d < 1.9 ? 1.2 : far + 0.5;
    inp.mz = clamp((d - want) * 1.6, mine.near ? -1 : -0.6, 1);   // 下がるのは遅め。追えば届くように
    inp.mx = d < 5 ? b.side * 0.5 : 0;
    return inp;
  }

  // 公家が次に詠む番号を選ぶ。詠むものがなければ null（扇子で叩くか、離れて息継ぎを待つ）
  function choose(b, f, o, rng, d) {
    if (refuseSpell(f)) return null; const low = f.hp / f.stats.hp, ill = { slow: o.slowT > 1 || o.mud, weak: o.fx.weak > 0, frail: o.fx.frail > 0, seal: o.fx.seal > 0 };
    if (!(spellOf(f, 3).heal ? low >= 0.65 && (b.cover || d < 7) : b.cover || (d > 9 && !arm(o).range)) && rng() < 0.5) return 3;      // 相手との間に壁がなければ立てる。離れているうちに、壁の番まで回しておく
    if (d > 3.2 && rng() < 0.25) return 2;
    if (d < 9 && !ill[spellOf(f, 1).fx] && rng() < 0.35) return 1;
    return d < arm(f).range ? 0 : null;
  }

  // 飛び道具を持ったとき: 離れて、狙って、放つ。近づかれたら刀などに持ち替える
  function snipe(b, f, o, rng, dt, inp, d, rel) {
    const g = arm(f), k = g.shot || (f.chant?.speed ? f.chant : spellOf(f, 0)), slap = !!g.cast && !f.chant;
    const T = k.sky ? 0 : d / k.speed, L = b.foe ? (T + b.lv.still) * Math.min(1, b.lv.lead + (b.track || 0)) : T * 0.7, lx = o.x + o.vx * L - f.x, lz = o.z + o.vz * L - f.z,      // L 秒先の居場所を狙う
      aim = wrap(f.yaw - Math.atan2(-lx, -lz)) + (f.state === 'ready' ? b.err[0] : 0);
    if (!slap || f.state !== 'ready') inp.yaw = wrap(f.yaw - clamp(aim, -4 * dt, 4 * dt));
    inp.pitch = Math.atan2(o.y + 1.15 - EYE - f.y + 0.5 * (k.g || 0) * T * T, d) + b.err[1];
    if (b.foe && f.state === 'ready' && !slap && f.t > readyTime(f) - b.lv.still) { inp.yaw = f.yaw; inp.pitch = f.pitch; inp.released = f.t >= readyTime(f); return inp; }      // 狙いを止めて、放つ
    if (f.state === 'ready') { inp.released = f.t >= readyTime(f) && (slap || Math.abs(aim) < 0.05 || f.t > readyTime(f) + 0.6); inp.mz = slap ? 0.3 : -0.3; if (b.den && !slap) hide(b, f, inp); return inp; }
    if (b.arms && (d < arm(o).reach + 0.7 || jammed(f) || (farArm(b) && b.chase <= 0)) && f.state === 'idle') { const m = b.arms.find(w => !WEAPONS[w].range); if (m) { inp.weapon = m; return inp; } }
    if (f.state === 'idle' && b.wait <= 0 && !sealed(f) && !jammed(f)) {
      const s = g.cast ? choose(b, f, o, rng, d) : null; if (s !== null || (g.cast ? d < g.reach + 0.1 : loaded(f) && d < (farArm(b) ? CHASE.range : g.range))) {
        if (s !== null) inp.spell = s; else inp.pressed = true; if (farArm(b)) b.track = (b.track || 0) + CHASE.learn;
        b.err = [(rng() - 0.5) * 2 * b.lv.aim, (rng() - 0.5) * b.lv.aim]; b.wait = g.cast && s === null ? 0.05 : lerp(b.lv.rest[0], b.lv.rest[1], rng()) * 0.5; return inp; }
      if (g.cast) b.wait = 0.15;
    }
    inp.mz = clamp((d - 6) * 1.6, g.cast ? -0.55 : -0.75, 1); inp.mx = b.side * (d < 6 ? 0.8 : 0.4); if (b.den) hide(b, f, inp); else if (b.cover) { inp.mx *= 0.3; if (d < g.range) inp.mz = Math.min(0, inp.mz); } return inp;      // 戦場が広いので、下がるのは遅めにして、追えば届くようにする。cover: 自分の光の壁の陰にいる間は、横へも前へも出ない
  }

  // player / enemy: { kind: 身分, heavy: 武器を3つ持っているか, weapon: 手に持つ武器, items: 道具 }。army は、両軍につける足軽の数（0 なら一騎打ち）
  // place は stages.js の配置（障害物と川と、地面の高さ）。なければ平原
  function createFight(rng, player, enemy, army = 0, place) {
    const w = { time: 0, rng: rng || Math.random, events: [], over: false, winner: null, shots: [], things: [], zones: [], loot: [], rain: 0, rainTeam: 0, nextId: 1, walls: [], bars: [[], []], nets: [null, null], solids: place?.solids || [], river: place?.river || null, land: place?.land || null,      // things は投げた道具、zones は地面の油と火、loot は落ちている包み
      arena: CFG.arena, a: fighter('player', 0, army ? 6.6 : 5, 0, player), b: fighter('enemy', 0, army ? -8.6 : -5, Math.PI, enemy) };
    w.all = [w.a, w.b];
    for (let team = 0; team < 2; team++) for (let i = 0; i < army; i++) {      // 大将の少し前に、左右に分かれて並ぶ。9人目からは、大将の横、後ろの順に列を重ねる（始まりの空き地 Stages.inSpawn に収まる）
      const g = team ? -1 : 1, r = i / SIZE.row | 0, j = i % SIZE.row, x = (j % 2 ? 1 : -1) * (1.7 + (j >> 1) * 1.7), f = fighter((team ? 'e' : 'f') + i, x, g * (4.6 + (j >> 1) * 0.35 + r * 2), team ? Math.PI : 0, { kind: 'ashigaru', weapon: 'spear', team, lead: false, items: pouch(w.rng) });
      f.pace *= CREW.pace; f.mind = Object.assign(brain('easy', undefined, true), { lv: CREW, wait: 0.6 + w.rng() * 1.6 }); w.all.push(f);
    }
    for (const f of w.all) settle(w, f); return w;
  }
  const settle = (w, f) => { if (!w.land) return; const up = Math.max(0, hop(f)); f.g = levelAt(w, f.x, f.z); f.y = f.g + up; };      // 押されて動いた分だけ、足元の高さを合わせ直す
  function step(w, ia, ib, dt) {
    w.time += dt; const n = w.all.length;
    // 同時に斬ったとき片方が得をしないよう、処理する順番を毎回入れ替える
    w.flip = !w.flip;
    for (let k = 0; k < n; k++) { const f = w.all[w.flip ? k : n - 1 - k]; stepFighter(w, f, nearest(w, f), f === w.a ? ia : f === w.b && ib ? ib : (w.mind || soldier)(w, f, dt), dt); }      // w.mind: 銃撃戦での、足軽の頭脳
    stepWalls(w, dt); stepShots(w, dt); stepWorld(w, dt); stepLoot(w, dt); if (w.over) return;
    // 重なったら押し離す。大将は足軽に押されにくい
    const min = CFG.radius * 2 + 0.15;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const p = w.all[i], q = w.all[j]; if (!alive(p) || !alive(q)) continue; const d = dist(p, q); if (d >= min) continue;
      const ux = d ? (q.x - p.x) / d : 0, uz = d ? (q.z - p.z) / d : 1, m = min - d, k = p.lead === q.lead ? 0.5 : p.lead ? 0.15 : 0.85;
      p.x -= ux * m * k; p.z -= uz * m * k; q.x += ux * m * (1 - k); q.z += uz * m * (1 - k); settle(w, p); settle(w, q);
    }
  }

  /* 視点の補助。視界の中でいちばん近い敵へ、視点をなめらかに向ける。look={yaw,pitch} を書きかえる
     g.hands: 自分で動かした直後の、手を出さない残り秒数   g.chief: 敵の大将だけを追う   g.mark: いま追っている相手   g.pick: 必ず追う相手（練習場で使う）   g.view: 拡大している間の、視界の半分の角度 */
  const MARK = 1.4;      // 銃撃戦で狙う高さ。塀の上に出ている胸元。隠れた相手なら、その前の塀になる
  const GAZE = { view: 0.87, turn: 5, follow: 11, hands: 0.6, keep: 0.8, seek: 0.5, chase: 1 };      // view は視界の半分の角度。keep: これより近い敵が現れるまで、相手を変えない（m）
  // Tab で、いちばん近い敵 → 敵の将軍 → 切る、の順に回す。一騎打ちでは相手が1人なので、入れるか切るかの2つ
  const nextAim = (g, army) => g.off ? 'near' : army && !g.chief ? 'chief' : 'off';
  function setAim(g, to) { g.chief = to === 'chief'; g.off = to === 'off'; g.hands = g.lost = g.out = 0; g.seek = false; }
  function gaze(g, w, f, look, dt) {
    if (g.off) { g.mark = null; g.own = false; return; }      // 切っている間は、視点に一切さわらない
    const shot = f.state === 'ready' && f.dir === 'shoot', off = o => Math.abs(wrap(look.yaw - Math.atan2(f.x - o.x, f.z - o.z))), foes = foesOf(w, f).filter(alive); if (!shot) g.own = false;
    if (g.hands > 0) { g.hands -= dt; g.own = shot; g.mark = null; g.lost = 0; return; }      // 弓や銃で狙っている間に自分で動かしたら、放つまで任せる
    if (g.own || f.state === 'dead' || !foes.length) { g.mark = null; return; }
    let m = foes.find(o => o.id === g.mark), best = null; const boss = chief(w, f), closer = l => l.reduce((p, q) => !p || dist(f, q) < dist(f, p) ? q : p, null);
    const pick = g.pick && foes.find(o => o.id === g.pick); if (pick) m = pick; else if (g.chief && alive(boss)) m = boss;
    else {
      const seen = foes.filter(o => off(o) < (g.view || GAZE.view) && clear(w, f, o, 1.5));      // 建物の向こうの敵は、見えていないものとして扱う
      best = closer(seen); if (m && seen.includes(m)) { g.seek = false; g.out = 0; } else if (!g.seek && (g.out = (g.out || 0) + dt) > GAZE.chase) m = null;      // 追っていた敵が横へ飛びのいて視界から出ても、少しの間は追い続ける
      if (best) { g.lost = 0; if (!m || dist(f, best) < dist(f, m) - GAZE.keep) { m = best; g.seek = false; } }
      else if (!m) { g.lost = (g.lost || 0) + dt; if (g.lost > GAZE.seek) { m = closer(foes); g.seek = true; } }      // 視界に誰もいなければ、少し待ってから、いちばん近い敵へ振り向く
    }
    if (m && m.id !== g.mark) g.ease = g.out = 0; g.mark = m ? m.id : null; if (!m) return; g.ease = Math.min(1, (g.ease || 0) + dt / 0.25);      // 相手が変わったら、ゆっくり動き出す
    const d = Math.max(0.6, dist(f, m)), k = f.state === 'rite' && ARTS[f.rite].shot ? ARTS[f.rite].shot : (w.sight ? { speed: 1e4 } : arm(f).shot) || (arm(f).cast ? f.chant?.speed ? f.chant : spellOf(f, 0) : null), T = k && !k.sky ? d / k.speed : 0, soft = 1 - Math.exp(-GAZE.follow * dt), turn = (f.state === 'strike' ? 1 : GAZE.turn) * dt * lerp(0.15, 1, g.ease);      // 振っている間はあまり曲げない。敵の避けが効くように
    const throwing = f.state === 'use' && ITEMS[f.using].throws, pitch = throwing ? lob(w, f, Math.atan2(f.x - m.x, f.z - m.z), clamp(d + 0.3, 1.4, 7.8)) : k ? Math.atan2(m.y + (w.sight ? MARK - DUCK.body * m.low : 1.15) - eyeOf(f) - f.y + 0.5 * (k.g || 0) * T * T, d) : clamp(Math.atan2(m.y + 1.3 - EYE - f.y, d), -0.3, 0.3);
    look.yaw = wrap(look.yaw - clamp(wrap(look.yaw - Math.atan2(f.x - m.x, f.z - m.z)) * soft, -turn, turn)); look.pitch += clamp((pitch - look.pitch) * soft, -turn, turn);
  }

  const Sim = { fighter, veiled, meet, DUCK, EYE, eyeOf, tallOf, shotOf, riseOf, MARK, LINGER, again, SIZE, READ, gaze, nextAim, setAim, GAZE, ITEMS, HOLD, KNACK, holdOf, RITES, TACTICS, FEATS, SHEATH, farOf, ARTS, artsOf, JAB, CHAIN, ALONE, alone, SWAY, swayOf, castTime, refuseRite, jammed, LOOT, room, wants, refuse, useTime, pack, CFG, CLASSES, WEAPONS, specOf, WAKA, SPELLS, BREATH, LIGHT, barred, free, setWalls, topOf, FX, spellOf, refuseSpell, sealed, cure, atkOf, defOf, loaded, shoots, readyTime, restTime, SAMURAI, LEVELS, SWING, clamp, wrap, lerp, ease, swingDir, swingPose, strikeTime,
    damage, bearing, dist, sweepHits, brain, kitOf, think, createFight, step, CREW, alive, chief, nearest, foesOf, clear, open, route, press, gapTo, inRiver, WADE, SLOPE, levelAt, gradeAt, hop };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sim; else root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
