/* ===== Grant – záložka Žiadosť: editor po častiach formulára (ako Texty podujatia).
   Časti sú v poli grantu appSections [{id,title,hint,limit,body,st}]; od 2.1.13 môže mať časť viac blokov blocks [{id,t,body,limit}] (napr. riadky tabuľky
   „Cieľová skupina“) – vtedy sa body a limit časti nepoužívajú; časť bez blokov je ako doteraz jeden text. Časť sa dá potiahnuť na inú časť a stane sa jej blokom.
   komentáre v kolekcii comments s parent „grants:<id>~<časť>“.
   Doterajšie pole „Text žiadosti“ (g.text) sa ukazuje ako prvá časť a upravuje priamo g.text – nič sa neprevádza ani nemaže.
   Od 2.1.85 kreslí ten istý editor aj záložku Vyúčtovanie (časti záverečnej správy) – jej časti sú v samostatnom poli settleSections s rovnakou stavbou (GA_K).
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/sekcie/grant-ziadost.js. Nie je to samostatný skript. ===== */
S._gasel=S._gasel||{};
const GA_LEG="__text";                                   /* časť z doterajšieho poľa „Text žiadosti“ */
const gaList=g=>{const a=Array.isArray(g.appSections)?g.appSections:[];
  return(String(g.text||"").trim()?[{id:GA_LEG,title:"Text žiadosti",hint:"Doterajší text žiadosti (pôvodné pole).",body:g.text,legacy:true}]:[]).concat(a);};
/* dve záložky s rovnakým editorom: pole grantu, texty a začiatok id časti; id sú jedinečné v celom grante, preto sa podľa neho dá zistiť, kam časť patrí */
const GA_K={ziadost:{f:"appSections",pre:"s",l:"Žiadosť",of:"žiadosti",empty:"Sem si rozpíšete žiadosť po častiach tak, ako ich má formulár grantového systému (napr. Popis projektu, Ciele, Cieľové skupiny, Harmonogram). Časti načítate z formulára žiadosti (PDF alebo odkaz) tlačidlom „Načítať žiadosť“ vľavo, alebo ich pridáte ručne."},
  vyuctovanie:{f:"settleSections",pre:"v",l:"Vyúčtovanie",of:"vyúčtovania",empty:"Sem si rozpíšete záverečnú správu po častiach tak, ako ju chce poskytovateľ (napr. Priebeh projektu, Splnenie cieľov, Publicita, Komentár k rozpočtu). Prvú časť pridáte cez „Pridať časť“."}};
const gaArr=(g,k)=>Array.isArray(g[GA_K[k].f])?g[GA_K[k].f]:[];
const gaKind=(g,sid)=>gaArr(g,"vyuctovanie").some(x=>x.id===sid)?"vyuctovanie":"ziadost";
const gaFld=(g,sid)=>GA_K[gaKind(g,sid)].f;
const gaSecs=(g,sid)=>gaArr(g,gaKind(g,sid));
const gaFind=(g,sid)=>gaList(g).concat(gaArr(g,"vyuctovanie")).find(y=>y.id===sid);
const gaSelKey=(gid,k)=>k==="ziadost"?gid:gid+"#"+k;
const gaMulti=t=>Array.isArray(t.blocks)&&t.blocks.length>0;
const gaHasText=t=>gaMulti(t)?t.blocks.some(b=>String(b.body||"").trim()):!!String(t.body||"").trim();
const gaSt=t=>t.st||(gaHasText(t)?"rozpracovane":"nezacate");
const gaBw=n=>n===1?"1 blok":n<5?n+" bloky":n+" blokov";
const GA_MV=d=>`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${d<0?"M12 19V5M6 11l6-6 6 6":"M12 5v14M6 13l6 6 6-6"}"/></svg>`;
/* bloky časti: nadpis, text, počet znakov a limit pri každom; pod posledným „+ Pridať blok“ */
function gaBlocksHtml(t,k){const B=t.blocks,n=B.length;
  return B.map((b,i)=>{const bk=`${k}|${esc(b.id)}`,lim=+b.limit||0;
    return`<div class="gablk"><div class="gabhead"><input type="text" class="gabttl" data-gab="${bk}|t" value="${esc(b.t||"")}" placeholder="Nadpis bloku (napr. deti do 6 rokov)" maxlength="200" aria-label="Nadpis bloku">
      <div class="row" style="flex:none;gap:2px">${i?`<button type="button" class="tplus" data-gabmv="${bk}|-1" title="Posunúť vyššie" aria-label="Posunúť vyššie">${GA_MV(-1)}</button>`:""}${i<n-1?`<button type="button" class="tplus" data-gabmv="${bk}|1" title="Posunúť nižšie" aria-label="Posunúť nižšie">${GA_MV(1)}</button>`:""}<button type="button" class="tplus" data-gabcopy="${bk}" title="Kopírovať text bloku" aria-label="Kopírovať text bloku">${TXI.copy}</button><button type="button" class="tplus tdel" data-gabdel="${bk}" title="Odstrániť blok" aria-label="Odstrániť blok">${TI.del}</button></div></div>
      <textarea class="txbody gabody gafit" rows="1" data-gab="${bk}|body" placeholder="Text bloku…">${esc(b.body||"")}</textarea>
      <div class="txfoot gabfoot"><span id="gastat-${esc(b.id)}">${gaCount(b)}</span><label class="galim">Limit znakov <input type="number" inputmode="numeric" min="0" step="1" data-gab="${bk}|limit" value="${lim||""}" placeholder="—" style="width:${gaLimW(lim)}"></label></div></div>`;}).join("")
    +`<div class="gabadd"><button type="button" class="btn sm" data-gabadd="${k}">+ Pridať blok</button></div>`;}
const gaLen=b=>String(b||"").length;
const gaWords=b=>String(b||"").trim().split(/\s+/).filter(Boolean).length;
const gaCount=(t)=>{const n=gaLen(t.body),lim=+t.limit||0;return`<span class="${lim&&n>lim?"neg":""}">${n.toLocaleString("sk-SK")}${lim?` / ${lim.toLocaleString("sk-SK")}`:""} znakov</span>&nbsp;&nbsp;·&nbsp;&nbsp;${gaWords(t.body)} slov`;};
const GA_DL='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
const gaKey=(gid,sid)=>`grants:${gid}~${sid}`;
function grantAppTab(g,kind="ziadost"){
  const K=GA_K[kind],isZ=kind==="ziadost",T=isZ?gaList(g):gaArr(g,kind),gid=esc(g.id);S._gasel=S._gasel||{};
  const sel=T.find(t=>t.id===S._gasel[gaSelKey(g.id,kind)])||T[0]||null;
  const list=T.map((t,i)=>{const st=TXST.find(x=>x[0]===gaSt(t))||TXST[0],on=sel&&t.id===sel.id,lim=+t.limit||0,n=gaLen(t.body);
    return`<div class="txi${on?" on":""}" role="button" tabindex="0" data-gasel="${gid}|${esc(t.id)}"${t.legacy?"":` draggable="true" data-gadrag="${gid}|${esc(t.id)}" title="Potiahnutím na inú časť ju do nej presuniete ako blok"`}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${TXI.ic[t.legacy?0:2]}</svg><span class="txt"><b>${esc(t.title||"Bez názvu")}</b></span><i class="txdot" style="background:${st[2]}" title="${st[1]}"></i></div>`;}).join("");
  const fu=g.egrantUrl?(/^https?:\/\//i.test(g.egrantUrl)?g.egrantUrl:"https://"+g.egrantUrl):"";
  let main=`<div class="panel txmain"><div class="txhead"><div style="min-width:0;flex:1"><div class="kick">${K.l} / ${esc(g.name||"Grant")}</div><div class="txtitle" style="font-size:28px;font-weight:600">${K.l}</div></div></div>
      <div class="empty" style="padding:22px var(--li,26px);text-align:left">${K.empty}</div></div>`;
  if(sel){const t=sel,st=gaSt(t),sc=(TXST.find(x=>x[0]===st)||TXST[0])[2],k=`${gid}|${esc(t.id)}`,lim=+t.limit||0;
    const C=S.d.comments.filter(c=>c.parent===gaKey(g.id,t.id)).sort((a,b)=>(a.at||0)-(b.at||0));
    main=`<div class="panel txmain"><div class="txhead"><div style="min-width:0;flex:1"><div class="kick" style="display:flex;align-items:center;gap:8px">${t.legacy?"":`<label class="gastdot" title="Stav: ${esc((TXST.find(x=>x[0]===st)||TXST[0])[1])} – kliknutím zmeníte"><i class="txdot" style="background:${sc}"></i><select data-ga="${k}|st" aria-label="Stav časti">${TXST.map(([v,l])=>`<option value="${v}"${v===st?" selected":""}>${l}</option>`).join("")}</select></label>`}<span>${K.l} / ${esc(g.name||"Grant")}</span></div>${t.legacy?`<div class="txtitle" style="font-size:28px;font-weight:600">${esc(t.title)}</div>`:`<textarea class="txtitle gattl" rows="1" data-ga="${k}|title" aria-label="Názov časti" maxlength="200" placeholder="Názov časti">${esc(t.title||"")}</textarea><textarea class="gahint gafit" rows="1" data-ga="${k}|hint" placeholder="Pokyn z formulára – čo má táto časť obsahovať…" aria-label="Pokyn z formulára">${esc(t.hint||"")}</textarea>`}</div>
      <div class="row" style="flex:none;gap:8px">${t.legacy?"":`<button type="button" class="tplus tdel" data-gadel="${k}" title="Odstrániť časť" aria-label="Odstrániť časť">${TI.del}</button>`}</div></div>
      ${t.legacy?`<div class="txbar"><span class="meta">${esc(t.hint)}</span></div>`:""}
      ${!t.legacy&&matchMedia("(hover:none)").matches&&T.filter(y=>!y.legacy&&y.id!==t.id).length?`<div class="gamove"><select class="linksel" data-gamove="${k}" aria-label="Presunúť do inej časti ako blok" style="margin:0"><option value="">Presunúť do časti…</option>${T.filter(y=>!y.legacy&&y.id!==t.id).map(y=>`<option value="${esc(y.id)}">${esc(y.title||"Bez názvu")}</option>`).join("")}</select></div>`:""}
      ${gaMulti(t)?gaBlocksHtml(t,k):`<div class="txw"><textarea class="txbody gafit" id="ga-body" data-ga="${k}|body" placeholder="Napíšte text tejto časti…">${esc(t.body||"")}</textarea><button type="button" class="tplus txcp" data-gacopy="${k}" title="Kopírovať text" aria-label="Kopírovať text">${TXI.copy}</button></div>
      <div class="txfoot" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><span id="gastat">${gaCount(t)}</span>${t.legacy?"":`<label class="galim">Limit znakov <input type="number" inputmode="numeric" min="0" step="1" data-ga="${k}|limit" value="${lim||""}" placeholder="—" style="width:${gaLimW(lim)}"></label>`}</div>${t.legacy?"":`<div class="gabadd"><button type="button" class="btn sm" data-gabadd="${k}" title="Rozdeliť časť na viac blokov (napr. riadky tabuľky)">+ Pridať blok</button></div>`}`}</div>
      <div class="panel gacmts"><h3 style="margin-bottom:6px">Komentáre <span class="meta">${C.length||""}</span></h3>
      ${C.map(c=>`<div class="cmt"><div class="h">${avatar(c.by)}<b>${esc(personName(c.by)||"Niekto")}</b><span>${rel(c.at)}</span>${c.by&&c.by===meId()?`<button type="button" class="tplus tdel" style="margin-left:auto" data-gacdel="${esc(c.id)}" title="Zmazať komentár" aria-label="Zmazať komentár"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button>`:""}</div><p>${esc(c.text)}</p></div>`).join("")}
      ${cmtBox("ga-cmt","Napíšte komentár k tejto časti…",`data-gacsend="${k}"`)}</div>`;}
  const nOpen=T.filter(t=>!t.legacy&&gaSt(t)!=="hotove").length;   /* od 2.1.12: všetky časti naraz ako hotové */
  const allDone=nOpen?`<button type="button" class="txi txadd" style="margin-top:0" data-gaall="${gid}|${kind}" title="Označiť všetky časti ${K.of} ako hotové"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span class="txt"><b>Všetko hotové</b><small>${nOpen===1?"1 časť nie je hotová":nOpen<5?nOpen+" časti nie sú hotové":nOpen+" častí nie je hotových"}</small></span></button>`:"";
  return`<div class="txm"><div class="txlist galist">${list}${T.length?`<div class="gdsep"></div>`:""}${allDone}${isZ?aiDropBox("ziadost",gid,"Načítať žiadosť","data-aiziadost"):""}<button type="button" class="gnew aidrop" data-gaadd="${gid}|${kind}" title="Pridať vlastnú časť ${K.of}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><b>Pridať časť</b><small>Vlastná časť, ktorú napíšete sami</small></button>${isZ?"":gaSettleRows(g)}${isZ&&fu?`<a class="txi txadd" style="margin-top:0" href="${esc(fu)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg><span class="txt"><b>Žiadosť v grantovom systéme</b></span></a>`:""}</div><div>${main}</div></div>`;
}
/* Vyúčtovanie: čo k nemu grant už má – platby po položkách na stiahnutie a súbory v záložke Dokumenty */
function gaSettleRows(g){const gid=esc(g.id),n=(g.docs||[]).filter(d=>d.kind==="vyuctovanie").length,sec=gdSecs(g).find(x=>x.id==="vyuctovanie");
  const row=(attr,ic,b,small,title)=>`<button type="button" class="txi txadd" style="margin-top:0" ${attr} title="${title}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ic}</svg><span class="txt"><b>${b}</b><small>${small}</small></span></button>`;
  return(dl&&!HIDE_AMT&&accRead("lines")?row(`data-export="grant" data-id="${gid}"`,'<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',"Podklad k vyúčtovaniu","platby po položkách, CSV","Stiahnuť platby grantu podľa rozpočtových položiek"):"")
    +(sec?row(`data-gavdoc="${gid}"`,'<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2.5h7.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',"Dokumenty",n===0?"zatiaľ žiadne":n===1?"1 súbor":n<5?n+" súbory":n+" súborov","Súbory k vyúčtovaniu v záložke Dokumenty"):"");}
/* zápis jednej časti: doterajší text ide do g.text, ostatné do appSections / settleSections (mení sa len daná časť) */
function gaSave(gid,sid,patch){const g=get("grants",gid);if(!g)return;
  if(sid===GA_LEG){if("body"in patch)return upd("grants",gid,{text:patch.body});return;}
  const a=gaSecs(g,sid).map(x=>x.id===sid?Object.assign({},x,patch):x);return upd("grants",gid,{[gaFld(g,sid)]:a});}
/* bloky časti: zmena jedného bloku / celého zoznamu blokov */
function gaSetBlocks(gid,sid,fn){const g=get("grants",gid);if(!g)return;let ok=false;
  const a=gaSecs(g,sid).map(x=>{if(x.id!==sid)return x;const B=fn((x.blocks||[]).map(b=>Object.assign({},b)),x);if(!B)return x;ok=true;return Object.assign({},x,{blocks:B},B.length?{body:"",limit:null}:{});});
  return ok?upd("grants",gid,{[gaFld(g,sid)]:a}):null;}
const gaBid=i=>"b"+Date.now().toString(36)+(i||0);
/* časť → bloky inej časti (potiahnutím alebo výberom na dotykových zariadeniach); komentáre sa presunú s ňou */
async function gaMerge(gid,from,to){const g=get("grants",gid);if(!g||from===to)return;const L=gaSecs(g,from),fld=gaFld(g,from),kd=gaKind(g,from),A=L.find(x=>x.id===from),B=L.find(x=>x.id===to);if(!A||!B)return;
  if(!await ask(`Presunúť časť „${A.title||"Bez názvu"}“ ako blok do časti „${B.title||"Bez názvu"}“?`,"Presunúť"))return;
  const own=gaMulti(B)?B.blocks.map(b=>Object.assign({},b)):(String(B.body||"").trim()?[{id:gaBid(0),t:"",body:B.body,limit:B.limit??null}]:[]);
  const add=gaMulti(A)?A.blocks.map((b,i)=>Object.assign({},b,{t:b.t||(i?"":A.title||"")})):[{id:gaBid(1),t:A.title||"",body:A.body||"",limit:A.limit??null}];
  const nb=Object.assign({},B,{blocks:[...own,...add],body:"",limit:null});
  await upd("grants",gid,{[fld]:L.filter(x=>x.id!==from).map(x=>x.id===to?nb:x)});
  S.d.comments.filter(c=>c.parent===gaKey(gid,from)).forEach(c=>upd("comments",c.id,{parent:gaKey(gid,to)}));
  S._gasel[gaSelKey(gid,kd)]=to;render();toast("Časť je teraz blokom v „"+(B.title||"Bez názvu")+"“.");}
document.addEventListener("input",ev=>{const t=ev.target;if(!t||!t.dataset||!t.dataset.gab)return;const[,,bid,f]=t.dataset.gab.split("|");if(f!=="body")return;
  const st=document.getElementById("gastat-"+bid);if(st)st.innerHTML=gaCount({body:t.value,limit:(t.closest(".gablk").querySelector('[data-gab$="|limit"]')||{}).value});});
document.addEventListener("change",ev=>{const x=ev.target;if(!x||!x.dataset)return;
  if(x.dataset.gamove){const[gid,sid]=x.dataset.gamove.split("|"),to=x.value;x.value="";if(to)gaMerge(gid,sid,to);return;}
  if(!x.dataset.gab)return;const[gid,sid,bid,f]=x.dataset.gab.split("|");let v=x.value;if(f==="limit")v=v===""?null:Math.max(0,Math.round(+v||0));if(f==="t")v=v.replace(/\s+/g," ").trim();
  gaSetBlocks(gid,sid,B=>{const b=B.find(y=>y.id===bid);if(!b||b[f]===v)return null;b[f]=v;return B;});});
document.addEventListener("click",async ev=>{const t=ev.target;if(!t.closest)return;let el;
  if((el=t.closest("[data-gabadd]"))){const[gid,sid]=el.dataset.gabadd.split("|"),nid=gaBid(9);
    await gaSetBlocks(gid,sid,(B,x)=>gaMulti(x)?[...B,{id:nid,t:"",body:"",limit:null}]:[...(String(x.body||"").trim()?[{id:gaBid(0),t:"",body:x.body,limit:x.limit??null}]:[]),{id:nid,t:"",body:"",limit:null}]);
    setTimeout(()=>{const i=document.querySelector(`[data-gab$="|${nid}|t"]`);if(i)i.focus();},60);return;}
  if((el=t.closest("[data-gabmv]"))){const[gid,sid,bid,d]=el.dataset.gabmv.split("|");gaSetBlocks(gid,sid,B=>{const i=B.findIndex(y=>y.id===bid),j=i+(+d);if(i<0||j<0||j>=B.length)return null;const[m]=B.splice(i,1);B.splice(j,0,m);return B;});return;}
  if((el=t.closest("[data-gabdel]"))){const[gid,sid,bid]=el.dataset.gabdel.split("|"),g=get("grants",gid),x=g&&gaSecs(g,sid).find(y=>y.id===sid),b=x&&(x.blocks||[]).find(y=>y.id===bid);if(!b)return;
    if((String(b.body||"").trim()||b.t)&&!await ask(`Odstrániť blok${b.t?" „"+b.t+"“":""}${String(b.body||"").trim()?" aj s jeho textom":""}? Toto sa nedá vrátiť.`,"Odstrániť"))return;
    gaSetBlocks(gid,sid,B=>B.filter(y=>y.id!==bid));return;}
  if((el=t.closest("[data-gabcopy]"))){const ta=el.closest(".gablk").querySelector("textarea");try{await navigator.clipboard.writeText(ta?ta.value:"");toast("Text skopírovaný.");}catch(_){toast("Kopírovanie sa nepodarilo.");}return;}
});
/* časť v zozname vľavo sa dá chytiť a pustiť na inú časť – stane sa jej blokom */
(()=>{let gd=null;const at=(ev,s)=>ev.target.closest&&ev.target.closest(s);
  const clear=()=>document.querySelectorAll(".txi.dropt,.txi.dragging").forEach(x=>x.classList.remove("dropt","dragging"));
  document.addEventListener("dragstart",ev=>{const r=at(ev,"[data-gadrag]");if(!r)return;const[gid,sid]=r.dataset.gadrag.split("|");gd={gid,sid};try{ev.dataTransfer.effectAllowed="move";ev.dataTransfer.setData("text/plain",sid);}catch(_){}setTimeout(()=>r.classList.add("dragging"),0);});
  document.addEventListener("dragover",ev=>{if(!gd)return;const r=at(ev,".txi[data-gadrag]");document.querySelectorAll(".txi.dropt").forEach(x=>{if(x!==r)x.classList.remove("dropt");});
    if(r&&r.dataset.gadrag!==gd.gid+"|"+gd.sid){ev.preventDefault();r.classList.add("dropt");}});
  document.addEventListener("drop",ev=>{if(!gd)return;const r=at(ev,".txi[data-gadrag]");if(!r)return;ev.preventDefault();const[gid,to]=r.dataset.gadrag.split("|"),from=gd.sid;gd=null;clear();if(gid&&to!==from)gaMerge(gid,from,to);});
  document.addEventListener("dragend",()=>{gd=null;clear();});
})();
document.addEventListener("keydown",ev=>{const t=ev.target;if(!t||!t.dataset||!t.dataset.gasel||(ev.key!=="Enter"&&ev.key!==" "))return;ev.preventDefault();t.click();});   /* riadok časti nie je tlačidlo – klávesnica ho vyberie rovnako */
/* od 2.1.17: pokyn a texty v Žiadosti majú výšku podľa obsahu (gafit) – krátky text = nízke pole; Enter v pokyne uloží */
new MutationObserver(()=>document.querySelectorAll("textarea.gafit").forEach(el=>{if(!el._fit){el._fit=1;gaFit(el);if(el.classList.contains("gahint"))el.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();el.blur();}});}})).observe(document.documentElement,{childList:true,subtree:true});
document.addEventListener("input",ev=>{const t=ev.target;if(t&&t.classList&&t.classList.contains("gafit"))gaFit(t);});
/* dlhý názov časti sa zalomí do viacerých riadkov – výška podľa textu, Enter uloží */
/* limit znakov je len číslo v texte (bez rámika) – pole je široké podľa počtu číslic */
const gaLimW=v=>`calc(${Math.max(2,String(v||"").length)}ch + 2px)`;
document.addEventListener("input",ev=>{const t=ev.target;if(t&&t.matches&&t.matches(".galim input"))t.style.width=gaLimW(t.value);});
const gaFit=el=>{el.style.height="auto";el.style.height=el.scrollHeight+"px";};
new MutationObserver(()=>document.querySelectorAll("textarea.gattl").forEach(el=>{if(!el._fit){el._fit=1;gaFit(el);el.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();el.blur();}});}})).observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener("resize",()=>document.querySelectorAll("textarea.gattl,textarea.gafit").forEach(gaFit));
document.addEventListener("input",ev=>{const t=ev.target;if(t&&t.classList&&t.classList.contains("gattl"))gaFit(t);});
document.addEventListener("input",ev=>{const t=ev.target;if(!t||!t.dataset||!t.dataset.ga)return;const[gid,sid,f]=t.dataset.ga.split("|");if(f!=="body")return;
  const st=document.getElementById("gastat");const g=get("grants",gid);const x=g&&gaFind(g,sid);if(st&&x)st.innerHTML=gaCount(Object.assign({},x,{body:t.value}));});
document.addEventListener("change",ev=>{const x=ev.target.closest&&ev.target.closest("[data-ga]");if(!x)return;const[gid,sid,f]=x.dataset.ga.split("|");
  let v=x.value;if(f==="limit")v=v===""?null:Math.max(0,Math.round(+v||0));if(f==="title")v=v.replace(/\s*\n\s*/g," ").trim()||"Bez názvu";if(f==="hint")v=v.replace(/\s*\n\s*/g," ").trim();gaSave(gid,sid,{[f]:v});});
document.addEventListener("click",async ev=>{const t=ev.target;if(!t.closest)return;let el;
  if((el=t.closest("[data-gasel]"))){const[gid,sid]=el.dataset.gasel.split("|"),g=get("grants",gid);if(!g)return;S._gasel[gaSelKey(gid,gaKind(g,sid))]=sid;render();return;}
  if((el=t.closest("[data-gavdoc]"))){S._gdsel[el.dataset.gavdoc]="vyuctovanie";S.grtab="dokumenty";render();return;}
  if((el=t.closest("[data-gaall]"))){const[gid,k]=el.dataset.gaall.split("|"),g=get("grants",gid);if(!g)return;const n=gaArr(g,k).filter(x=>gaSt(x)!=="hotove").length;if(!n)return;
    if(!await ask(`Označiť ${n===1?"1 časť":n<5?n+" časti":n+" častí"} ${GA_K[k].of} ako hotové?`,"Označiť"))return;
    await upd("grants",g.id,{[GA_K[k].f]:gaArr(g,k).map(x=>gaSt(x)==="hotove"?x:Object.assign({},x,{st:"hotove"}))});toast("Všetky časti sú hotové.");return;}
  if((el=t.closest("[data-gaadd]"))){const[gid,k]=el.dataset.gaadd.split("|"),g=get("grants",gid);if(!g)return;const nid=GA_K[k].pre+Date.now().toString(36);S._gasel[gaSelKey(gid,k)]=nid;
    await upd("grants",g.id,{[GA_K[k].f]:[...gaArr(g,k),{id:nid,title:"Nová časť",hint:"",limit:null,body:""}]});
    setTimeout(()=>{const i=document.querySelector(`[data-ga$="|${nid}|title"]`);if(i){i.focus();i.select();}},60);return;}
  if((el=t.closest("[data-gadel]"))){const[gid,sid]=el.dataset.gadel.split("|"),g=get("grants",gid);if(!g)return;const x=gaSecs(g,sid).find(y=>y.id===sid);if(!x)return;
    if(!await ask(`Odstrániť časť „${x.title||"Bez názvu"}“${String(x.body||"").trim()?" aj s jej textom":""}? Toto sa nedá vrátiť.`,"Odstrániť"))return;
    const g2=get("grants",gid);await upd("grants",gid,{[gaFld(g2,sid)]:gaSecs(g2,sid).filter(y=>y.id!==sid)});return;}
  if((el=t.closest("[data-gacopy]"))){const[gid,sid]=el.dataset.gacopy.split("|"),g=get("grants",gid),x=g&&gaFind(g,sid);if(!x)return;
    const ta=document.getElementById("ga-body");const txt=ta?ta.value:x.body||"";try{await navigator.clipboard.writeText(txt);toast("Text skopírovaný.");}catch(_){toast("Kopírovanie sa nepodarilo.");}return;}
  if((el=t.closest("[data-gacsend]"))){const[gid,sid]=el.dataset.gacsend.split("|");const ta=document.getElementById("ga-cmt");const txt=ta&&ta.value.trim();if(!txt)return;
    if(await add("comments",{parent:gaKey(gid,sid),text:txt,by:meId()||"",at:Date.now()})){ta.value="";ta.style.height="";}return;}
  if((el=t.closest("[data-gacdel]"))){if(await ask("Zmazať komentár?","Zmazať"))del("comments",el.dataset.gacdel);return;}
});
/* ===== „Načítať žiadosť“ cez Claude: formulár (PDF / odkaz) → navrhnuté časti → pridajú sa len vybrané nové časti.
   Existujúce časti sa nikdy nemenia ani nemažú; časť s rovnakým názvom sa nepridá druhýkrát.
   Od 2.1.97 (želanie majiteľa) sa prázdny formulár do dokumentov grantu neuloží – ani dočasne, aby ho inc/disk.php neskopíroval na Google Disk.
   PDF, v ktorom je v niektorej časti čo i len kúsok textu, sa uloží ako doteraz (hneď po prečítaní, ešte pred kontrolou častí).
   Od 2.2.3 (želanie majiteľa) ukáže okno aj položky rozpočtu so sumami; vybrané sa pridajú do budgetLines (total = celkové náklady, fromGrant = žiadané z dotácie).
   Sumy sú doslova zo žiadosti, nič sa nedopočítava. Položky, ktoré grant už má, sa nemenia ani nepridajú druhýkrát (gaiBud). ===== */
const gaiNt=t=>String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
/* je vo formulári niečo napísané? podčiarkovníky, bodky a zopakovaný pokyn či názov poľa sa za text nerátajú */
const gaiFilled=S=>(S||[]).some(x=>x&&[[x.body,x.title],...(Array.isArray(x.blocks)?x.blocks:[]).map(b=>[b&&b.body,b&&b.title])].some(([b,t])=>{const n=gaiNt(b);return!!n&&n!==gaiNt(t)&&n!==gaiNt(x.hint);}));
/* položky rozpočtu zo žiadosti; st: "" nová · same = rovnaká kategória aj názov (nedá sa pridať) · maybe = asi ju už máte (v inej kategórii, premenovaná) – nie je vybraná, človek ju môže pridať.
   Každá položka grantu sa páruje najviac raz, preto sa dva rovnaké riadky žiadosti nestratia. Riadky bez sumy (prázdny formulár) sa vynechajú. */
function gaiBud(gid,b){const num=v=>v!=null&&v!==""&&Number.isFinite(+v)&&+v>=0?Math.round(+v*100)/100:null,s=(v,n)=>String(v||"").replace(/\s+/g," ").trim().slice(0,n);
  const R=(b&&Array.isArray(b.items)?b.items:[]).filter(Boolean).map(x=>{const c=s(x.category,80),n=s(x.name,300);return{name:n||c,category:n?c:"",total:num(x.total),fromGrant:num(x.fromGrant),own:num(x.own),st:"",m:null};}).filter(x=>x.name&&(x.total>0||x.fromGrant>0||x.own>0));
  const E=S.d.lines.filter(l=>l.grantId===gid),used=new Set(),n2=v=>Math.round((+v||0)*100);
  const pass=(st,f)=>R.forEach(x=>{if(x.st)return;const l=E.find(y=>!used.has(y.id)&&f(x,y));if(l){used.add(l.id);x.st=st;x.m=l;}});
  pass("same",(x,l)=>gaiNt(l.name)===gaiNt(x.name)&&gaiNt(l.category)===gaiNt(x.category));
  pass("maybe",(x,l)=>gaiNt(l.name)===gaiNt(x.name));
  pass("maybe",(x,l)=>n2(l.total)===n2(x.total)&&n2(l.fromGrant)===n2(x.fromGrant));
  return{R,E,total:num(b&&b.total),fromGrant:num(b&&b.fromGrant),req:+(get("grants",gid)||{}).requested||0};}
function gaiDrop(gid,fs){const pdf=fs.filter(f=>/\.pdf$/i.test(f.name||"")||f.type==="application/pdf");
  if(!pdf.length){toast("Claude vie načítať len PDF. Súbor sa neuložil – ak ho chcete mať pri grante, nahrajte ho v záložke Dokumenty.",8000);return;}
  if(fs.length>1)toast(`Naraz sa dá načítať jedna žiadosť – vybrané je „${pdf[0].name}“. Ostatné súbory sa neuložili.`,8000);
  gaiOpen(gid,pdf[0]);}
function gaiOpen(gid,file){const g=get("grants",gid);if(!g)return;
  aiSource(gid,{title:"Načítať žiadosť",intro:"Claude prečíta formulár žiadosti (vzor z grantového systému alebo vyplnenú žiadosť) a pripraví jeho časti s pokynmi a limitmi znakov; ak je žiadosť vyplnená, prevezme aj text a položky rozpočtu so sumami. Prázdny formulár sa do dokumentov neuloží, vyplnená žiadosť áno.",
    urlLabel:"Odkaz na formulár žiadosti (PDF alebo stránka)",url:"",kind:"ziadost",late:true,file,endpoint:"ai/ziadost",wait:"Claude číta formulár žiadosti",ok:j=>Array.isArray(j.sections),done:async(j,src,url,box,close,file)=>{let note="";
      if(file&&(gaiFilled(j.sections)||gaiBud(gid,j.budget).R.length)){const w=box.querySelector(".aivwait span:last-child");if(w)w.textContent="Ukladám PDF do dokumentov grantu…";
        note=await aiSaveDoc(gid,"ziadost",file)?'<p class="small" style="margin:10px 0">Žiadosť je vyplnená, PDF je uložené v dokumentoch grantu.</p>':aiKeepHtml("PDF sa do dokumentov grantu nepodarilo uložiť.");}
      else if(file)note=aiKeepHtml((j.sections||[]).length?"Formulár je prázdny, preto sa PDF do dokumentov neuložilo.":"PDF sa do dokumentov neuložilo.");
      gaiReview(gid,j,src,box,close,note);aiKeepBind(box,gid,"ziadost",file);}});}
function gaiReview(gid,j,src,box,close,note=""){
  const nt=gaiNt;
  const g=get("grants",gid)||{},L0=gaList(g),have=new Set(L0.map(t=>nt(t.title))),long=t=>{const n=nt(t);return n.length>=60?n:"";};
  const haveB=new Set(L0.flatMap(t=>[t.body,...(t.blocks||[]).map(b=>b.body)]).map(long).filter(Boolean));   /* rovnaký dlhší text = tá istá časť, aj keď ju medzitým premenovali alebo je blokom inej */
  const lim=v=>v!=null&&Number.isFinite(+v)&&+v>0?Math.round(+v):null;
  const rows=(j.sections||[]).filter(x=>x&&String(x.title||"").trim()).map(x=>{const bl=(Array.isArray(x.blocks)?x.blocks:[]).filter(b=>b&&(String(b.title||"").trim()||String(b.body||"").trim())).map(b=>({t:String(b.title||"").trim().slice(0,200),body:String(b.body||""),limit:lim(b.limit)}));
    const one=bl.length===1&&!String(x.body||"").trim();
    const title=String(x.title).trim().slice(0,120),B=[x.body,...bl.map(b=>b.body)].map(long).filter(Boolean);
    return{title,hint:String(x.hint||"").trim(),limit:one?bl[0].limit??lim(x.limit):lim(x.limit),body:one?bl[0].body:String(x.body||""),blocks:bl.length>1?bl:[],dup:have.has(nt(title))||(B.length>0&&B.every(b=>haveB.has(b)))};});
  const bud=gaiBud(gid,j.budget),BR=bud.R,canB=accEdit("lines")&&!HIDE_AMT,showB=BR.length&&canB;
  const txt=x=>x.body+x.blocks.map(b=>b.body).join("");
  const fin=h=>{box.innerHTML=`<h2 style="margin:0 0 10px">Načítať žiadosť</h2><p style="white-space:normal">${h}</p>${note}<div class="row" style="justify-content:flex-end"><button class="btn" data-a="x">Zavrieť</button></div>`;box.querySelector('[data-a="x"]').onclick=close;};
  if(!rows.length&&!showB)return fin("Claude vo formulári nenašiel žiadne časti, do ktorých sa píše text.");
  box.innerHTML=`<h2 style="margin:0 0 4px">Skontrolujte ${showB?"žiadosť a rozpočet":"časti žiadosti"}</h2><p class="small muted" style="margin:0 0 10px">Zdroj: ${esc(src)}. Zaškrtnuté časti sa pridajú na koniec žiadosti${showB?", položky do záložky Rozpočet":""}. Čo už máte, sa nezmení.</p>${note}
    ${showB&&rows.length?'<h3 style="margin:14px 0 6px">Časti žiadosti</h3>':""}<div class="aivlist">${rows.map((x,i)=>`<label class="aivrow${x.dup?" same":""}"><input type="checkbox" data-i="${i}" ${x.dup?"disabled":"checked"}><span class="aivl">${esc(x.title)}</span><span class="aivv">${x.hint?`<span class="aivtx">${esc(x.hint)}</span>`:'<span class="muted">bez pokynu</span>'}<small>${x.dup?"takú časť už máte – nezmení sa":[x.blocks.length?gaBw(x.blocks.length)+": "+x.blocks.map(b=>b.t||"bez nadpisu").join(", "):x.limit?`limit ${x.limit.toLocaleString("sk-SK")} znakov`:"bez limitu",txt(x).trim()?`s textom (${txt(x).length.toLocaleString("sk-SK")} znakov)`:""].filter(Boolean).join(" · ")}</small></span></label>`).join("")}</div>
    ${rows.some(x=>txt(x).trim())?`<label class="aivpick" style="margin-top:10px"><input type="checkbox" id="gai-done" ${rows.filter(x=>txt(x).trim()).length*2>=rows.length?"checked":""}> Žiadosť je už podaná – označiť pridané časti ako hotové</label>`:""}
    ${showB?gaiBudHtml(bud):BR.length?`<p class="small muted" style="margin:14px 0 0">Žiadosť má aj položky rozpočtu, na ich pridanie ale nemáte právo.</p>`:rows.some(x=>txt(x).trim())?`<p class="small muted" style="margin:14px 0 0">Položky rozpočtu so sumami sa v žiadosti nenašli.</p>`:""}
    <p class="small muted" style="margin:10px 0 0">${aiCost(j.usage,j.model)}</p>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-a="x">Zrušiť</button><button class="btn pri" data-a="save">Pridať vybrané</button></div>`;
  box.querySelector('[data-a="x"]').onclick=close;
  box.querySelector('[data-a="save"]').onclick=async()=>{
    const pick=[...box.querySelectorAll("input[data-i]:checked")].map(c=>rows[+c.dataset.i]);
    const bp=[...box.querySelectorAll("input[data-b]:checked")].map(c=>+c.dataset.b),allG=!!(box.querySelector("#gai-allg")&&box.querySelector("#gai-allg").checked);
    const rq=!!(box.querySelector("#gai-req")&&box.querySelector("#gai-req").checked);
    if(!pick.length&&!bp.length&&!rq){toast("Nič nie je vybrané.");return;}
    const g1=get("grants",gid);if(!g1){close();return;}const t0=Date.now().toString(36);
    const fin=!!(box.querySelector("#gai-done")&&box.querySelector("#gai-done").checked);
    const add=pick.map((x,i)=>Object.assign({id:"s"+t0+i,title:x.title,hint:x.hint,limit:x.blocks.length?null:x.limit,body:x.blocks.length?"":x.body},x.blocks.length?{blocks:x.blocks.map((b,n)=>Object.assign({id:"b"+t0+i+"_"+n},b))}:{},fin?{st:"hotove"}:{}));
    const patch=Object.assign({},add.length?{appSections:[...(Array.isArray(g1.appSections)?g1.appSections:[]),...add]}:{},rq&&!+g1.requested?{requested:bud.fromGrant}:{});   /* ručne zapísaná žiadaná suma sa neprepíše */
    close();if(Object.keys(patch).length&&await upd("grants",gid,patch)===false)return;
    const n=bp.length?await gaiBudSave(gid,j.budget,bud,bp,allG):null,m=[add.length?"Pridané časti: "+add.length+".":"",n&&n.of?"Položky pridané do rozpočtu: "+n.ok+(n.ok<n.of?" z "+n.of+". Zvyšok pridáte, keď žiadosť načítate znova.":"."):"",patch.requested?"Žiadaná suma je zapísaná pri grante.":""].filter(Boolean).join(" ");
    toast(m||"Vybrané položky už v rozpočte sú, nič sa nepridalo.",n&&n.ok<n.of?8000:undefined);};
}
/* rozpočet v okne na kontrolu: súčty sa len porovnajú s tým, čo uvádza žiadosť */
function gaiBudHtml(b){const R=b.R,E=b.E,known=!E.length||R.some(x=>x.st),sums=x=>[x.total!=null?"celkom "+eur(x.total):"",x.fromGrant!=null?"z dotácie "+eur(x.fromGrant):"",x.own!=null?"vlastné zdroje "+eur(x.own):""].filter(Boolean).join(" · ");
  const same=(v,w)=>Math.round((+v||0)*100)===Math.round((+w||0)*100),chk=(k,l)=>{if(b[k]==null||R.some(x=>x[k]==null))return"";const s=sum(R,x=>x[k]);return same(s,b[k])?`${l} ${eur(b[k])} – súčet položiek sedí.`:`<span class="neg">${l} ${eur(b[k])}, súčet položiek je ale ${eur(s)}. Porovnajte ich so žiadosťou.</span>`;};
  const C=[chk("total","Celkový rozpočet v žiadosti:"),chk("fromGrant","Žiadané z dotácie:")].filter(Boolean);
  const info=x=>x.st==="same"?`túto položku už máte – nezmení sa${same(x.m.total,x.total)&&same(x.m.fromGrant,x.fromGrant)?"":` (v rozpočte má celkom ${eur(x.m.total||0)}, z dotácie ${eur(x.m.fromGrant||0)})`}`
    :x.st?`asi ju už máte ako „${esc(x.m.name||"Položka")}“${x.m.category?" v kategórii „"+esc(x.m.category)+"“":""}`:x.total==null&&x.own!=null?"celková suma v žiadosti nie je – vlastné zdroje doplňte v položke":"";
  return`<h3 style="margin:18px 0 6px">Rozpočet</h3>${known?"":`<p class="small muted" style="margin:0 0 8px">Rozpočet grantu už má iné položky (${E.length}), preto tu nie je nič vybrané. Zaškrtnite, čo chcete pridať k nim.</p>`}
    <div class="aivlist">${R.map((x,i)=>`<label class="aivrow${x.st==="same"?" same":""}"><input type="checkbox" data-b="${i}" ${x.st==="same"?"disabled":!x.st&&known?"checked":""}><span class="aivl">${esc(x.name)}</span><span class="aivv">${sums(x)}<small>${[esc(x.category),info(x)].filter(Boolean).join(" · ")}</small></span></label>`).join("")}</div>
    ${R.some(x=>x.st!=="same"&&x.total>0&&x.fromGrant==null)?`<label class="aivpick" style="margin-top:10px"><input type="checkbox" id="gai-allg"> Pri položkách, kde žiadosť nerozlišuje zdroj, zapísať celú sumu ako sumu z dotácie (inak sa ukáže ako spolufinancovanie)</label>`:""}
    ${C.length?`<p class="small" style="margin:10px 0 0">${C.join("<br>")}</p>`:""}
    ${b.fromGrant>0&&!b.req?`<label class="aivpick" style="margin-top:6px"><input type="checkbox" id="gai-req" checked> Zapísať ku grantu žiadanú sumu ${eur(b.fromGrant)}</label>`:b.fromGrant>0&&!same(b.req,b.fromGrant)?`<p class="small" style="margin:6px 0 0">Pri grante je zapísaná žiadaná suma ${eur(b.req)}, tá sa nezmení.</p>`:""}`;}
/* položku, ktorú medzitým pridal niekto iný, už nepridá; pri chybe skončí a povie, koľko sa pridalo */
async function gaiBudSave(gid,raw,b,idx,allG){const now=gaiBud(gid,raw).R,I=idx.filter(i=>!(now[i]&&now[i].st==="same"&&b.R[i].st!=="same"));
  let ord=Math.max(0,...S.d.lines.filter(l=>l.grantId===gid).map(l=>+l.ord||0)),ok=0;
  for(const i of I){const x=b.R[i],d={grantId:gid,name:x.name,category:x.category,ord:ord+=1000},fg=x.fromGrant==null&&allG?x.total:x.fromGrant;if(x.total!=null)d.total=x.total;if(fg!=null)d.fromGrant=fg;
    if(!await add("lines",d))break;ok++;}
  return{ok,of:I.length};}
document.addEventListener("click",ev=>{const b=ev.target.closest&&ev.target.closest("[data-aiziadost]");if(b){ev.preventDefault();gaiOpen(b.dataset.aiziadost);}});
