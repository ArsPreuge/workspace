/* ===== Dokumenty – náhľady: odkaz na súbor, náhľad (obrázok, PDF, Disk), logo kontaktu, riadok dokladov platby.
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/60-dokumenty-nahlady.js. Nie je to samostatný skript. ===== */
/* súbor v aplikácii (aj ten, ktorý je len na Google Disku – od 2.1.98) alebo súbor, ktorý na Disk dal človek (gd_…), sa otvorí v prehliadači dokumentov; ostatné sú odkazy */
const docGd=d=>!d.asset&&d.drive&&d.driveId&&ARSP.gd?ARSP_BLOB+"gd_"+d.driveId:"";
function docHref(d){return d.asset?ARSP_BLOB+d.asset:docGd(d)?docGd(d):(/^https?:/.test(d.url||"")?d.url:"https://"+(d.url||""));}
function docThumb(e,r,d,i,noRm){
  const nm=d.name||"Dokument",ext=((nm.split(".").pop()||"").toLowerCase()),href=docHref(d);
  const m=String(d.driveId||"").trim()||((/drive\.google\.com\/file\/d\/([\w-]{10,})/.exec(d.url||"")||[])[1]||"");
  const isImg=/^(png|jpe?g|gif|webp|avif|svg)$/.test(ext),isPdf=ext==="pdf";
  const FI='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/></svg>';
  const fb=`<div class="dfi">${FI}<span>${esc(ext&&ext.length<=4&&(d.asset||docGd(d))?ext.toUpperCase():"ODKAZ")}</span></div>`;
  let inner=fb;
  if(e==="contacts"&&(d.asset||docGd(d)))inner=`${fb}<img data-logoimg="${esc(ext)}" data-href="${esc(href)}" src="${esc(href)}${isImg&&ext!=="svg"?"":"&w=480"}" alt="" loading="lazy">`;   /* logo: náhľad SVG, AI, EPS a PDF pripraví server z Google Disku (od 2.2.90) */
  else if(d.asset&&isImg)inner=`${fb}<img src="${esc(href)}" alt="" loading="lazy" onerror="this.remove()" style="position:absolute;inset:0">`;
  else if(d.asset&&isPdf)inner=`${fb}<canvas data-pdfthumb="${esc(href)}" hidden></canvas>`;
  else if(m)inner=`${fb}<img src="https://drive.google.com/thumbnail?id=${esc(m)}&sz=w300" alt="" loading="lazy" onerror="this.remove()" style="position:absolute;inset:0">`;
  const tg=e==="ledger"?ctTag(r,d):"";   /* zmluva: Podpísaná / Neplatná (od 2.3.71) */
  return`<div class="dth${tg==="Neplatná"?" old":""}"><a href="${esc(href)}" target="_blank" rel="noopener" title="${esc(nm)}" aria-label="${esc(nm)}">${inner}</a>${tg?`<span class="dl">${tg}</span>`:""}${noRm===true?"":`<button type="button" class="x${noRm==="hover"?" xh":""}" data-docrm="${e}:${esc(r.id)}:${i}" aria-label="Odstrániť" title="Odstrániť">×</button>`}</div>`;
}
/* Keď Google náhľad loga (ešte) nemá, nakreslí ho prehliadač sám: PDF a AI cez pdf.js, SVG ako obrázok; obrázok, ktorý sa nenačíta, sa skúsi ako malý náhľad (od 2.2.93). */
document.addEventListener("error",async ev=>{const im=ev.target;if(!im||im.tagName!=="IMG"||!im.dataset.logoimg)return;const x=im.dataset.logoimg,href=im.dataset.href,box=im.parentNode;im.removeAttribute("data-logoimg");
  if(x==="pdf"||x==="ai"){const c=document.createElement("canvas");c.dataset.pdfthumb=href;c.hidden=true;im.replaceWith(c);renderPdfThumbs(box);return;}
  if(x==="svg"){try{const r=await fetch(href,{credentials:"same-origin"});if(!r.ok)throw 0;im.onerror=()=>im.remove();im.src=URL.createObjectURL(new Blob([await r.text()],{type:"image/svg+xml"}));}catch(_){im.remove();}return;}
  if(/^(png|jpe?g|gif|webp|avif)$/.test(x)){im.onerror=()=>im.remove();im.src=href+"&w=480";return;}
  im.remove();},true);
/* Po otvorení organizácie sa jej priečinok s logami na Disku hneď skontroluje, nečaká sa na hodinový prechod (od 2.2.93). */
const LOGO_AT={};
async function logoSync(id){const r=get("contacts",id);if(!ARSP.gd||S.readOnly||!r||!r.ctype||r.ctype==="osoba"||!accEditRec("contacts",r)||Date.now()-(LOGO_AT[id]||0)<20000)return;LOGO_AT[id]=Date.now();
  try{const q=await fetch(ARSP.rest+"logo-sync",{method:"POST",headers:{"X-WP-Nonce":ARSP.nonce,"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({id})}),j=q.ok?await q.json():null;if(j&&j.nove&&db&&db.refresh)await db.refresh();}catch(_){}
}
const DOCICO={
  zmluva:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 12h6M9 16h4"/></svg>',
  faktura:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>',
  banka:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/></svg>'};
function logoCard(r,ed){
  const D=(r.docs||[]).map((d,i)=>({d,i})).filter(x=>x.d.kind==="logo");const fid=folderId(r.logoFolder),can=!S.readOnly&&accEditRec("contacts",r);if(!ed&&!D.length&&!fid)return"";
  const key=`contacts:${esc(r.id)}:logo`;
  /* čiarkované políčko za poslednou verziou: súbory sa dajú pretiahnuť na celú kartu alebo vybrať kliknutím, aj bez ceruzky (od 2.3.16) */
  const add=`<div class="dth"><label class="dthb" title="Pretiahnite sem súbory z počítača alebo kliknite"><span class="dfi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V5M7 10l5-5 5 5M5 20h14"/></svg><span>Pridať logo</span></span><input type="file" multiple data-dfile="${key}" hidden></label></div>`;
  return`<section class="dcard lkc docslot logoc${ed?"":" logoro"}"${can?` data-ddrop="${key}"`:""}><h3 style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><span class="lkh"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 9"/></svg>Logo</span><span class="row" style="gap:6px">${ed?`<label class="btn sm" style="cursor:pointer">Nahrať<input type="file" multiple data-dfile="${key}" hidden></label><button class="btn sm ghost" data-dlink="${key}">+ Odkaz</button>`:""}${driveIco(fid,"","Priečinok s logami na Disku")}</span></h3>${D.length||can?`<div class="dr2-t">${D.map(({d,i})=>docThumb("contacts",r,d,i)).join("")}${can?add:""}</div>`:""}${D.length?"":`<div class="meta" style="margin-top:8px">${can?"Pretiahnite sem všetky verzie loga (SVG, AI, EPS, PDF, PNG)":"Zatiaľ bez loga"}</div>`}</section>`;
}
/* príjem z grantu ukazuje v riadku Zmluva aj zmluvu a žiadosť z Dokumentov toho grantu (od 2.3.20, želanie majiteľa) – len pohľad, súbory sa nekopírujú; ten istý súbor nahratý aj k platbe sa neukáže dvakrát */
const INC_K=["zmluva","ziadost"];
function incDocs(r){const G=r&&r.type==="prijem"?payGrants(r).map(i=>get("grants",i)).filter(Boolean):[];if(!G.length)return[];const own=(r.docs||[]).flatMap(d=>[d.asset,d.orig]).filter(Boolean);
  return G.flatMap(g=>(g.docs||[]).map((d,i)=>({d,i,g}))).filter(({d})=>INC_K.includes(d.kind)&&!own.includes(d.asset)&&!own.includes(d.orig)).sort((a,b)=>INC_K.indexOf(a.d.kind)-INC_K.indexOf(b.d.kind));}
function docRow(e,r,kind,label){
  const D=(r.docs||[]).map((d,i)=>({d,i})).filter(x=>(x.d.kind||"")===kind),key=`${e}:${esc(r.id)}:${kind}`;
  const drop=!S.readOnly&&accEditRec(e,r)?` data-ddrop="${key}"`:"";   /* súbor sa dá pretiahnuť sem aj bez ceruzky (od 2.1.4) */
  /* vložiť zo schránky – aj bez ceruzky (od 2.3.40); ukáže sa pri prejdení myšou na riadok, na dotyku je stále (.dpst, od 2.3.42) */
  const pst=drop?`<button type="button" class="tplus dpst" data-dpaste="${key}" title="Vložiť zo schránky" aria-label="Vložiť zo schránky – ${esc(label)}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H8M16 5h1.5a2 2 0 0 1 2 2v.5"/><rect x="8" y="3" width="8" height="4" rx="1.4"/><rect x="11.5" y="11" width="9" height="10" rx="2"/></svg></button>`:"";
  /* uložené znenie zmluvy sa dá znova otvoriť a upraviť, aj bez ceruzky (od 2.3.71) */
  const edOn=kind==="zmluva"&&e==="ledger"&&drop&&!r._masked&&!!(ctDraft(r)||ctOld(r)||ctSig(r).length),sgd=edOn&&ctSig(r).length>0&&!ctWait(r),ed=sgd||edOn&&ctOld(r)?`<button type="button" class="btn sm" data-mkcontract="${esc(r.id)}" title="${sgd?"Opraviť podpísanú zmluvu":"Upraviť znenie zmluvy"}">${sgd?"Opraviť":"Upraviť"}</button>`:"";
  return`<div class="docslot dr2${DPASTE&&DPASTE.key===key?" darm":""}"${drop}><div class="dr2-h"><b>${DOCICO[kind]||""}${esc(label)}</b>${!(DW&&DW.edit)?`${ed}${pst}`:`${kind==="zmluva"?`<button class="btn sm pri" data-mkcontract="${esc(r.id)}" title="${edOn?"Upraviť zmluvu":"Vytvoriť zmluvu"}" aria-label="${edOn?"Upraviť zmluvu":"Vytvoriť zmluvu"}">${sgd?"Opraviť":edOn?"Upraviť":"Vytvoriť"}</button>`:""}<span class="dr2-i">${pst}<label class="tplus" title="Nahrať súbor (alebo ho sem pretiahnite)" aria-label="Nahrať súbor"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V5M7 10l5-5 5 5M5 20h14"/></svg><input type="file" multiple data-dfile="${key}" hidden></label><button type="button" class="tplus" data-dlink="${key}" title="Pridať odkaz" aria-label="Pridať odkaz"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg></button></span>`}</div><div class="dr2-t">${kind==="zmluva"&&e==="ledger"?ctReady(r):""}${D.map(({d,i})=>docThumb(e,r,d,i,DW&&DW.edit?false:drop?"hover":true)).join("")}${e==="ledger"&&kind==="zmluva"?incDocs(r).map(({d,i,g})=>docThumb("grants",g,d,i,true)).join(""):""}</div></div>`;   /* nahrať / odkaz ako ikony; krížik na dokumente pri úpravách stále, inak od 2.3.44 pri prejdení myšou (.xh, želanie majiteľa), na dotyku len pri úpravách; pred vymazaním sa vždy opýta */
}
const PDFTH={};   /* náhľady PDF už vykreslené v tejto relácii (aby sa pri prekreslení stránky nesťahovali znova) */
function renderPdfThumbs(root){
  if(!root)return;
  root.querySelectorAll("canvas[data-pdfthumb]").forEach(async cv=>{
    const href=cv.dataset.pdfthumb;cv.removeAttribute("data-pdfthumb");
    if(PDFTH[href]){const im=document.createElement("img");im.src=PDFTH[href];im.alt="";cv.replaceWith(im);const f=im.parentNode&&im.parentNode.querySelector(".dfi");if(f)f.remove();return;}
    try{const lib=await loadPdfJs();const buf=await (await fetch(href)).arrayBuffer();const pdf=await lib.getDocument({data:buf}).promise;const pg=await pdf.getPage(1);
      const v0=pg.getViewport({scale:1}),sc=220/v0.width,vp=pg.getViewport({scale:sc});cv.width=vp.width;cv.height=vp.height;
      await pg.render({canvasContext:cv.getContext("2d"),viewport:vp}).promise;cv.hidden=false;try{PDFTH[href]=cv.toDataURL("image/jpeg",.8);}catch(_){}const f=cv.parentNode.querySelector(".dfi");if(f)f.remove();}catch(_){}
  });
}
