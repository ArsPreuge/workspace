/* ===== Prehliadač dokumentov uložených v aplikácii (PDF, obrázky) priamo na stránke.
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/63-prehliadac-dokumentov.js. Nie je to samostatný skript. ===== */
/* ===== in-app document viewer for files stored in the app ===== */
/* od 2.1.98 aj súbory z Google Disku cez server: chybu (v koši, zmazaný, Disk neodpovedá) napíše server (X-Arsp-Msg), X-Arsp-Gd = súbor sa dá otvoriť aj priamo na Disku.
   Od 2.2.2 (želanie majiteľa) okno nemá lištu s názvom, len ikonky v pravom hornom rohu: Google Disk (originál v novej karte), Kopírovať odkaz (na originál na Disku, zdieľanie nemení) – obe, len keď tam dokument je –, Stiahnuť, Zavrieť. Názov je v aria-label a v názve sťahovaného súboru. ID na Disku povie /gd-link – odpoveď so súborom môže byť z pamäte prehliadača bez hlavičky. */
const DV_I=p=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const LINK_P='<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>';
/* ikonka v hlavičke grantu, projektu a podujatia (od 2.2.6, želanie majiteľa): skopíruje vlastnú adresu záznamu vo Workspace; záznam bez adresy (ešte bez názvu) ju nemá */
const linkIco=(view,id,cls)=>urlFor(view,id)===urlFor(view)?"":`<button type="button" class="evedit${cls?" "+cls:""}" data-copylink="${view}|${esc(id)}" title="Kopírovať odkaz" aria-label="Kopírovať odkaz">${DV_I(LINK_P)}</button>`;
document.addEventListener("click",ev=>{const b=ev.target.closest&&ev.target.closest("[data-copylink]");if(!b)return;const[view,id]=b.dataset.copylink.split("|");return copyUrl(location.origin+urlFor(view,id),"Odkaz je skopírovaný.");});
/* ikonka pri poliach s odkazom v paneli podujatia, grantu a projektu (od 2.2.13, želanie majiteľa): skopíruje odkaz, ktorý je práve v poli; pri prázdnom poli ju skryje CSS */
document.addEventListener("click",ev=>{const b=ev.target.closest&&ev.target.closest("[data-copyurl]");if(!b)return;const i=b.parentNode.querySelector("input"),v=String(i?i.value:"").trim();if(!v)return;return copyUrl(/^https?:\/\//.test(v)?v:"https://"+v,(b.title||"Kopírovať odkaz").replace("Kopírovať odkaz","Odkaz")+" je skopírovaný.");});
async function copyUrl(url,ok){
  try{await navigator.clipboard.writeText(url);toast(ok);}
  catch(_){const L=$("#layer2");   /* schránka nedostupná – odkaz sa ukáže na ručné skopírovanie */
    L.innerHTML=`<div class="scrim"><div class="modal" role="dialog" aria-modal="true" aria-label="Kopírovať odkaz"><p class="small" style="margin:0 0 10px">Odkaz sa nepodarilo skopírovať sám. Skopírujte ho odtiaľto:</p><input type="text" readonly aria-label="Odkaz" value="${esc(url)}" style="width:100%"><div class="row" style="justify-content:flex-end;margin-top:14px"><button type="button" class="btn">Zavrieť</button></div></div></div>`;
    L.querySelector("button").onclick=()=>{L.innerHTML="";};const i=L.querySelector("input");i.focus();i.select();}}
let _pdfjs=null;
function loadPdfJs(){if(_pdfjs)return _pdfjs;_pdfjs=new Promise((res,rej)=>{const sc=document.createElement("script");sc.src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
  sc.onload=()=>{try{window.pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";res(window.pdfjsLib);}catch(e){rej(e);}};sc.onerror=()=>{_pdfjs=null;rej(new Error("pdfjs"));};document.head.appendChild(sc);});return _pdfjs;}
async function viewDoc(href,name){
  const host=document.createElement("div");host.className="docview";host.setAttribute("role","dialog");host.setAttribute("aria-label",name||"Dokument");
  host.innerHTML=`<div class="dvh"><button type="button" class="evedit" data-dvcopy hidden title="Kopírovať odkaz na Google Disk" aria-label="Kopírovať odkaz na Google Disk">${DV_I(LINK_P)}</button><button type="button" class="evedit" data-dvdl hidden title="Stiahnuť" aria-label="Stiahnuť">${DV_I('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>')}</button><button type="button" class="evedit" data-dvclose title="Zavrieť" aria-label="Zavrieť">${DV_I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div><div class="dvb"><div class="dvmsg">Načítavam…</div></div>`;
  document.body.appendChild(host);
  const close=()=>{host.remove();document.removeEventListener("keydown",onKey,true);};const onKey=e=>{if(e.key==="Escape"){e.stopPropagation();close();}};document.addEventListener("keydown",onKey,true);
  host.querySelector("[data-dvclose]").onclick=close;host.addEventListener("click",e=>{if(e.target===host||e.target.classList.contains("dvb"))close();});
  const body=host.querySelector(".dvb");
  let gone=false;const gdBtn=id=>{if(gone||!/^[\w-]{10,}$/.test(id||"")||host.querySelector("[data-dvgd]"))return;const url="https://drive.google.com/open?id="+id;
    host.querySelector("[data-dvcopy]").insertAdjacentHTML("beforebegin",`<a class="evedit" data-dvgd href="${url}" target="_blank" rel="noopener" title="Otvoriť originál na Google Disku" aria-label="Otvoriť originál na Google Disku">${DRIVE_SVG}</a>`);
    const b=host.querySelector("[data-dvcopy]");b.hidden=false;
    b.onclick=async()=>{try{await navigator.clipboard.writeText(url);toast("Odkaz na Google Disk je skopírovaný.");}
      catch(_){let i=host.querySelector(".dvlink input");   /* schránka nedostupná – odkaz sa ukáže na ručné skopírovanie */
        if(!i){host.querySelector(".dvh").insertAdjacentHTML("afterend",`<div class="dvlink"><span class="small">Odkaz sa nepodarilo skopírovať sám. Skopírujte ho odtiaľto:</span><input type="text" readonly aria-label="Odkaz na Google Disk" value="${esc(url)}"></div>`);i=host.querySelector(".dvlink input");}
        i.focus();i.select();}};};
  const ref=(/arsp_blob=([\w-]+)/.exec(href)||[])[1];
  if(ref)fetch(ARSP.rest+"gd-link?ref="+ref,{headers:{"X-WP-Nonce":ARSP.nonce},credentials:"same-origin",cache:"no-store"}).then(r=>r.ok?r.json():null).then(j=>{if(j)gdBtn(j.id);}).catch(()=>{});
  let blob,msg="Súbor sa nepodarilo načítať.";
  try{const r=await fetch(href),gid=r.headers.get("X-Arsp-Gd");if(r.status===410&&!gid){gone=true;const x=host.querySelector("[data-dvgd]");if(x)x.remove();host.querySelector("[data-dvcopy]").hidden=true;}else gdBtn(gid);   /* 410 bez ID = na Disku už nie je */
    if(!r.ok){if(r.headers.get("X-Arsp-Msg"))msg=await r.text();throw new Error(r.status);}blob=await r.blob();}catch(e){body.innerHTML='<div class="dvmsg"></div>';body.firstChild.textContent=msg;return;}
  if(dl){const b=host.querySelector("[data-dvdl]");b.hidden=false;b.onclick=async()=>{try{await dl.save({filename:(name||"dokument").replace(/[\\/:*?"<>|]+/g,"_")+(/\.[a-z0-9]{2,4}$/i.test(name||"")?"":(blob.type==="application/pdf"?".pdf":"")),data:blob});}catch(e){if(e&&e.code!=="declined")toast("Stiahnutie sa nepodarilo.");}};}
  const type=blob.type||"";
  if(type.startsWith("image/")){const u=URL.createObjectURL(blob);body.innerHTML="";const im=new Image();im.src=u;im.alt=name||"";body.appendChild(im);return;}
  if(type==="application/pdf"||/\.pdf$/i.test(name||"")){
    try{const lib=await loadPdfJs();const pdf=await lib.getDocument({data:new Uint8Array(await blob.arrayBuffer())}).promise;body.innerHTML="";
      const w=Math.min(900,body.clientWidth-40);
      for(let i=1;i<=pdf.numPages;i++){const pg=await pdf.getPage(i);const v1=pg.getViewport({scale:1});const sc=(w/v1.width)*(window.devicePixelRatio||1);const vp=pg.getViewport({scale:sc});
        const c=document.createElement("canvas");c.width=vp.width;c.height=vp.height;c.style.width=w+"px";body.appendChild(c);await pg.render({canvasContext:c.getContext("2d"),viewport:vp}).promise;}
    }catch(e){console.warn("[pdf]",e);body.innerHTML=`<div class="dvmsg">PDF sa nedá zobraziť priamo tu. ${dl?"Stiahnite si ho ikonkou so šípkou hore.":""}</div>`;}
    return;}
  body.innerHTML=`<div class="dvmsg">Tento typ súboru sa nedá zobraziť priamo tu.${dl?" Stiahnite si ho ikonkou so šípkou hore.":""}</div>`;
}
document.addEventListener("click",e=>{const a=e.target.closest&&e.target.closest('a[href*="arsp_blob="]');if(!a)return;e.preventDefault();e.stopPropagation();viewDoc(a.getAttribute("href"),a.textContent.trim()||a.getAttribute("title")||"");},true);

