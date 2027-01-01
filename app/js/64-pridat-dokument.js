/* ===== Pridať dokument – jedna ikonka „+“ s ponukou Nahrať súbor · Pridať odkaz · Skenovať · Vložiť zo schránky (od 2.3.85, vkladanie od 2.3.86, želanie majiteľa) a skener otvorený cez celú obrazovku.
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/64-pridat-dokument.js. Nie je to samostatný skript. ===== */
const DADD_I={add:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  scan:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16"/></svg>',
  mk:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13 3v6h6M12 12.5v5M9.5 15h5"/></svg>',
  paste:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H8M16 5h1.5a2 2 0 0 1 2 2v.5"/><rect x="8" y="3" width="8" height="4" rx="1.4"/><rect x="11.5" y="11" width="9" height="10" rx="2"/></svg>'};
/* key = "druh:id:kind" pri dokumentoch záznamu (data-dfile, data-dlink); prázdny = súbory podkladu, marketingu a mapy (data-sdfile, data-sdlink, sdBind).
   Políčko na súbor a tlačidlo odkazu sú skryté vedľa ikonky, ponuka ich len spustí – nahrávanie a odkazy fungujú ako predtým. */
/* mk = id platby, ku ktorej sa dá vytvoriť zmluva (ďalšia možnosť ponuky, od 2.3.86) */
const docAdd=(key,label,cls,mk)=>`<span class="dadd"><button type="button" class="tplus${cls?" "+cls:""}" data-dadd data-dname="${esc(label||"Sken")}" aria-haspopup="menu" title="Pridať dokument" aria-label="Pridať dokument${label?" – "+esc(label):""}">${DADD_I.add}</button><input type="file" multiple ${key?`data-dfile="${key}"`:"data-sdfile"} hidden><button type="button" ${key?`data-dlink="${key}"`:"data-sdlink"} hidden></button>${mk?`<button type="button" data-mkcontract="${esc(mk)}" hidden></button>`:""}</span>`;
let DADD=null;   /* ikonka, ktorej ponuka je otvorená */
document.addEventListener("click",ev=>{const T=ev.target;if(!T.closest)return;
  const b=T.closest("[data-dadd]");
  if(b){ev.preventDefault();ev.stopPropagation();const o=$("#newmenu"),was=o&&o.dataset.for==="dadd"&&DADD===b;closeNewMenu();if(was)return;DADD=b;
    popMenu(b,"dadd",[["up",GD_I.up,"Nahrať súbor"],["link",GD_I.link,"Pridať odkaz"],...(ARSP.base?[["scan",DADD_I.scan,"Skenovať"]]:[]),["paste",DADD_I.paste,"Vložiť zo schránky"],...(b.closest(".dadd").querySelector("[data-mkcontract]")?[["mk",DADD_I.mk,"Vytvoriť zmluvu"]]:[])].map(([k,i,l])=>`<button type="button" role="menuitem" data-daddact="${k}">${i}${l}</button>`).join(""));return;}
  const a=T.closest("[data-daddact]");if(!a||!DADD)return;ev.preventDefault();ev.stopPropagation();
  const w=DADD.closest(".dadd"),name=DADD.dataset.dname,f=w.querySelector("input"),k=a.dataset.daddact,r=a.getBoundingClientRect(),x=ev.detail?ev.clientX:r.left+20,y=ev.detail?ev.clientY:r.top+10;DADD=null;closeNewMenu();
  if(k==="up")f.click();else if(k==="link")w.querySelector("button[hidden]").click();else if(k==="mk")w.querySelector("[data-mkcontract]").click();else if(k==="paste")pasteFrom(f,name,x,y);else skenOpen(f,name);
},true);

/* skener (app/skener/, adresa /workspace/skener) v ráme cez celú obrazovku; hotový súbor pošle správou a uloží sa tam, odkiaľ sa skener otvoril */
let SKEN=null;
["gesturestart","gesturechange"].forEach(x=>document.addEventListener(x,ev=>{if(SKEN)ev.preventDefault();},{passive:false}));   /* dva prsty v skeneri nezväčšujú celú aplikáciu (od 2.3.89) */
function skenOpen(f,name){if(SKEN)return;
  const key=f.dataset.dfile||"",m=f.closest("[data-pkmain],[data-mkmain],[data-drmap]"),kam=key||(m?Object.values(m.dataset).join("|"):"ine"),add=f._pridaj;   /* kam = rozrobený sken sa ponúkne znova len na tom istom mieste */
  const fr=document.createElement("iframe");fr.className="skenfr";fr.title="Skener dokumentov";fr.allow="camera; web-share";
  fr.src=`${ARSP.base}/skener?vlozit=${encodeURIComponent(kam)}&nazov=${encodeURIComponent(name)}`;
  /* okraje displeja (výrez, systémová čiara) rám nepozná, odovzdajú sa mu */
  fr.onload=()=>{const p=document.createElement("div");p.style.cssText="position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)";document.body.appendChild(p);const c=getComputedStyle(p),t=c.paddingTop,b=c.paddingBottom;p.remove();
    let d=null;try{d=fr.contentDocument;}catch(_){}
    if(!d||!d.getElementById("kamera")){skenClose();toast("Skener sa nepodarilo otvoriť. Obnovte stránku a skúste to znova.",7000);return;}
    d.documentElement.style.setProperty("--vh",t);d.documentElement.style.setProperty("--vd",b);fr.focus();};
  SKEN={fr,back:document.activeElement,save:async fs=>{if(!key)return add?add(fs):0;const[en,id,kind]=key.split(":");return((await docAddFiles(en,id,kind,fs))||[]).length;}};
  document.body.appendChild(fr);}
function skenClose(){if(!SKEN)return;SKEN.fr.remove();SKEN=null;}
addEventListener("message",async ev=>{const s=SKEN;if(!s||ev.origin!==location.origin||ev.source!==s.fr.contentWindow||!ev.data)return;
  if(ev.data.sken==="zavri"){skenClose();return;}
  if(ev.data.sken!=="ulozit"||s.busy)return;s.busy=true;s.fr.classList.add("skenhid");   /* skener počká skrytý: pri chybe sa vráti aj so stranami */
  let n=0;try{n=await s.save(ev.data.files||[]);}catch(er){console.warn("[sken]",er);}
  s.busy=false;if(SKEN!==s)return;
  if(n>=(ev.data.files||[]).length&&n)s.fr.contentWindow.postMessage({sken:"ulozene"},location.origin);   /* skener zahodí uložené strany a zavrie sa */
  else{s.fr.classList.remove("skenhid");s.fr.contentWindow.postMessage({sken:"chyba"},location.origin);}});
