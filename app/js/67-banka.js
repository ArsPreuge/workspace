/* ===== Banka: platby stiahnuté z Fio banky (od 2.1.78) – tlačidlo na stiahnutie, záložka „Z banky“ vo Financiách, karta v platbe,
   okno na priradenie k plánovaným platbám (bankPick, od 2.1.82).
   Sťahuje a páruje server (inc/fio.php). Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/67-banka.js. Nie je to samostatný skript. ===== */
const FIO=(window.ARSP&&ARSP.fio)||null;   /* {at, err} alebo null = nie je nastavené */
const bankCan=()=>!!FIO&&!S.readOnly&&accEditA("financie");
/* stiahnutá platba, ktorú ešte nikto nezaradil (stačí projekt, podujatie, grant alebo kategória) */
const bankFree=x=>String(x.id).startsWith("fio_")&&!x.projectId&&!x.eventId&&!x.grantId&&!x.cofinGrantId&&!x.category;
const bankCount=()=>S.d.bankm.length+S.d.ledger.filter(bankFree).length;
const bankBtn=()=>bankCan()?`<button class="btn sm fiosync" data-fiosync aria-label="Stiahnuť z banky" title="${FIO.at?`Naposledy stiahnuté ${esc(rel(FIO.at))}`:"Zatiaľ nestiahnuté"}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/></svg><span>Stiahnuť z banky</span></button>`:"";
const bankErr=()=>FIO&&FIO.err?`<div class="notice">Platby z banky sa nesťahujú. ${esc(FIO.err)}</div>`:"";
/* platby z denníka, ktoré môžu byť tým istým pohybom – rovnaké pravidlo ako arsp_fio_like na serveri */
function bankLike(m){
  const gap=x=>x.date&&x.paid!==false?Math.abs(Math.round((new Date(x.date+"T12:00:00Z")-new Date(m.date+"T12:00:00Z"))/864e5)):null;
  return S.d.ledger.filter(x=>!x.fioId&&(x.account||"banka")==="banka"&&x.state!=="barter"&&(x.type||"vydavok")===m.type&&x.amount!=null&&Math.abs(+x.amount-m.amount)<0.004&&(gap(x)===null||gap(x)<=20))
    .sort((a,b)=>(gap(a)??99)-(gap(b)??99));
}
const bankAmt=x=>`<span class="num ${x.type==="prijem"?"pos":"neg"}">${x.type==="prijem"?"+":"−"}${eur(x.amount)}</span>`;
function bankView(){
  const W=[...S.d.bankm].sort((a,b)=>(b.date||"").localeCompare(a.date||"")),F=S.d.ledger.filter(bankFree).sort((a,b)=>(b.date||"").localeCompare(a.date||"")),can=bankCan();
  const wait=m=>{const b=m.bank||{},C=bankLike(m),id=esc(m.id);
    return`<div class="bankm"><div class="spread"><span><b>${esc(b.name||b.msg||b.kind||"Pohyb na účte")}</b> <span class="meta">${[fdateS(m.date),b.name&&b.msg,b.vs&&"VS "+b.vs].filter(Boolean).map(esc).join(" · ")}</span></span>${bankAmt(m)}</div>
      ${C.length?`<ul class="items">${C.map(x=>`<li data-open="ledger:${esc(x.id)}"><span class="t">${esc(x.desc||"Platba")}</span><span class="meta">${[fdateS(x.date)||"plánované",ttl("contacts",get("contacts",x.contactId))].filter(Boolean).map(esc).join(" · ")}</span>${can?`<button class="btn sm" data-fiores="${id}|link|${esc(x.id)}">Je to táto</button>`:""}</li>`).join("")}</ul>`:""}
      ${can?`<div class="row"><button class="btn sm" data-fiopick="${id}">Vybrať inú platbu…</button><button class="btn sm" data-fiores="${id}|new">Zapísať ako novú</button><button class="btn ghost sm" data-fiores="${id}|skip">Nezapisovať</button></div>`:""}</div>`;};
  return`<div class="stack">`+(W.length?`<div class="panel"><h2>Nie je už zapísaná?</h2>${W.map(wait).join("")}</div>`:"")
    +(F.length?`<div class="panel"><h2>Nepriradené</h2><ul class="items banku">${F.map(x=>`<li data-open="ledger:${esc(x.id)}"><span class="meta">${fdateS(x.date)}</span><span class="t">${esc(x.desc||"Platba")}</span>${bankAmt(x)}${can?`<button class="btn sm" data-fiopick="${esc(x.id)}" title="Priradiť k plánovanej platbe">Priradiť</button>`:""}</li>`).join("")}</ul></div>`:"")+"</div>";
}
/* karta v platbe: čo o nej vie banka; spárovaná platba sa dá od banky odpojiť, samostatne stiahnutá priradiť k plánovanej */
function bankCard(r){
  const b=r.bank;if(!b)return"";
  const own=String(r.id).startsWith("fio_"),L=[["Protistrana",b.name],["Účet",b.acc],["VS",b.vs],["KS",b.ks],["ŠS",b.ss],["Správa",b.msg],["Druh",b.kind],
    ["Celý pohyb",b.amt!=null&&Math.abs(b.amt-r.amount)>0.004?eur(b.amt)+(b.date?" · "+fdateS(b.date):""):""]].filter(x=>x[1]);
  const act=bankCan()&&r.fioId?`<div class="row" style="margin-top:12px"><button type="button" class="btn sm" ${own?`data-fiopick="${esc(r.id)}">Priradiť k plánovanej`:`data-fiounlink="${esc(r.id)}">Zrušiť spárovanie`}</button></div>`:"";
  return L.length||act?`<section class="dcard"><h3>${DI.coins}Z banky</h3><div class="props cprops lview" style="margin:0">${L.map(([l,v])=>`<label>${l}</label><div class="pv">${esc(v)}</div>`).join("")}</div>${act}</section>`:"";
}
/* Okno: ku ktorej platbe (alebo platbám) patrí pohyb z banky. Zaškrtnuté platby si sumu rozdelia, súčet musí sedieť s bankou. */
function bankPick(id){
  const w=S.d.bankm.find(x=>x.id===id),m=w||get("ledger",id);if(!m)return;
  const b=m.bank||{},cents=v=>Math.round((+v||0)*100),total=cents(b.amt!=null?b.amt:m.amount),day=b.date||m.date||today(),L=$("#layer2"),q=s=>L.querySelector(s);
  const plan=x=>!x.date||x.paid===false,iban=v=>String(v||"").replace(/\s/g,"").toUpperCase(),bn=pnorm(b.name),who=x=>{const c=get("contacts",x.contactId);return c?ttl("contacts",c):"";};
  const same=x=>{if(m.contactId&&m.contactId===x.contactId)return true;const c=get("contacts",x.contactId);return!!c&&((b.acc&&iban(c.iban)===iban(b.acc))||(!!bn&&bn===pnorm(ttl("contacts",c))));};
  const gap=x=>Math.abs((new Date((x.date||day)+"T12:00:00Z")-new Date(day+"T12:00:00Z"))/864e5);
  const ALL=S.d.ledger.filter(x=>x.id!==id&&!x.fioId&&x.state!=="barter"&&(x.type||"vydavok")===m.type&&(plan(x)||(x.account||"banka")==="banka"))
    .map(x=>({x,p:plan(x),own:cents(x.amount),sc:(same(x)?4:0)+(cents(x.amount)===total?4:0)+(plan(x)?1:0),near:plan(x)||gap(x)<=60,
      hay:pnorm([x.desc,who(x),...payGrants(x).map(i=>ttl("grants",get("grants",i))),ttl("events",get("events",x.eventId)),x.category,x.docNo,x.amount].filter(Boolean).join(" "))}))
    .sort((a,b)=>b.sc-a.sc||gap(a.x)-gap(b.x)||Math.abs(a.own-total)-Math.abs(b.own-total));
  const sel=new Map(),val=c=>(c/100).toFixed(2).replace(".",","),parse=t=>{const n=parseFloat(String(t).replace(/[^\d,.\-]/g,"").replace(",","."));return isFinite(n)?Math.round(n*100):0;};
  /* kým človek sumu neprepíše: jedna platba dostane celý pohyb, viac platieb svoje sumy a platba bez sumy to, čo ostáva */
  const spread=()=>{const A=[...sel.values()];if(A.length===1&&!A[0].man)A[0].a=total;
    else{A.forEach(o=>{if(!o.man)o.a=o.h.own;});const e=A.filter(o=>!o.man&&!o.h.own);if(e.length===1)e[0].a=Math.max(0,total-A.reduce((n,o)=>n+o.a,0));}
    A.forEach(o=>{if(!o.rman)o.rest=o.h.own>0&&o.a<o.h.own*0.9;});};
  const close=()=>{L.innerHTML="";L.oninput=L.onchange=null;document.removeEventListener("keydown",key,true);},key=e=>{if(e.key==="Escape"){e.stopPropagation();close();}};
  L.innerHTML=`<div class="scrim"><div class="modal ctm bankp" role="dialog" aria-modal="true" aria-label="Priradiť platbu z banky"><h2 style="margin:0 0 4px">Priradiť platbu z banky</h2>
    <div class="spread"><span><b>${esc(b.name||b.msg||b.kind||m.desc||"Pohyb na účte")}</b> <span class="meta">${[fdateS(day),b.name&&b.msg,b.vs&&"VS "+b.vs].filter(Boolean).map(esc).join(" · ")}</span></span>${bankAmt({type:m.type,amount:total/100})}</div>
    <input type="search" id="bp-q" placeholder="Hľadať platbu, človeka, grant…" autocomplete="off" aria-label="Hľadať platbu"><ul class="items" id="bp-l"></ul>
    <div class="bankpf"><span class="meta" id="bp-s" aria-live="polite"></span><button type="button" class="btn" data-x>Zrušiť</button><button type="button" class="btn pri" data-ok>Priradiť</button></div></div></div>`;
  const foot=()=>{const sum=[...sel.values()].reduce((n,o)=>n+o.a,0),bad=[...sel.values()].some(o=>o.a<=0);
    q("#bp-s").innerHTML=sel.size?`Priradené <b class="${sum===total?"":"neg"}">${eur(sum/100)}</b> z ${eur(total/100)}`:"";q("[data-ok]").disabled=!sel.size||bad||sum!==total;
    sel.forEach((o,i)=>{const e=L.querySelector(`[data-rest="${CSS.escape(i)}"]`);if(!e)return;const r=o.h.own-o.a;e.hidden=!(o.a>0&&r>0);e.querySelector("input").checked=o.rest;e.querySelector("span").textContent=o.h.p?`Zvyšok ${eur(r/100)} ešte ${m.type==="prijem"?"príde":"doplatím"}`:`Zvyšok ${eur(r/100)} nechať ako ďalšiu platbu`;});};
  const draw=()=>{const f=pnorm(q("#bp-q").value),H=ALL.filter(h=>sel.has(h.x.id)||(f?f.split(" ").every(t=>h.hay.includes(t)):h.near)).slice(0,60);
    q("#bp-l").innerHTML=H.length?H.map(({x,p})=>{const o=sel.get(x.id),i=esc(x.id),g=get("grants",x.grantId),e=get("events",x.eventId);
      return`<li${o?' class="on"':""}><label class="bpm"><input type="checkbox" data-pk="${i}"${o?" checked":""}><span class="t">${esc(x.desc||"Platba")}<span class="meta">${[p?"plánované":fdateS(x.date),who(x),g?ttl("grants",g):e?ttl("events",e):""].filter(Boolean).map(esc).join(" · ")}</span></span></label>${o?`<input type="text" inputmode="decimal" data-am="${i}" value="${val(o.a)}" aria-label="Suma z banky (€)">`:x.amount?`<span class="num">${eur(x.amount)}</span>`:""}
      ${o?`<label class="bpr" data-rest="${i}" hidden><input type="checkbox"><span></span></label>`:""}</li>`;}).join(""):`<li class="empty">Nič sa nenašlo.</li>`;foot();};
  L.oninput=e=>{const t=e.target;if(t.id==="bp-q")return draw();
    if(t.dataset.am){const o=sel.get(t.dataset.am);if(!o)return;o.a=parse(t.value);o.man=true;
      const A=[...sel.values()];if(A.length>1){spread();A.forEach(k=>{if(k!==o){const f=L.querySelector(`[data-am="${CSS.escape(k.h.x.id)}"]`);if(f)f.value=val(k.a);}});}else if(!o.rman)o.rest=o.a<o.h.own*0.9;foot();}};
  L.onchange=e=>{const t=e.target,r=t.closest("[data-rest]");if(r){const o=sel.get(r.dataset.rest);o.rest=t.checked;o.rman=true;return;}
    if(t.dataset.pk){const k=t.dataset.pk;if(t.checked)sel.set(k,{h:ALL.find(h=>h.x.id===k),a:0});else sel.delete(k);spread();draw();const n=L.querySelector(`[data-pk="${CSS.escape(k)}"]`);if(n)n.focus();}};
  q("[data-x]").onclick=close;q(".scrim").addEventListener("mousedown",e=>{if(e.target===q(".scrim"))close();});document.addEventListener("keydown",key,true);
  q("[data-ok]").onclick=async()=>{if(_fioBusy)return;_fioBusy=true;q("[data-ok]").disabled=true;
    const parts=[...sel].map(([tx,o])=>({tx,amount:o.a/100,rest:!!o.rest&&o.a<o.h.own}));
    try{await bankPost("assign",{id,parts});close();toast("Spárované.");if(DW&&DW.e==="ledger"&&DW.id===id)openRec("ledger",parts[0].tx);}
    catch(e){toast(e.message,7000);if(L.innerHTML)foot();}
    _fioBusy=false;render();};
  draw();q("#bp-q").focus();
}
async function bankPost(path,body){
  let r,j=null;
  try{r=await fetch(ARSP.rest+"fio/"+path,{method:"POST",headers:{"Content-Type":"application/json","X-WP-Nonce":ARSP.nonce},credentials:"same-origin",body:JSON.stringify(body||{})});j=await r.json().catch(()=>null);}
  catch(_){throw new Error("Spojenie zlyhalo. Skúste to znova.");}
  if(!r.ok||!j)throw Object.assign(new Error((j&&j.message)||"Nepodarilo sa. Skúste to znova."),{code:j&&j.code});
  if(db&&db.refresh)await db.refresh();
  return j;
}
let _fioBusy=false;
document.addEventListener("click",async ev=>{
  const t=ev.target;if(!t.closest)return;
  const s=t.closest("[data-fiosync]"),b=t.closest("[data-fiores],[data-fiounlink]"),p=t.closest("[data-fiopick]");if(!s&&!b&&!p)return;
  ev.preventDefault();ev.stopImmediatePropagation();if(_fioBusy)return;if(p){bankPick(p.dataset.fiopick);return;}
  const un=b&&b.dataset.fiounlink;
  if(un&&!await ask("Zrušiť spárovanie s bankou? Platba sa vráti do stavu pred spárovaním a pohyb bude znova čakať v záložke Z banky.","Zrušiť spárovanie"))return;
  if(b&&!un&&b.dataset.fiores.endsWith("|skip")&&!await ask("Nezapísať tento pohyb do denníka? Znova sa už neponúkne.","Nezapisovať"))return;
  _fioBusy=true;(s||b).disabled=true;
  try{
    if(s){toast("Sťahujem z banky…",40000);const j=await bankPost("sync");if(j.state)Object.assign(FIO,j.state);
      const m=[j.added&&`nové: ${j.added}`,j.matched&&`spárované: ${j.matched}`,j.pending&&`na potvrdenie: ${j.pending}`].filter(Boolean);
      toast(j.later?`Sťahovať sa začne od ${fdate(j.later)}.`:m.length?"Stiahnuté – "+m.join(", ")+".":"Žiadne nové platby.",5000);}
    else if(un){await bankPost("unlink",{id:un});toast("Spárovanie je zrušené.");}
    else{const[id,act,tx]=b.dataset.fiores.split("|");await bankPost("resolve",{id,act,tx});toast(act==="link"?"Spárované.":act==="new"?"Zapísané do denníka.":"Pohyb sa nezapíše.");}
  }catch(e){if(s&&e.code&&String(e.code).startsWith("fio_")&&e.code!=="fio_wait")FIO.err=e.message;toast(e.message,7000);}
  _fioBusy=false;render();
},true);
