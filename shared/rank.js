/* 共通の土台 — shared/rank.js（リーグ戦の順位の計算。大会組み合わせ・リーグ戦順位計算が同じものを使う。schema.md TP-15）
   大会運営規則 第10条の決め方を、リーグ戦順位計算アプリの stats()・crits()・resolve()・compute() と同じ手順で計算する。
     勝率 → 2者が同率なら直接対決（第1号）→ 3者以上が同率なら同率者どうしの勝率（第2号）
     → 得失ゲーム差（団体戦は得失マッチ差 → 得失ゲーム差）→ 得失ポイント差（第3号）
     → それでも並べば、残った人たちで同じ手順をやり直す → すべて同じなら抽選（第4号）
   失格者は計算から外す（その人との対戦結果も使わない）。不戦勝は「必要な数－0」（ゲーム・ポイントは0）。
   画面とは分けてあり、予選リーグ・総当たり・順位別リーグのすべてがこのファイルを使う。tests/rank-test.mjs からも動かす。
   引き分け（団体戦のリーグ）は勝率で0.5勝、2者の直接対決が引き分けなら次の基準へ進む（schema.md TP-6 で決定）。
   文言は持たない：決まった理由は {code, vars} の形で返し、画面が翻訳辞書の文言に差し込む。 */
(function (root) {
  'use strict';
  const EPS = 1e-9;

  /* 1つの対戦を i から見た成績にする。r の形：
     {a, b}            … 勝った数（個人戦はゲーム数、団体戦はマッチ数）。a が位置の小さい方
     {ga, gb}          … 団体戦の合計ゲーム数（得失ゲーム差に使う）
     {pa, pb}          … 合計ポイント数（得失ポイント差が必要なときだけ入る）
     {wo:'a'|'b'}      … 不戦勝
     {win:'a'|'b'}     … 同数のまま勝ちが決まった対戦（団体戦の代表戦・ゲーム数の合計）
     {draw:true}       … 引き分け（団体戦のリーグだけ。勝率では0.5勝として数える）   */
  function mt(inp, i, j) {
    const lo = Math.min(i, j), hi = Math.max(i, j), r = inp.result(lo, hi);
    if (!r) return null;
    const flip = i > j, g = (x, y) => (flip ? [r[y], r[x]] : [r[x], r[y]]);
    if (r.wo) {
      const iw = (r.wo === 'a') !== flip, n = inp.need;
      return { f: iw ? n : 0, a: iw ? 0 : n, gf: 0, ga: 0, pf: 0, pa: 0, hasP: true, wo: true, win: iw, draw: false };
    }
    const [f, a] = g('a', 'b');
    if (f == null || a == null) return null;
    let win;
    if (r.draw) win = null;
    else if (f !== a) win = f > a;
    else if (r.win) win = (r.win === 'a') !== flip;
    else return null;
    const [gf, ga] = g('ga', 'gb'), [pf, pa] = g('pa', 'pb');
    return { f, a, gf: gf || 0, ga: ga || 0, pf: pf || 0, pa: pa || 0, hasP: r.pa != null && r.pb != null, wo: false, win, draw: win === null };
  }

  function stats(inp, set) {
    const o = {};
    for (const i of set) {
      const s = { w: 0, l: 0, d: 0, f: 0, a: 0, gf: 0, ga: 0, pf: 0, pa: 0, missP: false };
      for (const j of set) {
        if (i === j) continue;
        const m = mt(inp, i, j); if (!m) continue;
        if (m.draw) s.d++; else if (m.win) s.w++; else s.l++;
        s.f += m.f; s.a += m.a; s.gf += m.gf; s.ga += m.ga; s.pf += m.pf; s.pa += m.pa;
        if (!m.hasP) s.missP = true;
      }
      s.p = s.w + s.l + s.d; s.rate = s.p ? (s.w + s.d / 2) / s.p : 0; o[i] = s;
    }
    return o;
  }

  // 比べる順番。個人戦：勝率→得失ゲーム差→得失ポイント差／団体戦：勝率→得失マッチ差→得失ゲーム差→得失ポイント差
  function crits(mode) { return mode === 'team' ? ['rate', 'md', 'gd', 'pd'] : ['rate', 'md', 'pd']; }
  function val(s, k) { return k === 'rate' ? s.rate : k === 'md' ? s.f - s.a : k === 'gd' ? s.gf - s.ga : s.pf - s.pa; }
  // 第何号か（勝率は第2号、差の比較は第3号）
  const itemOf = k => (k === 'rate' ? 2 : 3);

  function compute(inp) {
    const mode = inp.mode === 'team' ? 'team' : 'ind';
    const n = inp.n, dq = new Set(inp.dq || []);
    const steps = [], why = {}, lot = new Set(), needP = [];
    const addWhy = (i, part) => { (why[i] = why[i] || []).push(part); };
    const act = [...Array(n).keys()].filter(i => !dq.has(i));
    // 計算の過程に出す値（勝率は「勝ち／試合」、差は +3 など）
    const showVal = (s, k) => (k === 'rate' ? { w: s.w + s.d / 2, p: s.p } : { v: val(s, k) });

    function resolve(G) {
      if (G.length < 2) return G;
      if (G.length === 2) {
        const [x, y] = G, m = mt(inp, x, y);
        if (m && !m.draw) {
          const w = m.win ? x : y, l = m.win ? y : x;
          steps.push({ code: 'h2h', item: 1, ids: G.slice(), w, l });
          addWhy(w, { code: 'h2hWin', item: 1, other: l }); addWhy(l, { code: 'h2hLoss', item: 1, other: w });
          return [w, l];
        }
        if (!m) {
          steps.push({ code: 'h2hMissing', ids: G.slice(), lot: true });
          G.forEach(i => { lot.add(i); addWhy(i, { code: 'h2hMissing' }); });
          return G;
        }
        // 直接対決が引き分け（団体戦のリーグだけ）：第1号では決まらないので、2者で次の基準へ進む
        steps.push({ code: 'h2hDraw', item: 1, ids: G.slice() });
      }
      const st = stats(inp, G);
      for (const k of crits(mode)) {
        if (k === 'pd' && G.some(i => st[i].missP)) {
          steps.push({ code: 'missP', crit: k, ids: G.slice(), lot: true });
          G.forEach(i => { lot.add(i); addWhy(i, { code: 'missP' }); });
          for (const i of G) for (const j of G) if (i < j) { const m = mt(inp, i, j); if (m && !m.hasP) needP.push({ i, j, missing: 'points' }); }
          return G;
        }
        const vals = G.map(i => val(st[i], k));
        if (vals.every(v => Math.abs(v - vals[0]) < EPS)) continue;
        const sorted = [...G].sort((x, y) => val(st[y], k) - val(st[x], k));
        steps.push({ code: 'crit', crit: k, item: itemOf(k), ids: G.slice(), n: G.length, vals: sorted.map(i => ({ id: i, ...showVal(st[i], k) })) });
        for (const i of G) addWhy(i, { code: 'crit', crit: k, item: itemOf(k), n: G.length, ...showVal(st[i], k) });
        const out = []; let part = [];
        sorted.forEach((i, c) => { if (c && Math.abs(val(st[i], k) - val(st[sorted[c - 1]], k)) > EPS) { out.push(...resolve(part)); part = []; } part.push(i); });
        out.push(...resolve(part));
        return out;
      }
      steps.push({ code: 'lot', item: 4, ids: G.slice(), lot: true });
      G.forEach(i => { lot.add(i); addWhy(i, { code: 'lot', item: 4 }); });
      return G;
    }

    const st = stats(inp, act);
    const byRate = [...act].sort((x, y) => st[y].rate - st[x].rate || x - y);
    const order = []; let part = [];
    byRate.forEach((i, c) => { if (c && Math.abs(st[i].rate - st[byRate[c - 1]].rate) > EPS) { order.push(...resolve(part)); part = []; } part.push(i); });
    order.push(...resolve(part));
    const rk = {}; order.forEach((i, c) => { rk[i] = c + 1; });
    let done = true;
    for (const i of act) for (const j of act) if (i < j && !mt(inp, i, j)) done = false;
    return { order, rk, st, why, steps, lot, needP, done, dq: [...dq], mode };
  }

  const api = { compute, stats, crits, mt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Rank = api;
})(typeof window !== 'undefined' ? window : globalThis);
