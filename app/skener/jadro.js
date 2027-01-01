/* Skener – výpočty s obrazom (bežia v samostatnom vlákne prehliadača, nič sa nikam neposiela):
   nájdenie okrajov papiera, narovnanie perspektívy, čiernobiela / sivá / farebná úprava.
   Obraz je všade {w, h, d} – d sú body RGBA. Roh papiera je [x, y], poradie: ľavý horný, pravý horný, pravý dolný, ľavý dolný. */
"use strict";
var JADRO = (function () {

  /* ---------- pomocné ---------- */

  function zmensi(im, max) {                       /* zmenšenie priemerom (aby text „nezrnil“) */
    var k = Math.max(im.w, im.h) / max;
    if (k <= 1) return im;
    var w = Math.round(im.w / k), h = Math.round(im.h / k), o = new Uint8ClampedArray(w * h * 4), s = im.d;
    for (var y = 0; y < h; y++) {
      var y0 = Math.floor(y * im.h / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * im.h / h)), sy = Math.max(1, (y1 - y0) >> 2);
      for (var x = 0; x < w; x++) {
        var x0 = Math.floor(x * im.w / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * im.w / w)), sx = Math.max(1, (x1 - x0) >> 2);
        var r = 0, g = 0, b = 0, n = 0;
        for (var v = y0; v < y1; v += sy) for (var u = x0; u < x1; u += sx) { var i = (v * im.w + u) * 4; r += s[i]; g += s[i + 1]; b += s[i + 2]; n++; }
        var j = (y * w + x) * 4; o[j] = r / n; o[j + 1] = g / n; o[j + 2] = b / n; o[j + 3] = 255;
      }
    }
    return { w: w, h: h, d: o };
  }

  function rozmaz(a, w, h, r) {                    /* rozmazanie priemerom, dvakrát */
    var t = new Float32Array(a.length), n = 2 * r + 1, x, y, k, s;
    for (var p = 0; p < 2; p++) {
      for (y = 0; y < h; y++) {
        s = 0; for (k = -r; k <= r; k++) s += a[y * w + Math.min(w - 1, Math.max(0, k))];
        for (x = 0; x < w; x++) { t[y * w + x] = s / n; s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; }
      }
      for (x = 0; x < w; x++) {
        s = 0; for (k = -r; k <= r; k++) s += t[Math.min(h - 1, Math.max(0, k)) * w + x];
        for (y = 0; y < h; y++) { a[y * w + x] = s / n; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; }
      }
    }
    return a;
  }

  function extrem(a, w, h, r, max) {               /* najväčšia / najmenšia hodnota v okolí r */
    var t = new Float32Array(a.length), x, y, k, m, v;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      m = a[y * w + x];
      for (k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) { v = a[y * w + k]; if (max ? v > m : v < m) m = v; }
      t[y * w + x] = m;
    }
    for (x = 0; x < w; x++) for (y = 0; y < h; y++) {
      m = t[y * w + x];
      for (k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) { v = t[k * w + x]; if (max ? v > m : v < m) m = v; }
      a[y * w + x] = m;
    }
    return a;
  }

  /* ---------- nájdenie okrajov papiera ---------- */

  function kanaly(im, zavri) {                     /* jas + dve farebné zložky; text sa z jasu vymaže „zavretím“ */
    var n = im.w * im.h, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n), d = im.d;
    for (var i = 0, j = 0; i < n; i++, j += 4) {
      L[i] = .3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2];
      A[i] = (d[j] - d[j + 1]) * .9; B[i] = (d[j + 2] - (d[j] + d[j + 1]) / 2) * .7;
    }
    if (zavri) { extrem(L, im.w, im.h, zavri, true); extrem(L, im.w, im.h, zavri, false); }
    rozmaz(L, im.w, im.h, 1); rozmaz(A, im.w, im.h, 2); rozmaz(B, im.w, im.h, 2);
    return [L, A, B];
  }

  function sklon(ks, w, h) {
    var n = w * h, gx = new Float32Array(n), gy = new Float32Array(n), m = new Float32Array(n);
    for (var c = 0; c < ks.length; c++) {
      var a = ks[c];
      for (var y = 1; y < h - 1; y++) for (var x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        var X = (a[i + 1] - a[i - 1]) * 2 + a[i - w + 1] - a[i - w - 1] + a[i + w + 1] - a[i + w - 1];
        var Y = (a[i + w] - a[i - w]) * 2 + a[i + w - 1] - a[i - w - 1] + a[i + w + 1] - a[i - w + 1];
        var q = Math.sqrt(X * X + Y * Y) / 4;
        if (q > m[i]) { m[i] = q; gx[i] = X; gy[i] = Y; }
      }
    }
    return { m: m, gx: gx, gy: gy };
  }

  function priamky(g, w, h, prah, kolko) {          /* Houghova transformácia: najdlhšie rovné hrany */
    var TH = 180, D = Math.ceil(Math.sqrt(w * w + h * h)), R = 2 * D + 1, acc = new Float32Array(TH * R), co = [], si = [], t;
    for (t = 0; t < TH; t++) { co[t] = Math.cos(t * Math.PI / TH); si[t] = Math.sin(t * Math.PI / TH); }
    for (var y = 2; y < h - 2; y++) for (var x = 2; x < w - 2; x++) {
      var i = y * w + x, m = g.m[i]; if (m < prah) continue;
      var ax = Math.abs(g.gx[i]), ay = Math.abs(g.gy[i]);      /* len vrchol hrany */
      if (ax > ay ? (m < g.m[i - 1] || m < g.m[i + 1]) : (m < g.m[i - w] || m < g.m[i + w])) continue;
      var a = Math.round(Math.atan2(g.gy[i], g.gx[i]) * TH / Math.PI), v = Math.min(3, m / prah);
      for (var k = -5; k <= 5; k++) { t = ((a + k) % TH + TH) % TH; acc[t * R + Math.round(x * co[t] + y * si[t]) + D] += v; }
    }
    var out = [], oa = 7, or = Math.max(4, Math.round(Math.max(w, h) * .018));
    var sm = new Float32Array(acc.length);
    for (i = 1; i < acc.length - 1; i++) sm[i] = acc[i - 1] + acc[i] + acc[i + 1];
    for (var q = 0; q < kolko; q++) {
      var best = 0, bi = -1; for (i = 0; i < sm.length; i++) if (sm[i] > best) { best = sm[i]; bi = i; }
      if (bi < 0 || best < Math.min(w, h) * .18) break;
      t = Math.floor(bi / R); var r = bi - t * R - D;
      out.push({ t: t * Math.PI / TH, c: co[t], s: si[t], r: r, v: best });
      for (k = -oa; k <= oa; k++) { var tt = t + k, rr = r; if (tt < 0) { tt += TH; rr = -r; } else if (tt >= TH) { tt -= TH; rr = -r; }
        for (var e = -or; e <= or; e++) { var z = rr + e + D; if (z >= 0 && z < R) sm[tt * R + z] = 0; } }
    }
    return out;
  }

  function priesecnik(a, b) { var d = a.c * b.s - a.s * b.c; if (Math.abs(d) < 1e-4) return null; return [(a.r * b.s - b.r * a.s) / d, (b.r * a.c - a.r * b.c) / d]; }
  function obsah(q) { var s = 0; for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
  function vypukly(q) { for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
      if (((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (l1 * l2 + 1e-6) < .5) return false; } return true; }
  function zorad(q) {                               /* v smere hodinových ručičiek, prvý je ľavý horný */
    if (obsah(q) < 0) q = [q[0], q[3], q[2], q[1]];
    var k = 0, m = 1e9; for (var i = 0; i < 4; i++) if (q[i][0] + q[i][1] < m) { m = q[i][0] + q[i][1]; k = i; }
    return [q[k], q[(k + 1) % 4], q[(k + 2) % 4], q[(k + 3) % 4]];
  }

  function znamka(q, ks, g, w, h, prah) {           /* nakoľko je štvoruholník naozaj okraj papiera (0 – 1) */
    var opora = [], vn = [], presah = 0, kontrast = [], N = 22, L = ks[0];
    for (var s = 0; s < 4; s++) {
      var a = q[s], b = q[(s + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); dx /= l; dy /= l;
      var nx = -dy, ny = dx, hit = 0, cnt = 0, mi = [0, 0, 0], mo = [0, 0, 0], mc = 0;   /* (nx, ny) mieri dovnútra */
      for (var k = 0; k < N; k++) {
        var f = (k + .5) / N, x = a[0] + dx * l * f, y = a[1] + dy * l * f;
        if (x < 3 || y < 3 || x > w - 4 || y > h - 4) { cnt++; continue; }
        cnt++; var ok = 0;
        for (var e = -2; e <= 2; e++) { var X = Math.round(x + nx * e), Y = Math.round(y + ny * e), i = Y * w + X;
          if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1 || g.m[i] < prah) continue;
          var gl = Math.hypot(g.gx[i], g.gy[i]); if (Math.abs(g.gx[i] * nx + g.gy[i] * ny) > .9 * gl) { ok = 1; break; } }
        hit += ok;
        var xi = Math.round(x + nx * 6), yi = Math.round(y + ny * 6), xo = Math.round(x - nx * 6), yo = Math.round(y - ny * 6);
        if (xi >= 0 && yi >= 0 && xi < w && yi < h && xo >= 0 && yo >= 0 && xo < w && yo < h) { for (var c = 0; c < 3; c++) { mi[c] += ks[c][yi * w + xi]; mo[c] += ks[c][yo * w + xo]; } mc++; }
      }
      opora.push(hit / cnt);
      if (mc) { for (c = 0; c < 3; c++) { mi[c] /= mc; mo[c] /= mc; } kontrast.push(mi[0] - mo[0]); vn.push(mi); } else { kontrast.push(0); vn.push(null); }
      var po = 0, pc = 0;                            /* hrana, ktorá pokračuje za roh, býva stôl alebo linka tabuľky */
      for (k = 1; k <= 6; k++) for (var z = 0; z < 2; z++) { var o = l * .03 * k + 5; x = Math.round(z ? b[0] + dx * o : a[0] - dx * o); y = Math.round(z ? b[1] + dy * o : a[1] - dy * o);
        if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) continue; pc++; i = y * w + x;
        for (e = -1; e <= 1; e++) { var j = Math.round(y + ny * e) * w + Math.round(x + nx * e); if (g.m[j] >= prah && Math.abs(g.gx[j] * nx + g.gy[j] * ny) > .9 * Math.hypot(g.gx[j], g.gy[j])) { po++; break; } } }
      if (pc) presah += po / pc / 4;
    }
    var mn = Math.min.apply(null, opora), av = (opora[0] + opora[1] + opora[2] + opora[3]) / 4;
    if (mn < .28 || av < .5) return 0;
    var svet = 0; for (s = 0; s < 4; s++) svet += kontrast[s] > 4 ? .25 : kontrast[s] < -8 ? -.15 : 0;   /* papier je skoro vždy svetlejší než podklad */
    var v = vn.filter(Boolean), roz = 0; if (v.length > 1) for (c = 0; c < 3; c++) { var hi = -1e9, lo = 1e9; v.forEach(function (p) { hi = Math.max(hi, p[c]); lo = Math.min(lo, p[c]); }); roz += Math.max(0, hi - lo - (c ? 6 : 40)) / (c ? 30 : 90); }
    var pl = obsah(q) / (w * h);
    return (av * .55 + mn * .45) * (.72 + .28 * svet) * (1 - .35 * presah) * (1 - .3 * Math.min(1, roz)) * (.55 + .45 * Math.min(1, Math.sqrt(pl / .55)));
  }

  function hladaj(im, zavri, kolko) {
    var w = im.w, h = im.h, ks = kanaly(im, zavri), g = sklon(ks, w, h);
    var hist = new Uint32Array(256), n = 0, i; for (i = 0; i < g.m.length; i++) { hist[Math.min(255, g.m[i] | 0)]++; n++; }
    var c = 0, p = 255; while (p > 0 && c < n * .1) c += hist[p--];
    var prah = Math.max(5, Math.min(16, p));
    var ps = priamky(g, w, h, prah, kolko || 22), par = [], best = null, bz = 0;
    for (i = 0; i < ps.length; i++) for (var j = i + 1; j < ps.length; j++) {
      var d = Math.abs(ps[i].t - ps[j].t); d = Math.min(d, Math.PI - d);
      if (d > .62) continue;
      var cx = w / 2, cy = h / 2, o = function (l) { return cx * l.c + cy * l.s - l.r; }, sg = Math.abs(ps[i].t - ps[j].t) > Math.PI / 2 ? -1 : 1;
      if (Math.abs(o(ps[i]) - sg * o(ps[j])) < Math.min(w, h) * .16) continue;
      par.push([ps[i], ps[j]]);
    }
    for (i = 0; i < par.length; i++) for (j = i + 1; j < par.length; j++) {
      var a = par[i], b = par[j], u = Math.abs(a[0].t - b[0].t); u = Math.min(u, Math.PI - u); if (u < .75) continue;
      var q = [priesecnik(a[0], b[0]), priesecnik(a[0], b[1]), priesecnik(a[1], b[1]), priesecnik(a[1], b[0])];
      if (!q[0] || !q[1] || !q[2] || !q[3]) continue;
      var von = false; for (var k = 0; k < 4; k++) if (q[k][0] < -w * .04 || q[k][1] < -h * .04 || q[k][0] > w * 1.04 || q[k][1] > h * 1.04) von = true;
      if (von) continue;
      q = zorad(q); if (obsah(q) < w * h * .07 || !vypukly(q)) continue;
      var z = znamka(q, ks, g, w, h, prah); if (z > bz) { bz = z; best = q; }
    }
    return { q: best, z: bz };
  }

  function spresni(im, q, r) {                      /* dotiahnutie strán na skutočnú hranu vo väčšom obraze */
    var w = im.w, h = im.h, ks = kanaly(im, Math.max(2, Math.round(Math.max(w, h) / 220))), N = 60, lin = [];
    function vz(a, x, y) { x = Math.min(w - 1.01, Math.max(0, x)); y = Math.min(h - 1.01, Math.max(0, y)); var X = x | 0, Y = y | 0, fx = x - X, fy = y - Y, i = Y * w + X; return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy; }
    for (var s = 0; s < 4; s++) {
      var a = q[s], b = q[(s + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); dx /= l; dy /= l;
      var nx = -dy, ny = dx, body = [];
      for (var k = 0; k < N; k++) {
        var f = .04 + .92 * k / (N - 1), x = a[0] + dx * l * f, y = a[1] + dy * l * f;
        if (x < 2 || y < 2 || x > w - 3 || y > h - 3) continue;
        var bm = 0, be = 0;
        for (var e = -r; e <= r; e++) { var m = 0; for (var c = 0; c < 3; c++) m = Math.max(m, Math.abs(vz(ks[c], x + nx * (e + 1.5), y + ny * (e + 1.5)) - vz(ks[c], x + nx * (e - 1.5), y + ny * (e - 1.5)))); m *= 1 - .4 * Math.abs(e) / r; if (m > bm) { bm = m; be = e; } }
        if (bm > 4) body.push([l * f, be]);
      }
      var A = 0, B = 0;                              /* priamka e = A + B·t odolná voči odchýlkam */
      if (body.length > N * .3) {
        var bv = -1, tol = Math.max(1.2, r * .12);
        for (var i = 0; i < body.length; i += 2) for (var j = i + 6; j < body.length; j += 3) { var bb = (body[j][1] - body[i][1]) / (body[j][0] - body[i][0]), aa = body[i][1] - bb * body[i][0], v = 0; for (k = 0; k < body.length; k++) if (Math.abs(body[k][1] - aa - bb * body[k][0]) < tol) v++; if (v > bv) { bv = v; A = aa; B = bb; } }
        var S = [0, 0, 0, 0, 0]; body.forEach(function (p) { if (Math.abs(p[1] - A - B * p[0]) < tol) { S[0]++; S[1] += p[0]; S[2] += p[1]; S[3] += p[0] * p[0]; S[4] += p[0] * p[1]; } });
        var D = S[0] * S[3] - S[1] * S[1]; if (S[0] >= body.length * .35 && D > 0) { B = (S[0] * S[4] - S[1] * S[2]) / D; A = (S[2] - B * S[1]) / S[0]; } else A = B = 0;
      }
      var p1 = [a[0] + nx * A, a[1] + ny * A], p2 = [b[0] + nx * (A + B * l), b[1] + ny * (A + B * l)], t = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) + Math.PI / 2;
      lin.push({ c: Math.cos(t), s: Math.sin(t), r: p1[0] * Math.cos(t) + p1[1] * Math.sin(t) });
    }
    var o = []; for (s = 0; s < 4; s++) { var z = priesecnik(lin[(s + 3) % 4], lin[s]); if (!z || Math.hypot(z[0] - q[s][0], z[1] - q[s][1]) > r * 3) return q; o.push(z); }
    return o;
  }

  /** Okraje papiera vo fotke: {q: rohy v podieloch 0 – 1, z: istota} alebo q = null. rychlo = živý obraz z kamery. */
  function najdi(im, rychlo) {
    var m = zmensi(im, rychlo ? 320 : 420), v = hladaj(m, rychlo ? 3 : 4, rychlo ? 16 : 24);
    if (!rychlo) { var v2 = hladaj(m, 0, 24); if (v2.z > v.z * 1.12) v = v2; }
    if (!v.q || v.z < .42) return { q: null, z: v.z };
    var q = v.q.map(function (p) { return [p[0] / m.w, p[1] / m.h]; });
    if (!rychlo) {
      var vm = zmensi(im, 1400), r = Math.round(vm.w / m.w * 3);
      q = spresni(vm, q.map(function (p) { return [p[0] * vm.w, p[1] * vm.h]; }), r).map(function (p) { return [p[0] / vm.w, p[1] / vm.h]; });
    }
    return { q: q.map(function (p) { return [Math.min(1, Math.max(0, p[0])), Math.min(1, Math.max(0, p[1]))]; }), z: v.z };
  }

  /* ---------- narovnanie ---------- */

  function homografia(W, H, q) {                    /* bod výsledku (0..W, 0..H) → bod fotky */
    var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1], x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, de = dx1 * dy2 - dx2 * dy1;
    var g = (dx3 * dy2 - dx2 * dy3) / de, h = (dx1 * dy3 - dx3 * dy1) / de;
    return [(x1 - x0 + g * x1) / W, (x3 - x0 + h * x3) / H, x0, (y1 - y0 + g * y1) / W, (y3 - y0 + h * y3) / H, y0, g / W, h / H];
  }

  function pomer(q, w, h) {                         /* skutočný pomer šírka : výška papiera aj pri šikmom zábere */
    var d = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    var W = Math.max(d(q[0], q[1]), d(q[3], q[2])), H = Math.max(d(q[0], q[3]), d(q[1], q[2])), r = W / H;
    var M = homografia(1, 1, q.map(function (p) { return [p[0] - w / 2, p[1] - h / 2]; }));
    var a = [M[0], M[3], M[6]], b = [M[1], M[4], M[7]], f2;
    if (Math.abs(a[2] * b[2]) > 1e-9) f2 = -(a[0] * b[0] + a[1] * b[1]) / (a[2] * b[2]);
    var f0 = Math.max(w, h) * .78;                  /* bežný objektív telefónu; výpočet sa použije, len keď dáva zmysel */
    if (!(f2 > f0 * f0 * .45 && f2 < f0 * f0 * 2.6)) f2 = f0 * f0;
    var rr = Math.sqrt((a[0] * a[0] + a[1] * a[1]) / f2 + a[2] * a[2]) / Math.sqrt((b[0] * b[0] + b[1] * b[1]) / f2 + b[2] * b[2]);
    if (rr > r * .6 && rr < r * 1.67) r = rr;
    var A4 = Math.SQRT1_2;
    if (Math.abs(r / A4 - 1) < .085) r = A4; else if (Math.abs(r * A4 - 1) < .085) r = 1 / A4;
    return { r: r, dl: Math.max(W, H) };
  }

  /** Vystrihne a narovná papier. q v podieloch, max = najdlhšia strana výsledku, ot = otočenie po 90°. */
  function narovnaj(im, q, max, ot) {
    var Q = q.map(function (p) { return [p[0] * im.w, p[1] * im.h]; }), p = pomer(Q, im.w, im.h);
    var dl = Math.min(max, Math.max(p.dl, Math.min(max, 2400))), W = Math.round(p.r >= 1 ? dl : dl * p.r), H = Math.round(p.r >= 1 ? dl / p.r : dl);
    W = Math.max(16, W); H = Math.max(16, H); ot = ((ot || 0) % 4 + 4) % 4;
    var src = im, k = p.dl / dl; if (k > 1.6) { src = zmensi(im, Math.max(im.w, im.h) / k * 1.15); Q = q.map(function (z) { return [z[0] * src.w, z[1] * src.h]; }); }
    for (var i = 0; i < ot; i++) Q = [Q[3], Q[0], Q[1], Q[2]];
    if (ot % 2) { var t = W; W = H; H = t; }
    var M = homografia(W, H, Q), o = new Uint8ClampedArray(W * H * 4), s = src.d, w = src.w, h = src.h, j = 0;
    for (var y = 0; y < H; y++) {
      var Y = y + .5;
      for (var x = 0; x < W; x++, j += 4) {
        var X = x + .5, z = 1 / (M[6] * X + M[7] * Y + 1), u = (M[0] * X + M[1] * Y + M[2]) * z - .5, v = (M[3] * X + M[4] * Y + M[5]) * z - .5;
        if (u < 0) u = 0; else if (u > w - 1.001) u = w - 1.001; if (v < 0) v = 0; else if (v > h - 1.001) v = h - 1.001;
        var a = u | 0, b = v | 0, fx = u - a, fy = v - b, n = (b * w + a) * 4, m = n + w * 4, c0 = (1 - fx) * (1 - fy), c1 = fx * (1 - fy), c2 = (1 - fx) * fy, c3 = fx * fy;
        o[j] = s[n] * c0 + s[n + 4] * c1 + s[m] * c2 + s[m + 4] * c3; o[j + 1] = s[n + 1] * c0 + s[n + 5] * c1 + s[m + 1] * c2 + s[m + 5] * c3;
        o[j + 2] = s[n + 2] * c0 + s[n + 6] * c1 + s[m + 2] * c2 + s[m + 6] * c3; o[j + 3] = 255;
      }
    }
    return { w: W, h: H, d: o };
  }

  /* ---------- úprava ---------- */

  function podklad(a, w, h) {                       /* farba papiera po ploche (tiene, žlté svetlo) – vráti malú mriežku */
    var c = Math.max(6, Math.round(Math.max(w, h) / 90)), W = Math.ceil(w / c), H = Math.ceil(h / c), g = new Float32Array(W * H), hi = new Uint16Array(64);
    for (var Y = 0; Y < H; Y++) for (var X = 0; X < W; X++) {
      hi.fill(0); var n = 0, st = Math.max(1, c >> 3);
      for (var y = Y * c; y < Math.min(h, (Y + 1) * c); y += st) for (var x = X * c; x < Math.min(w, (X + 1) * c); x += st) { hi[a[y * w + x] >> 2]++; n++; }
      var k = 63, s = 0; while (k > 0 && (s += hi[k]) < n * .2) k--; g[Y * W + X] = k * 4 + 2;
    }
    extrem(g, W, H, 4, true); extrem(g, W, H, 4, false); rozmaz(g, W, H, 2);
    return { g: g, W: W, H: H, c: c };
  }

  function vyrovnaj(a, w, h) {                      /* papier všade rovnako biely */
    var p = podklad(a, w, h), o = new Uint8ClampedArray(a.length);
    for (var y = 0; y < h; y++) {
      var gy = Math.min(p.H - 1, Math.max(0, (y + .5) / p.c - .5)), y0 = gy | 0, y1 = Math.min(p.H - 1, y0 + 1), fy = gy - y0;
      for (var x = 0; x < w; x++) {
        var gx = Math.min(p.W - 1, Math.max(0, (x + .5) / p.c - .5)), x0 = gx | 0, x1 = Math.min(p.W - 1, x0 + 1), fx = gx - x0;
        var b = (p.g[y0 * p.W + x0] * (1 - fx) + p.g[y0 * p.W + x1] * fx) * (1 - fy) + (p.g[y1 * p.W + x0] * (1 - fx) + p.g[y1 * p.W + x1] * fx) * fy;
        o[y * w + x] = a[y * w + x] * 245 / Math.max(28, b);
      }
    }
    return o;
  }

  function zaostri(a, w, h, sila) {
    if (!sila) return a;
    var r = Math.max(1, Math.round(Math.max(w, h) / 1700)), t = rozmaz(Float32Array.from(a), w, h, r), o = new Uint8ClampedArray(a.length);
    for (var i = 0; i < a.length; i++) o[i] = a[i] + (a[i] - t[i]) * sila;
    return o;
  }

  function skvrny(b, w, h, min) {                   /* zmaže čierne ostrovčeky menšie než min bodov */
    var st = new Int32Array(Math.max(64, min * 9)), vid = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) {
      if (!b[i] || vid[i]) continue;
      var n = 0, hl = 0, velky = false; st[n++] = i; vid[i] = 1;
      while (hl < n) {
        var p = st[hl++], x = p % w, y = (p / w) | 0;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { var X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; var q = Y * w + X; if (b[q] && !vid[q]) { vid[q] = 1; if (n < st.length) st[n++] = q; else velky = true; } }
        if (velky || n >= min) { velky = true; break; }
      }
      if (velky) { var z = []; while (hl < n) z.push(st[hl++]); while (z.length) { p = z.pop(); x = p % w; y = (p / w) | 0; for (dy = -1; dy <= 1; dy++) for (dx = -1; dx <= 1; dx++) { X = x + dx; Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; q = Y * w + X; if (b[q] && !vid[q]) { vid[q] = 1; z.push(q); } } } }
      else for (var k = 0; k < n; k++) b[st[k]] = 0;
    }
  }

  function okraje(b, w, h) {                        /* tmavé zvyšky stola pri kraji: čierne miesta, ktoré sa dotýkajú okraja a ostávajú celé pri ňom */
    var pas = Math.round(Math.max(w, h) * .035), vid = new Uint8Array(b.length);
    function od(i) {
      if (!b[i] || vid[i]) return;
      var z = [i], k = 0, von = false; vid[i] = 1;
      while (k < z.length) {
        var p = z[k++], x = p % w, y = (p / w) | 0;
        if (x >= pas && y >= pas && x < w - pas && y < h - pas) { von = true; continue; }
        if (x > 0 && b[p - 1] && !vid[p - 1]) { vid[p - 1] = 1; z.push(p - 1); } if (x < w - 1 && b[p + 1] && !vid[p + 1]) { vid[p + 1] = 1; z.push(p + 1); }
        if (y > 0 && b[p - w] && !vid[p - w]) { vid[p - w] = 1; z.push(p - w); } if (y < h - 1 && b[p + w] && !vid[p + w]) { vid[p + w] = 1; z.push(p + w); }
      }
      if (!von) for (k = 0; k < z.length; k++) b[z[k]] = 0;
    }
    for (var x = 0; x < w; x++) { od(x); od((h - 1) * w + x); } for (var y = 0; y < h; y++) { od(y * w); od(y * w + w - 1); }
  }

  function cb(a, w, h, u) {                         /* čiernobiela: každý bod je buď papier, alebo písmo */
    var n = w * h, W = w + 1, S = new Float64Array(W * (h + 1)), K = new Float64Array(W * (h + 1)), x, y, i;
    for (y = 0; y < h; y++) { var s = 0, k = 0; for (x = 0; x < w; x++) { var v = a[y * w + x]; s += v; k += v * v; i = (y + 1) * W + x + 1; S[i] = S[i - W] + s; K[i] = K[i - W] + k; } }
    var r = Math.max(6, Math.round(Math.max(w, h) / 110)), t = u.tma / 100, cis = u.cist / 100;
    var kk = .34 - .3 * t, strop = 244 - 78 * cis, plno = 60 + 95 * t, o = new Uint8Array(n);
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (x = 0; x < w; x++) {
        v = a[y * w + x]; if (v >= strop) continue;
        if (v < plno) { o[y * w + x] = 1; continue; }
        var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), c = (x1 - x0) * (y1 - y0), A = y0 * W, B = y1 * W;
        var m = (S[B + x1] - S[B + x0] - S[A + x1] + S[A + x0]) / c, sd = Math.sqrt(Math.max(0, (K[B + x1] - K[B + x0] - K[A + x1] + K[A + x0]) / c - m * m));
        if (v < m * (1 + kk * (sd / 110 - 1))) o[y * w + x] = 1;
      }
    }
    okraje(o, w, h);
    if (u.skvrny) skvrny(o, w, h, Math.round(u.skvrny / 100 * 34 * Math.pow(Math.max(w, h) / 3000, 2)) + 1);
    return o;
  }

  var ZAKLAD = { cb: { tma: 50, cist: 40, ostr: 40, skvrny: 35 }, siva: { tma: 50, cist: 45, ostr: 30 }, farba: { tma: 45, cist: 40, ostr: 30, syt: 50 }, foto: { jas: 50, kon: 50, ostr: 0 } };

  /** Úprava narovnanej strany. rezim: cb | siva | farba | foto. Vráti {w, h, d} a pri čiernobielej aj b (1 = písmo). */
  function uprav(im, rezim, u) {
    u = Object.assign({}, ZAKLAD[rezim], u || {});
    var n = im.w * im.h, d = im.d, w = im.w, h = im.h, o = new Uint8ClampedArray(n * 4), i, j, c, lut = new Uint8ClampedArray(256), a;
    if (rezim === "foto") {
      var k = Math.pow(3, (u.kon - 50) / 50), p = (u.jas - 50) * 1.6; for (i = 0; i < 256; i++) lut[i] = (i - 128) * k + 128 + p;
    } else {                                        /* úrovne: čo je pod „čiernou“, je čierne, čo nad „bielou“, je biele */
      var cier = 10 + u.tma * 1.3, bie = 250 - u.cist * .6, gam = Math.pow(2, (u.tma - 50) / 70); if (rezim === "farba") cier *= .6;
      for (i = 0; i < 256; i++) lut[i] = 255 * Math.pow(Math.min(1, Math.max(0, (i - cier) / (bie - cier))), gam);
    }
    if (rezim === "cb" || rezim === "siva") {
      a = new Uint8ClampedArray(n); for (i = 0, j = 0; i < n; i++, j += 4) a[i] = .3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2];
      a = zaostri(vyrovnaj(a, w, h), w, h, u.ostr / 50);
      if (rezim === "cb") { var b = cb(a, w, h, u); for (i = 0, j = 0; i < n; i++, j += 4) { o[j] = o[j + 1] = o[j + 2] = b[i] ? 0 : 255; o[j + 3] = 255; } return { w: w, h: h, d: o, b: b }; }
      for (i = 0, j = 0; i < n; i++, j += 4) { o[j] = o[j + 1] = o[j + 2] = lut[a[i]]; o[j + 3] = 255; }
      return { w: w, h: h, d: o };
    }
    for (c = 0; c < 3; c++) {
      a = new Uint8ClampedArray(n); for (i = 0, j = c; i < n; i++, j += 4) a[i] = d[j];
      if (rezim === "farba") a = vyrovnaj(a, w, h);
      a = zaostri(a, w, h, u.ostr / 50); for (i = 0, j = c; i < n; i++, j += 4) o[j] = lut[a[i]];
    }
    var sy = rezim === "farba" ? .2 + u.syt / 50 * .95 : 1;
    for (j = 0; j < n * 4; j += 4) { if (sy !== 1) { var l = .3 * o[j] + .59 * o[j + 1] + .11 * o[j + 2], R = o[j], G = o[j + 1], B = o[j + 2]; o[j] = l + (R - l) * sy; o[j + 1] = l + (G - l) * sy; o[j + 2] = l + (B - l) * sy; } o[j + 3] = 255; }
    return { w: w, h: h, d: o };
  }

  /** Malý obtlačok strany (16 × 22 sivých bodov) – podľa neho sa pozná, či je pod kamerou už iná strana. */
  function obtlacok(im, q) {
    var M = homografia(16, 22, q.map(function (p) { return [p[0] * im.w, p[1] * im.h]; })), o = [], s = 0;
    for (var y = 0; y < 22; y++) for (var x = 0; x < 16; x++) { var z = M[6] * (x + .5) + M[7] * (y + .5) + 1, v = 0;
      var u = Math.round((M[0] * (x + .5) + M[1] * (y + .5) + M[2]) / z), t = Math.round((M[3] * (x + .5) + M[4] * (y + .5) + M[5]) / z);
      for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) { var i = (Math.min(im.h - 1, Math.max(0, t + a)) * im.w + Math.min(im.w - 1, Math.max(0, u + b))) * 4; v += im.d[i + 1] / 9; } o.push(v); s += v; }
    s /= o.length; return o.map(function (v) { return v / (s + 1) * 128; });
  }

  function bity(b, w, h) { var r = (w + 7) >> 3, o = new Uint8Array(r * h); for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (!b[y * w + x]) o[y * r + (x >> 3)] |= 128 >> (x & 7); return o; }   /* 1 bod = 1 bit, do PDF */

  return { najdi: najdi, narovnaj: narovnaj, uprav: uprav, zmensi: zmensi, obtlacok: obtlacok, bity: bity, ZAKLAD: ZAKLAD };
})();

if (typeof module !== "undefined") module.exports = JADRO;
else if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) {
  /* posledná fotka a posledné narovnanie ostávajú v pamäti, aby posúvanie posuvníkov bolo plynulé */
  var ZDROJ = { k: null }, ROVNY = { k: null };
  self.onmessage = function (e) {
    var m = e.data, o = { id: m.id }, tr = [];
    try {
      if (m.im) { m.im.d = new Uint8ClampedArray(m.im.buf); if (m.kluc) { ZDROJ = { k: m.kluc, im: m.im }; ROVNY = { k: null }; } }
      if (m.co === "zivo") { o.v = JADRO.najdi(m.im, true); if (o.v.q) o.v.ob = JADRO.obtlacok(m.im, o.v.q); }
      else {
        if (m.kluc && ZDROJ.k !== m.kluc) { o.chyba = "zdroj"; self.postMessage(o); return; }
        if (m.co === "najdi") o.v = JADRO.najdi(ZDROJ.im, false);
        if (m.co === "strana") {
          var rk = JSON.stringify([m.kluc, m.q, m.max, m.ot]); if (ROVNY.k !== rk) ROVNY = { k: rk, im: JADRO.narovnaj(ZDROJ.im, m.q, m.max, m.ot) };
          var s = JADRO.uprav(ROVNY.im, m.rezim, m.u); o.v = { w: s.w, h: s.h };
          if (m.bity && s.b) { o.v.bity = JADRO.bity(s.b, s.w, s.h).buffer; tr.push(o.v.bity); } else { o.v.buf = s.d.buffer; tr.push(s.d.buffer); }
          if (m.pusti) { ZDROJ = { k: null }; ROVNY = { k: null }; }
        }
      }
    } catch (x) { o.chyba = String(x && x.message || x); }
    self.postMessage(o, tr);
  };
}
