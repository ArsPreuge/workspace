/* ===== Pomocníci: formát dátumov a súm, štítky (chip), mená a avatary, bublina (toast), potvrdzovacie okno (ask), prevod starých záznamov (norm).
   Časť spoločného programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/10-pomocnici.js. Nie je to samostatný skript. ===== */
/* ================= helpers ================= */
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nf2=new Intl.NumberFormat("sk-SK",{style:"currency",currency:"EUR",minimumFractionDigits:2,maximumFractionDigits:2});
const nf0=new Intl.NumberFormat("sk-SK",{style:"currency",currency:"EUR",maximumFractionDigits:0});
const HIDE_AMT=!!(window.ARSP&&ARSP.hideAmounts);   /* prístupy: sumy platieb skryté – server ich neposiela, tu sa každá suma rozmaže (značka \u2063, pozri accBlur) */
const eur=n=>HIDE_AMT?"\u20638 888,88 €":nf2.format(Number(n)||0), eur0=n=>HIDE_AMT?"\u20638 888 €":nf0.format(Number(n)||0);
/* sumy v poliach bočného panela (od 2.2.51, želanie majiteľa): v pokoji „4 500 €“ alebo „258,62 €“, pri písaní len číslo. moneyIn číta napísané aj vložené („4 500“, „4.500 €“, „1 234,50 €“, „1,234.50“) → číslo, "" → null, nezrozumiteľné → NaN */
const moneyOut=n=>n==null||n===""||!isFinite(n)?"":Number.isInteger(+n)?eur0(n):eur(n);
const pctOut=n=>n==null||n===""||!isFinite(n)?"":(+n).toLocaleString("sk-SK",{maximumFractionDigits:2})+"\u00a0%";   /* percentá rovnako (od 2.2.57): „20 %“ */
function moneyIn(s){s=String(s==null?"":s).replace(/\u2212/g,"-").replace(/€|%|eur[oa]?/gi,"").replace(/[\s'’]/g,"").replace(/,-+$/,"");if(!s)return null;if(!/^-?[\d.,]*\d[.,]?$/.test(s))return NaN;
  const d=Math.max(s.lastIndexOf("."),s.lastIndexOf(",")),c=s[d];
  if(d>=0){const one=s.indexOf(c)===d,both=s.includes(".")&&s.includes(","),g=/^-?[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(s);   /* „4.500“ aj „1.234.567“ sú tisícky */
    if(!one&&!g)return NaN;s=g&&!both?s.replace(/[.,]/g,""):s.slice(0,d).replace(/[.,]/g,"")+"."+s.slice(d+1);}
  return Math.round(parseFloat(s)*100)/100;}
const pad=n=>String(n).padStart(2,"0");
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today=()=>iso(new Date());
const addDays=(s,n)=>{const d=new Date(s+"T12:00:00");d.setDate(d.getDate()+n);return iso(d);};
const fdate=d=>{if(!d)return"";const[y,m,dd]=d.split("-");return`${+dd}. ${+m}. ${y}`;};
const fdateS=d=>{if(!d)return"";const[y,m,dd]=d.split("-");return y===String(new Date().getFullYear())?`${+dd}. ${+m}.`:`${+dd}. ${+m}. ${y}`;};
/* rozsah dátumov ako text (od 2.2.22, želanie majiteľa – bez opakovania mesiaca a roka): „29. – 30. 10. 2027“ · „29. 10. – 5. 11. 2027“ · „30. 12. 2027 – 2. 1. 2028“; short = bez aktuálneho roka ako fdateS.
   Jediné miesto, kde sa rozsah skladá – nikde ho nepísať ručne; chýbajúci začiatok alebo koniec = „do …“ / „od …“ */
const frange=(a,b,short)=>{const F=short?fdateS:fdate;if(!a||!b)return a?"od "+F(a):b?"do "+F(b):"";if(a===b)return F(a);
  const[y,m,d]=a.split("-"),[y2,m2]=b.split("-");return(y!==y2?fdate(a):m!==m2?`${+d}. ${+m}.`:`${+d}.`)+" – "+(y!==y2?fdate(b):F(b));};
const daysTo=d=>d?Math.round((new Date(d+"T12:00:00")-new Date(today()+"T12:00:00"))/864e5):null;
const rid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36);
const get=(e,id)=>id?(S.d[e].find(x=>x.id===id)||((S.stub&&S.stub[e])||[]).find(x=>x.id===id)||null):null;   /* menovky (prístupy) len na mená */
const ttl=(e,r)=>r?(r[ENT[e].title]||"Bez názvu"):"";
const meId=()=>S.me&&S.me.id||null;
const optL=(o,k)=>(OPT[o].find(x=>x[0]===k)||[k,k||""])[1];
const optC=(o,k)=>(OPT[o].find(x=>x[0]===k)||[0,0,GRAY])[2];
const chip=(o,k)=>k?`<span class="chip"><i style="background:${optC(o,k)}"></i>${esc(optL(o,k))}</span>`:"";
/* štítok stavu v hlavičke grantu a podujatia: kto smie upravovať, klikne a vyberie nový stav (od 2.1.11, stMenu v 30-kostra.js) */
/* štítok je v každom stave rovnako široký (podľa najdlhšieho názvu), aby ponuka pod ním mohla mať presne jeho šírku (od 2.3.11, želanie majiteľa) */
const stLab=(o,t)=>`<span class="stl" data-w="${esc((OPT[o]||[]).reduce((m,x)=>x[1].length>m.length?x[1]:m,""))}">${t}</span>`;
const stChip=(o,e,r)=>S.readOnly||!accEditRec(e,r)?chip(o,r.status):`<button type="button" class="chip" data-stpick="${e}:${esc(r.id)}:${o}" aria-haspopup="menu" title="Zmeniť stav">${r.status?`<i style="background:${optC(o,r.status)}"></i>${stLab(o,esc(optL(o,r.status)))}`:`<i style="background:var(--line)"></i>${stLab(o,"Nastaviť stav")}`}</button>`;
/* ----- čas podujatia (od 2.2.19, želanie majiteľa): time = začiatok, timeTo = koniec (v deň dateTo, inak v ten istý deň), oba ako text „17:00“ (od 2.2.21 s dvojbodkou, staré „17.00“ sa tak ukážu a neprepisujú sa), dajú sa vynechať.
   Do 2.2.18 bol v time jeden text, napr. „17.00 – 23.00“. Rozdelí sa za behu a do nového tvaru sa uloží až pri úprave termínu; čo sa nedá prečítať jednoznačne
   (slová, rozsah pri viacdňovom podujatí), ostáva v raw a ukazuje sa tak, ako je. To isté robí arsp_mcp_ev_times v inc/mcp.php. ----- */
const evClock=v=>{const m=/^(\d{1,2})(?:[.:,]?(\d{2}))?\s*(?:h|hod\.?)?$/i.exec(String(v||"").trim());return m&&+m[1]<24&&+(m[2]||0)<60?(+m[1]||"00")+":"+(m[2]||"00"):"";};
const evMulti=e=>!!(e.date&&e.dateTo&&e.dateTo!==e.date);
function evTimes(e){
  const T=String(e.time||"").trim(),U=String(e.timeTo||"").trim(),b=evClock(U)||U,a=evClock(T);
  if(!T||a)return{a,b,raw:""};
  if(!U&&!evMulti(e)){const p=T.replace(/^od\s+/i,"").split(/\s*[–—-]\s*|\s+do\s+/i).map(evClock);if(p.length===2&&p[0]&&p[1])return{a:p[0],b:p[1],raw:""};}
  return{a:"",b,raw:T};}
const evH="\u00a0h",evRaw=t=>t.raw+(/\d$/.test(t.raw)?evH:"");
/* len hodiny: „17:00 – 23:00 h“, pri viacdňovom „od 17:00 h do 23:00 h“ */
function evHours(e){const t=evTimes(e),m=evMulti(e);
  return t.raw?evRaw(t)+(t.b?" do "+t.b+evH:""):t.a&&t.b&&!m?t.a+" – "+t.b+evH:[t.a?(m?"od ":"")+t.a+evH:"",t.b?"do "+t.b+evH:""].filter(Boolean).join(" ");}
/* celý termín ako text: „29. 10. 2027, 17:00 – 23:00 h“, viacdňový „29. – 30. 10. 2027“, s časom „29. 10. o 17:00 – 30. 10. 2027 o 23:00“ */
function evWhen(e){const t=evTimes(e);if(!e.date)return evHours(e);
  if(evMulti(e)){const r=frange(e.date,e.dateTo);if(t.raw)return r+", "+evHours(e);if(!t.a&&!t.b)return r;
    const[y,m,d]=e.date.split("-");return(y===e.dateTo.slice(0,4)?`${+d}. ${+m}.`:fdate(e.date))+(t.a?" o "+t.a:"")+" – "+fdate(e.dateTo)+(t.b?" o "+t.b:"");}
  const h=evHours(e);return fdate(e.date)+(!h?"":t.raw||(t.a&&t.b)?", "+h:t.a?" o "+h:" "+h);}
const pcolor=id=>(get("projects",id)||{}).color||GRAY;
const pdot=id=>{const p=get("projects",id);return p?`<span class="row" style="gap:6px;flex-wrap:nowrap"><i class="dot" style="background:${esc(p.color||GRAY)}"></i><span class="cut">${esc(p.name||"Bez názvu")}</span></span>`:"";};
const sum=(a,f)=>a.reduce((s,x)=>s+(+f(x)||0),0);
const baseCats=()=>(S.settings.cats&&S.settings.cats.length)?S.settings.cats:DEF_CATS;
const cats=()=>{const a=[...baseCats()];const add=c=>{c=(c||"").trim();if(c&&!a.includes(c))a.push(c);};(S.d.ledger||[]).forEach(x=>add(x.category));(S.d.events||[]).forEach(e=>(e.sections||[]).forEach(add));return a;};
const ttypes=()=>(S.settings.ttypes&&S.settings.ttypes.length)?S.settings.ttypes:DEF_TTYPES;
const isDone=t=>t.status==="hotove";
const pct=(a,b)=>b?Math.round(a/b*100):0;
function rel(ts){if(!ts)return"";const m=Math.round((Date.now()-ts)/6e4);if(m<1)return"práve teraz";if(m<60)return`pred ${m} min`;const h=Math.round(m/60);if(h<24)return`pred ${h} h`;const d=Math.round(h/24);if(d===1)return"včera";if(d<7)return`pred ${d} dňami`;return fdate(iso(new Date(ts)));}
function personName(v){if(!v)return"";if(v[0]==="~")return v.slice(1);if(v.startsWith("c:")){const c=get("contacts",v.slice(2));return c?(c.name||"Bez mena"):"Kontakt";}const lc=typeof contactOfUser==="function"&&v.startsWith("wp_")?contactOfUser(v):null;if(lc&&lc.name)return lc.name;   /* prepojený kontakt → meno z kontaktu (s diakritikou) */
  const p=S.people[v];if(p&&p.name)return p.name;if(S.me&&v===S.me.id)return S.me.name||"Vy";return"Člen tímu";}
function avatar(v){if(v&&v.startsWith("c:")){const c=get("contacts",v.slice(2)),u=c&&ctUserId(c);v=u||"";}const p=v&&v[0]!=="~"&&S.people[v];return p&&p.avatarUrl?`<img class="av sm" alt="" src="${esc(p.avatarUrl)}">`:"";}
/* pridelený človek (úlohy, podklady, marketing) sa od 2.0.97 ukazuje len iniciálami v krúžku – celé meno je v bublinke pri myši */
const initials=n=>{const p=String(n||"").replace(/[()"„“]/g," ").trim().split(/\s+/).filter(Boolean);return p.length?((p[0][0]||"")+(p.length>1?(p[p.length-1][0]||""):"")).toUpperCase():"";};
function iniBadge(v){const n=personName(v);return n?`<span class="avi" title="${esc(n)}" aria-label="${esc(n)}">${esc(initials(n))}</span>`:"";}
function who(v){return iniBadge(v);}
function bar(val,max,color,val2){const p=Math.min(pct(val,max),100),p2=val2?Math.min(pct(val+val2,max),100):0;return`<div class="bar">${val2?`<i class="b2" style="width:${p2}%"></i>`:""}<i class="${pct(val,max)>100?"over":""}" style="width:${p}%;${color?`background:${esc(color)}`:""}"></i></div>`;}
function dueHtml(d,done){if(!d)return"";const n=daysTo(d);if(!done&&n<0)return`<span class="late">${fdateS(d)}</span>`;if(!done&&n===0)return`<span class="late">dnes</span>`;if(n===1)return"zajtra";return fdateS(d);}
function toast(msg,ms){document.querySelectorAll(".toast").forEach(t=>t.remove());const el=document.createElement("div");el.className="toast";el.setAttribute("role","status");el.textContent=msg;el.onclick=()=>el.remove();document.body.appendChild(el);setTimeout(()=>el.remove(),ms||3200);}
function ask(msg,okLabel,noLabel){return new Promise(res=>{const L=$("#layer2");L.innerHTML=`<div class="scrim"><div class="modal" role="alertdialog" aria-modal="true"><p>${esc(msg)}</p><div class="row" style="justify-content:flex-end"><button class="btn" data-a="0">${esc(noLabel||"Zrušiť")}</button><button class="btn pri" data-a="1">${esc(okLabel||"Potvrdiť")}</button></div></div></div>`;const done=v=>{L.innerHTML="";res(v);};L.querySelectorAll("[data-a]").forEach(b=>b.onclick=()=>done(b.dataset.a==="1"));L.querySelector('[data-a="1"]').focus();});}

/* normalize older records (v1 of the app) */
const MAP={pstat:{bezi:"prebieha",ukonceny:"dokoncene",pozastaveny:"pozastavene"},tstat:{todo:"inbox",doing:"rozpracovane",done:"hotove"},prio:{vysoka:"urgentne",bezna:"normalne"}};
function norm(e,o){
  if(e==="projects"){o.status=MAP.pstat[o.status]||o.status||"priprava";if(!o.lead&&o.leadText)o.lead="~"+o.leadText;}
  if(e==="tasks"){o.status=MAP.tstat[o.status]||o.status||"inbox";o.priority=MAP.prio[o.priority]||o.priority;if(!o.assignee&&o.assigneeText)o.assignee="~"+o.assigneeText;}
  if(e==="events"&&o.grantId&&!Array.isArray(o.grantIds)){o.grantIds=[o.grantId];}
  if(e==="ledger"){if(!o.docNo&&o.doc)o.docNo=o.doc;o.type=o.type||"vydavok";o.account=o.account||"banka";}
  return o;
}

