/* ===== Záložky a prepínače: miesto pre hrubšie písmo (od 2.1.68) =====
   Nevybraná záložka má tenšie písmo ako vybraná. Aby sa ostatné pri prepnutí neposúvali, názov sa zabalí do .zw,
   ktoré si drží šírku hrubšieho písma (neviditeľný text ::after v 22-zalozky.css). Robí sa pred vykreslením, takže nič nebliká. */
function tabHold(){document.querySelectorAll(".ptabs button[aria-selected],.tabs button[aria-pressed]").forEach(b=>{
  [...b.childNodes].forEach(n=>{const t=n.nodeType===3?n.nodeValue.trim():"";if(!t)return;
    const w=document.createElement("b");w.className="zw";w.dataset.t=t;w.textContent=t;b.replaceChild(w,n);});});}
/* ikonky v lište záložiek na stránke grantu, podujatia a projektu (od 2.2.65, želanie majiteľa – skúška; vypne ich TAB_ICO_ON=false).
   Kľúč je kľúč záložky, takže rovnaká záložka má všade rovnakú ikonku. Čo už ikonku v aplikácii má, berie tú istú. */
const TAB_ICO_ON=true;
function tabIco(k){if(!TAB_ICO_ON)return"";
  const P=d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const s={ulohy:ICON.ulohy,podujatia:ICON.podujatia,granty:ICON.granty,financie:ICON.financie,zabezpecenie:ICON.zabezpecenie,ludia:ICON.kontakty,spoluprace:ICON.kontakty,
    rozpocet:DI.coins,podklady:DI.main,marketing:PK_MKT,fotky:ICO_IMG,zmluva:DOCICO.zmluva,vyuctovanie:DOCICO.faktura,
    dokumenty:P("m20.5 11.5-8.6 8.6a5.6 5.6 0 0 1-7.9-7.9l8.9-8.9a3.7 3.7 0 0 1 5.3 5.3l-8.9 8.9a1.9 1.9 0 0 1-2.7-2.7l8.2-8.2"),
    vyzva:P("M5.5 21V3.5M5.5 4.5H19l-3 4.5 3 4.5H5.5"),
    egrant:P("M6 18 18 6M8.5 6H18v9.5"),   /* šípka von: otvorí stránku poskytovateľa */
    ziadost:P("M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"),
    dramaturgia:P("M12 3a3 3 0 0 1 3 3v5.5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6")}[k];
  return s?s.replace("<svg ",'<svg aria-hidden="true" '):"";}
/* lišta záložiek: menu tesne okolo záložiek, vpravo od neho kraj, ktorý vyplní zvyšok šírky (trieda .fill v 22-zalozky.css, od 2.2.83, želanie majiteľa),
   a vľavo pred ním ten istý kraj zrkadlovo, úzky (od 2.3.67, želanie majiteľa).
   Keď na oba nie je miesto alebo sa lišta posúva do strany, kraje nie sú a okolo celej lišty je jeden rámik.
   tabEnd vráti tvar kraja: s = miesto medzi menu a pravým okrajom lišty, t = výška kraja, v = o koľko je tvar dnu (0 = plocha, .5 = stred 1 px čiary).
   Hrana pri menu je oblúk s tým istým stredom ako má menu, len o medzeru väčší; hore a dole sa s hranou stretne v ostrom hrote */
const TAB_GAP=6,TAB_UP=1,TAB_LEAD=22;   /* TAB_LEAD = miesto pre ľavý kraj aj s medzerou, zároveň najmenšie miesto pre pravý · medzera medzi menu a krajom · o koľko je kraj hore aj dole vyšší ako záložka */
function tabEnd(W,H,s,t,v){const y=(H-t)/2+v,h=t/2-v,q=H/2+TAB_GAP+v,n=z=>+z.toFixed(3),x=n(W-s-H/2+Math.sqrt(q*q-h*h)),e=n(W-t/2),b=n(H-y);
  return`M${e} ${n(y)}H${x}A${n(q)} ${n(q)} 0 0 1 ${x} ${b}H${e}A${n(h)} ${n(h)} 0 0 0 ${e} ${n(y)}Z`;}
function tabFill(g){const B=g.querySelectorAll("button,.ntlink");if(!B.length)return;
  const r=g.getBoundingClientRect(),b=B[B.length-1].getBoundingClientRect(),was=g.classList.contains("fill"),s=r.right-b.right-4+(was?TAB_LEAD:0)-TAB_LEAD,on=s>=TAB_LEAD;   /* 4 = odsadenie 3 px a čiara */
  if(on){if(!g.querySelector(".ntf"))g.insertAdjacentHTML("beforeend",'<svg class="ntf" aria-hidden="true"><path/><path/><path/><path/></svg>');
    g.querySelectorAll(".ntf path").forEach((e,i)=>{e.setAttribute("d",tabEnd(r.width,r.height,i<2?s:TAB_LEAD,b.height+2*TAB_UP,i%2/2));if(i>1)e.setAttribute("transform",`translate(${r.width} 0) scale(-1 1)`);});   /* plocha a čiara pravého kraja, potom ľavého (zrkadlovo) */
    g.style.setProperty("--mr",s+"px");g.style.setProperty("--ml",TAB_LEAD+"px");}
  g.classList.toggle("fill",on);}
const TAB_RO=typeof ResizeObserver==="function"?new ResizeObserver(L=>L.forEach(x=>tabFill(x.target))):null;
if(document.fonts&&document.fonts.addEventListener)document.fonts.addEventListener("loadingdone",()=>document.querySelectorAll(".ptabs.ntabs").forEach(tabFill));   /* po načítaní písma majú záložky inú šírku */
/* záložky v detaile sa na mobile posúvajú do strany – po vykreslení nech je vybraná vidieť */
function tabShow(){document.querySelectorAll(".ptabs.ntabs").forEach(g=>{if(g._show)return;g._show=1;tabFill(g);if(TAB_RO)TAB_RO.observe(g);const b=g.querySelector('[aria-selected="true"]');
  if(b&&g.scrollWidth>g.clientWidth)g.scrollLeft=b.offsetLeft-g.offsetLeft-(g.clientWidth-b.offsetWidth)/2;});}
/* ===== Záložky v detaile ostanú pri posúvaní hore (.ptbar, od 2.1.86) =====
   Prichytenie robí štýl (position:sticky); tu sa len pozná, že sú práve prichytené (trieda .stuck) – vtedy dostanú pozadie stránky, aby obsah pod nimi nepresvital. */
function tabStick(){const m=$("#main"),b=document.querySelector("#view>.ptbar"),n=document.querySelector("#view>.navbar");if(!m||!b||!n)return;
  b.classList.toggle("stuck",m.scrollTop>0&&b.getBoundingClientRect().top<=n.getBoundingClientRect().bottom+.5);}
/* po prepnutí záložky na posunutej stránke: záložky ostanú na mieste a pod nimi je začiatok nového obsahu (aj keď je krátky) */
let TAB_WAS="",TAB_AT=0;   /* posledná záložka · kde bola stránka pred prekreslením */
function tabTop(){const tab={grant:S.grtab,podujatie:S.evtab,projekt:S.ptab}[S.view],at=S.view+"|"+S.id+"|",sw=TAB_WAS!==at+tab&&TAB_WAS.startsWith(at);TAB_WAS=at+tab;
  const m=$("#main"),v=$("#view"),b=document.querySelector("#view>.ptbar"),n=document.querySelector("#view>.navbar"),was=TAB_AT;if(!sw||!was||!b||!n)return;
  b.style.position="static";const top=b.getBoundingClientRect().top-v.getBoundingClientRect().top-n.offsetHeight;b.style.position="";
  const y=Math.min(was,Math.ceil(top));
  v.style.boxSizing="border-box";v.style.minHeight=y+m.clientHeight+"px";m.scrollTop=y;tabStick();}
{const m=$("#main");if(m)m.addEventListener("scroll",()=>{TAB_AT=m.scrollTop;tabStick();},{passive:true});
  window.addEventListener("resize",tabStick);}
new MutationObserver(L=>{if(L.some(m=>m.addedNodes.length)){tabHold();tabStick();tabShow();}}).observe(document.body,{childList:true,subtree:true});
