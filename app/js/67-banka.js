/* ===== Banka: platby stiahnuté z Fio banky (od 2.1.78) – tlačidlo na stiahnutie, záložka „Z banky“ vo Financiách, karta v platbe.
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
      ${can?`<div class="row"><button class="btn sm" data-fiores="${id}|new">Zapísať ako novú</button><button class="btn ghost sm" data-fiores="${id}|skip">Nezapisovať</button></div>`:""}</div>`;};
  return`<div class="stack">`+(W.length?`<div class="panel"><h2>Nie je už zapísaná?</h2>${W.map(wait).join("")}</div>`:"")
    +(F.length?`<div class="panel"><h2>Nepriradené</h2><ul class="items">${F.map(x=>`<li data-open="ledger:${esc(x.id)}"><span class="meta">${fdateS(x.date)}</span><span class="t">${esc(x.desc||"Platba")}</span>${bankAmt(x)}</li>`).join("")}</ul></div>`:"")+"</div>";
}
/* karta v platbe: čo o nej vie banka (len na čítanie) */
function bankCard(r){
  const b=r.bank;if(!b)return"";
  const L=[["Protistrana",b.name],["Účet",b.acc],["VS",b.vs],["KS",b.ks],["ŠS",b.ss],["Správa",b.msg],["Druh",b.kind]].filter(x=>x[1]);
  return L.length?`<section class="dcard"><h3>${DI.coins}Z banky</h3><div class="props cprops lview" style="margin:0">${L.map(([l,v])=>`<label>${l}</label><div class="pv">${esc(v)}</div>`).join("")}</div></section>`:"";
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
  const s=t.closest("[data-fiosync]"),b=t.closest("[data-fiores]");if(!s&&!b)return;
  ev.preventDefault();ev.stopImmediatePropagation();if(_fioBusy)return;
  if(b&&b.dataset.fiores.endsWith("|skip")&&!await ask("Nezapísať tento pohyb do denníka? Znova sa už neponúkne.","Nezapisovať"))return;
  _fioBusy=true;(s||b).disabled=true;
  try{
    if(s){toast("Sťahujem z banky…",40000);const j=await bankPost("sync");if(j.state)Object.assign(FIO,j.state);
      const m=[j.added&&`nové: ${j.added}`,j.matched&&`spárované: ${j.matched}`,j.pending&&`na potvrdenie: ${j.pending}`].filter(Boolean);
      toast(j.later?`Sťahovať sa začne od ${fdate(j.later)}.`:m.length?"Stiahnuté – "+m.join(", ")+".":"Žiadne nové platby.",5000);}
    else{const[id,act,tx]=b.dataset.fiores.split("|");await bankPost("resolve",{id,act,tx});toast(act==="link"?"Spárované.":act==="new"?"Zapísané do denníka.":"Pohyb sa nezapíše.");}
  }catch(e){if(s&&e.code&&String(e.code).startsWith("fio_")&&e.code!=="fio_wait")FIO.err=e.message;toast(e.message,7000);}
  _fioBusy=false;render();
},true);
