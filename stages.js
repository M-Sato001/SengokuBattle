/* ステージの配置と、時間帯の色。画面に依存しない。ブラウザでは window.Stages、Node では require で使う。
   障害物 solids は、円 { x, z, r, h } か、軸に沿った箱 { x, z, hx, hz, h }（hx・hz は半分の長さ、h は高さ。m）。
   kind は景色の側が何を描くかの名前。戦いのルール（sim.js）は、形と高さだけを見る
   land(x, z) は地面の高さ（m）。書いていないステージは平ら。物の高さ h は、その場所の地面から測る */
(function (root) {
  'use strict';
  const ARENA = 24;      // sim.js の CFG.arena と同じ
  const LIST = [
    { id: 'A', key: 'plains', name: 'Plains', thumb: 'sunset', text: 'Open grassland. There is nothing to hide behind.' },
    { id: 'B', key: 'forest', name: 'Forest', thumb: 'morning', text: 'A wooded valley. Climbing slows you down, and trees stop arrows.' },
    { id: 'C', key: 'castle', name: 'Castle', thumb: 'noon', text: 'A walled courtyard at the foot of the keep.' },
    { id: 'D', key: 'river', name: 'Riverside', thumb: 'dawn', text: 'Boulders and a shallow river. Wading slows you down.' },
    { id: 'E', key: 'village', name: 'Village', thumb: 'afternoon', text: 'Farmhouses, haystacks and fences to fight around.' },
  ];
  /* 時間帯。夜はない。合戦のたびに、この中からくじで引く
     sun: 日の来る向き  disk: 日の丸の濃さ  low・mid・high: 空の下・中・上の色  glow: 日のまわりの色と [広がり, 強さ]  cloud: 雲の色の足し分
     haze: 遠くのかすみ  ridge: 奥と手前の山  lamp: 日差しの色と強さ  sky・earth・fill: 空と地面からの照り返しの色と強さ */
  const TIMES = [
    { key: 'dawn', name: 'Dawn', when: 'at dawn', sun: [0.80, 0.24, -0.52], disk: 1, low: [1, 0.74, 0.63], mid: [0.71, 0.63, 0.78], high: [0.31, 0.39, 0.63], glow: [1, 0.6, 0.42], halo: [9, 0.4], cloud: [0.17, 0.08, 0.09], haze: 0xe6b5a4, ridge: [0x8d7c93, 0x655c74], lamp: 0xffc3a0, lampK: 2.9, sky: 0xffe0dc, earth: 0x6a6258, fill: 1.15, env: 0.75 },
    { key: 'morning', name: 'Morning', when: 'in the morning', sun: [0.66, 0.58, -0.36], disk: 1, low: [0.85, 0.91, 0.95], mid: [0.56, 0.75, 0.92], high: [0.23, 0.45, 0.78], glow: [1, 0.94, 0.78], halo: [14, 0.3], cloud: [0.13, 0.11, 0.09], haze: 0xc9dbe4, ridge: [0x8fa4b4, 0x5f7a80], lamp: 0xfff0d6, lampK: 3.6, sky: 0xdcecff, earth: 0x7a7350, fill: 1.15, env: 0.75 },
    { key: 'noon', name: 'Noon', when: 'at noon', sun: [0.22, 0.92, -0.32], disk: 1, low: [0.80, 0.89, 0.96], mid: [0.43, 0.67, 0.92], high: [0.14, 0.35, 0.72], glow: [1, 0.98, 0.9], halo: [20, 0.3], cloud: [0.17, 0.14, 0.1], haze: 0xc0d6e4, ridge: [0x86a0b2, 0x56767a], lamp: 0xfffaf0, lampK: 4.0, sky: 0xd8eaff, earth: 0x857b55, fill: 1.1, env: 0.75 },
    { key: 'afternoon', name: 'Afternoon', when: 'in the afternoon', sun: [-0.64, 0.52, -0.42], disk: 1, low: [0.97, 0.89, 0.73], mid: [0.64, 0.75, 0.83], high: [0.27, 0.46, 0.71], glow: [1, 0.84, 0.52], halo: [11, 0.35], cloud: [0.14, 0.09, 0.04], haze: 0xe4d2ae, ridge: [0x9c9b94, 0x71766a], lamp: 0xffe2ae, lampK: 3.9, sky: 0xffeed8, earth: 0x7a6c48, fill: 1.05, env: 0.75 },
    { key: 'sunset', name: 'Sunset', when: 'at sunset', sun: [-0.72, 0.3, -0.62], disk: 1, low: [0.95, 0.60, 0.36], mid: [0.62, 0.42, 0.45], high: [0.20, 0.24, 0.40], glow: [1, 0.55, 0.2], halo: [10, 0.45], cloud: [0.16, 0.07, 0.03], haze: 0xe8a06a, ridge: [0x8d5f5c, 0x6d4a48], lamp: 0xffc184, lampK: 3.6, sky: 0xffdcc0, earth: 0x6b5c46, fill: 1.0, env: 0.75 },
    { key: 'dusk', name: 'Dusk', when: 'at dusk', sun: [-0.76, 0.27, -0.59], disk: 0, low: [0.85, 0.54, 0.50], mid: [0.46, 0.39, 0.59], high: [0.16, 0.19, 0.41], glow: [1, 0.45, 0.28], halo: [6, 0.32], cloud: [0.15, 0.05, 0.07], haze: 0xab8695, ridge: [0x64566f, 0x4a4159], lamp: 0xe0aec0, lampK: 2.3, sky: 0xc4bce8, earth: 0x635862, fill: 1.6, env: 0.85 },
  ];
  const timeOf = key => TIMES.find(t => t.key === key);
  // くじ。続けて同じ時間帯にはならない
  const drawTime = (rng, last) => { const l = TIMES.filter(t => t.key !== last); return l[Math.min(l.length - 1, rng() * l.length | 0)].key; };

  const seeded = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const inSpawn = (x, z, pad = 0) => Math.abs(x) < 8.2 + pad && Math.abs(z) > 3.6 - pad && Math.abs(z) < 10 + pad;      // 両軍が並ぶ所。何も置かない
  const inCamp = (x, z) => Math.abs(x) < 14 && Math.abs(z) > ARENA - 6 && Math.abs(z) < ARENA + 7.5;      // 両軍の旗が並ぶ所
  // s から p までのすき間（m）。中に入っていれば負
  const gap = (s, x, z) => { if (s.r) return Math.hypot(x - s.x, z - s.z) - s.r; const dx = Math.abs(x - s.x) - s.hx, dz = Math.abs(z - s.z) - s.hz; return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz); };
  const riverX = (q, z) => q.x + q.amp * Math.sin(z * q.freq), inRiver = (q, x, z) => !!q && Math.abs(x - riverX(q, z)) < q.half;

  // ほかの物や両軍の並ぶ所を避けて、ばらまく。make(rng) は形、ok(x, z, s) は置いてよいか
  function scatter(rng, solids, n, space, make, ok = () => true) {
    for (let i = 0, t = 0; i < n && t < 6000; t++) {
      const a = rng() * 6.2832, r = Math.sqrt(rng()) * (ARENA - 2), s = { ...make(rng), x: Math.sin(a) * r, z: Math.cos(a) * r, turn: rng() * 6.2832 }, R = s.r;
      if (r + R > ARENA - 1.4 || inSpawn(s.x, s.z, R + 0.5) || !ok(s.x, s.z, s) || solids.some(q => gap(q, s.x, s.z) < R + space)) continue; solids.push(s); i++;
    }
  }
  /* 森の地形。両軍は谷をはさんだ斜面で向かい合う。谷の途中の両わきに、登って戦える丘が1つずつある
     真ん中について点対称（land(x, z) = land(-x, -z)）なので、坂の有利・不利はどちらの軍にも同じ */
  const VALE = { deep: 3.4, wide: 10, bend: 2.2 }, KNOLL = { x: 14.5, z: 2, h: 2.6, r: 6 };
  function woods(x, z) {
    const d = z - VALE.bend * Math.sin(x * 0.16), knoll = s => Math.exp(-((x - s * KNOLL.x) ** 2 + (z - s * KNOLL.z) ** 2) / KNOLL.r ** 2);
    const r = Math.sqrt(x * x + z * z), t = Math.min(1, Math.max(0, (r - ARENA - 8) / 38)), far = t && t * t * (3 - 2 * t) * (2.2 + 1.6 * Math.sin(x * 0.09) * Math.cos(z * 0.07) + r * 0.02);      // far: 戦場の外の丘
    return VALE.deep * (1 - Math.exp(-d * d / VALE.wide ** 2)) + KNOLL.h * (knoll(1) + knoll(-1)) + 0.1 * Math.sin(x * 0.55) * Math.sin(z * 0.6) + far;
  }
  const twice = l => l.flatMap(s => [s, { ...s, x: -s.x, z: -s.z, flip: true }]);      // 真ん中について点対称に、もう1つ置く。どちらの軍にも同じ条件にする
  /* 川の土手の高さ。両軍は土手の上（高さ0）に並び、その前は川へ下る。水面より下は、水面の高さで返す。bed を渡すと、水の底まで返す
     edge: 列から、土手の肩までの距離  foot: 列から、下りきる所までの距離 */
  const BANK = { edge: 1.9, foot: 8.5, water: -1.75, deep: -2.9 };
  function bankAt(gap, z, bed) { const d = gap / 2 - Math.abs(z), t = Math.min(1, Math.max(0, (d - BANK.edge) / (BANK.foot - BANK.edge))), y = BANK.deep * t * t * (3 - 2 * t); return bed ? y : Math.max(BANK.water, y); }
  const MAKE = {
    // 銃撃戦の戦場（城と、川の土手）。ステージの一覧には出さない。塀は、合戦のたびに volley.js が並べる
    siege: () => ({ solids: [] }),
    bank: () => { const p = { solids: [], gap: 100, flat: true, land: (x, z) => bankAt(p.gap, z) }; return p; },      // gap: 両軍の間。変わるたびに scenery.js が入れ直す  flat: 人のいる所は平ら
    garden: () => ({ solids: [] }),      // 居合の勝負の庭。石畳の上で向かい合う
    plains: () => ({ solids: [] }),
    forest() {
      const rng = seeded(11), solids = [{ kind: 'log', x: -11.5, z: 1.2, hx: 2.5, hz: 0.3, h: 0.55 }, { kind: 'log', x: 11.8, z: -0.6, hx: 0.3, hz: 2.3, h: 0.55 }];
      scatter(rng, solids, 5, 2.2, r => ({ kind: 'rock', r: 0.55 + r() * 0.5, h: 0.8 }), x => Math.abs(x) > 3);
      scatter(rng, solids, 46, 2.5, r => ({ kind: r() < 0.78 ? 'cedar' : 'maple', r: 0.27 + r() * 0.2, h: 9 }), x => Math.abs(x) > 1.6);
      scatter(rng, solids, 5, 1.8, r => ({ kind: 'stump', r: 0.36 + r() * 0.12, h: 0.5 }), x => Math.abs(x) > 2);
      return { solids, land: woods };
    },
    castle: () => ({ lane: 9.6, limit: 40, solids: twice([
      { kind: 'store', x: -16.2, z: -5.2, hx: 2.5, hz: 3.3, h: 5 },
      { kind: 'wall', x: -13.6, z: 6.4, hx: 3.6, hz: 0.28, h: 2.3 }, { kind: 'wall', x: -10.3, z: 9.6, hx: 0.28, hz: 3.4, h: 2.3 },
      { kind: 'stone', x: -14.2, z: -14, hx: 2, hz: 2, h: 2.4 },
      { kind: 'shield', x: -4.6, z: -12.8, hx: 1.3, hz: 0.12, h: 1.35 }, { kind: 'shield', x: 4.6, z: -14.6, hx: 1.3, hz: 0.12, h: 1.35 },
      { kind: 'bales', x: -10.8, z: -0.6, hx: 0.65, hz: 1.2, h: 1.15 }, { kind: 'fire', x: -9.2, z: 2.6, r: 0.3, h: 1.3 }]) }),
    river() {
      const river = { x: 15, amp: 1.5, freq: 0.11, half: 4.1 }, rng = seeded(5), solids = [{ kind: 'boat', x: 9.4, z: -13.2, hx: 0.62, hz: 1.9, h: 0.7 }, { kind: 'log', x: -11.2, z: 2.6, hx: 2.2, hz: 0.24, h: 0.45 }, { kind: 'log', x: 1.5, z: -14.6, hx: 1.9, hz: 0.22, h: 0.42 }];
      scatter(rng, solids, 8, 2.4, r => ({ kind: 'rock', r: 1 + r() * 0.55, h: 1.7 }), x => Math.abs(x) > 3.4);
      scatter(rng, solids, 16, 1.7, r => ({ kind: 'rock', r: 0.4 + r() * 0.35, h: 0.7 }), x => Math.abs(x) > 2);
      return { river, solids };
    },
    village: () => ({ solids: [
      { kind: 'house', x: -15, z: -4.6, hx: 3.3, hz: 2.4, h: 5 }, { kind: 'house', x: 13.6, z: -11, hx: 2.4, hz: 3.1, h: 5 }, { kind: 'house', x: 15, z: 4.6, hx: 3.3, hz: 2.4, h: 5 }, { kind: 'house', x: -13.6, z: 11, hx: 2.4, hz: 3.1, h: 5 },
      { kind: 'well', x: 4.4, z: 0, r: 0.8, h: 0.85 }, { kind: 'cart', x: -4.6, z: 0.3, hx: 0.75, hz: 1.35, h: 0.95 },
      { kind: 'hay', x: -10, z: -11.6, r: 0.95, h: 2.2 }, { kind: 'hay', x: -7.6, z: -13, r: 0.8, h: 1.9 }, { kind: 'hay', x: 10, z: 11.6, r: 0.95, h: 2.2 }, { kind: 'hay', x: 7.6, z: 13, r: 0.8, h: 1.9 },
      { kind: 'fence', x: -11.6, z: 3.6, hx: 2.5, hz: 0.1, h: 1.1 }, { kind: 'fence', x: 11.6, z: -3.6, hx: 2.5, hz: 0.1, h: 1.1 }, { kind: 'fence', x: 19.6, z: -5.4, hx: 0.1, hz: 2.6, h: 1.1 }, { kind: 'fence', x: -19.6, z: 5.4, hx: 0.1, hz: 2.6, h: 1.1 },
      { kind: 'rack', x: 1.6, z: 15.4, hx: 2.5, hz: 0.35, h: 1.7 }, { kind: 'rack', x: -1.6, z: -15.4, hx: 2.5, hz: 0.35, h: 1.7 },
      { kind: 'wood', x: -10.6, z: -5.2, hx: 0.45, hz: 1.1, h: 1.1 }, { kind: 'wood', x: 10.6, z: 5.2, hx: 0.45, hz: 1.1, h: 1.1 },
      { kind: 'kaki', x: -17.4, z: 1.2, r: 0.28, h: 5 }, { kind: 'kaki', x: 17.4, z: -1.2, r: 0.28, h: 5 }] }),
  };
  const made = {}, place = key => made[key] ??= { key, ...MAKE[key]() };
  const Stages = { BANK, bankAt, ARENA, LIST, TIMES, timeOf, drawTime, place, gap, inSpawn, inCamp, riverX, inRiver, seeded };
  if (typeof module !== 'undefined' && module.exports) module.exports = Stages; else root.Stages = Stages;
})(typeof window !== 'undefined' ? window : globalThis);
