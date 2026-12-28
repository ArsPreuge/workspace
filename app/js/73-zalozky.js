/* ===== Záložky a prepínače: miesto pre hrubšie písmo (od 2.1.68) =====
   Nevybraná záložka má tenšie písmo ako vybraná. Aby sa ostatné pri prepnutí neposúvali, názov sa zabalí do .zw,
   ktoré si drží šírku hrubšieho písma (neviditeľný text ::after v 22-zalozky.css). Robí sa pred vykreslením, takže nič nebliká. */
function tabHold(){document.querySelectorAll(".ptabs button[aria-selected],.tabs button[aria-pressed]").forEach(b=>{
  [...b.childNodes].forEach(n=>{const t=n.nodeType===3?n.nodeValue.trim():"";if(!t)return;
    const w=document.createElement("b");w.className="zw";w.dataset.t=t;w.textContent=t;b.replaceChild(w,n);});});}
/* záložky v detaile sa na mobile posúvajú do strany – po vykreslení nech je vybraná vidieť */
function tabShow(){document.querySelectorAll(".ptabs.ntabs").forEach(g=>{if(g._show)return;g._show=1;const b=g.querySelector('[aria-selected="true"]');
  if(b&&g.scrollWidth>g.clientWidth)g.scrollLeft=b.offsetLeft-g.offsetLeft-(g.clientWidth-b.offsetWidth)/2;});}
new MutationObserver(L=>{if(L.some(m=>m.addedNodes.length)){tabHold();tabShow();}}).observe(document.body,{childList:true,subtree:true});
