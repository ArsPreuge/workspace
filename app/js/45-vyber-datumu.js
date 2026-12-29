/* ===== Dátumové polia a vlastný kalendár (od 2.2.23, želanie majiteľa – kalendár prehliadača sa zladiť nedá) =====
   Kód ďalej píše obyčajné <input type="date"> a cez .value číta aj zapisuje RRRR-MM-DD. Na počítači (myš) sa pole po vložení do stránky samo zmení na textové (dtUp):
   ukazuje „29. 10. 2027“, dá sa doň písať a klik pod ním otvorí kalendár; .value je stále RRRR-MM-DD. Na dotykových zariadeniach ostáva výber telefónu.
   Skryté pole pri ikonke kalendára (data-gbndate, tabindex="-1") ostáva, ako je, kalendár otvára ikonka.
   Kurzor ostáva po celý čas v poli (kalendár ho neberie), preto sa nič neuloží ani nezavrie skôr. */
const DT_ON=typeof HTMLInputElement!=="undefined"&&typeof matchMedia==="function"&&matchMedia("(hover:hover) and (pointer:fine)").matches;
const DT_V=typeof HTMLInputElement!=="undefined"?Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value"):null;
const DT_PH="dd. mm. rrrr",DT_M=["január","február","marec","apríl","máj","jún","júl","august","september","október","november","december"];
/* text → RRRR-MM-DD, inak ""; full = len s celým rokom (počas písania), inak stačí „29. 10.“ (rok year) aj „29. 10. 27“ */
function dtParse(s,full,year){s=String(s||"").trim();let y,m,d,q;const now=new Date().getFullYear();
  if((q=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)))[,y,m,d]=q;
  else if((q=/^(\d{2})(\d{2})(\d{4})$/.exec(s)))[,d,m,y]=q;
  else if((q=/^(\d{1,2})[.\/\-\s]+(\d{1,2})(?:[.\/\-\s]+(\d{4}|\d{2}))?[.\s]*$/.exec(s)))[,d,m,y]=q;else return"";
  if(!y||y.length<4){if(full)return"";y=!y?+(year||now):+y+(2000+ +y>now+20?1900:2000);}
  y=+y;m=+m;d=+d;if(y<1900||y>2199||m<1||m>12||d<1||d>new Date(y,m,0).getDate())return"";
  return`${y}-${pad(m)}-${pad(d)}`;}
const dtAdd=(v,n)=>{const[y,m,d]=v.split("-").map(Number);return iso(new Date(y,m-1,d+n,12));};
const dtAddM=(v,n)=>{const[y,m,d]=v.split("-").map(Number),k=new Date(y,m-1+n,1,12);return iso(new Date(k.getFullYear(),k.getMonth(),Math.min(d,new Date(k.getFullYear(),k.getMonth()+1,0).getDate()),12));};
/* v riadku „dátum o čas“ je pole široké presne ako jeho text, aby „o“ stálo hneď za ním */
let DT_CX=null;
function dtFit(i){if(!i.closest(".dtt"))return;try{DT_CX=DT_CX||document.createElement("canvas").getContext("2d");const c=getComputedStyle(i);DT_CX.font=`${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
  const w=DT_CX.measureText(DT_V.get.call(i)||i.placeholder).width;if(w)i.style.width=Math.ceil(w)+17+"px";}catch(_){}}   /* 1 + 8 text 2 (kurzor) 5 + 1 */
function dtUp(i){
  if(i._dt||i.type!=="date"||i.getAttribute("tabindex")==="-1")return;i._dt=1;
  const show=v=>{DT_V.set.call(i,fdate(v));i._iso=v;dtFit(i);};const v0=dtParse(DT_V.get.call(i),true);
  i.type="text";i.classList.add("dti");i.placeholder=DT_PH;i.autocomplete="off";i.spellcheck=false;i.maxLength=24;i.setAttribute("aria-haspopup","dialog");
  Object.defineProperty(i,"value",{configurable:true,get(){const t=DT_V.get.call(i).trim();return t?dtParse(t,true)||i._iso:"";},set(v){show(dtParse(v,true));}});
  i._show=show;show(v0);}
if(DT_ON){
  const all=n=>{if(n.nodeType!==1)return;if(n.matches('input[type="date"]'))dtUp(n);n.querySelectorAll('input[type="date"]').forEach(dtUp);};
  new MutationObserver(L=>{L.forEach(m=>m.addedNodes.forEach(all));if(CAL&&!CAL.inp.isConnected){const id=CAL.inp.id,n=id&&document.getElementById(id);if(n&&CAL.anchor===CAL.inp){CAL.inp=CAL.anchor=n;calDraw();}else calClose();}}).observe(document.documentElement,{childList:true,subtree:true});
  /* text dátumu ani času sa po kliknutí, výbere dňa ani po Tab neoznačí (od 2.2.28, želanie majiteľa), kurzor je v texte; keď je na konci hotového dátumu alebo času, prvá číslica alebo vložený text ho celý nahradí */
  let tab=0;const own=t=>t._dt||(t.dataset&&t.dataset.evt!==undefined),full=t=>t.selectionStart===t.selectionEnd&&(s=>t.selectionEnd===s.length&&(t._dt?/^\d{1,2}\.\s*\d{1,2}\.\s*\d{4}$/:/^\d{1,2}[:.]\d{2}$/).test(s))(DT_V.get.call(t));
  document.addEventListener("keydown",e=>{tab=e.key==="Tab"?Date.now():0;if(/^\d$/.test(e.key)&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&own(e.target)&&full(e.target))e.target.select();},true);
  document.addEventListener("paste",e=>{if(own(e.target)&&full(e.target))e.target.select();},true);
  document.addEventListener("focusin",e=>{const t=e.target;if(!own(t)||Date.now()-tab>300)return;setTimeout(()=>{const n=DT_V.get.call(t).length;if(n&&t===document.activeElement&&t.selectionStart===0&&t.selectionEnd===n)t.setSelectionRange(n,n);},0);});
  document.addEventListener("click",e=>{const t=e.target;if(!t._dt||t.disabled||t.readOnly)return;if(!CAL||CAL.inp!==t)calOpen(t,t);});
  document.addEventListener("input",e=>{const t=e.target;if(t._dt)dtFit(t);if(CAL&&CAL.inp===t){const v=t.value;if(v){CAL.cur=v;CAL.nav=false;CAL.mm=false;}calDraw();}},true);
  /* dopísaný dátum sa pred uložením dorovná; nezrozumiteľný sa neuloží a vráti sa pôvodný */
  document.addEventListener("change",e=>{const t=e.target;if(!t._dt)return;const s=DT_V.get.call(t).trim(),v=s&&dtParse(s,false,(t._iso||calHint(t)).slice(0,4));
    if(s&&!v){e.stopImmediatePropagation();t._show(t._iso);toast("Dátum napíšte napríklad ako 29. 10. 2027.");return;}t._show(v);},true);
  document.addEventListener("keydown",calKey,true);
  document.addEventListener("focusout",e=>{if(CAL&&e.target===CAL.inp){CAL.inp._off=Date.now();calClose();}});
  document.addEventListener("scroll",e=>{if(CAL&&e.target!==CAL.inp&&e.target.contains&&e.target.contains(CAL.anchor))calPos();},true);
  addEventListener("resize",()=>calPos());
}
/* ikonka kalendára pri skrytom poli; false = nech sa otvorí výber zariadenia */
function calBtn(i,b){if(!DT_ON)return false;if(i._off&&Date.now()-i._off<400){i._off=0;return true;}calOpen(i,b);return true;}
/* CAL: inp = pole, anchor = pri čom stojí, cur = deň, na ktorom sme, nav = pohyb šípkami, mm = výber mesiaca */
let CAL=null;
/* prázdny koniec začne pri začiatku (Do → Dátum) */
function calHint(i){const k={dateTo:"date",realTo:"realFrom",submitTo:"callOpen"}[i.dataset&&i.dataset.f],h=k&&(i.closest("#drawer")||document).querySelector(`[data-f="${k}"]`);return(h&&h.value)||today();}
function calOpen(inp,anchor){calClose();const el=document.createElement("div");el.className="dcal";el.id="dcal";el.setAttribute("role","dialog");el.setAttribute("aria-label","Výber dátumu");
  CAL={inp,anchor,el,cur:inp.value||calHint(inp),nav:false,mm:false};document.body.appendChild(el);
  el.addEventListener("mousedown",e=>{e.preventDefault();e.stopPropagation();});el.addEventListener("pointerdown",e=>e.stopPropagation());
  el.addEventListener("click",e=>{e.stopPropagation();const b=e.target.closest("button");if(!b||!CAL)return;const D=b.dataset;
    if(D.cd!==undefined)return calSet(D.cd);
    if(D.cm){CAL.cur=dtAddM(CAL.cur,+D.cm*(CAL.mm?12:1));CAL.nav=false;}else if(D.cmm){CAL.cur=dtAddM(CAL.cur,+D.cmm-+CAL.cur.slice(5,7));CAL.mm=false;}else CAL.mm=!CAL.mm;calDraw();});
  inp.setAttribute("aria-expanded","true");calDraw();}
function calClose(){if(!CAL)return;const{inp,el}=CAL;CAL=null;el.remove();inp.setAttribute("aria-expanded","false");inp.removeAttribute("aria-activedescendant");}
function calSet(v){const i=CAL.inp,was=i.value;calClose();i.value=v;if(v===was)return;["input","change"].forEach(k=>i.dispatchEvent(new Event(k,{bubbles:true})));}
const calHtml=(cur,sel,nav,mm)=>{const[y,m]=cur.split("-").map(Number),t=today(),ar=(n,l,p)=>`<button type="button" class="cn" tabindex="-1" data-cm="${n}" aria-label="${l}" title="${l}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${p}"/></svg></button>`;
  const head=`<div class="ch"><button type="button" class="ct" tabindex="-1" aria-label="${mm?"Späť na dni":"Vybrať mesiac a rok"}" title="${mm?"Späť na dni":"Vybrať mesiac a rok"}">${mm?y:DT_M[m-1]+" "+y}</button>${ar(-1,mm?"Predchádzajúci rok":"Predchádzajúci mesiac","m14.5 6-6 6 6 6")}${ar(1,mm?"Nasledujúci rok":"Nasledujúci mesiac","m9.5 6 6 6-6 6")}</div>`;
  if(mm)return head+`<div class="cmm">${DT_M.map((l,i)=>`<button type="button" tabindex="-1" data-cmm="${i+1}" class="${sel&&sel.slice(0,7)===`${y}-${pad(i+1)}`?"on":""}${t.slice(0,7)===`${y}-${pad(i+1)}`?" td":""}">${l}</button>`).join("")}</div>`;
  const first=`${y}-${pad(m)}-01`,wd=(new Date(y,m-1,1,12).getDay()+6)%7,n=Math.ceil((wd+new Date(y,m,0).getDate())/7)*7;let g="";
  for(let i=0;i<n;i++){const d=dtAdd(first,i-wd);g+=`<button type="button" tabindex="-1" id="dcal-${d}" data-cd="${d}" aria-label="${fdate(d)}"${d===t?' aria-current="date"':""} aria-pressed="${d===sel}" class="${[d.slice(0,7)!==first.slice(0,7)?"out":"",d===t?"td":"",d===sel?"on":"",nav&&d===cur?"hl":""].filter(Boolean).join(" ")}">${+d.slice(8)}</button>`;}
  return head+`<div class="cg cw" aria-hidden="true">${["po","ut","st","št","pi","so","ne"].map(x=>`<span>${x}</span>`).join("")}</div><div class="cg">${g}</div><div class="cf"><button type="button" tabindex="-1" data-cd="${t}">Dnes</button>${sel?'<button type="button" tabindex="-1" data-cd="">Vymazať</button>':""}</div>`;};
function calDraw(){if(!CAL)return;CAL.el.innerHTML=calHtml(CAL.cur,CAL.inp.value,CAL.nav,CAL.mm);if(CAL.nav)CAL.inp.setAttribute("aria-activedescendant","dcal-"+CAL.cur);else CAL.inp.removeAttribute("aria-activedescendant");calPos();}
/* pod poľom, pri spodku okna nad ním; vodorovne sa posunie tak, aby nevyšiel z panela ani z okna */
function calPos(){if(!CAL)return;const{el,anchor}=CAL,a=anchor.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight,p=anchor.closest(".drawer,.modal"),R=Math.min(p?p.getBoundingClientRect().right:innerWidth,innerWidth)-8;
  const top=a.bottom+6+h<=innerHeight-8?a.bottom+6:a.top-6-h>=8?a.top-6-h:innerHeight-8-h;
  el.style.left=Math.max(8,Math.min(a.left,R-w))+"px";el.style.top=Math.max(8,top)+"px";}
/* klávesnica: ↓ otvorí kalendár, potom šípky = dni a týždne, PageUp/PageDown = mesiac (so Shiftom rok), Enter vyberie, Esc zavrie len kalendár */
function calKey(e){const t=e.target,k=e.key;if(e.metaKey||e.ctrlKey)return;
  if(!CAL||CAL.inp!==t){if(t._dt&&k==="ArrowDown"&&!t.disabled&&!t.readOnly){e.preventDefault();calOpen(t,t);CAL.nav=true;calDraw();}return;}
  const stop=()=>{e.preventDefault();e.stopPropagation();};
  if(k==="Escape"){stop();calClose();return;}
  if(k==="Enter"){if(CAL.nav){stop();calSet(CAL.cur);}else calClose();return;}
  const s={ArrowDown:7,ArrowUp:-7,ArrowLeft:-1,ArrowRight:1}[k];
  if(s&&(CAL.nav||k==="ArrowDown"||k==="ArrowUp"||!t._dt)){stop();CAL.cur=CAL.nav?dtAdd(CAL.cur,s):CAL.cur;}
  else if(k==="PageUp"||k==="PageDown"){stop();CAL.cur=dtAddM(CAL.cur,(k==="PageUp"?-1:1)*(e.shiftKey?12:1));}
  else return;
  CAL.nav=true;CAL.mm=false;calDraw();}
