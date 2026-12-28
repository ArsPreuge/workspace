/* ===== Záložky a prepínače: miesto pre hrubšie písmo (od 2.1.68) =====
   Nevybraná záložka má tenšie písmo ako vybraná. Aby sa ostatné pri prepnutí neposúvali, názov sa zabalí do .zw,
   ktoré si drží šírku hrubšieho písma (neviditeľný text ::after v 22-zalozky.css). Robí sa pred vykreslením, takže nič nebliká. */
function tabHold(){document.querySelectorAll(".ptabs button[aria-selected],.tabs button[aria-pressed]").forEach(b=>{
  [...b.childNodes].forEach(n=>{const t=n.nodeType===3?n.nodeValue.trim():"";if(!t)return;
    const w=document.createElement("b");w.className="zw";w.dataset.t=t;w.textContent=t;b.replaceChild(w,n);});});}
/* záložky v detaile sa na mobile posúvajú do strany – po vykreslení nech je vybraná vidieť */
function tabShow(){document.querySelectorAll(".ptabs.ntabs").forEach(g=>{if(g._show)return;g._show=1;const b=g.querySelector('[aria-selected="true"]');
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
