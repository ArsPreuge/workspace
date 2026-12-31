/* ===== Bočný panel (vysúva sa sprava): hlavička, polia podľa ENT, ukladanie zmien, obrázky, podúlohy, komentáre, výber záznamu s našepkávaním.
   Časť spoločného programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/40-bocny-panel.js. Nie je to samostatný skript. ===== */
/* ================= drawer (record peek, Notion-like) ================= */
let DW=null;
const DW_NEW=e=>e==="ledger"||e==="contacts"||e==="tasks"||e==="invTech";  /* panely v novej podobe (vzor: kontakt) – ikonové tlačidlá, karty */
const DW_EDIT=e=>e==="contacts"||e==="tasks"||e==="ledger";               /* ceruzka = zobraziť všetky polia */
const DW_COV=e=>e==="events"||e==="grants"||e==="projects";               /* od 2.2.9 (želanie majiteľa): bez hornej lišty, titulný obrázok až po vrch; od 2.2.31 vpravo ikonka obrázka a Zavrieť, mazanie je pod poľami */
const ICO_BIN='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
const ICO_IMG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 9"/></svg>';
const ICO_IMGX='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 4h11a2 2 0 0 1 2 2v11M17.5 20H5a2 2 0 0 1-2-2V5.5"/><path d="m4 19 7-7 3 3M3 3l18 18"/></svg>';   /* prečiarknutý obrázok – kôš v paneli maže celý záznam */
function openDrawer(e,id,isNew){
  if(!accRead(e))return;S.invG=null;
  {const r=get(e,id);if(r&&r._stub){toast("Tento záznam je mimo vášho prístupu – vidíte len jeho názov.");return;}}
  DW={e,id,isNew:!!isNew,edit:!!isNew&&accEditRec(e,get(e,id))};closeSide();
  if(e==="contacts"&&!isNew)logoSync(id);
  const host=$("#drawer");
  host.innerHTML=`<div class="dscrim" data-dclose></div><aside class="drawer${DW_NEW(e)?" dw-narrow":""}${DW_EDIT(e)?" dw-ed":""}" role="dialog" aria-modal="true" aria-label="${esc(ENT[e].one)}">
    <div class="dtop${DW_NEW(e)||DW_COV(e)?" dtop-ic":""}${DW_COV(e)?" dtop-cov":""}">${DW_NEW(e)||DW_COV(e)?"":`<span class="kind">${esc(ENT[e].one)}</span>`}
      ${DW_EDIT(e)?`<button class="icb${isNew?" on":""}" data-dedit title="Upraviť – zobraziť všetky polia" aria-label="Upraviť"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>`:""}
      ${DW_COV(e)?`<button type="button" class="icb" data-dimg></button><input type="file" accept="image/*" data-dimgf tabindex="-1" aria-hidden="true" hidden>`:""}${DW_NEW(e)?`<button class="icb danger" data-ddel title="Zmazať" aria-label="Zmazať">${ICO_BIN}</button>`:""}${DW_NEW(e)||DW_COV(e)?`<button class="icb" data-dclose title="Zavrieť" aria-label="Zavrieť"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`:`<button class="btn ghost sm danger" data-ddel>Zmazať</button><button class="btn ghost sm" data-dclose aria-label="Zavrieť">Zavrieť</button>`}</div>
    ${DW_COV(e)?`<div class="dscr"><div id="dw-cov"></div>`:""}<div class="dbody"><div id="dw-head"></div><div id="dw-props"></div><div id="dw-extra"></div>${DW_COV(e)?`<button type="button" class="ddel" data-ddel>${ICO_BIN}Vymazať ${ENT[e].one.toLowerCase()}</button>`:""}</div>${DW_COV(e)?"</div>":""}</aside>`;
  host.hidden=false;
  host.querySelectorAll("[data-dclose]").forEach(b=>b.onclick=closeDrawer);
  if(!accEditRec(e,get(e,id)))host.querySelectorAll("[data-ddel],[data-dedit]").forEach(b=>b.style.display="none");
  if(S.readOnly)host.querySelectorAll("[data-ddel]").forEach(b=>b.style.display="none");
  const ed=host.querySelector("[data-dedit]");if(ed)ed.onclick=()=>{DW.edit=!DW.edit;ed.classList.toggle("on",DW.edit);drawerRefresh(true);};
  host.querySelector("[data-ddel]").onclick=async()=>{
    const r=get(DW.e,DW.id);if(!r)return;
    if(!await ask(`Zmazať ${ENT[DW.e].one.toLowerCase()} „${ttl(DW.e,r)}“? Toto sa nedá vrátiť.`,"Zmazať"))return;
    const d=DW;if(await del(d.e,d.id)){closeDrawer();toast("Zmazané.");if((S.view==="projekt"||S.view==="grant"||S.view==="podujatie")&&S.id===d.id)go(d.e==="projects"?"projekty":d.e==="grants"?"granty":"podujatia");}
  };
  {const f=host.querySelector("[data-dimgf]");if(f)f.onchange=async()=>{const file=f.files&&f.files[0];if(!file)return;f.value="";toast("Nahrávam obrázok…");const v=await uploadImage(file,0);if(v){await upd(e,id,{[dImgK(e)]:v});drawerRefresh(true);}};}
  drawerRefresh(true);
  if(isNew)setTimeout(()=>{const t=$("#dw-title");if(t)t.focus();},60);
}
function closeDrawer(){DW=null;S.invG=null;const h=$("#drawer");if(h){h.innerHTML="";h.hidden=true;}}
function drawerRefresh(force){
  if(!DW)return;const r=get(DW.e,DW.id);
  if(!r){if(S.live&&!force){$("#dw-head").innerHTML=`<div class="empty">Záznam sa nenašiel – možno ho niekto zmazal.</div>`;{const c=$("#dw-cov");if(c)c.innerHTML="";}$("#dw-props").innerHTML="";$("#dw-extra").innerHTML="";}return;}
  const ae=document.activeElement;
  [["dw-cov",dCov],["dw-head",dHead],["dw-props",dProps],["dw-extra",dExtra]].forEach(([id,fn])=>{
    const el=document.getElementById(id);if(!el)return;
    if(!force&&ae&&el.contains(ae)&&ae.matches("input,textarea,select"))return;
    el.innerHTML=fn(DW.e,r);bindPart(el,DW.e,r);
  });
  dImgBtn();accLockDrawer();accBlur(document.getElementById("drawer"));
}
/* ikonka obrázka v rohu panela (od 2.2.31, želanie majiteľa): ukáže sa len pri zázname s obrázkom a otvorí ponuku Zmeniť, Posunúť, Odstrániť; počas posúvania je z nej ✓ */
const dImgCan=(e,r)=>!!r&&!!(assets||!S.live)&&!S.readOnly&&!!accEditRec(e,r);
const dImgK=e=>(ENT[e].fields.find(f=>f.t==="image")||{}).k;
function dImgBtn(){
  const b=document.querySelector("#drawer [data-dimg]");if(!b||!DW)return;const r=get(DW.e,DW.id),u=r&&coverUrl(r),rep=!!document.querySelector("#drawer .dcover.repos");
  b.style.display=u&&dImgCan(DW.e,r)?"":"none";   /* bez fotky ikonka nie je (od 2.2.61, želanie majiteľa), obrázok sa pridá kliknutím na prázdny rámik */
  const l=rep?"Uložiť pozíciu":"Zmeniť obrázok";b.innerHTML=rep?ICO_OK:ICO_IMG;b.title=l;b.setAttribute("aria-label",l);
  if(!rep)b.setAttribute("aria-haspopup","menu");else b.removeAttribute("aria-haspopup");
}
function dImgClick(b){
  const r=DW&&get(DW.e,DW.id);if(!r)return;
  if(document.querySelector("#drawer .dcover.repos")){dImgPos();return;}
  popMenu(b,"dimg",`<button type="button" role="menuitem" data-dimgact="zmenit">${ICO_IMG}Zmeniť obrázok</button><button type="button" role="menuitem" data-dimgact="posunut">${ICO_MOVE}Posunúť obrázok</button><button type="button" role="menuitem" data-dimgact="odstranit">${ICO_IMGX}Odstrániť obrázok</button>`);
}
const dImgPick=()=>{const f=document.querySelector("#drawer [data-dimgf]");if(f)f.click();};
async function dImgAct(v){if(!DW)return;const{e,id}=DW;if(v==="zmenit")dImgPick();else if(v==="posunut")dImgPos();else{await upd(e,id,{[dImgK(e)]:""});drawerRefresh(true);}}
/* posun výrezu: prvé volanie zapne ťahanie, druhé (✓) uloží */
function dImgPos(){
  const box=document.querySelector("#drawer .dcover"),img=box&&box.querySelector("img");if(!img||!DW)return;
  if(box.classList.contains("repos")){box.classList.remove("repos");img.onpointerdown=null;upd(DW.e,DW.id,{coverPos:img.style.objectPosition||"50% 50%"});dImgBtn();toast("Pozícia obrázka uložená.");return;}
  const sc=box.closest(".dscr");if(sc)sc.scrollTop=0;box.classList.add("repos");dImgBtn();
  let[x,y]=(img.style.objectPosition||"50% 50%").split(" ").map(parseFloat);
  img.onpointerdown=ev=>{ev.preventDefault();img.setPointerCapture(ev.pointerId);const sx=ev.clientX,sy=ev.clientY,x0=x,y0=y,w=img.clientWidth,h=img.clientHeight;
    img.onpointermove=m=>{x=Math.max(0,Math.min(100,x0-(m.clientX-sx)/w*150));y=Math.max(0,Math.min(100,y0-(m.clientY-sy)/h*150));img.style.objectPosition=`${x.toFixed(1)}% ${y.toFixed(1)}%`;};
    img.onpointerup=img.onpointercancel=()=>{img.onpointermove=null;};};
}
const ICO_MOVE='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>';
const ICO_OK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m5 12 5 5 9-10"/></svg>';
const posOf=r=>(r&&r.coverPos)||"50% 50%";
/* fotka je mimo posúvanej časti panela, preto ostáva hore (od 2.2.62, želanie majiteľa) */
function dCov(e,r){
  const u=coverUrl(r);
  return u?`<div class="dcover"><img src="${esc(u)}" alt="" style="object-position:${esc(posOf(r))}"></div>`:dImgCan(e,r)?`<button type="button" class="dnocov" data-dimgadd title="Pridať obrázok" aria-label="Pridať obrázok">${ICO_IMG}</button>`:`<div class="dnocov" aria-hidden="true">${ICO_IMG}</div>`;   /* bez fotky je na jej mieste prázdny rámik (od 2.2.60, želanie majiteľa); pridať, zmeniť, posunúť a odstrániť: ikonka v rohu (dImgBtn) */
}
function dHead(e,r){
  const k=ENT[e].title;
  const ttlIn=`<textarea id="dw-title" class="ttl" rows="1" data-f="${k}" placeholder="${esc(e==="ledger"||e==="gifts"?"Popis platby":e==="invMoves"?"Komu (meno)":"Názov")}" aria-label="Názov">${esc(r[k])}</textarea>`;
  if(e==="contacts"){const can=assets||!S.live;
    const ph=can?`<label class="cicobtn" title="Zmeniť fotku">${cIcon(r,true)}<input type="file" accept="image/*" data-img="icon" hidden><span class="cicoedit">Zmeniť</span></label>`:cIcon(r,true);
    const isP=(r.ctype||"osoba")==="osoba";let nm;
    if(isP){const w=String(r.name||"").trim().split(/\s+/).filter(Boolean),last=w.length>1?w.pop():"",first=w.join(" ");
      nm=`<input id="dw-title" class="ttl np" data-np="1" value="${esc(first)}" placeholder="Meno" aria-label="Meno"><input class="ttl np" data-np="2" value="${esc(last)}" placeholder="Priezvisko" aria-label="Priezvisko">`;}
    else nm=`<textarea id="dw-title" class="ttl" rows="1" data-f="${k}" placeholder="Názov" aria-label="Názov" style="resize:none;height:auto">${esc(r[k])}</textarea>`;
    const orgN=orgList(r).map(i=>get("contacts",i)).filter(Boolean).map(o=>`<button type="button" class="orgl" data-open="contacts:${esc(o.id)}">${esc(o.name||"Bez mena")}</button>`).join(", "),line=orgN||(r.org?esc(r.org):"");
    const ICM='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>',ICP='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>';
    const ed=DW&&DW.edit,cin=(k,t,ph,href)=>(ed||r[k])?`<div class="cirow"><span class="cii" aria-hidden="true">${k==="email"?ICM:ICP}</span><input type="${t}" id="f-${k}" data-f="${k}" value="${esc(r[k])}" placeholder="${ph}" aria-label="${ph}">${r[k]?`<a class="cio" href="${esc(href)}" title="Otvoriť" aria-label="Otvoriť">↗</a>`:""}</div>`:"";
    const info=[line?`<div>${line}</div>`:"",cin("email","email","E-mail","mailto:"+(r.email||"")),cin("phone","tel","Telefón","tel:"+String(r.phone||"").replace(/\s/g,""))].filter(Boolean).join("");
    const ht=!ed&&tagList(r).length?`<div class="htags">${tagList(r).map(tagInfo).map(([k,l,c])=>`<span class="tg sm" style="--tc:${c}">${esc(l)}</span>`).join("")}</div>`:"";
    return`<div class="cthead2"><div class="cphoto">${ph}</div><div class="cmain">${nm}${ht}<div class="cinfo">${info}</div></div></div>${r.icon&&can?`<button class="btn ghost sm" data-icodel style="margin:-2px 0 8px">Obnoviť predvolenú ikonu</button>`:""}`;}
  return ttlIn;
}
const DI={
  cal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  list:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/></svg>',
  main:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 3 8l9 5 9-5z"/><path d="m3 13 9 5 9-5"/></svg>',
  tag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/></svg>',
  coins:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
  user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg>',
  note:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12a8 8 0 0 1-11.7 7L3 21l2-5.5A8 8 0 1 1 21 12z"/></svg>'};
function ledgerForm(r){
  if(DW&&!DW.edit&&!DW.isNew)return ledgerView(r);   /* bez ceruzky: prehľad „Údaje“ ako pri kontakte (od 2.0.42) */
  const F=k=>ENT.ledger.fields.find(f=>f.k===k);
  const fld=(k,cls)=>{const f=F(k);if(k==="amount")return`<div class="dfld${cls?" "+cls:""}"><label for="f-amount">${esc(f.l)}</label><input type="text" inputmode="decimal" id="f-amount" data-f="amount" data-num="1" data-money="1" value="${esc(moneyOut(r.amount))}" placeholder="0,00 €"></div>`;return`<div class="dfld${cls?" "+cls:""}"><label for="f-${k}">${esc(f.l)}</label>${fInput("ledger",r,f)}</div>`;};
  const seg=(k,label,opts)=>`<div class="dfld"><div class="tabs seg" role="group" aria-label="${label}">${opts.map(([v,l])=>`<button type="button" data-seg="${k}|${v}" aria-pressed="${(r[k]||opts[0][0])===v}">${esc(l)}</button>`).join("")}</div></div>`;
  const row=k=>{const f=F(k);return`<label for="f-${k}">${esc(f.l)}</label><div class="pv">${fInput("ledger",r,f)}</div>`;};
  const card=(ico,t,body,cls)=>`<section class="dcard${cls?" "+cls:""}">${t?`<h3>${DI[ico]}${t}</h3>`:""}${body}</section>`;
  return card("main","",`<div class="dgrid g3">${seg("type","Typ",OPT.ltype)}${fld("amount")}${fld("state")}</div>
      <div class="dgrid g3" style="margin-top:12px">${seg("account","Účet",OPT.acct)}${fld("date")}${fld("docNo")}</div>`,"plain")
    +card("tag","Priradenie",`<div class="drows">${row("projectId")}${row("eventId")}${row("category")}${row("contactId")}${row("grantId")}${gspRows(r)}${row("cofinGrantId")}${row("lineId")}</div>`);
}
/* rozdelenie príjmu na viac grantov (od 2.3.36): pri hlavnom grante je zvyšok, každý ďalší grant má svoju sumu */
let GSP_NEW="";   /* platba, pri ktorej je otvorený prázdny riadok na ďalší grant */
function gspRows(r){
  if(r.type!=="prijem"||!r.grantId)return"";const L=gSplit(r),add=GSP_NEW===r.id;
  const opts=cur=>{const own=relOpts({e:"grants",k:"grantId"},r),used=new Set(payGrants(r)),ok=g=>g.id===cur||!used.has(g.id),o=g=>`<option value="${esc(g.id)}"${g.id===cur?" selected":""}>${esc([ttl("grants",g),gHint(g)].filter(Boolean).join(" · "))}</option>`,ids=new Set(own.map(g=>g.id));
    const A=own.filter(ok),B=S.d.grants.filter(g=>(g.status!=="nepodporene"||g.id===cur)&&!ids.has(g.id)&&ok(g)).sort((a,b)=>ttl("grants",a).localeCompare(ttl("grants",b),"sk"));
    return A.map(o).join("")+(B.length?`<optgroup label="Ostatné granty">${B.map(o).join("")}</optgroup>`:"")+(cur&&!get("grants",cur)?`<option value="${esc(cur)}" selected>Neznámy grant</option>`:"");};
  const one=(s,i)=>`<label for="gsp-g${i}">Ďalší grant</label><div class="pv gsp"><select id="gsp-g${i}" data-gspg="${i}">${s?"":'<option value="">— vybrať grant</option>'}${opts(s?s.g:"")}</select><button type="button" class="tplus" data-gspx="${i}" title="Odobrať grant" aria-label="Odobrať grant">×</button></div>${s?`<span></span><label class="pv gsprest">z toho <input type="text" inputmode="decimal" autocomplete="off" data-gspa="${i}" value="${esc(moneyOut(s.a))}" placeholder="0,00 €" aria-label="Suma pre tento grant"></label>`:""}`;
  return(L.length?`<span></span><div class="pv gsprest${gRest(r)<0?" neg":""}">z toho ${eur(gRest(r))}</div>`:"")+L.map(one).join("")+(add?one(null,L.length):`<span></span><div class="pv"><button type="button" class="btn ghost sm" data-gspadd>+ Ďalší grant</button></div>`);
}
document.addEventListener("click",async ev=>{const t=ev.target.closest&&ev.target.closest("#drawer [data-gspadd],#drawer [data-gspx]");if(!t||!DW||DW.e!=="ledger")return;const r=get("ledger",DW.id);if(!r)return;
  if(t.dataset.gspx!=null){const L=gSplit(r),i=+t.dataset.gspx;GSP_NEW="";if(i<L.length)await upd("ledger",r.id,{grantSplit:L.filter((_,n)=>n!==i)});}
  else GSP_NEW=r.id;
  drawerRefresh(true);if(GSP_NEW){const s=document.querySelector(`#drawer [data-gspg="${gSplit(r).length}"]`);if(s)s.focus();}});
document.addEventListener("focusin",ev=>{const i=ev.target;if(!i.dataset||i.dataset.gspa==null||i.readOnly)return;const n=moneyIn(i.value);i.value=n==null||Number.isNaN(n)?"":String(n).replace(".",",");i.select();});
document.addEventListener("keydown",ev=>{const i=ev.target;if(i.dataset&&i.dataset.gspa!=null&&ev.key==="Enter")i.blur();});
document.addEventListener("focusout",ev=>{const i=ev.target;if(!i.dataset||i.dataset.gspa==null)return;const n=moneyIn(i.value);if(!Number.isNaN(n))i.value=moneyOut(n);});
/* zmena celej sumy platby: hneď prepíše „z toho …“ pri hlavnom grante */
document.addEventListener("change",ev=>{if(ev.target.id!=="f-amount"||!DW||DW.e!=="ledger")return;const r=get("ledger",DW.id),el=document.querySelector("#drawer .gsprest"),n=moneyIn(ev.target.value);if(!r||!el||Number.isNaN(n))return;
  const v=gRest({...r,amount:n});el.textContent="z toho "+eur(v);el.classList.toggle("neg",v<0);});
document.addEventListener("change",async ev=>{const t=ev.target;if(!t.dataset||(t.dataset.gspg==null&&t.dataset.gspa==null)||!DW||DW.e!=="ledger")return;const r=get("ledger",DW.id);if(!r)return;
  const L=gSplit(r).map(s=>({...s}));
  if(t.dataset.gspg!=null){const i=+t.dataset.gspg;if(!t.value)return;
    if(i<L.length)L[i].g=t.value;
    else{const g=get("grants",t.value),rest=Math.max(0,gRest(r));L.push({g:t.value,a:Math.min(rest,+(g&&g.approved)||0)});GSP_NEW="";}}   /* predvyplní sa schválená suma grantu */
  else{const i=+t.dataset.gspa,n=moneyIn(t.value);if(!L[i])return;const max=Math.round((gRest(r)+(+L[i].a||0))*100)/100;
    if(Number.isNaN(n)||n<0||(+n||0)>max+0.004){toast(n>max?`Na tento grant ostáva z platby najviac ${eur(Math.max(0,max))}.`:"Sumu napíšte ako číslo, napríklad 600.");t.value=moneyOut(L[i].a);return;}
    L[i].a=+n||0;}
  await upd("ledger",r.id,{grantSplit:L});drawerRefresh(true);});
/* platba – prehľad: len vyplnené údaje, ako karta kontaktu; úpravy cez ceruzku vpravo hore */
function ledgerView(r){
  const rn=(e,id)=>{const x=id&&get(e,id);return x?`<span class="rlink" data-open="${e}:${esc(id)}">${e==="contacts"?cIcon(x):""}${esc(ttl(e,x))}</span>`:"";};
  const card=(ico,t,L)=>{L=L.filter(x=>x[1]);return L.length?`<section class="dcard"><h3>${DI[ico]}${t}</h3><div class="props cprops lview" style="margin:0">${L.map(([l,v])=>`<label>${l}</label><div class="pv">${v}</div>`).join("")}</div></section>`:"";};
  return card("main","Údaje",[["Typ",`<span class="${r.type==="prijem"?"pos":"neg"}">${esc(optL("ltype",r.type||"vydavok"))}</span>`],
      ["Suma",r.amount!=null&&r.amount!==""?`<b class="${r.type==="prijem"?"pos":"neg"}">${r.type==="prijem"?"+":"−"}${eur(r.amount)}</b>`:""],["Pôvodný plán",r.planAmt&&!r._masked?eur(r.planAmt):""],
      ["Dátum",r.date?fdate(r.date):`<span class="meta">plánované</span>`],["Účet",esc(optL("acct",r.account||"banka"))],
      ["Stav",r.state?chip("lstate",r.state):""],["Doklad č.",esc(r.docNo||"")]])
    +card("tag","Priradenie",[["Projekt",rn("projects",r.projectId)],["Podujatie",rn("events",r.eventId)],["Kategória",esc(r.category||"")],["Komu / od koho",rn("contacts",r.contactId)],
      ["Grant",gSplit(r).length?payGrants(r).map(id=>`<div>${rn("grants",id)||"Neznámy grant"}${r._masked?"":` <span style="white-space:nowrap">${eur(gShare(r,id))}</span>`}</div>`).join(""):rn("grants",r.grantId)],["Spolufinancovanie",rn("grants",r.cofinGrantId)],["Rozpoč. položka",rn("lines",r.lineId)]]);}
/* riadky „od – do“ v paneli grantu (od 2.2.47, želanie majiteľa); v dátach sú to ďalej dve samostatné polia */
const RNG=[["callOpen","submitTo","Podanie žiadosti","date"],["callMin","callMax","Dotácia","money"],["realFrom","realTo","Realizácia","date"]];
const rngMoney=(od,x,y)=>{const o=moneyOut(od?x:y);return od&&moneyOut(y)?o.replace(/\s*€$/,""):o;};   /* „1 000 – 5 000 €“: jedno € na konci */
function rngRow(r,[a,b,l,t]){
  const one=(k,ph)=>{const v=r[k]==null?"":r[k],at=`id="f-${k}" data-f="${k}" data-rng="${ph}" value="${esc(v)}" placeholder="${ph}" aria-label="${l} ${ph}"`;
    if(t==="money")return`<input type="text" inputmode="decimal" autocomplete="off" data-num="1" data-money="2" ${at.replace(/ value="[^"]*"/,` value="${esc(rngMoney(k===a,r[a],r[b]))}"`)}>`;
    return DT_ON?`<input type="date" ${at}>`:`<span class="rgd"><span class="rgt" aria-hidden="true"></span><input type="date" ${at}></span>`;};
  return`<label class="rngl" for="f-${a}">${l}</label><div class="pv rng">${one(a,"od")}<span class="rgs" aria-hidden="true">–</span>${one(b,"do")}</div>`;}
function dProps(e,r){
  if(e==="ledger")return ledgerForm(r);
  const filled=f=>{const v=r[f.k];return!(v==null||v===""||(Array.isArray(v)&&!v.length));};
  const hideEmpty=e==="contacts"&&DW&&!DW.edit;
  const lab=f=>e==="contacts"&&f.k==="address"?((r.ctype||"osoba")==="osoba"?"Bydlisko":"Sídlo"):f.l;
  /* od 2.2.15 (želanie majiteľa) podujatie a grant nemajú prázdne pole Poznámka; kde už text je, pole ostáva – až do zavretia panela, aj keď sa text medzitým vymaže */
  const noNote=DW_COV(e)&&!(DW&&(DW.note=DW.note||!!String(r.note||"").trim()));
  const evt=e==="events"?evTimes(r):null;   /* čas začiatku a konca je v riadku s dátumom; riadok Čas len so starým textom, ktorý sa nedá rozdeliť */
  const rngEnd=e==="grants"?RNG.map(x=>x[1]):[];   /* koniec rozsahu je v riadku so začiatkom */
  const fl=ENT[e].fields.filter(f=>!rngEnd.includes(f.k)&&!(f.k==="formUrl"&&!grantOldUrl(r))&&f.t!=="mrel"&&f.t!=="image"&&!(noNote&&f.k==="note")&&!(e==="events"&&(f.k==="timeTo"||(f.k==="time"&&!evt.raw)))&&(!f.only||e!=="contacts"||(f.only==="!osoba"?(r.ctype||"osoba")!=="osoba":(r.ctype||"osoba")===f.only))&&(!hideEmpty||filled(f))&&!(e==="contacts"&&(f.k==="email"||f.k==="phone"||f.k==="note"||f.k==="position"||f.k==="source"||(["ico","dic","icdph"].includes(f.k)&&(r.ctype||"osoba")==="osoba")||(hideEmpty&&(f.k==="orgIds"||f.k==="position")))));
  let ct="";
  const TAGK=["tags","orgIds"];
  const mk=f=>{
    const full=f.t==="long";
    if(e==="contacts"&&f.k==="ctype"){ct=`<div class="pv full ctt">${fInput(e,r,f)}</div>`;return"";}
    if(e==="contacts"&&(f.k==="tags"||f.k==="orgIds")&&!(DW&&DW.edit))return`<div class="pv full">${fInput(e,r,f)}</div>`;
    if(evt&&(f.k==="date"||f.k==="dateTo")){const k=f.k==="date"?"time":"timeTo",v=k==="time"?evt.a:evt.b;
      return`<label for="f-${f.k}">${esc(f.l)}</label><div class="pv dtt">${fInput(e,r,f)}${evt.raw&&!v?"":`<span class="dto" aria-hidden="true">o</span><input type="text" inputmode="decimal" class="tmi" id="f-ev-${k}" data-evt="${k}" value="${esc(v)}" placeholder="00:00" autocomplete="off" aria-label="${k==="time"?"Čas začiatku":"Čas konca"}">`}</div>`;}
    if(e==="grants"){const R=RNG.find(x=>x[0]===f.k);if(R)return rngRow(r,R);}
    return full?`<label class="full" for="f-${f.k}">${esc(lab(f))}</label><div class="pv full">${fInput(e,r,f)}</div>`
      :`<label for="f-${f.k}"${f.k==="iban"?' class="lbiban"':""}>${esc(lab(f))}</label><div class="pv${f.k==="iban"?" pviban":""}">${fInput(e,r,f)}</div>`;};   /* IBAN má na mobile celý riadok (lbiban, pviban) */
  /* oddeľovače v paneli podujatia, grantu a projektu (od 2.2.26, želanie majiteľa): pod Stavom (od 2.2.33), pod Miestom podujatia a nad odkazmi. V grante (od 2.2.52) je hore Stav a Projekt, potom Poskytovateľ až Číslo zmluvy, potom termíny a (od 2.2.55) zvlášť sumy od Dotácie. Čiara je len medzi dvomi zobrazenými skupinami, preto nikdy nie je na kraji ani dvakrát */
  const grp=f=>f.k==="status"||(e==="grants"&&f.k==="projectId")?0:f.t==="url"?3:e==="grants"?(["providerId","program","callNo","contractNo"].includes(f.k)?1:f.k==="note"?null:f.t==="money"||f.k==="shiftPct"?4:2):e==="events"&&["projectId","visitors"].includes(f.k)?2:null;let g0=0;
  const rows=fl.map((f,i)=>{const g=DW_COV(e)?grp(f)??(g0||1):g0,s=i&&g!==g0?'<div class="psep" aria-hidden="true"></div>':"";g0=g;return s+mk(f);}).join("");
  if(e==="tasks"){  /* úloha v podobe kontaktu: karty s ikonou; prázdne doplnkové polia sa ukážu až po kliknutí na ceruzku */
    const ed=DW&&DW.edit,F=k=>ENT.tasks.fields.find(f=>f.k===k);
    const rw=(keys,always)=>keys.map(F).filter(f=>f&&(always||ed||filled(f))).map(mk).join("");
    const card=(ico,t,h)=>`<section class="dcard"><h3>${DI[ico]}${t}</h3><div class="props cprops" style="margin:0">${h}</div></section>`;
    const pat=rw(["projectId","grantId","eventId","types","org","from"],false);
    return card("cal","Termín a zodpovedný",rw(["status","assignee","due","priority"],true))
      +(pat?card("tag","Patrí k",pat):`<section class="dcard"><h3>${DI.tag}Patrí k</h3><p class="meta" style="margin:0;white-space:normal">Úloha zatiaľ nepatrí k projektu, grantu ani podujatiu. Doplníte cez ceruzku vpravo hore.</p></section>`)
      +pkTaskCard(r)
      +`<section class="dcard note"><textarea aria-label="Poznámka" id="f-note" data-f="note" placeholder="Napíšte poznámku…">${esc(r.note||"")}</textarea></section>`;
  }
  if(e==="contacts"){
    const tg=fl.filter(f=>TAGK.includes(f.k)).map(mk).join(""),dt=fl.filter(f=>!TAGK.includes(f.k)).map(mk).join("");
    const card=(ico,t,h,cls)=>h?`<section class="dcard${cls?" "+cls:""}"><h3>${DI[ico]}${t}</h3><div class="props cprops" style="margin:0">${h}</div></section>`:"";
    return`${DW&&DW.edit?`<div class="props" style="margin-bottom:12px">${ct}</div>`:""}${card("tag","Štítky",DW&&DW.edit?tg:"","tagcard")}${card("main","Údaje",dt)}`;
  }
  return `<div class="props">${rows}</div>`;
}
function optsOf(f,r){return f.o?OPT[f.o].map(x=>[x[0],x[1]]):(f.src==="cats"?cats():ttypes()).map(x=>[x,x]);}
/* podľa čoho sa rozoznajú granty s rovnakým názvom: poskytovateľ, rok realizácie a stav (schválený sa nepíše) */
const gYear=g=>String(g.realFrom||g.realTo||g.submitTo||"").slice(0,4);
const GOUT=g=>g.status==="vyuctovane"||g.status==="nepodporene";
const gHint=g=>[provName(g),gYear(g),g.status==="schvalene"?"":(OPT.gstat.find(x=>x[0]===(g.status||"napad"))||[])[1]].filter(Boolean).join(" · ");
function relOpts(f,r){
  let list=S.d[f.e];
  if(f.e==="lines"&&r.grantId)list=list.filter(l=>l.grantId===r.grantId);
  if(f.e==="grants"){   /* od 2.3.72 (želanie majiteľa): všetky granty okrem vyúčtovaných a nepodporených (GOUT), tie sa nájdu písaním; hore granty podujatia a projektu záznamu, potom schválené */
    const own=new Set();[["events",r.eventId],["projects",r.projectId]].forEach(([e,id])=>{const x=id&&get(e,id);if(x)related(e,x,"grants").forEach(g=>own.add(g.id));});
    const cur=f.k==="cofinGrantId"?cofinG(r):r[f.k],rk=g=>own.has(g.id)?0:g.status==="schvalene"?1:2;
    return list.filter(g=>!GOUT(g)||g.id===cur).sort((a,b)=>rk(a)-rk(b)||ttl(f.e,a).localeCompare(ttl(f.e,b),"sk")||gYear(b).localeCompare(gYear(a)));}
  if(f.e==="ledger")return list.filter(x=>x.type==="prijem"||x.id===r[f.k]).sort((a,b)=>(b.date||"").localeCompare(a.date||""));   /* platba k predaju z inventára: príjmy, najnovšie hore */
  return [...list].sort((a,b)=>ttl(f.e,a).localeCompare(ttl(f.e,b),"sk"));
}
/* kopírovanie čísla účtu ikonou – bez medzier (ako pri kopírovaní označeného textu nižšie), aby sa dalo vložiť do bankovej aplikácie */
document.addEventListener("click",async e=>{const b=e.target.closest&&e.target.closest("[data-copyiban]");if(!b)return;const i=document.getElementById(b.dataset.copyiban),t=String(i?i.value:"").replace(/\s+/g,"");if(!t)return;
  try{await navigator.clipboard.writeText(t);toast("Číslo účtu skopírované.");}catch(_){toast("Kopírovanie sa nepodarilo.");}});
document.addEventListener("copy",e=>{const t=e.target;if(t&&t.dataset&&t.dataset.iban){const sel=String(t.value).substring(t.selectionStart,t.selectionEnd);if(sel){e.clipboardData.setData("text/plain",sel.replace(/\s+/g,""));e.preventDefault();}}});
function fmtIban(v){return String(v||"").replace(/\s+/g,"").toUpperCase().replace(/(.{4})(?=.)/g,"$1 ");}
/* číselné pole v paneli (od 2.2.20 bez šípok): koliesko myši nad ním posúva panel, hodnotu nemení */
document.addEventListener("wheel",ev=>{const t=ev.target;if(t&&t.type==="number"&&t===document.activeElement&&t.closest("#drawer"))t.blur();},{passive:true});
function fInput(e,r,f){
  const v=f.k==="cofinGrantId"?cofinG(r):r[f.k],id=`f-${f.k}`;
  switch(f.t){
    case"text":{const inp=`<input type="text" id="${id}" data-f="${f.k}" ${f.k==="iban"?'data-iban="1" ':""}value="${esc(f.k==="iban"?fmtIban(v):v)}" placeholder="${esc(f.ph||"—")}">`;
      if(f.k==="iban"&&v)return`<div class="urlrow">${inp}<button type="button" class="tplus" data-copyiban="${id}" title="Kopírovať číslo účtu" aria-label="Kopírovať číslo účtu">${TXI.copy}</button></div>`;   /* od 2.1.3: ikona kopírovať pri čísle účtu */
      return inp;}
    case"email":case"tel":case"url":{
      const href=v?(f.t==="email"?"mailto:"+v:f.t==="tel"?"tel:"+String(v).replace(/\s/g,""):(/^https?:\/\//.test(v)?v:"https://"+v)):"";
      if(f.t==="url"&&DW_COV(e)){const l="Kopírovať odkaz"+({driveFolder:" na Google Disk",url:" na FB event",formUrl:" na starý E-grant",egrantUrl:" na E-grant"}[f.k]||"");return`<div class="urlrow"><input type="url" id="${id}" data-f="${f.k}" value="${esc(v)}" placeholder="—"><button type="button" class="tplus" data-copyurl title="${l}" aria-label="${l}">${DV_I(LINK_P)}</button></div>`;}   /* od 2.2.13, FB event od 2.2.35 a odkazy grantu od 2.2.36 (želanie majiteľa) namiesto Otvoriť; otvárajú sa ikonkami na stránke záznamu */
      return`<div class="urlrow"><input type="${f.t}" id="${id}" data-f="${f.k}" value="${esc(v)}" placeholder="—">${v?`<a class="btn ghost sm" href="${esc(href)}" target="_blank" rel="noopener">Otvoriť</a>`:""}</div>`;}
    case"long":return`<textarea id="${id}" data-f="${f.k}" placeholder="Napíšte…" style="border-color:var(--line)">${esc(v)}</textarea>`;
    case"money":return`<input type="text" inputmode="decimal" autocomplete="off" id="${id}" data-f="${f.k}" data-num="1" data-money="2" value="${esc(moneyOut(v))}" placeholder="—">`;
    case"pct":return`<input type="text" inputmode="decimal" autocomplete="off" id="${id}" data-f="${f.k}" data-num="1" data-money="2" data-pct="1" value="${esc(pctOut(v))}" placeholder="—">`;
    case"num":return`<input type="number" inputmode="numeric" step="1" id="${id}" data-f="${f.k}" data-num="1" value="${v==null||v===""?"":esc(v)}" placeholder="—">`;
    case"date":return`<input type="date" id="${id}" data-f="${f.k}" value="${esc(v)}">`;
    case"check":return`<label class="row" style="padding:5px 10px;gap:8px;cursor:pointer"><input type="checkbox" id="${id}" data-f="${f.k}" data-bool="1" ${v===true||(v==null&&f.k==="paid"&&e==="ledger")?"checked":""}><span class="small muted"></span></label>`;
    case"sel":if(e==="contacts"&&f.k==="ctype")return`<div class="tabs seg segi" role="group" aria-label="Typ">${OPT.ctype.map(([k,l])=>`<button type="button" data-seg="ctype|${k}" aria-pressed="${(v||"osoba")===k}">${CSVG[k]||""}${esc(l)}</button>`).join("")}</div>`;
      if(f.k==="status"&&DW_COV(e))return`<div class="hacts">${stChip(f.o,e,r)||'<span class="meta">—</span>'}</div>`;   /* od 2.2.17 (želanie majiteľa): ten istý štítok s ponukou ako v hlavičke podujatia a grantu */
      return`<select id="${id}" data-f="${f.k}">${f.req?"":`<option value="">—</option>`}${optsOf(f,r).map(([k,l])=>`<option value="${esc(k)}" ${v===k?"selected":""}>${esc(l)}</option>`).join("")}${v&&!optsOf(f,r).some(o=>o[0]===v)?`<option selected>${esc(v)}</option>`:""}</select>`;
    case"rel":{const cur=v?get(f.e,v):null;return`<div class="combo"><input type="hidden" id="${id}" data-f="${f.k}" value="${esc(v||"")}"><input type="text" class="combo-in" data-combo="${f.k}" value="${esc(cur?ttl(f.e,cur):"")}" placeholder="— hľadať…" autocomplete="off" spellcheck="false"><div class="combo-list" hidden></div></div>`;}
    case"multi":{const a=Array.isArray(v)?v:[];return`<div class="mchips" id="${id}">${optsOf(f).map(([k,l])=>`<button type="button" data-multi="${f.k}" data-v="${esc(k)}" aria-pressed="${a.includes(k)}">${esc(l)}</button>`).join("")}</div>`;}
    case"tags":{const a=tagList(r),ed=DW&&DW.edit,v=tagVocab(r.ctype),all=ed?[...v,...a.filter(k=>!v.some(x=>x[0]===k)).map(tagInfo)]:a.map(tagInfo);return`<div class="tagrow">${all.map(([k,l,c])=>`<button type="button" class="tg" style="--tc:${c}${ed?"":";pointer-events:none"}" data-tagtoggle="${k}" aria-pressed="${a.includes(k)}"${ed?"":' tabindex="-1"'}>${esc(l)}</button>`).join("")}${ed?`<input type="text" class="tg add tgnew" data-tagnew="1" placeholder="+ pridať" aria-label="Pridať novú rolu" maxlength="30">`:""}</div>`;}
    case"orgs":{const a=orgList(r),opts=S.d.contacts.filter(c=>c.ctype&&c.ctype!=="osoba"&&c.id!==r.id&&!a.includes(c.id)).sort((x,y)=>(x.name||"").localeCompare(y.name||"","sk"));
      return`<div class="orgrows">${r.org&&!a.length?`<div class="orgrow"><span class="oc" style="--tc:#8F8881" title="Starší textový údaj, nie je prepojený s kontaktom. Vyberte organizáciu nižšie alebo odstráňte.">${esc(r.org)}<button type="button" data-orglegacy="1" aria-label="Odstrániť" title="Odstrániť">×</button></span></div>`:""}${a.map(i=>{const o=get("contacts",i);return o?`<div class="orgrow"><span class="oc" style="--tc:${ctypeCol(o.ctype)}">${esc(o.name||"Bez mena")}${DW&&DW.edit?`<button type="button" data-orgdel="${esc(i)}" aria-label="Odobrať" title="Odobrať">×</button>`:""}</span>${DW&&DW.edit||orgFn(r,i)?`<input type="text" class="orgfn" list="fn-dl" data-orgfn="${esc(i)}" value="${esc(orgFn(r,i))}" placeholder="Funkcia" aria-label="Funkcia v ${esc(o.name||"organizácii")}"${DW&&DW.edit?"":" readonly tabindex=\"-1\""}>`:""}</div>`:"";}).join("")}${opts.length&&DW&&DW.edit?`<label class="oc add">${a.length?"+ pridať ďalšiu":"+ pridať"}<select data-orgadd="1" aria-label="Pridať organizáciu alebo firmu"><option value="">—</option>${opts.map(c=>`<option value="${esc(c.id)}">${esc(c.name||"Bez mena")} · ${esc(optL("ctype",c.ctype))}</option>`).join("")}</select></label>`:""}${fnDl()}</div>`;}
    case"mrel":{const a=Array.isArray(v)?v:[];return`<div class="mchips" id="${id}">${S.d[f.e].filter(x=>f.e!=="grants"||x.status==="schvalene"||a.includes(x.id)).map(x=>`<button type="button" data-multi="${f.k}" data-v="${esc(x.id)}" aria-pressed="${a.includes(x.id)}">${esc(ttl(f.e,x))}${f.e==="grants"&&provName(x)?`<small class="cprov">${esc(provName(x))}</small>`:""}</button>`).join("")||`<span class="meta">Zatiaľ žiadne ${f.e==="grants"?"schválené granty":esc(ENT[f.e].many.toLowerCase())}</span>`}</div>`;}
    case"color":return`<div class="row" style="padding:4px 6px">${COLORS.map(c=>`<button type="button" data-color="${c}" aria-label="Farba" style="all:unset;cursor:pointer;width:20px;height:20px;border-radius:5px;background:${c};outline:${v===c?"2px solid var(--ink)":"none"};outline-offset:2px"></button>`).join("")}</div>`;
    case"image":{const u=coverUrl(r);return`<div style="padding:4px 0">${u?`<img src="${esc(u)}" alt="" style="width:100%;max-height:190px;object-fit:cover;border-radius:var(--rad);display:block;margin-bottom:6px">`:""}<div class="row">${assets||!S.live?`<label class="btn sm" style="cursor:pointer">${u?"Zmeniť obrázok":"Nahrať obrázok"}<input type="file" accept="image/*" data-img="${f.k}" hidden></label>`:'<span class="meta">Obrázky môžu nahrávať len upravovatelia.</span>'}${u?`<button type="button" class="btn ghost sm" data-imgdel="${f.k}">Odstrániť</button>`:""}</div></div>`;}
    case"person":return`<div data-person="${f.k}"></div>`;
  }
  return"";
}
/* rodné číslo (RRMMDD/XXXX) → dátum narodenia RRRR-MM-DD; ženy majú mesiac +50 (od 2004 aj +20/+70); neplatné → "" */
function rcDate(rc){const m=String(rc||"").replace(/[\s\/]/g,"").match(/^(\d{2})(\d{2})(\d{2})(\d{3,4})$/);if(!m)return"";
  let y=+m[1],mo=+m[2];const d=+m[3];if(mo>70)mo-=70;else if(mo>50)mo-=50;else if(mo>20)mo-=20;
  y+=m[4].length===3?1900:(y<54?2000:1900);
  const dt=new Date(Date.UTC(y,mo-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d||dt>new Date())return"";
  return`${y}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`;}
function bindPart(root,e,r){
  root.querySelectorAll(".rng").forEach(rngSync);
  root.querySelectorAll("[data-f]").forEach(inp=>{
    const k=inp.dataset.f;
    if(inp.type==="date")inp.addEventListener("input",()=>inp.setAttribute("value",inp.value));   /* prázdny dátum je bledší (CSS [value=""]) */
    const ev=inp.tagName==="SELECT"||inp.type==="checkbox"||inp.type==="date"?"change":"change";
    inp.addEventListener(ev,()=>{
      let v=inp.type==="checkbox"?inp.checked:inp.value;
      if(inp.dataset.num){if(inp.dataset.money){const P=inp.dataset.pct,out=P?pctOut:moneyOut;v=moneyIn(v);if(Number.isNaN(v)||(P&&(v<0||v>100))){const c=get(e,r.id);inp.value=out(c&&c[k]);toast(P?"Percentá napíšte ako číslo od 0 do 100.":"Sumu napíšte ako číslo, napríklad 258,62.");return;}if(!inp.dataset.rng)inp.value=out(v);}else v=v===""?null:Math.round(parseFloat(v)*100)/100;}
      if(inp.id==="dw-title")v=v.replace(/\s*\n\s*/g," ");   /* názov je jeden riadok, aj keď sa dlhý zalomí */
      if(typeof v==="string"&&(inp.tagName!=="TEXTAREA"||inp.id==="dw-title"))v=v.trim();
      if(inp.dataset.iban){v=fmtIban(v);inp.value=v;}
      const cur=get(e,r.id);if(!cur||cur[k]===v)return;
      const patch={[k]:v};
      if(e==="events"&&(k==="date"||k==="dateTo")){const t=evTimes(cur);if(!t.raw&&t.b&&!cur.timeTo)Object.assign(patch,{time:t.a,timeTo:t.b});}   /* starý rozsah v jednom texte sa pri zmene termínu rozdelí */
      if(k==="grantId"&&v&&!cur.projectId){const g=get("grants",v);if(g&&g.projectId)patch.projectId=g.projectId;}
      if(k==="lineId"&&v){const l=get("lines",v);if(l&&l.grantId&&!cur.grantId){patch.grantId=l.grantId;const g=get("grants",l.grantId);if(g&&g.projectId&&!cur.projectId)patch.projectId=g.projectId;}}
      if(k==="cofinGrantId")patch.cofin=false;
      if(k==="grantId"&&cur.lineId){const l=get("lines",cur.lineId);if(l&&l.grantId!==v&&l.grantId!==cofinG(cur))patch.lineId="";}   /* od 2.1.20: pri presune do iného grantu sa zruší položka starého grantu */
      if(k==="grantId"&&e==="ledger"&&gSplit(cur).length){const L=gSplit(cur);if(v)patch.grantSplit=L.filter(s=>s.g!==v);else{patch.grantId=L[0].g;patch.grantSplit=L.slice(1);}}   /* zrušený hlavný grant nahradí prvý z ďalších */
      if(k==="date"&&e==="ledger")patch.paid=!!v;
      if(k==="status"&&e==="tasks")patch.doneAt=v==="hotove"?Date.now():null;
      if(k==="birthNo"&&e==="contacts"){const d=rcDate(v);if(d&&(!cur.birthDate||cur.birthDate===rcDate(cur.birthNo))){patch.birthDate=d;const bi=root.querySelector('[data-f="birthDate"]');if(bi)bi.value=d;}}
      const pr=upd(e,r.id,patch);if((k==="ctype"&&e==="contacts")||(k==="time"&&e==="events"))Promise.resolve(pr).then(()=>drawerRefresh(true));
    });
    if(inp.id==="dw-title")inp.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();inp.blur();}});
  });
  renderPdfThumbs(root);
  {const ta=root.querySelector("textarea#dw-title");if(ta){const fit=()=>{ta.style.height="auto";ta.style.height=ta.scrollHeight+"px";};fit();ta.addEventListener("input",fit);}}
  {const np=[...root.querySelectorAll("[data-np]")];if(np.length===2){const go=()=>{const nv=np.map(x=>x.value.trim()).filter(Boolean).join(" "),cur=get(e,r.id);if(!cur||(cur.name||"")===nv)return;upd(e,r.id,{name:nv});};np.forEach(x=>{x.addEventListener("change",go);x.addEventListener("keydown",ev=>{if(ev.key==="Enter")x.blur();});});}}
  root.querySelectorAll("[data-money]").forEach(inp=>{   /* pri písaní len číslo; zamknuté a skryté sumy sa nemenia */
    const R=()=>{const x=inp.closest(".rng"),L=x?[...x.querySelectorAll("[data-money]")]:[];if(L.length!==2){const n=moneyIn(inp.value);if(!Number.isNaN(n))inp.value=(inp.dataset.pct?pctOut:moneyOut)(n);return;}
      const N=L.map(i=>moneyIn(i.value));L.forEach((i,n)=>{if(!Number.isNaN(N[n])&&i!==document.activeElement)i.value=rngMoney(!n,N[0],N[1]);});rngSync(x);};
    inp.addEventListener("focus",()=>{if(inp.readOnly)return;const n=moneyIn(inp.value);if(Number.isNaN(n))return;inp.value=n==null?"":String(n).replace(".",",");if(inp.dataset.rng)rngW(inp);else if(inp.dataset.money==="1")inp.select();});
    inp.addEventListener("blur",()=>{if(!inp.readOnly&&(!HIDE_AMT||inp.dataset.pct))setTimeout(R,0);});});
  root.querySelectorAll("[data-seg]").forEach(b=>b.onclick=()=>{const[k,v]=b.dataset.seg.split("|"),cur=get(e,r.id);if(!cur||cur[k]===v)return;upd(e,r.id,{[k]:v});});
  root.querySelectorAll("[data-multi]").forEach(b=>b.onclick=()=>{
    const k=b.dataset.multi,cur=get(e,r.id);const a=Array.isArray(cur[k])?[...cur[k]]:[];const v=b.dataset.v;
    const i=a.indexOf(v);if(i>=0)a.splice(i,1);else a.push(v);upd(e,r.id,{[k]:a});
  });
  root.querySelectorAll("[data-color]").forEach(b=>b.onclick=()=>upd(e,r.id,{color:b.dataset.color}));
  root.querySelectorAll("[data-invg]").forEach(b=>b.onclick=ev=>{ev.stopPropagation();invGroupOpen(decodeURIComponent(b.dataset.invg));});   /* kus → karta veci */
  root.querySelectorAll("[data-invtx]").forEach(sel=>sel.onchange=async()=>{if(!sel.value)return;await upd("invMoves",sel.value,{txId:r.id});drawerRefresh(true);});   /* platba: priradiť predaj z inventára */
  root.querySelectorAll("[data-invuntx]").forEach(b=>b.onclick=async ev=>{ev.stopPropagation();await upd("invMoves",b.dataset.invuntx,{txId:""});drawerRefresh(true);});
  root.querySelectorAll("[data-person]").forEach(box=>picker(box,get(e,r.id)[box.dataset.person],v=>upd(e,r.id,{[box.dataset.person]:v}),S.readOnly||!accEditRec(e,r)));
  /* čas podujatia: 17, 17.30, 17:30 aj 1730; prázdne = bez času */
  root.querySelectorAll("[data-evt]").forEach(inp=>inp.addEventListener("change",()=>{
    const cur=get(e,r.id);if(!cur)return;const k=inp.dataset.evt,t=evTimes(cur),was=k==="time"?t.a:t.b,s=inp.value.trim(),v=evClock(s);
    if(s&&!v){toast("Čas napíšte napríklad ako 17:00.");inp.value=was;return;}
    inp.value=v;if(v===was)return;
    upd(e,r.id,k==="time"?{time:v,timeTo:t.b}:{time:t.raw||t.a,timeTo:v});}));
  // checklist add
  root.querySelectorAll("[data-ck-add]").forEach(inp=>inp.addEventListener("keydown",ev=>{
    if(ev.key!=="Enter"||!inp.value.trim())return;const cur=get(e,r.id);const a=Array.isArray(cur.checklist)?cur.checklist.map(x=>({...x})):[];
    a.push({t:inp.value.trim(),d:false});inp.value="";upd(e,r.id,{checklist:a});}));
  root.querySelectorAll("[data-ck-del]").forEach(b=>b.onclick=()=>{const cur=get(e,r.id);const a=(cur.checklist||[]).map(x=>({...x}));a.splice(+b.dataset.i,1);upd(e,r.id,{checklist:a});});
  // comments
  const cb=root.querySelector("[data-cmt-send]");
  if(cb)cb.onclick=async()=>{const ta=root.querySelector("#cmt-text");const t=ta.value.trim();if(!t)return;
    const ok=await add("comments",{parent:e+":"+r.id,text:t,by:meId()||"",at:Date.now()});if(ok){ta.value="";ta.style.height="";ta.blur();drawerRefresh(true);}};
  root.querySelectorAll("[data-cmt-del]").forEach(b=>b.onclick=async()=>{if(await ask("Zmazať komentár?","Zmazať"))del("comments",b.dataset.cmtDel);});
  {const b=root.querySelector("[data-icodel]");if(b)b.onclick=async()=>{await upd(e,r.id,{icon:null});drawerRefresh(true);};}
  root.querySelectorAll("[data-img]").forEach(inp=>inp.onchange=async()=>{const file=inp.files&&inp.files[0];if(!file)return;toast("Nahrávam obrázok…");const v=await uploadImage(file,inp.dataset.img==="icon"?320:0);if(v){await upd(e,r.id,{[inp.dataset.img]:v});drawerRefresh(true);}});
  root.querySelectorAll("[data-imgdel]").forEach(b=>b.onclick=async()=>{await upd(e,r.id,{[b.dataset.imgdel]:""});drawerRefresh(true);});
  bindDnD(root);
}
/* široký obrázok: najprv sa ukáže malý náhľad z galérie (už načítaný), väčší sa dotiahne a vymení, keď je hotový */
window.arspHi=im=>{const s=im.dataset.hi;if(!s)return;im.removeAttribute("data-hi");const x=new Image();x.onload=()=>{im.src=s;};x.src=s;};
function coverUrl(p,w){const c=p&&p.cover;if(!c)return"";return c.startsWith("data:")?c:ARSP_BLOB+c+(w?"&w="+w:"");}   /* w = zmenšený náhľad zo servera (karty v galérii) */
async function shrink(file,max){
  const url=URL.createObjectURL(file);
  try{const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url;});
    const sc=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement("canvas");c.width=Math.round(img.naturalWidth*sc);c.height=Math.round(img.naturalHeight*sc);
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);return await new Promise(res=>c.toBlob(b=>res(b),"image/jpeg",0.85));}
  finally{URL.revokeObjectURL(url);}
}
async function uploadImage(file,max){
  if(!/^image\//.test(file.type)){toast("Vyberte obrázok (JPG, PNG alebo WebP).");return null;}
  let blob=file;try{const b=await shrink(file,max||1800);if(b)blob=b;}catch(_){}
  if(!assets){if(S.live){toast("Nahrávanie obrázkov tu nie je dostupné.");return null;}return await new Promise(res=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.readAsDataURL(blob);});}
  try{const res=await assets.upload(blob);toast("Obrázok nahraný.");return res.id;}
  catch(e){toast(e&&e.code==="too_large"?"Obrázok je príliš veľký.":"Obrázok sa nepodarilo nahrať. Skúste iný súbor.");return null;}
}
function projGallery(list){
  return`<div class="gal">${list.map(p=>{const u=coverUrl(p,640);return`<div class="gcard" data-open="projects:${esc(p.id)}" tabindex="0" role="link"><div class="gimg" style="background:${esc(p.color||GRAY)}">${u?`<img src="${esc(u)}" alt="" loading="lazy" style="object-position:${esc(posOf(p))}">`:""}</div><div class="gbody"><b>${esc(p.name||"Bez názvu")}</b></div></div>`;}).join("")}</div>`;
}
function toggleCheck(key,i){
  const[e,id]=key.split(":");const cur=get(e,id);if(!cur)return;
  const a=(cur.checklist||[]).map(x=>({...x}));if(!a[i])return;a[i].d=!a[i].d;upd(e,id,{checklist:a});
}
function checklistHtml(e,r,title,asCard){
  const a=Array.isArray(r.checklist)?r.checklist:[];const n=a.filter(x=>x.d).length;
  return`${asCard?`<section class="dcard"><h3>${DI.list}${esc(title||"Kontrolný zoznam")}<span class="meta" style="margin-left:auto;font-weight:400">${a.length?`${n} / ${a.length}`:""}</span></h3>`:`<div class="sec"><h3>${esc(title||"Kontrolný zoznam")}<span class="meta">${a.length?`${n} / ${a.length}`:""}</span></h3>`}
  <ul class="cl">${a.map((x,i)=>`<li class="${x.d?"on":""}"><button class="check ${x.d?"on":""}" data-ck-toggle="${e}:${esc(r.id)}" data-i="${i}" aria-label="Splnené"></button><span>${esc(x.t)}</span><button class="x" data-ck-del data-i="${i}" aria-label="Odstrániť">×</button></li>`).join("")}</ul>
  <input type="text" id="ck-add" data-ck-add placeholder="+ Pridať bod a stlačiť Enter" style="width:100%;margin-top:6px">${asCard?"</section>":"</div>"}`;
}
/* písanie komentára: text priamo na karte a vpravo v tom istom riadku ikona odoslania; pole rastie s textom (trieda gafit; aj záložka Žiadosť) */
const cmtBox=(id,ph,attr)=>`<div class="cmtbox"><textarea class="gafit" id="${id}" rows="1" placeholder="${ph}" aria-label="Komentár"></textarea><button type="button" class="tplus" ${attr} title="Odoslať komentár" aria-label="Odoslať komentár"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"/></svg></button></div>`;
function commentsHtml(e,r,asCard){
  const list=S.d.comments.filter(c=>c.parent===e+":"+r.id).sort((a,b)=>(a.at||0)-(b.at||0));
  return`${asCard?`<section class="dcard"><h3>${DI.note}Komentáre<span class="meta" style="margin-left:auto;font-weight:400">${list.length||""}</span></h3>`:`<div class="sec"><h3>Komentáre<span class="meta">${list.length||""}</span></h3>`}
  ${list.map(c=>`<div class="cmt"><div class="h">${avatar(c.by)}<b>${esc(personName(c.by)||"Niekto")}</b><span>${rel(c.at)}</span>${c.by&&c.by===meId()&&(!asCard||e!=="ledger"||(DW&&DW.edit))?(asCard?`<button type="button" class="tplus tdel" style="margin-left:auto" data-cmt-del="${esc(c.id)}" title="Zmazať komentár" aria-label="Zmazať komentár"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg></button>`:`<button class="btn ghost sm" style="margin-left:auto" data-cmt-del="${esc(c.id)}">Zmazať</button>`):""}</div><p>${esc(c.text)}</p></div>`).join("")}
  ${cmtBox("cmt-text","Napíšte komentár pre tím…","data-cmt-send")}${asCard?"</section>":"</div>"}`;
}
function miniList(title,e,rows,fn,addDefs){
  return`<div class="sec"><h3>${esc(title)}<span class="row" style="gap:6px"><span class="meta">${rows.length||""}</span>${addDefs?`<button class="btn ghost sm" data-create="${e}" data-defs='${esc(JSON.stringify(addDefs))}'>+ Pridať</button>`:""}</span></h3>
  ${rows.length?`<ul class="items">${rows.map(fn).join("")}</ul>`:`<div class="empty">Zatiaľ nič.</div>`}</div>`;
}

/* ===== searchable relation picker ===== */
const cnorm=t=>String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
function comboCtx(inp){const h=inp.closest("[data-cmb]"),ce=h?h.dataset.cmb.split(":")[0]:DW&&DW.e,ci=h?h.dataset.cmb.split(":")[1]:DW&&DW.id;if(!ce||!ENT[ce])return null;   /* záznam z bočného panela alebo zo stránky (data-cmb="druh:id") */
  const r=get(ce,ci);const f=r&&ENT[ce].fields.find(x=>x.k===inp.dataset.combo);return f?{r,f,box:inp.closest(".combo"),hid:inp.closest(".combo").querySelector("input[type=hidden]")}:null;}
function comboItems(c,q){
  const nq=cnorm(q.trim());let L=nq&&c.f.e==="grants"?[...S.d.grants]:relOpts(c.f,c.r);   /* písaním sa nájdu aj vyúčtované a nepodporené granty */
  if(c.f.k==="providerId"&&!nq){const used=new Set(S.d.grants.map(g=>g.providerId).filter(Boolean));L=[...L.filter(x=>used.has(x.id)),...L.filter(x=>!used.has(x.id))];}
  if(nq)L=L.filter(x=>cnorm(ttl(c.f.e,x)+(c.f.e==="grants"?" "+gHint(x):"")).includes(nq)).sort((a,b)=>(c.f.e==="grants"?GOUT(a)-GOUT(b):0)||cnorm(ttl(c.f.e,a)).indexOf(nq)-cnorm(ttl(c.f.e,b)).indexOf(nq));
  return c.f.e==="grants"?L:L.slice(0,60);
}
function comboOpen(inp,all){const c=comboCtx(inp);if(!c)return;const q=all?"":inp.value;const L=comboItems(c,q);const list=c.box.querySelector(".combo-list");
  const exact=L.some(x=>cnorm(ttl(c.f.e,x))===cnorm(q.trim()));
  let h=(c.hid.value?`<button type="button" data-cv="">— zrušiť výber</button>`:"")+L.map(x=>`<button type="button" data-cv="${esc(x.id)}" class="${x.id===c.hid.value?"sel":""}">${c.f.e==="contacts"?cIcon(x):c.f.e==="grants"?provIcon(x):""}<span>${esc(ttl(c.f.e,x))}${c.f.e==="grants"&&gHint(x)?`<small class="cprov">${esc(gHint(x))}</small>`:""}${c.f.e==="ledger"?`<small class="cprov">${esc([fdateS(x.date)||"plánované",eur(x.amount)].join(" · "))}</small>`:""}</span></button>`).join("");
  if(q.trim()&&!exact&&c.f.e==="contacts")h+=`<button type="button" data-cnew="${esc(q.trim())}" class="new">+ Vytvoriť kontakt „${esc(q.trim())}“</button>`;
  if(!h)h=`<div class="meta" style="padding:8px 10px">Nič sa nenašlo.</div>`;
  list.innerHTML=h;list.hidden=false;list._hl=-1;}
function comboSet(inp,id){const c=comboCtx(inp);if(!c)return;c.hid.value=id||"";const x=id?get(c.f.e,id):null;inp.value=x?ttl(c.f.e,x):"";c.box.querySelector(".combo-list").hidden=true;c.hid.dispatchEvent(new Event("change",{bubbles:true}));}
document.addEventListener("focusin",e=>{const t=e.target;if(t.classList&&t.classList.contains("combo-in")){t.select();comboOpen(t,true);}});
document.addEventListener("input",e=>{const t=e.target;if(t.classList&&t.classList.contains("combo-in"))comboOpen(t,false);});
document.addEventListener("focusout",e=>{const t=e.target;if(!(t.classList&&t.classList.contains("combo-in")))return;setTimeout(()=>{const c=comboCtx(t);if(!c)return;c.box.querySelector(".combo-list").hidden=true;const x=c.hid.value?get(c.f.e,c.hid.value):null;t.value=x?ttl(c.f.e,x):"";},150);});
document.addEventListener("mousedown",e=>{const b=e.target.closest&&e.target.closest(".combo-list button");if(!b)return;e.preventDefault();const inp=b.closest(".combo").querySelector(".combo-in");
  if(b.dataset.cnew!=null){const c=comboCtx(inp);const name=b.dataset.cnew;(async()=>{const id=await add("contacts",{name,ctype:c&&c.f.k==="providerId"?"organizacia":"osoba"});if(id)comboSet(inp,id);})();return;}
  comboSet(inp,b.dataset.cv);});
document.addEventListener("keydown",e=>{const t=e.target;if(!(t.classList&&t.classList.contains("combo-in")))return;const list=t.closest(".combo").querySelector(".combo-list");const bs=[...list.querySelectorAll("button")];
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(list.hidden)comboOpen(t,false);list._hl=Math.max(0,Math.min(bs.length-1,(list._hl??-1)+(e.key==="ArrowDown"?1:-1)));bs.forEach((b,i)=>b.classList.toggle("hl",i===list._hl));bs[list._hl]&&bs[list._hl].scrollIntoView({block:"nearest"});}
  else if(e.key==="Enter"){e.preventDefault();const b=bs[list._hl>=0?list._hl:(bs[0]&&bs[0].dataset.cv===""&&bs[1]?1:0)];if(b)b.dispatchEvent(new MouseEvent("mousedown",{bubbles:true}));}
  else if(e.key==="Escape"){if(!list.hidden){e.stopPropagation();list.hidden=true;}}},true);
