/* 次に開いたときも残しておく設定。マウスの感度・音量・敵の強さの3つだけで、遊ぶ人のブラウザの中（localStorage）にしか置かない
   画面に依存しない。ブラウザでは window.Prefs、Node では require で使う。実際の読み書きは index.html が行い、ここでは、保存する文字列との変換だけを受け持つ */
(function (root) {
  'use strict';
  // つまみの範囲は、Setting の画面と同じ
  const RANGE = { sens: { min: 0.2, max: 3, step: 0.05, first: 1.8 }, volume: { min: 0, max: 1, step: 0.05, first: 0.6 } }, LEVELS = ['easy', 'normal', 'hard'];
  const create = () => ({ sens: RANGE.sens.first, volume: RANGE.volume.first, level: 'normal' });
  const fit = (k, v) => { const r = RANGE[k]; return typeof v === 'number' && isFinite(v) ? +(Math.round(Math.min(r.max, Math.max(r.min, v)) / r.step) * r.step).toFixed(2) : r.first; };
  const clean = p => ({ sens: fit('sens', p.sens), volume: fit('volume', p.volume), level: LEVELS.includes(p.level) ? p.level : 'normal' });
  // 保存する文字列にする。はじめの設定のままなら null（何も保存しない）
  function pack(p) { const c = clean(p), first = create(), l = Object.entries(c).filter(([k, v]) => v !== first[k]); return l.length ? JSON.stringify(Object.fromEntries(l)) : null; }
  // 読み出す。壊れていたり、知らない値だったりした所は、そこだけはじめの設定に戻す
  function unpack(s) { let o; try { o = JSON.parse(s); } catch { } return clean(o && typeof o === 'object' ? o : {}); }
  const Prefs = { RANGE, LEVELS, create, pack, unpack };
  if (typeof module !== 'undefined' && module.exports) module.exports = Prefs; else root.Prefs = Prefs;
})(typeof window !== 'undefined' ? window : globalThis);
