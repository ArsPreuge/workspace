/* ===== Dokumenty – nahrávanie a odkazy (v stránkach aj v bočnom paneli), Google Disk (vypnutý), nahratie do WordPressu.
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/64-dokumenty-nahravanie.js. Nie je to samostatný skript. ===== */
/* druhy záznamov, ktorých dokumenty sú na Google Disku (projekty a podujatia od 2.2.7) */
const GD_ENT=["grants","ledger","projects","events","contacts"];
/* človek zmazal dokumenty krížikom – na Google Disku pôjdu do koša (od 2.1.98) */
const docGone=(en,id,docs)=>{if(assets&&assets.removed)(docs||[]).forEach(d=>{if(d&&d.asset)assets.removed(ENT[en].col,id,d.asset).catch(()=>{});});};
/* políčko na vloženie odkazu; druhý klik na ikonku alebo Esc ho zavrie, Enter uloží (od 2.3.41). Názov sa pýta len tam, kde ho v zozname vidno (named) – pri platbe a logu nie, želanie majiteľa */
function linkForm(box,named,save){const old=box.querySelector(".dform");if(old){old.remove();return;}
  const f=document.createElement("div");f.className="dform";f.style.marginTop="8px";
  f.innerHTML=`${named?`<input type="text" placeholder="Názov" style="width:100%;margin-bottom:6px">`:""}<div class="row" style="gap:6px;flex-wrap:nowrap"><input type="url" placeholder="https://…" aria-label="Odkaz" style="flex:1;min-width:0"><button type="button" class="btn sm pri" style="flex:none">Uložiť</button></div>`;
  box.appendChild(f);const u=f.querySelector('[type="url"]'),n=f.querySelector('[type="text"]'),b=f.querySelector("button");(n||u).focus();
  b.onclick=async()=>{const url=u.value.trim();if(!url){toast("Vložte odkaz.");return;}b.disabled=true;await save(n&&n.value.trim()||url,url);f.remove();};
  f.addEventListener("keydown",ev=>{if(ev.key==="Escape"){ev.preventDefault();ev.stopPropagation();f.remove();}else if(ev.key==="Enter"&&ev.target!==b){ev.preventDefault();if(!b.disabled)b.click();}});}
/* ===== document attachments (global, works in pages and drawer) ===== */
/* nahratie súborov k záznamu (pole docs, druh kind) – z tlačidla „Nahrať súbor“ aj pretiahnutím súboru z počítača */
async function docAddFiles(en,id,kind,fs){if(!get(en,id)||!fs.length)return;const out=[];
  const unsig=en==="ledger"&&kind==="zmluva"?await ctAskSigned(id):null;
  for(const f of fs){const d=await uploadDoc(f,{en,id,kind});if(d)out.push(Object.assign(d,{kind,at:Date.now()}));}
  if(out.length){await upd(en,id,{docs:[...(get(en,id).docs||[]),...out]});if(DW&&DW.id===id)drawerRefresh(true);if(unsig&&out.length)await ctSetSigned(id,unsig,out);}return out;}
document.addEventListener("change",async ev=>{const inp=ev.target.closest&&ev.target.closest("[data-dfile]");if(!inp)return;const fs=[...(inp.files||[])];if(!fs.length)return;
  const[en,id,kind]=inp.dataset.dfile.split(":");inp.value="";await docAddFiles(en,id,kind,fs);});
/* súbory z pretiahnutia alebo zo schránky; priečinok sa nahrať nedá */
function dtFiles(dt){const it=[...(dt.items||[])].filter(i=>i.kind==="file"),dir=it.filter(i=>{const en=i.webkitGetAsEntry&&i.webkitGetAsEntry();return!!en&&en.isDirectory;});
  const fs=it.length?it.filter(i=>!dir.includes(i)).map(i=>i.getAsFile()).filter(Boolean):[...(dt.files||[])];
  if(dir.length)toast(fs.length?"Priečinok sa nedá nahrať – nahrali sa len súbory.":"Priečinok sa nedá nahrať. Vyberte súbory v ňom.",5000);return fs;}
/* pretiahnutie súboru (napr. z Findera) na miesto s data-ddrop="druh:id:kind" – od 2.1.4 pri dokumentoch platby (Zmluva, Faktúra, Potvrdenie z banky).
   Súbor pustený inde na stránke sa neotvorí v prehliadači (aplikácia by sa zavrela) – kurzor ukáže, že sem sa pustiť nedá. */
(()=>{const hasF=ev=>!!ev.dataTransfer&&[...(ev.dataTransfer.types||[])].includes("Files"),zone=ev=>ev.target.closest&&ev.target.closest("[data-ddrop]");
  const unmark=keep=>document.querySelectorAll("[data-ddrop].ddrop").forEach(z=>{if(z!==keep)z.classList.remove("ddrop");});
  document.addEventListener("dragover",ev=>{if(!hasF(ev))return;ev.preventDefault();const z=zone(ev);unmark(z);
    if(z){ev.dataTransfer.dropEffect="copy";z.classList.add("ddrop");}else ev.dataTransfer.dropEffect="none";});
  document.addEventListener("dragleave",ev=>{const z=zone(ev);if(z&&!(ev.relatedTarget&&z.contains(ev.relatedTarget)))z.classList.remove("ddrop");});
  document.addEventListener("drop",async ev=>{if(!hasF(ev))return;ev.preventDefault();unmark(null);const z=zone(ev);if(!z)return;
    const fs=dtFiles(ev.dataTransfer);
    const[en,id,kind]=z.dataset.ddrop.split(":");if(!fs.length)return;
    if(z.dataset.ddai==="ziadost"){gaiDrop(id,fs);return;}   /* od 2.1.97: žiadosť sa najprv prečíta, prázdny formulár sa do dokumentov neuloží */
    const out=await docAddFiles(en,id,kind,fs);
    if(z.dataset.ddai&&typeof aiDropRead==="function")aiDropRead(z.dataset.ddai,id,out||[]);});   /* od 2.1.14: políčko „Načítať výzvu / zmluvu“ – po nahratí otvorí načítanie cez Claude */
  document.addEventListener("dragend",()=>unmark(null));})();
/* Vložiť zo schránky – od 2.3.86 štvrtá možnosť v ponuke ikonky „+“ (docAdd; do 2.3.85 vlastná ikonka pri dokladoch platby).
   pasteFrom(fi,ev): fi = políčko na súbor vedľa ikonky; s data-dfile="druh:id:kind" ide o dokument záznamu, bez neho o podklad, marketing alebo mapu (fi._pridaj, fi._odkaz zo sdBind).
   Safari (od 2.3.44): klik spustí vloženie cez execCommand("paste") – Safari ukáže svoje potvrdenie „Vložiť“ (nedá sa vypnúť) a odovzdá aj súbor z Findera.
   Chrome a ostatné: klik vloží obrázok a odkaz; skopírovaný súbor tlačidlu nedajú, riadok ostane označený (DPASTE) a čaká na ⌘V / Ctrl+V, najviac minútu.
   Myš nad riadkom a ⌘V funguje všade aj bez kliknutia (od 2.3.43). */
let DPASTE=null,pasteFrom=null;
const DKEY=/Mac|iPhone|iPad/.test(navigator.platform||"")?"⌘V":"Ctrl+V";
(()=>{const safari=/^Apple/.test(navigator.vendor||""),touch=()=>matchMedia("(hover:none)").matches,editable=t=>!!(t&&t.closest&&t.closest("input,textarea,select,[contenteditable]"));
  const EXT={"image/png":"png","image/jpeg":"jpg","image/webp":"webp","application/pdf":"pdf"};
  const mark=()=>document.querySelectorAll("[data-ddrop]").forEach(z=>z.classList.toggle("darm",!!DPASTE&&!!DPASTE.key&&z.dataset.ddrop===DPASTE.key));
  const off=()=>{if(!DPASTE)return;clearTimeout(DPASTE.t);DPASTE=null;mark();document.querySelectorAll(".toast.tarm").forEach(t=>t.remove());};
  const named=(f,kind,label)=>{const x=EXT[f.type];if(!x||(f.name&&!/^(image|blob|obrázok)(\.\w+)?$/i.test(f.name)))return f;const n=(label||(LDOCS.find(l=>l[0]===kind)||["","Doklad"])[1]).replace(" / doklad","");return new File([f],n+" zo schránky."+x,{type:f.type});};
  const put=async(key,fs,url,o)=>{off();
    if(!key){if(fs.length)await o.fi._pridaj(fs.map(f=>named(f,"",o.label)));else{await o.fi._odkaz(url);toast("Odkaz zo schránky pridaný.");}return;}
    const[en,id,kind]=key.split(":");if(!get(en,id))return;
    if(fs.length){await docAddFiles(en,id,kind,fs.map(f=>named(f,kind,o&&o.label)));return;}
    if(await upd(en,id,{docs:[...(get(en,id).docs||[]),{name:url,url,kind,at:Date.now()}]})!==false)toast("Odkaz zo schránky pridaný.");if(DW&&DW.id===id)drawerRefresh(true);};
  const link=t=>{t=String(t||"").trim();return/^https?:\/\/\S+$/i.test(t)?t:"";};
  document.addEventListener("click",ev=>{if(DPASTE&&ev.target.closest&&(editable(ev.target)||ev.target.closest("button,a,label")))off();},true);   /* klik na čokoľvek iné čakanie zruší */
  pasteFrom=async(fi,label,x,y)=>{off();
    const me=DPASTE={key:fi.dataset.dfile||"",fi,label};me.t=setTimeout(()=>{if(DPASTE===me)off();},60000);mark();
    let img=null,txt="";
    if(safari){   /* pole na vloženie je neviditeľné a pri kurzore, aby sa pri ňom ukázalo aj potvrdenie */
      const c=document.createElement("div"),t0=performance.now();c.contentEditable="true";c.setAttribute("inputmode","none");c.style.cssText=`position:fixed;left:${x}px;top:${y}px;width:1px;height:1px;opacity:0;overflow:hidden`;
      document.body.appendChild(c);c.focus({preventScroll:true});me.direct=true;try{document.execCommand("paste");}catch(_){}me.direct=false;c.remove();
      if(DPASTE!==me)return;   /* vložené (alebo v schránke nič vhodné nebolo) */
      if(performance.now()-t0>300){off();return;}   /* potvrdenie sa ukázalo a človek ho zavrel */
    }
    if(!safari||touch())try{for(const it of await navigator.clipboard.read()){const ty=it.types.find(t=>EXT[t]);if(ty&&!img)img=await it.getType(ty);if(!txt&&it.types.includes("text/plain"))txt=await(await it.getType("text/plain")).text();}}catch(_){}
    if(DPASTE!==me)return;   /* medzitým prišlo ⌘V alebo to človek zrušil */
    if(img&&!/^[^\n]+\.[a-z0-9]{2,5}$/i.test(txt.trim())){put(me.key,[img],"",me);return;}   /* obrázok s názvom súboru je len ikona súboru z Findera */
    if(link(txt)){put(me.key,[],link(txt),me);return;}
    if(touch()){off();toast("V schránke nie je obrázok ani odkaz. Súbor pridajte cez Nahrať súbor.",6000);return;}
    toast(`Súbor vložte klávesmi ${DKEY}`,60000);const t=document.querySelector(".toast");if(t)t.classList.add("tarm");
  };
  document.addEventListener("paste",ev=>{if(!ev.clipboardData)return;
    if(!DPASTE&&DADD&&document.querySelector('#newmenu[data-for="dadd"]')){const fi=DADD.closest(".dadd").querySelector("input");DPASTE={key:fi.dataset.dfile||"",fi,label:DADD.dataset.dname};closeNewMenu();}   /* ⌘V pri otvorenej ponuke „+“ */
    const armed=!!DPASTE,me=DPASTE,row=armed?null:document.querySelector(".dr2[data-ddrop]:hover");if(!armed&&!row)return;const key=armed?DPASTE.key:row.dataset.ddrop;
    if(key&&!document.querySelector(`[data-ddrop="${CSS.escape(key)}"]`)){off();return;}
    const field=editable(ev.target)&&!(armed&&DPASTE.direct),fs=dtFiles(ev.clipboardData),u=field?"":link(ev.clipboardData.getData("text/plain"));
    if(fs.length||u){ev.preventDefault();ev.stopPropagation();put(key,fs,u,me);return;}
    if(armed&&!field){ev.preventDefault();off();toast("V schránke nie je súbor, obrázok ani odkaz.",5000);}
  },true);
  document.addEventListener("keydown",ev=>{if(ev.key==="Escape"&&DPASTE){ev.preventDefault();ev.stopPropagation();off();}},true);
})();
document.addEventListener("click",async ev=>{
  const rm=ev.target.closest&&ev.target.closest("[data-docrm]");
  if(rm){ev.stopPropagation();ev.preventDefault();const[en,id,i]=rm.dataset.docrm.split(":");if(await ask("Odstrániť dokument?","Odstrániť")){const L=get(en,id).docs||[],d=L[+i];
    if(await upd(en,id,{docs:L.filter((_,j)=>j!==+i)})!==false&&d&&d.asset&&GD_ENT.includes(en))docGone(en,id,[d]);
    if(DW&&DW.id===id)drawerRefresh(true);}return;}
  const td=ev.target.closest&&ev.target.closest("[data-todrive]");
  if(td){ev.stopPropagation();ev.preventDefault();const[en,id,i]=td.dataset.todrive.split(":");const r=get(en,id);const d=r&&(r.docs||[])[+i];if(!d||!d.asset)return;
    td.disabled=true;td.textContent="Nahrávam…";
    try{const rs=await fetch(ARSP_BLOB+d.asset);if(!rs.ok)throw{code:"blob_"+rs.status,message:"Súbor sa nepodarilo načítať z aplikácie."};const blob=await rs.blob();const ext=(d.name.split(".").pop()||"").toLowerCase();const tp=blob.type||MIME[ext]||"application/octet-stream";
      const f=new File([blob],d.name,{type:tp});const up=await driveUpload(f,tp,((r.date?r.date+" ":"")+d.name).slice(0,180),d.kind||"",targetFolder(en,id));
      const docs=(get(en,id).docs||[]).map((x,j)=>j===+i?Object.assign({name:x.name,kind:x.kind,at:x.at},up,{prevAsset:x.asset}):x);await upd(en,id,{docs});toast("Presunuté na Google Disk.");if(DW&&DW.id===id)drawerRefresh(true);}
    catch(er){td.disabled=false;td.textContent="→ Disk";toast(driveErr(er),12000);}
    return;}
  const btn=ev.target.closest&&ev.target.closest("[data-dlink]");if(!btn)return;ev.stopPropagation();
  const[en,id,kind]=btn.dataset.dlink.split(":");linkForm(btn.closest(".docslot"),en==="grants"||en==="projects",async(name,url)=>{await upd(en,id,{docs:[...(get(en,id).docs||[]),{name,url,kind,at:Date.now()}]});if(DW&&DW.id===id)drawerRefresh(true);});
},true);
const LDOCS=[["zmluva","Zmluva"],["faktura","Faktúra / doklad"],["banka","Potvrdenie z banky"]];
const clip=x=>{const n=(x.docs||[]).length+incDocs(x).length;return n?`<span class="clip" title="${n} ${n===1?"príloha":n<5?"prílohy":"príloh"}">📎${n>1?n:""}</span>`:"";};
const DRIVE="Google Drive";
const DRIVE_DIRS={zmluva:"1X6GGFoKP-tRzYyf0NX_s6ldxR6iAo_W2",faktura:"1wRe0Ew-f5C4DUHSO9qFhgMe7KwqzOwUx",banka:"1-NP_JlUYzirhzWnbRRFAGHAVnYzW1w6u",vyuctovanie:"1Y4artJS2KkNYXmzi9hv-b7uz8OHL2wYL",ziadost:"1-Z2r64i2tG6MvMendQ_sMOpmQTk2oREd","":"1-Z2r64i2tG6MvMendQ_sMOpmQTk2oREd"};
const MIME={pdf:"application/pdf",txt:"text/plain",csv:"text/csv",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",heic:"image/heic",webp:"image/webp",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xls:"application/vnd.ms-excel",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",odt:"application/vnd.oasis.opendocument.text",ods:"application/vnd.oasis.opendocument.spreadsheet",zip:"application/zip"};
let _fileArgs=null;
const folderId=u=>{const m=String(u||"").match(/folders\/([A-Za-z0-9_-]{10,})/)||String(u||"").match(/[?&]id=([A-Za-z0-9_-]{10,})/);return m?m[1]:(/^[A-Za-z0-9_-]{20,}$/.test(u||"")?u:"");};
function targetFolder(en,id){const r=en&&id?get(en,id):null;if(!r)return"";
  if(en==="grants"||en==="events"||en==="projects")return folderId(r.driveFolder);
  const g=r.grantId&&get("grants",r.grantId);if(g&&folderId(g.driveFolder))return folderId(g.driveFolder);
  const ev=r.eventId&&get("events",r.eventId);if(ev&&folderId(ev.driveFolder))return folderId(ev.driveFolder);
  const pr=r.projectId&&get("projects",r.projectId);if(pr&&folderId(pr.driveFolder))return folderId(pr.driveFolder);return"";}
const asciiName=(n,tp)=>{let ext=(n.split(".").pop()||"").toLowerCase();if(!ext||ext===n.toLowerCase())ext=(Object.keys(MIME).find(k=>MIME[k]===tp)||"bin");
  const base=n.replace(/\.[^.]+$/,"").normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^A-Za-z0-9._-]+/g,"_").replace(/_+/g,"_").replace(/^_|_$/g,"").slice(0,80)||"dokument";return base+"."+ext;};
const toB64=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(",")[1]||"");r.onerror=()=>rej({code:"read_error",message:"Súbor sa nedal načítať."});r.readAsDataURL(f);});
async function driveUpload(f,tp,title,kind,parent){
  if(!mcp)throw{code:"no_mcp",message:"Google Disk nie je pre túto stránku dostupný."};
  if(_fileArgs===null){try{const lt=await mcp.listTools();_fileArgs=!!(lt&&lt.fileArgs);}catch(er){console.warn("[drive] listTools",er);_fileArgs=false;}}
  const dirs=Object.assign({},DRIVE_DIRS,S.settings.driveDirs||{});const parentId=parent||dirs[kind]||dirs[""];
  {const ext=Object.keys(MIME).find(k=>MIME[k]===tp);if(ext&&!new RegExp("\\."+ext+"$","i").test(title))title+="."+ext;}
  const args=c=>({title,parentId,contentMimeType:tp,base64Content:c,disableConversionToGoogleType:true});
  let res;
  const inline=async()=>{if(f.size>700*1024)throw{code:"too_big_inline",message:"Súbor je väčší ako 700 KB a tento prehliadač ho nevie poslať na Disk."};return mcp.callTool(DRIVE,"create_file",args(await toB64(f)),{cache:false});};
  if(_fileArgs){
    try{res=await mcp.callTool(DRIVE,"create_file",args({$file:{data:f,name:asciiName(f.name,tp),type:tp}}),{cache:false});}
    catch(er){console.warn("[drive] file arg",er);if(er&&["bad_request","capability_disabled","transform_error"].includes(er.code)){_fileArgs=false;res=await inline();}else throw er;}
  }else res=await inline();
  console.log("[drive] result",res);
  let p=res&&res.payload;if(typeof p==="string"){try{p=JSON.parse(p);}catch(_){p={};}}p=p||{};
  const id=p.id||(p.file&&p.file.id)||"";const url=p.viewUrl||p.webViewLink||p.alternateLink||(id?`https://drive.google.com/file/d/${id}/view`:"");
  if(!url)throw{code:"no_url",message:"Disk nevrátil odkaz na súbor."};return{url,driveId:id,drive:true};
}
const driveErr=er=>{console.warn("[drive] error",er);return"Google Disk nie je prepojený s Workspacom.";};
async function uploadDoc(f,meta){
  meta=meta||{};const ext=(f.name.split(".").pop()||"").toLowerCase();const tp=f.type||MIME[ext]||"application/octet-stream";
  const r=meta.en&&meta.id?get(meta.en,meta.id):null;const pre=r&&r.date?r.date+" ":"";const title=(pre+f.name).slice(0,180);
  if(mcp){toast("Nahrávam na Google Disk…");
    try{const d=await driveUpload(f,tp,title,meta.kind||"",targetFolder(meta.en,meta.id));toast("Uložené na Google Disk.");return Object.assign({name:f.name},d);}
    catch(er){toast(driveErr(er)+" Súbor uložím do aplikácie.",9000);}}
  if(!assets){toast("Nahrávanie súborov tu nie je dostupné. Vložte odkaz.");return null;}
  toast("Nahrávam súbor…");
  try{const gd=meta.id&&GD_ENT.includes(meta.en)?{col:ENT[meta.en].col,rec:meta.id,kind:meta.kind||"",label:meta.label||""}:{};
    const res=await assets.upload(f,Object.assign(MIME[ext]||f.type?{type:MIME[ext]||f.type}:{},gd));   /* dokument grantu, platby, projektu a podujatia uloží server na Google Disk (inc/disk.php); keď sa to nedá, dočasne na stránku */
    if(res.kde==="tmp")toast(res.sprava||"Súbor je zatiaľ uložený na stránke, na Google Disk sa presunie sám.",9000);else toast(res.kde==="disk"?"Uložené na Google Disk"+(res.nazov?` ako „${res.nazov.replace(/\.[a-z0-9]{1,5}$/i,"")}“.`:"."):"Súbor nahraný.");
    return res.nazov?{name:res.nazov,auto:res.nazov,orig:f.name,asset:res.id}:{name:f.name,asset:res.id};}   /* od 2.1.99: dokument grantu sa volá podľa sekcie; auto = názov od programu, kým ho človek nezmení, orig = pôvodný názov súboru */
  catch(er){toast(er&&er.code==="unsupported_type"?"Tento typ súboru sa do aplikácie nedá nahrať. Použite PDF alebo obrázok, prípadne vložte odkaz.":er&&er.code==="too_large"?"Súbor je príliš veľký (max. 20 MB).":"Súbor sa nepodarilo nahrať.");return null;}
}
