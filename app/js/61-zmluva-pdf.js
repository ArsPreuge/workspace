/* ===== Zmluva ako PDF (od 2.3.71) – poskladá PDF zo znenia v editore a stráži, aby pri platbe bola len jedna platná zmluva.
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/61-zmluva-pdf.js. Nie je to samostatný skript. ===== */
/* Knižnica pdfmake a písmo Liberation Serif (rovnaké šírky ako Times New Roman) sú v app/pdf/ a stiahnu sa až pri prvom PDF. Všetko sa robí v prehliadači, nič sa neposiela von. */
let _pdfmake=null;
function loadPdfMake(){if(_pdfmake)return _pdfmake;_pdfmake=new Promise((res,rej)=>{const s=document.createElement("script");s.src=ARSP.pdf+"pdfmake.min.js?v=0.2.20";
  s.onload=()=>window.pdfMake?res(window.pdfMake):rej(new Error("pdfmake"));s.onerror=()=>{_pdfmake=null;s.remove();rej(new Error("pdfmake"));};document.head.appendChild(s);});return _pdfmake;}
/* znenie → obsah pre pdfmake; vzhľad (tučné, zarovnanie, medzery) sa berie z toho, čo vidno v editore */
function ctPdfContent(body){
  const win=body.ownerDocument.defaultView,cs=n=>win.getComputedStyle(n),pt=v=>(parseFloat(v)||0)*.75;
  const BLOCK=/^(P|DIV|H[1-6]|OL|UL|LI|TABLE|BLOCKQUOTE|SECTION|ARTICLE)$/,isB=n=>n.nodeType===1&&BLOCK.test(n.tagName),hasB=n=>[...n.childNodes].some(isB);
  const runs=(n,u,out)=>{   /* text s formátovaním */
    if(n.nodeType===3){const t=n.nodeValue.replace(/[ \t\r\n]+/g," ");if(!t)return;const c=cs(n.parentElement);out.push(Object.assign({text:t,fontSize:pt(c.fontSize)},(parseInt(c.fontWeight)||400)>=600?{bold:true}:{},c.fontStyle==="italic"?{italics:true}:{},u?{decoration:"underline"}:{}));return;}
    if(n.nodeType!==1)return;if(n.tagName==="BR"){out.push({text:"\n"});return;}
    const uu=u||/underline/.test(cs(n).textDecorationLine||"");n.childNodes.forEach(x=>runs(x,uu,out));};
  const tidy=a=>{   /* medzery na začiatku a konci riadkov, posledný zlom riadka */
    a=a.map(x=>Object.assign({},x));let st=true;for(const x of a){if(x.text==="\n"){st=true;continue;}if(st)x.text=x.text.replace(/^ +/,"");if(x.text)st=/ $/.test(x.text);}
    for(let i=1;i<a.length;i++){const m=/^[.,;:!?)“]+/.exec(a[i].text);if(m&&a[i-1].text&&!/\s$/.test(a[i-1].text)){a[i-1].text+=m[0];a[i].text=a[i].text.slice(m[0].length);}}   /* bodka za tučným textom – pri zarovnaní do bloku by pred ňou vznikla medzera */
    a=a.filter(x=>x.text);if(a.length&&a[a.length-1].text==="\n")a.pop();return a;};
  const para=(nodes,el)=>{const out=[];nodes.forEach(x=>runs(x,/underline/.test(cs(el).textDecorationLine||""),out));const t=tidy(out),al=cs(el).textAlign;
    return{text:t.length?t:" ",alignment:/^(center|right|justify)$/.test(al)?al:"left"};};
  const kids=el=>{const out=[];let buf=[];const flush=()=>{if(buf.some(x=>x.nodeType===1||x.nodeValue.trim())){out.push({b:para(buf,el),t:0,e:0});}buf=[];};
    el.childNodes.forEach(n=>{if(isB(n)){flush();out.push(...block(n));}else buf.push(n);});flush();return out;};
  /* medzery medzi odsekmi sa v prehliadači prekrývajú (platí väčšia), v PDF sa sčítavajú – horná sa preto o spodnú pred ňou skráti */
  const stack=a=>{let prev=0;return a.map(x=>{const m=[0,Math.max(0,x.t-prev),0,x.e];prev=x.e;x.b.margin=m;return x.b;});};
  const block=el=>{const c=cs(el),t=pt(c.marginTop),e=pt(c.marginBottom),T=el.tagName;
    if(T==="OL"||T==="UL"){const L=[...el.children].map(li=>{const k=stack(hasB(li)?kids(li):[{b:para([...li.childNodes],li),t:0,e:0}]);return{stack:k,margin:[0,0,0,pt(cs(li).marginBottom)]};});
      return L.length?[{b:Object.assign({fontSize:pt(c.fontSize)},T==="OL"?{ol:L,start:el.start||1}:{ul:L}),t,e}]:[];}
    if(T==="TABLE"){const R=[...el.rows];if(!R.length)return[];const n=Math.max(...R.map(r=>r.cells.length)),sg=el.classList.contains("sg");
      const B=R.map(r=>{const o=[...r.cells].map(d=>({stack:stack(hasB(d)?kids(d):[{b:para([...d.childNodes],d),t:0,e:0}]),margin:[0,pt(cs(d).paddingTop),0,pt(cs(d).paddingBottom)]}));while(o.length<n)o.push({text:""});
        [...r.cells].forEach((d,i)=>{const m=d.querySelector("img.ctpod");if(m){const w=pt(m.style.width)/.75,h=pt(m.style.height)/.75;o[i].stack.unshift({image:m.src,width:w,height:h,relativePosition:{x:(470.4/n-w)/2,y:11-h}});}});return o;});   /* podpis nad čiarou, nezaberá miesto (od 2.3.80) */
      return[{b:{table:{widths:Array.from({length:n},(_,i)=>el.classList.contains("st")&&!i&&n>1?105:"*"),body:B,dontBreakRows:true},layout:"noBorders",unbreakable:sg},t,e}];}
    if(hasB(el)){const k=kids(el);if(k.length){k[0].t=Math.max(k[0].t,t);k[k.length-1].e=Math.max(k[k.length-1].e,e);}return k;}
    const p=para([...el.childNodes],el);if(/^H/.test(T))p.headlineLevel=1;return[{b:p,t,e}];};
  return stack(kids(body));
}
async function ctPdf(doc,title){
  const lib=await loadPdfMake(),u=location.origin+ARSP.pdf+"LiberationSerif-";
  const def={pageSize:"A4",pageMargins:[62.4,62.4,62.4,62.4],info:{title,creator:"Workspace Ars Preuge"},
    defaultStyle:{font:"Serif",fontSize:11.5,lineHeight:1.17},content:ctPdfContent(doc.body),
    pageBreakBefore:(n,next)=>n.headlineLevel===1&&!next.length};   /* nadpis článku neostane sám dolu na strane */
  return await new Promise((res,rej)=>{const tm=setTimeout(()=>rej(new Error("pdf timeout")),45000);
    try{lib.createPdf(def,null,{Serif:{normal:u+"Regular.ttf",bold:u+"Bold.ttf",italics:u+"Italic.ttf",bolditalics:u+"BoldItalic.ttf"}}).getBlob(b=>{clearTimeout(tm);res(b);});}catch(e){clearTimeout(tm);rej(e);}});
}
/* Pri platbe je vždy jedna platná zmluva, súborom (aj na Google Disku) je len podpísaný sken (želanie majiteľa). V poli contract platby:
   body = uložené znenie (nepodpísaná zmluva nie je súbor, PDF sa z nej poskladá pri stiahnutí), signed = [podpísaný originál],
   redo = po podpise sa opravovala a čaká na nový podpis; dovtedy je starý originál označený „Neplatná“. Nový originál nahradí starý, ten ide na Disku do koša. */
const ctC=r=>r&&r.contract&&typeof r.contract==="object"?r.contract:{};
const ctDocs=r=>(r&&r.docs||[]).filter(d=>d&&d.asset&&d.kind==="zmluva");
/* do 2.3.70 sa nepodpísaná zmluva ukladala medzi doklady ako Word */
const ctOld=r=>{const C=ctC(r);return C.body||C.signed||(ctPrep(r)&&!C.done)?null:ctDocs(r).filter(d=>/^Zmluva o dielo .*\.doc$/i.test(d.orig||d.name||"")).pop()||null;};
const ctSig=r=>{const s=ctC(r).signed;return Array.isArray(s)?ctDocs(r).filter(d=>s.includes(d.asset)):[];};
const ctDraft=r=>{const C=ctC(r);return!!(C.done&&C.body&&(C.redo||!ctSig(r).length));};   /* uložené znenie čaká na podpis */
const ctWait=r=>ctDraft(r)||!!(ctPrep(r)&&!ctC(r).done);
const ctTag=(r,d)=>ctSig(r).includes(d)?(ctWait(r)?"Neplatná":"Podpísaná"):"";
/* pred nahratím súboru do riadka Zmluva: je to podpísaný originál? */
async function ctAskSigned(id){const r=get("ledger",id);if(!r||r._masked)return null;const w=ctOld(r),old=[w,...ctSig(r)].filter(Boolean);if(!old.length&&!ctWait(r))return null;
  if(!await ask("Je to podpísaná zmluva? Nahradí tú, ktorá je teraz pri platbe.","Áno, nahradiť","Nie, len pridať"))return null;
  return{old:old.map(d=>d.asset),body:w?await ctLoad(w):""};}   /* znenie zo staršieho Wordu si odložiť, aby sa dalo opraviť aj po podpise */
async function ctSetSigned(id,A,out){const r=get("ledger",id);if(!r)return;const old=(r.docs||[]).filter(d=>A.old.includes(d.asset));
  const ok=await upd("ledger",id,{docs:(r.docs||[]).filter(d=>!old.includes(d)),contract:Object.assign({},ctC(r),A.body?{body:A.body}:{},{done:ctC(r).done||Date.now(),redo:false,signed:out.map(d=>d.asset).filter(Boolean)})});
  if(ok===false)return;docGone("ledger",id,old);if(DW&&DW.id===id)drawerRefresh(true);toast("Podpísaná zmluva je pri platbe.");}
/* Word z pripravenej zmluvy (do 2.3.70) sa po načítaní aplikácie zmení na znenie „na podpis“ a z dokladov aj z Disku odíde do koša; iné súbory sa nemenia */
async function ctTidy(){if(S.readOnly)return;for(const r of S.d.ledger||[]){const d=ctPrep(r)&&!r._masked&&accEditRec("ledger",r)?ctOld(r):null;if(!d)continue;const body=await ctLoad(d);if(!body)continue;
  const now=get("ledger",r.id);if(!now||ctOld(now)!==d&&(ctOld(now)||{}).asset!==d.asset)continue;
  if(await upd("ledger",r.id,{docs:(now.docs||[]).filter(x=>x.asset!==d.asset),contract:Object.assign({},ctC(now),{body})})!==false)docGone("ledger",r.id,[d]);}}
/* znenie z Wordu, ktorý uložila aplikácia do 2.3.70 (je to stránka HTML; skutočný Word sa neotvorí) */
async function ctLoad(d){
  try{const r=await fetch(ARSP_BLOB+d.asset);if(!r.ok)return"";const t=await r.text();if(!/^\uFEFF?\s*<!doctype html>/i.test(t)||!t.includes("<title>Zmluva o dielo</title>"))return"";
    return ctBodyClean(new DOMParser().parseFromString(t,"text/html").body.innerHTML);}
  catch(e){console.error(e);return"";}
}
const ctBodyClean=b=>{const h=document.implementation.createHTMLDocument("");h.body.innerHTML=b;return ctClean(h.body);};
