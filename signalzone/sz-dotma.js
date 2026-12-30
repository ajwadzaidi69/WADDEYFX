// Waddey Signal Zone: DOT dan garisan MA (rujukan sahaja, tiada kaitan dengan signal, alert atau rekod).
// Dikira dari candle yang SUDAH TUTUP, jadi dot tidak hilang atau berpindah.
// bars: [{t,o,h,l,c}] lama -> baru
(function (g) {
  const SET = {
    stoch: 9,            // tempoh Stochastic %K
    up: 56,              // dot BUY bila %K naik melepasi paras ini
    dn: 49,              // dot SELL bila %K jatuh bawah paras ini
    fast: 120,           // MA laju (SMA harga tutup)
    slow: 360,           // MA perlahan (SMA harga tutup)
    khas: { M5: [60, 250] }   // M5 guna 60/250. Buang baris ini jika mahu 120/360 di semua timeframe
  };
  function sma(c, p) {
    const o = new Array(c.length).fill(null); let s = 0;
    for (let i = 0; i < c.length; i++) { s += c[i]; if (i >= p) s -= c[i - p]; if (i >= p - 1) o[i] = s / p; }
    return o;
  }
  function calc(bars, tf, opt) {
    const S = Object.assign({}, SET, opt || {}), k = S.khas && S.khas[tf], pf = k ? k[0] : S.fast, ps = k ? k[1] : S.slow;
    const c = bars.map(b => b.c), fast = sma(c, pf), slow = sma(c, ps), dots = []; let st = 0;
    for (let i = S.stoch - 1; i < bars.length; i++) {
      let hh = -Infinity, ll = Infinity;
      for (let j = i - S.stoch + 1; j <= i; j++) { if (bars[j].h > hh) hh = bars[j].h; if (bars[j].l < ll) ll = bars[j].l; }
      const q = hh > ll ? 100 * (c[i] - ll) / (hh - ll) : 50, n = q > S.up ? 1 : q < S.dn ? -1 : st;
      if (n === st) continue;
      const mula = st === 0; st = n;
      if (!mula) dots.push({ t: bars[i].t, d: n, p: n > 0 ? bars[i].l : bars[i].h });   // keadaan pertama bukan pusingan sebenar
    }
    const e = bars.length - 1, a = e >= 0 && slow[e] != null ? (fast[e] > slow[e] ? 1 : -1) : 0;
    return { t: bars.map(b => b.t), fast, slow, pf, ps, dots, arah: a };   // arah: 1 = MA BUY, -1 = MA SELL, 0 = data belum cukup
  }
  // X(t) dan Y(harga) pulangkan piksel; pr = had kanan (sebelum skala harga)
  function draw(ctx, D, X, Y, pr, jarak) {
    if (!D) return;
    const r = Math.max(1.6, Math.min(3.6, (jarak || 6) * .42));
    ctx.save();
    for (let i = D.dots.length - 1; i >= 0; i--) {
      const o = D.dots[i], x = X(o.t); if (x == null || x > pr) continue; if (x < -5) break;
      const y = Y(o.p); if (y == null) continue;
      ctx.beginPath(); ctx.arc(x, y + o.d * (r + 5), r, 0, 6.2832);
      ctx.fillStyle = o.d > 0 ? '#70b6ff' : '#f08092'; ctx.fill();
    }
    ctx.restore();
  }
  g.WaddeyDot = { SET, calc, draw };
})(typeof window !== 'undefined' ? window : globalThis);
