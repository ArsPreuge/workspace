/* ===== Žiara okolo karty pod myšou: najsilnejšia je pri kurzore a smerom od neho slabne (od 2.1.54, želanie majiteľa).
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/72-ziara.js. Nie je to samostatný skript. ===== */
/* Vzhľad (farba, dosah) je v štýloch: --glow a .cglow v 21-karty.css. Pri obmedzení pohybu v systéme a na dotyku sa .cglow nepoužije,
   karta má vtedy rovnomernú žiaru zo štýlov. */
(()=>{
  const still=matchMedia("(prefers-reduced-motion:reduce),(hover:none)");
  let g=null,raf=0;   /* g = {card, el, x, y – kde je stred žiary, tx, ty – kde je kurzor} */
  function off(){if(!g)return;const el=g.el;g=null;cancelAnimationFrame(raf);raf=0;el.classList.remove("on");setTimeout(()=>el.remove(),300);}
  /* vrstva leží presne na karte, v tom istom rodičovi – posúva sa so stránkou a menu ostáva nad ňou */
  function fit(){
    const r=g.card.getBoundingClientRect(),e=g.el.getBoundingClientRect(),dx=r.left-e.left,dy=r.top-e.top,s=g.el.style;
    if(Math.abs(dx)>.1||Math.abs(dy)>.1){g.l+=dx;g.t+=dy;s.left=g.l+"px";s.top=g.t+"px";}
    if(g.w!==r.width||g.h!==r.height){s.width=(g.w=r.width)+"px";s.height=(g.h=r.height)+"px";}
    return r;
  }
  function paint(){g.el.style.setProperty("--gx",g.x.toFixed(1)+"px");g.el.style.setProperty("--gy",g.y.toFixed(1)+"px");}
  function step(){
    raf=0;if(!g)return;if(!g.card.isConnected){off();return;}
    const dx=g.tx-g.x,dy=g.ty-g.y,end=Math.abs(dx)+Math.abs(dy)<.5;
    g.x=end?g.tx:g.x+dx*.22;g.y=end?g.ty:g.y+dy*.22;paint();
    if(!end)raf=requestAnimationFrame(step);
  }
  document.addEventListener("pointermove",ev=>{
    const c=ev.pointerType==="mouse"&&!still.matches&&!ev.buttons&&ev.target.closest?ev.target.closest(".card,.gcard,.gnew"):null;
    if(!c){off();return;}
    if(!g||g.card!==c||!g.el.isConnected){
      off();const el=document.createElement("i");el.className="cglow";el.innerHTML="<b></b>";el.setAttribute("aria-hidden","true");c.parentNode.appendChild(el);
      g={card:c,el,l:0,t:0};const r=fit();g.x=g.tx=ev.clientX-r.left;g.y=g.ty=ev.clientY-r.top;paint();
      el.getBoundingClientRect();el.classList.add("on");return;
    }
    const r=fit();g.tx=ev.clientX-r.left;g.ty=ev.clientY-r.top;if(!raf)raf=requestAnimationFrame(step);
  },{passive:true});
  document.addEventListener("pointerdown",off);document.addEventListener("dragstart",off);
  document.documentElement.addEventListener("pointerleave",off);
})();
