/* 大会組み合わせ — rank-legacy.js（段階Aより前の順位の決め方。比べるためだけに残す）
   以前の standing() と同じ手順：勝ち点（勝ち2・引き分け1）→ 2者は直接対決 → 3者以上は当該者間の勝数
   → 得失ゲーム差（団体戦は得失点差）→ 得ゲーム（得点）→ 団体戦の得失ゲーム差。
   新しい決め方（shared/rank.js）で順位が変わったリーグを一覧にするときにだけ使う。画面の順位には使わない。 */
(function (root) {
  'use strict';
  function legacyOrder(inp) {
    const n = inp.n, rows = [...Array(n).keys()].map(p => ({ p, w: 0, dr: 0, gf: 0, ga: 0, gg: 0 })), h = {};
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const r = inp.result(i, j); if (!r) continue;
      const A = rows[i], B = rows[j]; let ga, gb, o;
      if (r.wo) { ga = r.wo === 'a' ? inp.need : 0; gb = r.wo === 'b' ? inp.need : 0; o = r.wo; }
      else { ga = r.a; gb = r.b; o = r.draw ? 'd' : r.a > r.b ? 'a' : r.b > r.a ? 'b' : r.win; }
      if (inp.mode === 'team' && !r.wo) { const d = (r.ga || 0) - (r.gb || 0); A.gg += d; B.gg -= d; }
      A.gf += ga; A.ga += gb; B.gf += gb; B.ga += ga;
      if (o === 'd') { A.dr++; B.dr++; continue; }
      const wp = o === 'a' ? i : j; rows[wp].w++; h[i + '-' + j] = wp; h[j + '-' + i] = wp;
    }
    rows.forEach(r => { r.d = r.gf - r.ga; r.pt = r.w * 2 + r.dr; });
    const srt = [...rows].sort((x, y) => y.pt - x.pt || x.p - y.p), out = [];
    for (let i = 0; i < srt.length;) {
      let j = i; while (j < srt.length && srt[j].pt === srt[i].pt) j++;
      const g = srt.slice(i, j);
      if (g.length === 2) { const wp = h[g[0].p + '-' + g[1].p]; if (wp !== undefined) { if (wp === g[1].p) g.reverse(); } else g.sort((x, y) => y.d - x.d || y.gf - x.gf || y.gg - x.gg); }
      else if (g.length > 2) {
        const ps = new Set(g.map(r => r.p)); g.forEach(r => r.mw = 0);
        for (const k in h) { const [a, b] = k.split('-').map(Number); if (ps.has(a) && ps.has(b) && h[k] === a) g.find(r => r.p === a).mw++; }
        g.sort((x, y) => y.mw - x.mw || y.d - x.d || y.gf - x.gf || y.gg - x.gg);
      }
      out.push(...g); i = j;
    }
    return out.map(r => r.p);
  }
  const api = { legacyOrder };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RankLegacy = api;
})(typeof window !== 'undefined' ? window : globalThis);
