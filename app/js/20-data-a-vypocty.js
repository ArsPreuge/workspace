/* ===== Ukladanie údajov (add, upd, del, saveSettings), načítanie (boot) a výpočty: zostatky, čerpanie grantov a projektov, termíny (agenda).
   Časť spoločného programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/20-data-a-vypocty.js. Nie je to samostatný skript. ===== */
/* ================= data layer ================= */
async function write(fn){
  if(S.readOnly){toast("Máte len prístup na čítanie.");return false;}
  try{await fn();return true;}
  catch(e){
    if(e&&e.code==="invalid_argument"){toast("Zmena sa neuložila – nemáte právo upravovať, alebo je záznam príliš veľký.");}
    else if(e&&e.code==="quota_exceeded")toast("Databáza je plná. Zmažte staré záznamy.");
    else if(e&&e.code==="resource_exhausted")toast("Príliš veľa zmien naraz. Skúste to o chvíľu.");
    else toast("Zmenu sa nepodarilo uložiť. Skúste to znova.");
    return false;
  }
}
async function add(e,data){
  if(!accEdit(e)||(ACC&&((ENT[e]&&ENT[e].col)||e)==="tasks"&&!accTaskEdit(data))){accDeny();return null;}   /* nová úloha musí patriť k niečomu, čo smie upravovať */
  const t=Date.now(),doc=Object.assign({createdAt:t,updatedAt:t},meId()?{createdBy:meId(),updatedBy:meId()}:{},data);
  let id=null;
  const ok=await write(async()=>{
    if(db){const ref=db.collection(ENT[e].col).doc();id=ref.id;await ref.set(doc);}
    else{id=rid();S.d[e].push(Object.assign({id},doc));render();}
  });
  return ok?id:null;
}
function upd(e,id,patch){
  if(!accEditRec(e,get(e,id)))return Promise.resolve(accDeny());
  patch=Object.assign({},patch,{updatedAt:Date.now()},meId()?{updatedBy:meId()}:{});
  return write(async()=>{
    if(db)await db.doc(ENT[e].col+"/"+id).update(patch);
    else{Object.assign(get(e,id),patch);render();}
  });
}
function del(e,id){
  if(!accEditRec(e,get(e,id)))return Promise.resolve(accDeny());
  return write(async()=>{
    if(db)await db.doc(ENT[e].col+"/"+id).delete();
    else{S.d[e]=S.d[e].filter(x=>x.id!==id);render();}
  });
}
function saveSettings(patch){
  if(ACC&&Object.keys(patch).some(k=>!({zbOrder:["podujatia"],cats:["podujatia","financie"],roleTags:["kontakty"],projOrder:["projekty"]}[k]||[]).some(accEditA)))return Promise.resolve(accDeny());   /* rovnaké pravidlo ako na serveri (arsp_acc_settings_keys) */
  const next=Object.assign({},S.settings,patch);
  /* posiela sa len to, čo sa zmenilo (od 2.1.62) – zmena z okna so staršími údajmi neprepíše ostatné nastavenia, napr. poradie projektov */
  return write(async()=>{if(db){const d=db.doc("settings/main");if((await d.get()).exists)await d.update(patch);else await d.set(next);}else{S.settings=next;render();}});
}

let peopleT=null;
function refreshPeople(){
  if(!user)return;clearTimeout(peopleT);
  peopleT=setTimeout(async()=>{
    const ids=new Set();
    const addv=v=>{if(v&&v[0]!=="~")ids.add(v);};
    S.d.tasks.forEach(t=>addv(t.assignee));["projects","grants","events"].forEach(e=>S.d[e].forEach(x=>addv(x.lead)));
    KEYS.forEach(e=>S.d[e].forEach(x=>{addv(x.updatedBy);addv(x.createdBy);}));
    if(!ids.size)return;
    const ps=await user.profiles([...ids]);let ch=false;
    for(const id in ps){const o=S.people[id];if(!o||o.name!==ps[id].name||o.avatarUrl!==ps[id].avatarUrl)ch=true;}
    S.people=Object.assign({},S.people,ps);if(ch)render();
  },150);
}

/* zmeny dát (načítanie, zmeny od kolegov, vlastné uloženie) sa prekreslia raz za snímku obrazovky – pri štarte prišlo ~18 zbierok = 18 prekreslení (od 2.0.24) */
let _rq=0;
function renderSoon(){if(_rq)return;_rq=(window.requestAnimationFrame||setTimeout)(()=>{_rq=0;render();});}
async function boot(){
  const now=new Date();S.cal={y:now.getFullYear(),m:now.getMonth()};
  {let hv=hashView()||"prehlad",lk=(window.ARSP&&ARSP.link)||null,st=null;try{st=history.state;}catch(_){}   /* lk = adresa jedného grantu, podujatia alebo projektu, server k nej našiel záznam */
    if(!accView(hv)){if(lk)setTimeout(()=>toast("Na túto časť nemáte prístup. Požiadajte správcu o rozšírenie prístupu.",6000),0);hv="prehlad";lk=null;}
    S.view=hv;histTo((st&&st.n)||0);if(lk){S.view=lk.view;S.id=lk.id||null;}
    try{history.replaceState({n:S.hist.length,v:S.view,id:S.id||null},"",lk?undefined:urlFor(hv));}catch(_){}}
  render();
  const C=window.claude;const use=n=>(C&&typeof C.use==="function")?C.use(n):Promise.resolve(null);
  [db,user,dl,assets,mcp]=await Promise.all([use("db"),use("user"),use("downloads"),use("assets"),use("mcp")]);
  if(user){S.me=await user.me();const can=await user.can("data.write");if(can===false)S.readOnly=true;}
  if(db){
    S.live=true;let pending=KEYS.length+1;
    const done=()=>{if(pending>0&&--pending===0){S.loading=false;setTimeout(ctTidy,2500);}};
    KEYS.forEach(e=>db.collection(ENT[e].col).onSnapshot(snap=>{
      const all=snap.docs.map(d=>norm(e,Object.assign({id:d.id},d.data())));
      S.d[e]=all.filter(x=>!x._stub);S.stub=S.stub||{};S.stub[e]=all.filter(x=>x._stub);   /* menovky záznamov mimo rozsahu – nie v zoznamoch */
      done();refreshPeople();loadTeam();renderSoon();
    },err=>{done();if(err&&err.code!=="revoked")toast("Spojenie s databázou sa prerušilo. Obnovte stránku.");render();}));
    db.doc("settings/main").onSnapshot(s=>{S.settings=s.exists?Object.assign({},s.data()):{};done();renderSoon();},()=>{done();});
  }else S.loading=false;
  render();
}
/* ================= computations ================= */
function ledgerCalc(){
  const list=[...S.d.ledger].sort((a,b)=>(a.date||"").localeCompare(b.date||"")||(a.createdAt||0)-(b.createdAt||0));
  let bank=+S.settings.openBank||0,cash=+S.settings.openCash||0;const seq={},map={};
  list.forEach(x=>{
    const y=(x.date||"").slice(0,4)||"—";seq[y]=(seq[y]||0)+1;
    const moves=x.state!=="barter"&&x.paid!==false;const s=(x.type==="prijem"?1:-1)*(+x.amount||0);
    if(moves){if(x.account==="hotovost")cash+=s;else bank+=s;}
    map[x.id]={seq:seq[y],bank,cash};
  });
  return{map,bank,cash,list};
}
/* grant, ktorý položku financuje ako spolufinancovanie (staré záznamy: začiarknuté „cofin“ = spolufinancovanie vlastného grantu) */
const cofinG=x=>x.cofinGrantId||(x.cofin?x.grantId||"":"");
/* platba patrí k rozpočtovej položke, len kým je pri jej grante (od 2.1.20): po presune platby do iného grantu jej môže ostať staré lineId – to sa nepočíta */
const onLine=(x,l)=>!!l&&x.lineId===l.id&&((!x.grantId&&!cofinG(x))||x.grantId===l.grantId||cofinG(x)===l.grantId);
const lineOfG=(x,g)=>{const l=x.lineId?get("lines",x.lineId):null;return l&&l.grantId===g.id&&onLine(x,l)?l:null;};
/* príjem rozdelený na viac grantov (od 2.3.36, želanie majiteľa): grantId je hlavný grant, ďalšie sú v poli grantSplit [{g: id grantu, a: suma}]; hlavnému patrí zvyšok platby, súčet teda vždy sedí. Len pri príjme. */
const gSplit=x=>x&&x.type==="prijem"&&Array.isArray(x.grantSplit)?x.grantSplit.filter(s=>s&&s.g):[];
const gRest=x=>Math.round(((+x.amount||0)-sum(gSplit(x),s=>s.a))*100)/100;
const payGrants=x=>[...new Set([x.grantId,...gSplit(x).map(s=>s.g)].filter(Boolean))];
const gShare=(x,id)=>gSplit(x).length?Math.round(((x.grantId===id?gRest(x):0)+sum(gSplit(x).filter(s=>s.g===id),s=>s.a))*100)/100:x.grantId===id?+x.amount||0:0;   /* koľko z platby patrí grantu */
const gShareTd=(x,id)=>gSplit(x).length?`<span title="Časť platby ${eur(x.amount||0)}">${eur(gShare(x,id))}</span>`:eur(x.amount||0);
function grantCalc(g){
  const L=S.d.ledger.filter(x=>payGrants(x).includes(g.id)||(x.type!=="prijem"&&cofinG(x)===g.id));let sg=0,sc=0,rec=0;
  let paidG=0,planG=0;
  L.forEach(x=>{const a=+x.amount||0;if(x.type==="prijem")rec+=gShare(x,g.id);else if(cofinG(x)){if(cofinG(x)===g.id)sc+=a;}else{sg+=a;if(x.paid!==false&&x.date)paidG+=a;else planG+=a;}});
  const appr=+g.approved||0;return{L,sg,sc,rec,appr,rest:appr-sg,cofinReq:+g.cofinReq||0,paidG,planG};  /* sg = všetko (aj plánované); paidG = zaplatené, planG = plánované */
}
/* kým grant nie je schválený (od 2.2.4, želanie majiteľa): žiadaná suma je pole grantu, a keď je prázdne, súčet „Z dotácie“ z položiek rozpočtu;
   plán spolufinancovania je zvyšok položiek (celkové náklady − z dotácie, ako stĺpec Spolufin. v Rozpočte). Po schválení sa počíta len zo schválenej sumy – položky sa vtedy už upravujú podľa nej. */
const grantPre=g=>!+g.approved&&!["schvalene","zrealizovane","vyuctovane"].includes(g.status);
const grantLnSum=(g,f)=>Math.round(sum(S.d.lines.filter(l=>l.grantId===g.id),f)*100)/100;
const grantReq=g=>+g.requested||(grantPre(g)?grantLnSum(g,l=>l.fromGrant):0);
const grantCfPlan=g=>grantPre(g)?grantLnSum(g,l=>Math.max(0,(+l.total||0)-(+l.fromGrant||0))):0;
function lineCalc(l){
  const L=S.d.ledger.filter(x=>onLine(x,l)&&x.type!=="prijem");let sg=0,sc=0;
  L.forEach(x=>{if(cofinG(x))sc+=+x.amount||0;else sg+=+x.amount||0;});return{L,sg,sc,spent:sg+sc};
}
function projCalc(p){
  const L=S.d.ledger.filter(x=>x.projectId===p.id);
  const inc=sum(L.filter(x=>x.type==="prijem"),x=>x.amount),exp=sum(L.filter(x=>x.type!=="prijem"),x=>x.amount);
  const T=S.d.tasks.filter(t=>t.projectId===p.id);
  return{L,inc,exp,T,open:T.filter(t=>!isDone(t)).length,done:T.filter(isDone).length};
}
const ACTIVE_G=["priprava","podane","schvalene","zrealizovane"];
/* all dated things → for dashboard & calendar */
function agenda(){
  const out=[];
  S.d.tasks.forEach(t=>{if(t.due)out.push({d:t.due,kind:"task",c:"var(--accent)",txt:t.title||"Úloha",open:"tasks:"+t.id,done:isDone(t),pid:t.projectId,mine:t.assignee&&t.assignee===meId()});});
  S.d.events.forEach(e=>{if(e.date){const tm=evTimes(e),mu=evMulti(e),t0=tm.raw||(mu?tm.a:tm.a&&tm.b?tm.a+" – "+tm.b:tm.a||(tm.b?"do "+tm.b:"")),t1=mu&&tm.b?"do "+tm.b:"",end=e.dateTo&&e.dateTo>e.date?e.dateTo:e.date;let d=e.date,i=0;while(d<=end&&i<40){out.push({d,kind:"event",c:PINK,txt:(e.name||"Podujatie")+(t0&&d===e.date?" · "+t0:t1&&d===e.dateTo?" · "+t1:""),open:"events:"+e.id,done:e.status==="zrealizovane",pid:e.projectId});d=addDays(d,1);i++;}}});
  S.d.events.forEach(e=>{if(e.mktPlan&&Array.isArray(e.mktPlan.items))e.mktPlan.items.forEach(it=>{if(it.date)out.push({d:it.date,kind:"mkt",c:PURPLE,txt:(it.t||"Marketing")+(e.name?" · "+e.name:""),open:"mkt:"+e.id+"~"+it.id,done:!!it.d,pid:e.projectId});});});   /* marketing podujatí (len v Kalendári, dá sa vypnúť) */
  S.d.events.forEach(e=>{if(e.podklady&&Array.isArray(e.podklady.items))e.podklady.items.forEach(it=>{if(it.due)out.push({d:it.due,kind:"pk",c:TEAL,txt:(it.t||"Podklad")+(e.name?" · "+e.name:""),open:"pk:"+e.id+"~"+it.id,done:pkSt(it)==="hotove",pid:e.projectId});});});   /* termíny podkladov podujatí (len v Kalendári) */
  S.d.grants.forEach(g=>{
    const closed=["vyuctovane","nepodporene"].includes(g.status);
    if(g.submitTo)out.push({d:g.submitTo,kind:"grant",c:OCHRE,txt:"Uzávierka: "+(g.name||"grant"),open:"grants:"+g.id,done:closed||g.status!=="napad"&&g.status!=="priprava",pid:g.projectId});
    if(g.realTo)out.push({d:g.realTo,kind:"grant",c:OCHRE,txt:"Koniec realizácie: "+(g.name||"grant"),open:"grants:"+g.id,done:closed,pid:g.projectId});
    if(g.settleDue)out.push({d:g.settleDue,kind:"grant",c:RED,txt:"Vyúčtovanie: "+(g.name||"grant"),open:"grants:"+g.id,done:g.status==="vyuctovane"||g.status==="nepodporene",pid:g.projectId});
  });
  S.d.projects.forEach(p=>{if(p.end&&p.status!=="dokoncene")out.push({d:p.end,kind:"project",c:GREEN,txt:"Koniec projektu: "+(p.name||""),open:"projects:"+p.id,done:false,pid:p.id});});
  return out.sort((a,b)=>a.d.localeCompare(b.d));
}

