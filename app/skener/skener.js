/* Skener dokumentov – obrazovky a ovládanie. Obraz spracúva jadro.js v samostatnom vlákne; všetko ostáva v telefóne.
   Strana = { id, foto (pôvodná fotka), w, h, q (rohy papiera v podieloch), ot (otočenie × 90°), rezim, u (posuvníky), nahlad }.
   Rozrobený dokument sa priebežne ukladá v prehliadači (IndexedDB), takže prežije aj zavretie stránky. */
(function () {
  "use strict";
  var CFG = window.SKENER || { url: "", v: "", spat: "" };
  var HL = new URLSearchParams(location.search), KAM = window.parent !== window && HL.get("vlozit") || "";   /* KAM = otvorené z Workspacu: hotový súbor sa uloží k tomu záznamu */
  function povedz(o) { window.parent.postMessage(o, location.origin); }
  var $ = function (i) { return document.getElementById(i); };
  var IK = { x: "M6 6l12 12M18 6L6 18", plus: "M12 5v14M5 12h14", blesk: "M13 3L5 14h6l-1 7 8-11h-6z", gal: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01", orez: "M7 2v15h15M2 7h15v15", uprav: "M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 104 0 2 2 0 10-4 0M7 17a2 2 0 104 0 2 2 0 10-4 0", ot: "M20 12a8 8 0 11-2.5-5.8M20 3v5h-5", kos: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5", foto: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8" };
  function ik(n) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + IK[n] + '"/></svg>'; }

  var REZ = { cb: "Čiernobiela", siva: "Sivá", farba: "Farebná", foto: "Fotka" };
  var ZAKLAD = { cb: { tma: 50, cist: 40, ostr: 40, skvrny: 35 }, siva: { tma: 50, cist: 45, ostr: 30 }, farba: { tma: 45, cist: 40, ostr: 30, syt: 50 }, foto: { jas: 50, kon: 50, ostr: 0 } };   /* rovnaké ako v jadro.js */
  var POS = { tma: "Sila písma", cist: "Čistý papier", ostr: "Ostrosť", skvrny: "Zmazať bodky", syt: "Sýtosť farieb", jas: "Jas", kon: "Kontrast" };
  var CELA = [[0, 0], [1, 0], [1, 1], [0, 1]];
  var strany = [], akt = 0, kopia = function (o) { return JSON.parse(JSON.stringify(o)); };
  var PAM = {}; try { PAM = JSON.parse(localStorage.getItem("skener") || "{}"); } catch (e) {}
  function pamataj(k, v) { PAM[k] = v; try { localStorage.setItem("skener", JSON.stringify(PAM)); } catch (e) {} }

  /* ---------- správa ---------- */
  var sprT;
  function sprava(t, tl, fn) { var s = $("sprava"), b = s.lastElementChild; s.firstElementChild.textContent = t; b.hidden = !tl; b.textContent = tl || ""; b.onclick = function () { s.hidden = true; fn(); }; s.hidden = false; clearTimeout(sprT); sprT = setTimeout(function () { s.hidden = true; }, tl ? 6000 : 3000); }

  /* ---------- vlákna na výpočty ---------- */
  function vlakno() {
    var w = new Worker(CFG.url + "jadro.js?v=" + CFG.v), c = 0, ck = {};
    w.onmessage = function (e) { var z = ck[e.data.id]; if (!z) return; delete ck[e.data.id]; if (e.data.chyba) z[1](new Error(e.data.chyba)); else z[0](e.data.v); };
    w.onerror = function (e) { Object.keys(ck).forEach(function (k) { ck[k][1](new Error(e.message || "výpočet zlyhal")); delete ck[k]; }); };
    return function (m, tr) { return new Promise(function (ok, zle) { m.id = ++c; ck[c] = [ok, zle]; w.postMessage(m, tr || []); }); };
  }
  var praca = vlakno(), zivo = vlakno(), rad = Promise.resolve(), nacitana = null;
  function poradie(fn) { var p = rad.then(fn); rad = p.catch(function () {}); return p; }   /* vždy len jedna fotka naraz, kvôli pamäti telefónu */

  function obrazok(blob) { return new Promise(function (ok, zle) { var u = URL.createObjectURL(blob), i = new Image(); i.onload = function () { ok(i); setTimeout(function () { URL.revokeObjectURL(u); }, 0); }; i.onerror = function () { URL.revokeObjectURL(u); zle(new Error("Fotku sa nepodarilo otvoriť")); }; i.src = u; }); }
  function platno(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function doBlobu(c, typ, kv) { return new Promise(function (ok, zle) { c.toBlob(function (b) { b ? ok(b) : zle(new Error("Telefónu došla pamäť")); }, typ, kv); }); }
  function uvolni(c) { c.width = c.height = 0; }

  function zdroj(s) {                                /* pôvodná fotka strany do vlákna (ak tam ešte nie je) */
    if (nacitana === s.id) return Promise.resolve(null);
    return obrazok(s.foto).then(function (i) {
      var c = platno(s.w, s.h), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(i, 0, 0, s.w, s.h);
      var d = x.getImageData(0, 0, s.w, s.h); uvolni(c); return { w: s.w, h: s.h, buf: d.data.buffer };
    });
  }
  function posli(s, m) { return zdroj(s).then(function (im) { m.kluc = s.id; if (im) { m.im = im; nacitana = s.id; } return praca(m, im ? [im.buf] : []); }).catch(function (e) { nacitana = null; throw e; }); }
  function vyrob(s, max, bity) { return posli(s, { co: "strana", q: s.q, ot: s.ot, rezim: s.rezim, u: s.u, max: max, bity: bity }); }
  function naPlatno(c, v) { c.width = v.w; c.height = v.h; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(v.buf), v.w, v.h), 0, 0); return c; }

  /* ---------- uloženie rozrobeného dokumentu ---------- */
  var db = new Promise(function (ok) { try { var r = indexedDB.open("skener", 1); r.onupgradeneeded = function () { r.result.createObjectStore("strany", { keyPath: "id" }); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ok(null); }; } catch (e) { ok(null); } });
  function zapis(fn) { return db.then(function (d) { if (d) try { fn(d.transaction("strany", "readwrite").objectStore("strany")); } catch (e) {} }); }
  function zapisStranu(s) { var k = strany.indexOf(s); if (k >= 0) zapis(function (t) { t.put({ id: s.id, kam: KAM, por: k, foto: s.foto, w: s.w, h: s.h, q: s.q, ot: s.ot, rezim: s.rezim, u: s.u, nahlad: s.nahlad }); }); }
  function zapisVsetky() { strany.forEach(zapisStranu); }
  function nacitajRozrobene() { return db.then(function (d) { return d ? new Promise(function (ok) { var r = d.transaction("strany").objectStore("strany").getAll(); r.onsuccess = function () { ok(upratane(r.result).sort(function (a, b) { return a.por - b.por; })); }; r.onerror = function () { ok([]); }; }) : []; }); }

  function upratane(l) {                             /* rozrobené strany z iného miesta sa nemiešajú; z Workspacu sa po týždni zmažú */
    var stare = l.filter(function (s) { return s.kam && s.kam !== KAM && Date.now() - parseInt(s.id.slice(0, -5), 36) > 7 * 864e5; });
    if (stare.length) zapis(function (t) { stare.forEach(function (s) { t.delete(s.id); }); });
    return l.filter(function (s) { return (s.kam || "") === KAM; });
  }
  function zahod(l) { zapis(function (t) { l.forEach(function (s) { t.delete(s.id); }); }); }

  /* ---------- nová strana ---------- */
  function pridaj(foto, w, h, odhad) {
    var rz = REZ[PAM.rezim] ? PAM.rezim : "cb";
    var s = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), foto: foto, w: w, h: h, q: null, ot: 0, rezim: rz, u: Object.assign({}, ZAKLAD[rz], (PAM.u || {})[rz]), nahlad: null };
    strany.push(s); pocet();
    return poradie(function () {
      return posli(s, { co: "najdi" }).then(function (v) { s.q = v.q || odhad || kopia(CELA); s.nenajdene = !v.q && !odhad; return nahlad(s); });
    }).catch(function (e) { if (!s.q) s.q = kopia(CELA); sprava("Stranu sa nepodarilo spracovať: " + e.message); });
  }
  function nahlad(s) {                               /* volať len v poradí */
    return vyrob(s, 1600).then(function (v) { var c = naPlatno(platno(1, 1), v); return doBlobu(c, "image/jpeg", .85).then(function (b) { uvolni(c); s.nahlad = b; if (s.url) URL.revokeObjectURL(s.url); s.url = URL.createObjectURL(b); zapisStranu(s); ukazZmenu(s); }); });
  }
  function prerob(s) { return poradie(function () { return strany.indexOf(s) < 0 ? null : nahlad(s); }).catch(function (e) { sprava("Úprava sa nepodarila: " + e.message); }); }
  function ukazZmenu(s) { pocet(); if (!$("strany").hidden) { pas(); if (strany[akt] === s && $("uprava").hidden) kresli(); } }

  function zoSuborov(l) {
    var f = Array.prototype.slice.call(l); if (!f.length) return;
    sprava(f.length > 1 ? "Pridávam " + f.length + " fotiek…" : "Pridávam fotku…");
    var od = strany.length, p = Promise.resolve();
    f.forEach(function (x) { p = p.then(function () { return obrazok(x).then(function (i) {
      var k = Math.min(1, 4032 / Math.max(i.naturalWidth, i.naturalHeight)), w = Math.round(i.naturalWidth * k), h = Math.round(i.naturalHeight * k), c = platno(w, h); c.getContext("2d").drawImage(i, 0, 0, w, h);
      return doBlobu(c, "image/jpeg", .93).then(function (b) { uvolni(c); pridaj(b, w, h); });
    }).catch(function () { sprava("Súbor " + x.name + " nie je fotka, ktorú vie telefón otvoriť"); }); }); });
    p.then(function () { if (strany.length > od) { akt = od; stranyUkaz(); } });
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-foto]"), function (i) { i.onchange = function () { zoSuborov(i.files); i.value = ""; }; });

  /* ---------- obrazovky ---------- */
  function obr(n) { ["kamera", "strany", "orez"].forEach(function (x) { $(x).hidden = x !== n; }); if (n !== "kamera") stop(); }

  /* ---------- kamera ---------- */
  var V = $("video"), stream = null, bezi = 0, qZ = null, stabil = 0, poslOb = null, nabite = true, foti = false, AUTO = PAM.auto !== false, bezFotky = false;
  function kamera() {
    obr("kamera"); pocet(); $("k-bez").hidden = true; rada("Zapínam kameru…");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { bez("Táto stránka nemá prístup ku kamere. Stranu môžete odfotiť priamo telefónom."); return; }
    var c = ++bezi;
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } } }).then(function (st) {
      if (c !== bezi) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = st; V.srcObject = st; var t = st.getVideoTracks()[0], cap = t.getCapabilities ? t.getCapabilities() : {};
      $("k-blesk").hidden = !cap.torch; $("k-blesk").setAttribute("aria-pressed", "false");
      t.onended = function () { if (c === bezi && !$("kamera").hidden) kamera(); };
      qZ = null; stabil = 0; poslOb = null; nabite = true;
      return V.play().catch(function () {}).then(function () { slucka(c); });
    }).catch(function (e) { if (c === bezi) bez(e && e.name === "NotAllowedError" ? "Kamera je pre túto stránku vypnutá. Povolíte ju v nastaveniach prehliadača pri tejto stránke, alebo stranu odfoťte priamo telefónom." : "Kameru sa nepodarilo zapnúť. Stranu môžete odfotiť priamo telefónom."); });
  }
  function stop() { bezi++; if (stream) stream.getTracks().forEach(function (t) { t.onended = null; t.stop(); }); stream = null; V.srcObject = null; }
  function bez(t) { rada(""); $("k-bez-t").textContent = t; $("k-bez").hidden = false; $("k-spust").disabled = true; }
  function rada(t) { var r = $("k-rada"); if (r.textContent !== t) r.textContent = t; }
  function pocet() { var n = strany.length, h = $("k-hotovo"); h.hidden = !n; h.querySelector("b").textContent = n; var p = strany[n - 1]; if (p && p.url) h.querySelector("img").src = p.url; if (!n) h.querySelector("img").removeAttribute("src"); }

  var mala = platno(1, 1);
  function slucka(c) {
    if (c !== bezi) return;
    $("k-spust").disabled = false;
    if (!V.videoWidth || foti || document.hidden) { setTimeout(function () { slucka(c); }, 120); return; }
    var k = 320 / Math.max(V.videoWidth, V.videoHeight), w = Math.round(V.videoWidth * k), h = Math.round(V.videoHeight * k), zac = performance.now();
    if (mala.width !== w || mala.height !== h) { mala.width = w; mala.height = h; }
    var x = mala.getContext("2d", { willReadFrequently: true }); x.drawImage(V, 0, 0, w, h); var d = x.getImageData(0, 0, w, h);
    zivo({ co: "zivo", im: { w: w, h: h, buf: d.data.buffer } }, [d.data.buffer]).then(function (v) { if (c === bezi && !foti) posud(v); }).catch(function () {}).then(function () { setTimeout(function () { slucka(c); }, Math.max(15, 90 - (performance.now() - zac))); });
  }
  var chybaQ = 0;
  function posud(v) {
    var teraz = performance.now();
    if (!v.q) { if (++chybaQ > 4) { qZ = null; nabite = true; } stabil = 0; priebeh(0); rada("Namierte na dokument"); ciara(); return; }
    chybaQ = 0;
    var pohyb = qZ ? Math.max.apply(null, v.q.map(function (p, i) { return Math.hypot(p[0] - qZ[i][0], p[1] - qZ[i][1]); })) : 1;
    qZ = pohyb > .08 ? v.q : v.q.map(function (p, i) { return [qZ[i][0] * .55 + p[0] * .45, qZ[i][1] * .55 + p[1] * .45]; });
    if (!nabite && poslOb) { var r = 0; v.ob.forEach(function (o, i) { r += Math.abs(o - poslOb[i]); }); if (r / v.ob.length > 9) nabite = true; }   /* pod kamerou je už iná strana */
    if (pohyb > .022 || v.z < .6) stabil = 0; else if (!stabil) stabil = teraz;
    var cas = stabil ? teraz - stabil : 0;
    if (!AUTO) { priebeh(0); rada("Dokument nájdený"); }
    else if (!nabite) { priebeh(0); rada("Odfotené. Vložte ďalšiu stranu"); }
    else { priebeh(Math.min(1, cas / 1000)); rada(cas ? "Držte pokojne" : "Dokument nájdený"); if (cas > 1000) { odfot(v.ob); } }
    ciara();
  }
  function priebeh(p) { $("k-spust").style.setProperty("--p", Math.round(p * 100) + "%"); }
  function ciara() {                                 /* medený obrys papiera cez živý obraz */
    var k = $("kresba"), W = k.clientWidth, H = k.clientHeight, r = Math.min(2, window.devicePixelRatio || 1); if (k.width !== Math.round(W * r)) k.width = Math.round(W * r); if (k.height !== Math.round(H * r)) k.height = Math.round(H * r);
    var x = k.getContext("2d"); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, W, H); if (!qZ) return;
    var m = Math[W > H ? "min" : "max"](W / V.videoWidth, H / V.videoHeight), ox = (W - V.videoWidth * m) / 2, oy = (H - V.videoHeight * m) / 2;
    x.beginPath(); qZ.forEach(function (p, i) { x[i ? "lineTo" : "moveTo"](ox + p[0] * V.videoWidth * m, oy + p[1] * V.videoHeight * m); }); x.closePath();
    x.fillStyle = "rgba(224,166,133,.2)"; x.fill(); x.lineJoin = "round"; x.lineWidth = 3; x.strokeStyle = "#F0AE87"; x.stroke();
  }
  function snimka() {                                /* plná fotka z objektívu, keď ju prehliadač vie; inak ostrý záber zo živého obrazu */
    var w = V.videoWidth, h = V.videoHeight, c = platno(w, h); c.getContext("2d").drawImage(V, 0, 0, w, h);
    var zaber = doBlobu(c, "image/jpeg", .94).then(function (b) { uvolni(c); return { b: b, w: w, h: h }; });
    if (bezFotky || !window.ImageCapture || !ImageCapture.prototype.takePhoto || !stream) return zaber;
    var f = new Promise(function (ok, zle) { setTimeout(function () { zle(new Error("čas")); }, 2500); new ImageCapture(stream.getVideoTracks()[0]).takePhoto().then(ok, zle); });
    return f.then(function (b) { return obrazok(b).then(function (i) {
      var W = i.naturalWidth, H = i.naturalHeight; if (W * H < w * h * 1.25 || (W > H) !== (w > h)) return zaber;
      var k = Math.min(1, 4032 / Math.max(W, H)); W = Math.round(W * k); H = Math.round(H * k); var p = platno(W, H); p.getContext("2d").drawImage(i, 0, 0, W, H);
      return doBlobu(p, "image/jpeg", .94).then(function (b2) { uvolni(p); return { b: b2, w: W, h: H, ina: true }; });
    }); }).catch(function () { bezFotky = true; return zaber; });
  }
  function odfot(ob) {
    if (foti || !V.videoWidth) return; foti = true; poslOb = ob || null; nabite = !ob; stabil = 0; priebeh(0);
    var q = qZ && kopia(qZ), bl = $("blysk"); bl.className = ""; void bl.offsetWidth; bl.className = "ano";
    snimka().then(function (f) { pridaj(f.b, f.w, f.h, f.ina ? null : q); }).catch(function (e) { sprava("Fotka sa nepodarila: " + e.message); }).then(function () { foti = false; });
  }
  $("k-zavri").innerHTML = $("s-zavri").innerHTML = $("z-zavri").innerHTML = ik("x"); $("k-blesk").innerHTML = ik("blesk"); $("k-gal").innerHTML = ik("gal");
  $("k-spust").onclick = function () { odfot(null); };
  $("k-auto").setAttribute("aria-pressed", AUTO);
  $("k-auto").onclick = function () { AUTO = !AUTO; stabil = 0; pamataj("auto", AUTO); this.setAttribute("aria-pressed", AUTO); sprava(AUTO ? "Strana sa odfotí sama, keď podržíte telefón pokojne" : "Fotí sa len tlačidlom"); };
  $("k-blesk").onclick = function () { var b = this, z = b.getAttribute("aria-pressed") !== "true"; if (stream) stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: z }] }).then(function () { b.setAttribute("aria-pressed", z); }).catch(function () { b.hidden = true; }); };
  function von() { if (KAM) { stop(); povedz({ sken: "zavri" }); } else if (CFG.spat) location.href = CFG.spat; }
  $("k-zavri").onclick = function () { if (strany.length) stranyUkaz(); else von(); };
  $("k-hotovo").onclick = function () { akt = strany.length - 1; stranyUkaz(); };
  document.addEventListener("visibilitychange", function () { if (document.hidden) { if (stream) { stop(); V.dataset.spi = 1; } } else if (V.dataset.spi && !$("kamera").hidden) { delete V.dataset.spi; kamera(); } });

  /* ---------- strany ---------- */
  function stranyUkaz() { if (!strany.length) { kamera(); return; } obr("strany"); akt = Math.max(0, Math.min(akt, strany.length - 1)); pas(); kresli(); }
  function pas() {
    $("s-pocet").textContent = strany.length > 1 ? "Strana " + (akt + 1) + " z " + strany.length : "";
    if (tah) return;
    var p = $("pas"), px = p.scrollLeft; p.innerHTML = "";
    strany.forEach(function (s, i) { var b = document.createElement("button"); b.className = "st"; b.setAttribute("aria-label", "Strana " + (i + 1)); b.setAttribute("aria-current", i === akt); if (s.url) b.style.backgroundImage = "url(" + s.url + ")"; b.innerHTML = "<span>" + (i + 1) + "</span>"; b.onclick = function () { if (bolTah) return; akt = i; pas(); kresli(); }; tahanie(b, s); p.appendChild(b); });
    var n = document.createElement("button"); n.className = "plus"; n.setAttribute("aria-label", "Pridať stranu"); n.innerHTML = ik("plus"); n.onclick = kamera; p.appendChild(n);
    p.scrollLeft = px; var a = p.children[akt]; if (a && (a.offsetLeft < p.scrollLeft || a.offsetLeft + 60 > p.scrollLeft + p.clientWidth)) p.scrollLeft = a.offsetLeft - p.clientWidth / 2;
  }
  var tah = null, bolTah = false;
  function tahanie(b, s) {                           /* podržať a presunúť = zmena poradia strán */
    var t, x0, drz = false;
    b.addEventListener("touchmove", function (e) { if (drz) e.preventDefault(); }, { passive: false });
    b.oncontextmenu = function (e) { e.preventDefault(); };
    b.onpointerdown = function (e) { x0 = e.clientX; bolTah = false; t = setTimeout(function () { drz = bolTah = true; tah = s; b.classList.add("tah"); try { b.setPointerCapture(e.pointerId); } catch (x) {} }, 280); };
    b.onpointermove = function (e) {
      if (!drz) { if (Math.abs(e.clientX - x0) > 8) clearTimeout(t); return; }
      var p = $("pas"), d = Array.prototype.slice.call(p.querySelectorAll(".st")), i = d.indexOf(b), stred = function (el) { var r = el.getBoundingClientRect(); return r.left + r.width / 2; };
      if (i > 0 && e.clientX < stred(d[i - 1]) + 10) p.insertBefore(b, d[i - 1]); else if (i < d.length - 1 && e.clientX > stred(d[i + 1]) - 10) p.insertBefore(d[i + 1], b); else return;
      var z = strany[akt]; i = strany.indexOf(s); strany.splice(i, 1); strany.splice(Array.prototype.indexOf.call(p.children, b), 0, s); akt = strany.indexOf(z);
      Array.prototype.forEach.call(p.querySelectorAll(".st span"), function (q, n) { q.textContent = n + 1; });
    };
    b.onpointerup = b.onpointercancel = function () { clearTimeout(t); if (!drz) return; drz = false; tah = null; akt = strany.indexOf(s); zapisVsetky(); pas(); kresli(); setTimeout(function () { bolTah = false; }, 60); };
  }
  var krC = 0;
  function kresli() {
    var s = strany[akt], c = $("platno"), n = ++krC, k = s.id + s.ot + JSON.stringify(s.q); if (PR.k !== k) { PR.k = k; pribliz(1, 0, 0); } $("s-kolo").hidden = !!s.nahlad; c.style.visibility = s.nahlad ? "" : "hidden"; if (!s.nahlad) return;
    obrazok(s.nahlad).then(function (i) { if (n !== krC) return; c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d").drawImage(i, 0, 0); ostro(); });
  }
  /* priblíženie strany (od 2.3.89): dva prsty približujú len dokument, jeden ho posúva, ťuknutie priblíži a vráti; bez priblíženia prst do strán = iná strana */
  var PR = { z: 1, x: 0, y: 0, k: "" }, ostrT, ostre = 0;
  function miesto() { var c = $("platno"), p = $("plocha"); return { x: c.offsetLeft + c.offsetWidth / 2, y: c.offsetTop + c.offsetHeight / 2, w: c.offsetWidth, h: c.offsetHeight, W: p.clientWidth, H: p.clientHeight }; }
  function pribliz(z, x, y, plynulo) {               /* x, y = posun stredu dokumentu; okraj dokumentu sa neodtiahne od okraja plochy */
    var m = miesto(), mx, my; z = Math.min(8, Math.max(1, z)); mx = Math.max(0, (m.w * z - m.W) / 2); my = Math.max(0, (m.h * z - m.H) / 2);
    PR.z = z; PR.x = Math.min(mx, Math.max(-mx, x)); PR.y = Math.min(my, Math.max(-my, y));
    var c = $("platno").style; c.transition = plynulo ? "transform .2s ease-out" : "none"; c.transform = z === 1 ? "" : "translate(" + PR.x + "px," + PR.y + "px) scale(" + z + ")"; ostro();
  }
  function priblizK(z, px, py, plynulo) { var m = miesto(), k = Math.min(8, Math.max(1, z)) / PR.z; pribliz(z, px - m.x - (px - m.x - PR.x) * k, py - m.y - (py - m.y - PR.y) * k, plynulo); }   /* bod pod prstami ostane na mieste */
  function ostro() {                                 /* pri priblížení sa strana dokreslí v plnom rozlíšení, ako bude v PDF */
    clearTimeout(ostrT); if (PR.z < 1.5 || ostre === krC) return;
    ostrT = setTimeout(function () {
      if (prsty.size) { ostro(); return; } var s = strany[akt], n = krC; if (!s || !s.nahlad || zBezi) return;
      poradie(function () { return n === krC && PR.z >= 1.5 && !$("strany").hidden ? vyrob(s, 3508) : null; }).then(function (v) { if (v && n === krC && strany[akt] === s && !$("strany").hidden) { naPlatno($("platno"), v); ostre = n; } }).catch(function () {});
    }, 350);
  }
  var prsty = new Map();
  (function () {
    var p = $("plocha"), tuk = null, d0, poslT = 0, bod = function (e) { var r = p.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    function stav() { var b = Array.from(prsty.values()), a = b[0], c = b[1] || a; return { x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2, d: Math.hypot(a[0] - c[0], a[1] - c[1]) }; }
    p.onpointerdown = function (e) { if (e.button || prsty.size > 1) return; try { p.setPointerCapture(e.pointerId); } catch (x) {} var b = bod(e); prsty.set(e.pointerId, b); tuk = prsty.size === 1 ? { b: b, t: e.timeStamp, na: e.target === $("platno") } : null; d0 = stav(); };
    p.onpointermove = function (e) {
      if (!prsty.has(e.pointerId)) return; prsty.set(e.pointerId, bod(e)); var d = stav();
      if (tuk && !tuk.poh && Math.hypot(d.x - tuk.b[0], d.y - tuk.b[1]) > 8) tuk.poh = true;
      if (prsty.size === 2 && d0.d > 0) { PR.x += d.x - d0.x; PR.y += d.y - d0.y; priblizK(PR.z * d.d / d0.d, d.x, d.y); }
      else if (PR.z > 1 && (!tuk || tuk.poh)) pribliz(PR.z, PR.x + d.x - d0.x, PR.y + d.y - d0.y);
      d0 = d;
    };
    p.onpointerup = p.onpointercancel = function (e) {
      if (!prsty.delete(e.pointerId)) return; if (prsty.size) { d0 = stav(); return; }
      if (PR.z < 1.05 && PR.z > 1) pribliz(1, 0, 0, true);
      var t = tuk, b = bod(e); tuk = null; if (!t || e.type === "pointercancel") return;
      if (t.poh) { var dx = b[0] - t.b[0], dy = b[1] - t.b[1], n = akt + (dx < 0 ? 1 : -1); if (PR.z === 1 && $("uprava").hidden && Math.abs(dx) > 55 && Math.abs(dx) > 2 * Math.abs(dy) && n >= 0 && n < strany.length) { akt = n; pas(); kresli(); } return; }
      if (e.timeStamp - t.t > 400 || e.timeStamp - poslT < 320 || !t.na) return; poslT = e.timeStamp;   /* druhé ťuknutie hneď za prvým nič nezruší */
      if (PR.z > 1) pribliz(1, 0, 0, true); else priblizK(2.6, b[0], b[1], true);
    };
    p.addEventListener("wheel", function (e) { e.preventDefault(); var b = bod(e); if (e.ctrlKey) priblizK(PR.z * Math.exp(-e.deltaY / 100), b[0], b[1]); else if (PR.z > 1) pribliz(PR.z, PR.x - e.deltaX, PR.y - e.deltaY); }, { passive: false });
    var g = 1; p.addEventListener("gesturestart", function () { g = PR.z; }); p.addEventListener("gesturechange", function (e) { if (!prsty.size) { var b = bod(e); priblizK(g * e.scale, b[0], b[1]); } });   /* Safari na Macu */
    /* stránka sa nikdy nezväčšuje celá */
    ["gesturestart", "gesturechange"].forEach(function (x) { document.addEventListener(x, function (e) { e.preventDefault(); }, { passive: false }); });
    document.addEventListener("touchmove", function (e) { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
    window.addEventListener("resize", function () { pribliz(1, 0, 0); });
  })();
  [["orez", "Orezať", function (s) { if (s.q) orez(s); }], ["uprav", "Upraviť", function (s) { if (s.q) uprava(); }], ["ot", "Otočiť", function (s) { s.ot = (s.ot + 1) % 4; prerob(s); }], ["foto", "Odfotiť", function () { kamera(); }], ["kos", "Zmazať", zmaz]].forEach(function (x) {
    var b = document.createElement("button"); b.innerHTML = ik(x[0]) + "<span>" + x[1] + "</span>"; b.onclick = function () { x[2](strany[akt]); }; $("s-nastroje").appendChild(b);
  });
  function zmaz(s) {
    var i = akt; strany.splice(i, 1); zapis(function (t) { t.delete(s.id); }); zapisVsetky(); pocet(); stranyUkaz();
    sprava("Strana je zmazaná", "Vrátiť späť", function () { strany.splice(Math.min(i, strany.length), 0, s); zapisVsetky(); akt = strany.indexOf(s); stranyUkaz(); });
  }
  $("s-zavri").onclick = function () { if (!$("uprava").hidden) { koniecUpravy(); return; } von(); };

  /* ---------- úprava (posuvníky) ---------- */
  function seg(el, mozn, ako, fn) { el.innerHTML = ""; Object.keys(mozn).forEach(function (k) { var b = document.createElement("button"); b.textContent = mozn[k]; b.setAttribute("aria-pressed", k === ako); b.onclick = function () { Array.prototype.forEach.call(el.children, function (c) { c.setAttribute("aria-pressed", c === b); }); fn(k); }; el.appendChild(b); }); }
  function uprava() { $("uprava").hidden = false; $("pas").hidden = $("s-nastroje").hidden = true; pribliz(1, 0, 0); posuvniky(); ziva(); }
  function posuvniky() {
    var s = strany[akt];
    seg($("u-rezim"), REZ, s.rezim, function (k) { s.u = Object.assign({}, ZAKLAD[k], (PAM.u || {})[k]); s.rezim = k; posuvniky(); ziva(); });
    var p = $("u-pos"); p.innerHTML = "";
    Object.keys(ZAKLAD[s.rezim]).forEach(function (k) {
      var l = document.createElement("label"); l.className = "posuv"; l.innerHTML = "<span>" + POS[k] + '</span><input type="range" min="0" max="100" step="1"><output></output>';
      var i = l.querySelector("input"), o = l.querySelector("output"), u = function () { o.textContent = i.value; i.style.setProperty("--h", i.value + "%"); }; i.value = s.u[k]; u();
      i.oninput = function () { s.u[k] = +i.value; u(); ziva(); }; p.appendChild(l);
    });
  }
  var zBezi = false, zZnova = false;
  function ziva() {                                  /* náhľad hneď pri posúvaní; počíta sa vždy len posledná hodnota */
    if (zBezi) { zZnova = true; return; } zBezi = true; zZnova = false; var s = strany[akt];
    poradie(function () { return vyrob(s, 1600); }).then(function (v) { if (strany[akt] === s && !$("strany").hidden) { krC++; $("platno").style.visibility = ""; $("s-kolo").hidden = true; naPlatno($("platno"), v); } }).catch(function (e) { sprava("Úprava sa nepodarila: " + e.message); }).then(function () { zBezi = false; if (zZnova) ziva(); else ostro(); });
  }
  function zapamatajUpravu(s) { pamataj("rezim", s.rezim); var u = PAM.u || {}; u[s.rezim] = kopia(s.u); pamataj("u", u); }
  function koniecUpravy() { var s = strany[akt]; $("uprava").hidden = true; $("pas").hidden = $("s-nastroje").hidden = false; pribliz(1, 0, 0); zapamatajUpravu(s); prerob(s); }
  $("u-hotovo").onclick = koniecUpravy;
  $("u-zaklad").onclick = function () { var s = strany[akt]; s.u = Object.assign({}, ZAKLAD[s.rezim]); posuvniky(); ziva(); };
  $("u-vsetky").onclick = function () { var s = strany[akt]; strany.forEach(function (t) { if (t !== s) { t.rezim = s.rezim; t.u = kopia(s.u); prerob(t); } }); koniecUpravy(); sprava("Rovnaká úprava je na všetkých stranách"); };

  /* ---------- orez ---------- */
  var O = null;
  function orez(s) {
    obr("orez"); O = { s: s, q: kopia(s.q), url: URL.createObjectURL(s.foto) }; var f = $("o-foto"); f.onload = function () { if (O) { umiestni(); } }; f.src = O.url;
  }
  function umiestni() { if (!O) return; var p = $("o-plocha"), W = p.clientWidth - 44, H = p.clientHeight - 44, k = Math.min(W / O.s.w, H / O.s.h); O.sw = O.s.w * k; O.sh = O.s.h * k; O.x = (p.clientWidth - O.sw) / 2; O.y = (p.clientHeight - O.sh) / 2; var f = $("o-foto").style; f.left = O.x + "px"; f.top = O.y + "px"; f.width = O.sw + "px"; f.height = O.sh + "px"; rohy(); }
  window.addEventListener("resize", function () { umiestni(); });
  function rohy() {
    var b = O.q.map(function (p) { return [O.x + p[0] * O.sw, O.y + p[1] * O.sh]; }), t = b.map(function (p) { return p.join(","); }).join(" "), g = '<path fill="rgba(10,8,7,.55)" fill-rule="evenodd" d="M' + O.x + " " + O.y + "h" + O.sw + "v" + O.sh + "h" + -O.sw + "z M" + b.map(function (p) { return p.join(" "); }).join("L") + 'z"/><polygon points="' + t + '" fill="none" stroke="#F0AE87" stroke-width="2"/>';
    for (var i = 0; i < 4; i++) { var c = b[(i + 1) % 4], a = Math.atan2(c[1] - b[i][1], c[0] - b[i][0]) * 180 / Math.PI; g += '<rect x="-13" y="-4" width="26" height="8" rx="4" fill="#F0AE87" transform="translate(' + (b[i][0] + c[0]) / 2 + " " + (b[i][1] + c[1]) / 2 + ") rotate(" + a + ')"/>'; }
    b.forEach(function (p) { g += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="11" fill="rgba(240,174,135,.28)" stroke="#F0AE87" stroke-width="2.5"/>'; });
    $("o-svg").innerHTML = g;
  }
  function dobry(q) { for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4]; if (((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) * O.s.w * O.s.h < O.s.w * O.s.h * .004) return false; } return true; }
  (function () {
    var v = $("o-svg"), ch = null;
    v.onpointerdown = function (e) {
      if (!O || ch) return; var r = v.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, b = O.q.map(function (p) { return [O.x + p[0] * O.sw, O.y + p[1] * O.sh]; }), m = 1e9;
      for (var i = 0; i < 4; i++) { var c = b[(i + 1) % 4], d = Math.hypot(b[i][0] - x, b[i][1] - y), s = Math.hypot((b[i][0] + c[0]) / 2 - x, (b[i][1] + c[1]) / 2 - y) + 8; if (d < m) { m = d; ch = { r: i }; } if (s < m) { m = s; ch = { h: i }; } }
      if (m > 70) { ch = null; return; } ch.id = e.pointerId; ch.x = e.clientX; ch.y = e.clientY; ch.q = kopia(O.q); v.setPointerCapture(e.pointerId); lupa(ch);
    };
    v.onpointermove = function (e) {
      if (!ch || e.pointerId !== ch.id) return; var dx = e.clientX - ch.x, dy = e.clientY - ch.y, q = kopia(ch.q), por = ch.r !== undefined ? [ch.r] : [ch.h, (ch.h + 1) % 4];
      if (ch.h !== undefined) { var a = ch.q[por[0]], b = ch.q[por[1]], nx = -(b[1] - a[1]) * O.sh, ny = (b[0] - a[0]) * O.sw, l = Math.hypot(nx, ny) || 1, k = (dx * nx + dy * ny) / l; dx = nx / l * k; dy = ny / l * k; }
      por.forEach(function (i) { q[i] = [Math.min(1, Math.max(0, q[i][0] + dx / O.sw)), Math.min(1, Math.max(0, q[i][1] + dy / O.sh))]; });
      if (!dobry(q)) return; O.q = q; rohy(); lupa(ch);
    };
    v.onpointerup = v.onpointercancel = function () { ch = null; $("lupa").hidden = true; };
    function lupa(c) {                               /* zväčšenie miesta pod prstom */
      var l = $("lupa"), p = c.r !== undefined ? O.q[c.r] : [(O.q[c.h][0] + O.q[(c.h + 1) % 4][0]) / 2, (O.q[c.h][1] + O.q[(c.h + 1) % 4][1]) / 2], x = l.getContext("2d"), R = 132, z = 2.6 * 2 * O.sw / O.s.w, X = p[0] * O.s.w, Y = p[1] * O.s.h;
      l.hidden = false; var vl = p[0] * O.sw + O.x > $("o-plocha").clientWidth / 2; l.style.left = vl ? "8px" : "auto"; l.style.right = vl ? "auto" : "8px";
      x.fillStyle = "#151311"; x.fillRect(0, 0, 2 * R, 2 * R); x.drawImage($("o-foto"), 0, 0, O.s.w, O.s.h, R - X * z, R - Y * z, O.s.w * z, O.s.h * z);
      x.strokeStyle = "#F0AE87"; x.lineWidth = 3; x.beginPath(); O.q.forEach(function (a, i) { x[i ? "lineTo" : "moveTo"](R + (a[0] * O.s.w - X) * z, R + (a[1] * O.s.h - Y) * z); }); x.closePath(); x.stroke();
    }
  })();
  function koniecOrezu() { URL.revokeObjectURL(O.url); $("o-foto").removeAttribute("src"); O = null; stranyUkaz(); }
  $("o-zrus").onclick = koniecOrezu;
  $("o-hotovo").onclick = function () { var s = O.s; s.q = O.q; s.nahlad = null; koniecOrezu(); prerob(s); };
  $("o-cela").onclick = function () { O.q = kopia(CELA); rohy(); };
  $("o-auto").onclick = function () { var o = O; poradie(function () { return posli(o.s, { co: "najdi" }); }).then(function (v) { if (O !== o) return; if (v.q) { O.q = v.q; rohy(); } else sprava("Okraje sa nenašli, posuňte rohy ručne"); }).catch(function (e) { sprava(e.message); }); };

  /* ---------- PDF ---------- */
  function stlac(u8) { if (!window.CompressionStream) return Promise.resolve(null); return new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function pdf(nazov, listy, a4) {
    var enc = new TextEncoder(), casti = [], poz = 0, xref = [];
    function von(x) { if (typeof x === "string") x = enc.encode(x); casti.push(x); poz += x.length; }
    function obj(n, hl, data) { xref[n] = poz; von(n + " 0 obj\n" + hl); if (data) { von("\nstream\n"); von(data); von("\nendstream"); } von("\nendobj\n"); }
    von("%PDF-1.5\n%\u00e2\u00e3\u00cf\u00d3\n");
    var K = 595.276, L = 841.89, N = listy.length, hex = "FEFF"; for (var i = 0; i < nazov.length; i++) hex += ("000" + nazov.charCodeAt(i).toString(16)).slice(-4);
    obj(1, "<</Type/Catalog/Pages 2 0 R>>");
    obj(2, "<</Type/Pages/Count " + N + "/Kids[" + listy.map(function (x, i) { return 4 + i * 3 + " 0 R"; }).join(" ") + "]>>");
    obj(3, "<</Title<" + hex + ">/Producer(Ars Preuge Skener)>>");
    listy.forEach(function (s, i) {
      var r = s.w / s.h, sir = r > 1, pw = sir ? L : K, ph = sir ? K : L, w, h;
      if (r > pw / ph) { w = pw; h = pw / r; } else { h = ph; w = ph * r; }
      if (!a4) { pw = w; ph = h; }
      var n = 4 + i * 3, f = function (x) { return x.toFixed(2); }, c = enc.encode("q " + f(w) + " 0 0 " + f(h) + " " + f((pw - w) / 2) + " " + f((ph - h) / 2) + " cm /I Do Q");
      obj(n, "<</Type/Page/Parent 2 0 R/MediaBox[0 0 " + f(pw) + " " + f(ph) + "]/Resources<</XObject<</I " + (n + 2) + " 0 R>>>>/Contents " + (n + 1) + " 0 R>>");
      obj(n + 1, "<</Length " + c.length + ">>", c);
      obj(n + 2, "<</Type/XObject/Subtype/Image/Width " + s.w + "/Height " + s.h + (s.bit ? "/ColorSpace/DeviceGray/BitsPerComponent 1/Filter/FlateDecode" : "/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode") + "/Length " + s.data.length + ">>", s.data);
    });
    var z = poz, m = xref.length; von("xref\n0 " + m + "\n0000000000 65535 f \n"); for (i = 1; i < m; i++) von(("000000000" + xref[i]).slice(-10) + " 00000 n \n");
    von("trailer\n<</Size " + m + "/Root 1 0 R/Info 3 0 R>>\nstartxref\n" + z + "\n%%EOF\n");
    return new Blob(casti, { type: "application/pdf" });
  }
  function jpg(s, max) { return vyrob(s, max).then(function (v) { var c = naPlatno(platno(1, 1), v); return doBlobu(c, "image/jpeg", .84).then(function (b) { uvolni(c); return b.arrayBuffer(); }).then(function (b) { return { w: v.w, h: v.h, data: new Uint8Array(b) }; }); }); }
  function list(s) {                                 /* čiernobiela ide do PDF ako 1 bit na bod (300 bodov na palec, malý súbor) */
    if (s.rezim !== "cb" || !window.CompressionStream) return jpg(s, s.rezim === "cb" ? 3508 : 2480);
    return vyrob(s, 3508, true).then(function (v) { return stlac(new Uint8Array(v.bity)).then(function (d) { return { w: v.w, h: v.h, bit: true, data: d }; }); });
  }

  /* ---------- uloženie ---------- */
  var Z = { c: 0, f: null }, FORM = PAM.form === "jpg" ? "jpg" : "pdf", STR = PAM.str === "dok" ? "dok" : "a4";
  if (KAM) { $("z-zdielaj").textContent = "Uložiť do Workspacu"; $("z-stiahni").hidden = $("z-novy").hidden = true; }
  function dnes() { var d = new Date(), p = function (n) { return ("0" + n).slice(-2); }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
  var ZAC = (KAM && HL.get("nazov") || "Sken").replace(" / doklad", "") + " " + dnes();
  function nazov() { return ($("z-nazov").value.trim() || ZAC).replace(/[\/\\:*?"<>|]+/g, "-"); }
  function velkost(n) { return n > 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " kB"; }
  function ulozenie() {
    if (!strany.length) return; $("ulozenie").hidden = false; if (!$("z-nazov").value) $("z-nazov").value = ZAC;
    seg($("z-format"), { pdf: "PDF", jpg: "Obrázky JPG" }, FORM, function (k) { FORM = k; pamataj("form", k); priprav(); });
    seg($("z-strana"), { a4: "Strana A4", dok: "Podľa dokumentu" }, STR, function (k) { STR = k; pamataj("str", k); priprav(); }); priprav();
  }
  function priprav() {                               /* súbor sa pripraví vopred, aby telefón dovolil zdieľanie hneď po ťuknutí */
    var c = ++Z.c, l = [], n = strany.length, p = Promise.resolve(); Z.f = null; $("z-strana").hidden = FORM !== "pdf"; $("z-zdielaj").disabled = $("z-stiahni").disabled = true;
    strany.slice().forEach(function (s, i) { p = p.then(function () { if (c !== Z.c) throw 0; $("z-stav").textContent = n > 1 ? "Pripravujem stranu " + (i + 1) + " z " + n + "…" : "Pripravujem…"; return poradie(function () { return FORM === "pdf" ? list(s) : jpg(s, 3508); }); }).then(function (x) { l.push(x); }); });
    p.then(function () { if (c !== Z.c) return; Z.f = l; var v = subory().reduce(function (a, f) { return a + f.size; }, 0); $("z-stav").textContent = (n === 1 ? "1 strana" : n < 5 ? n + " strany" : n + " strán") + " · " + velkost(v); $("z-stiahni").disabled = false; $("z-zdielaj").disabled = false; $("z-zdielaj").hidden = !KAM && !(navigator.canShare && navigator.canShare({ files: subory() })); })
      .catch(function (e) { if (e && c === Z.c) $("z-stav").textContent = "Nepodarilo sa pripraviť: " + e.message; });
  }
  function subory() { var m = nazov(); return FORM === "pdf" ? [new File([pdf(m, Z.f, STR === "a4")], m + ".pdf", { type: "application/pdf" })] : Z.f.map(function (x, i) { return new File([x.data], m + (Z.f.length > 1 ? " " + (i + 1) : "") + ".jpg", { type: "image/jpeg" }); }); }
  $("s-uloz").onclick = function () { if (!$("uprava").hidden) koniecUpravy(); ulozenie(); };
  $("z-zavri").onclick = function () { Z.c++; $("ulozenie").hidden = true; };
  $("ulozenie").onclick = function (e) { if (e.target === this) $("z-zavri").onclick(); };
  $("z-nazov").onkeydown = function (e) { if (e.key === "Enter") this.blur(); };
  $("z-nazov").onfocus = function () { var i = this; setTimeout(function () { i.setSelectionRange(0, i.value.length); }, 0); };
  $("z-zdielaj").onclick = function () { if (KAM) { this.disabled = true; $("z-stav").textContent = "Ukladám…"; povedz({ sken: "ulozit", files: subory() }); return; } navigator.share({ files: subory() }).catch(function (e) { if (e.name !== "AbortError") sprava("Zdieľanie sa nepodarilo, skúste Stiahnuť"); }); };
  $("z-stiahni").onclick = function () { subory().forEach(function (f, i) { setTimeout(function () { var a = document.createElement("a"), u = URL.createObjectURL(f); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }, i * 400); }); };
  $("z-novy").onclick = function () {
    var st = strany; Z.c++; Z.f = null; strany = []; akt = 0; nacitana = null; zahod(st); $("ulozenie").hidden = true; var m = $("z-nazov").value; $("z-nazov").value = ""; kamera();
    sprava("Predošlý dokument je zmazaný z telefónu", "Vrátiť späť", function () { strany = st.concat(strany); $("z-nazov").value = m; zapisVsetky(); akt = 0; stranyUkaz(); });
  };

  if (KAM) {
    window.addEventListener("message", function (e) {
      if (e.origin !== location.origin || e.source !== window.parent || !e.data) return;
      if (e.data.sken === "ulozene") { var s = strany; strany = []; db.then(function (d) { if (!d) { von(); return; } var t = d.transaction("strany", "readwrite"); s.forEach(function (x) { t.objectStore("strany").delete(x.id); }); t.oncomplete = t.onerror = von; }); }
      if (e.data.sken === "chyba") { $("z-zdielaj").disabled = false; $("z-stav").textContent = "Nepodarilo sa uložiť. Strany ostali tu, skúste to znova."; }
    });
    window.addEventListener("keydown", function (e) { if (e.key === "Escape") { if (!$("ulozenie").hidden) $("z-zavri").onclick(); else if (!$("orez").hidden) koniecOrezu(); else if (!$("uprava").hidden) koniecUpravy(); else von(); } });
  }

  /* ---------- štart ---------- */
  nacitajRozrobene().then(function (l) {
    l.forEach(function (s) { if (!s.q) s.q = kopia(CELA); if (s.nahlad) s.url = URL.createObjectURL(s.nahlad); strany.push(s); });
    if (strany.length) { stranyUkaz(); strany.forEach(function (s) { if (!s.nahlad) prerob(s); }); } else kamera();
  });
})();
