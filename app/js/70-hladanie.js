/* ===== Hľadanie (lupa, Ctrl+K).
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/70-hladanie.js. Nie je to samostatný skript. ===== */
/* ================= search palette ================= */
/* od 2.3.3 rovnaké oválne pole ako „+ Prepojiť …“ (linkPick, štýly .lkp): zoznam sa ukáže až pri písaní; na dĺžňoch, veľkosti písmen a poradí slov nezáleží */
function openSearch(){
  const L=$("#layer");L.innerHTML=`<div class="scrim lkp" id="pal-scrim"><div class="lkpw" role="dialog" aria-modal="true" aria-label="Hľadať"><input type="search" id="pal-q" placeholder="Hľadať…" aria-label="Hľadať" autocomplete="off" spellcheck="false"><div class="modal pal lkpl" hidden><div class="res" id="pal-res"></div></div></div></div>`;
  const inp=$("#pal-q"),res=$("#pal-res");let hits=[],hl=0;
  const pick=i=>{const h=hits[i];if(!h)return;L.innerHTML="";openRec(h.k,h.r.id);};
  const mark=()=>res.querySelectorAll("button").forEach((b,i)=>{b.classList.toggle("hl",i===hl);if(i===hl)b.scrollIntoView({block:"nearest"});});
  const draw=()=>{const w=cnorm(inp.value).split(/\s+/).filter(Boolean);hits=[];hl=0;res.parentNode.hidden=!w.length;
    if(w.length){for(const k of ["projects","grants","events","tasks","contacts","ledger","lines"])S.d[k].forEach(r=>{const t=ttl(k,r),n=cnorm(t),hay=n+" "+cnorm([r.org,k==="grants"?provName(r):"",r.docNo,r.email].filter(Boolean).join(" "));if(w.every(x=>hay.includes(x)))hits.push({k,r,t,i:n.indexOf(w[0])});});
      hits.sort((a,b)=>(a.i<0?99:a.i)-(b.i<0?99:b.i));hits=hits.slice(0,30);}
    res.innerHTML=hits.length?hits.map((h,i)=>`<button type="button" data-i="${i}"><span>${esc(h.t)}</span><span class="k">${esc(ENT[h.k].one)}</span></button>`).join(""):`<div class="empty" style="padding:12px 14px">Nič sa nenašlo.</div>`;res.scrollTop=0;mark();};
  inp.oninput=draw;
  inp.onkeydown=e=>{if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();hl=Math.max(0,Math.min(hits.length-1,hl+(e.key==="ArrowDown"?1:-1)));mark();}else if(e.key==="Enter"){e.preventDefault();pick(hl);}};
  res.onclick=e=>{const b=e.target.closest("button");if(b)pick(+b.dataset.i);};
  res.onmousemove=e=>{const b=e.target.closest("button");if(b&&+b.dataset.i!==hl){hl=+b.dataset.i;res.querySelectorAll("button").forEach((x,i)=>x.classList.toggle("hl",i===hl));}};
  $("#pal-scrim").addEventListener("mousedown",e=>{if(e.target.id==="pal-scrim")L.innerHTML="";});
  inp.focus();
}
