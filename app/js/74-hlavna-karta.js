/* ===== Hlavná karta grantu a podujatia: obrázok má rovnaký pomer strán ako v paneli pod ceruzkou (16 : 10, od 2.3.54, želanie majiteľa) =====
   Karta je vysoká podľa textu (najmenej ako .evimg v 42-podujatia.css) a šírka obrázka sa dopočíta z výšky. Širší obrázok môže text zalomiť, preto viac krokov.
   Keď je karta užšia ako 1080 px, obrázok ostáva štvrtina šírky (na telefóne je nad textom).
   Ľavý stĺpec pod záložkami (.txm) dostane tú istú šírku cez --lcol, aby pravý panel začínal presne tam, kde končí obrázok (od 2.3.57, želanie majiteľa). */
const EV_R=16/10,EV_M=2;   /* EV_M = okraj obrázka vľavo (.evimg) */
function heroFit(){const h=document.querySelector("#view .hero.evc.cov"),im=h&&h.querySelector(".evimg"),v=$("#view");if(!im){if(v)v.style.removeProperty("--lcol");return;}
  const was=h.style.gridTemplateColumns;let w=0;
  if(h.clientWidth>=1080&&Math.abs(im.offsetTop-h.querySelector(".evinfo").offsetTop)<9){
    h.style.gridTemplateColumns="";w=Math.round(parseFloat(getComputedStyle(im).minHeight)*EV_R);
    for(let i=0;i<5;i++){h.style.gridTemplateColumns=w+EV_M+"px minmax(0,1fr)";const n=Math.round(im.offsetHeight*EV_R);if(Math.abs(n-w)<2||n>h.clientWidth*.45)break;w=n;}
  }else if(was)h.style.gridTemplateColumns="";
  if(w)v.style.setProperty("--lcol",im.offsetWidth+EV_M+1+"px");else v.style.removeProperty("--lcol");}   /* + obrys karty */
const EV_RO=window.ResizeObserver?new ResizeObserver(()=>requestAnimationFrame(heroFit)):null;let EV_H=null;
new MutationObserver(L=>{if(!L.some(m=>m.addedNodes.length))return;const h=document.querySelector("#view .hero.evc.cov");
  if(h!==EV_H){EV_H=h;if(EV_RO){EV_RO.disconnect();if(h)EV_RO.observe(h);}}heroFit();}).observe(document.body,{childList:true,subtree:true});
