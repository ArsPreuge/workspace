/* ===== Vlastný podpis do zmluvy (od 2.3.80) – tlačidlo „Môj podpis“ v okne so znením; obrázok je na serveri len pri účte človeka (inc/podpis.php).
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/61-zmluva-podpis.js. Nie je to samostatný skript. ===== */
/* Podpis je v znení len počas úpravy, tlače a sťahovania (obrázok .ctpod nad čiarou objednávateľa). Do platby sa ukladá znenie bez neho a údaj contract.pod = čí podpis sa má pri otvorení vložiť. */
let _pod=null;
const podReq=(m,b)=>fetch(ARSP.rest+"podpis",{method:m,headers:Object.assign({"X-WP-Nonce":ARSP.nonce},b?{"Content-Type":"application/json"}:{}),credentials:"same-origin",cache:"no-store",body:b?JSON.stringify(b):undefined}).then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.message||"podpis "+r.status);return j;});
async function podGet(){if(!_pod)_pod=await podReq("GET").then(j=>({can:!!j.can,img:/^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(j.img||"")?j.img:""}));return _pod;}
/* obrázok zo súboru: biely papier spriehľadní, prázdne okraje oreže, zmenší */
async function podFile(f){
  const im=new Image(),u=URL.createObjectURL(f);try{await new Promise((s,e)=>{im.onload=s;im.onerror=()=>e(new Error("img"));im.src=u;});}finally{URL.revokeObjectURL(u);}
  const k=Math.min(1,1000/Math.max(im.naturalWidth,im.naturalHeight)),w=Math.max(1,Math.round(im.naturalWidth*k)),h=Math.max(1,Math.round(im.naturalHeight*k));
  const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d");x.drawImage(im,0,0,w,h);const d=x.getImageData(0,0,w,h),a=d.data;
  const solid=[0,w-1,(h-1)*w,h*w-1].every(i=>a[i*4+3]>250);let x0=w,y0=h,x1=-1,y1=-1;
  for(let i=0;i<w*h;i++){const p=i*4;if(solid){const l=Math.min(a[p],a[p+1],a[p+2]);a[p+3]=Math.max(0,Math.min(255,Math.round((190-l)*4)));}
    if(a[p+3]>60){const X=i%w,Y=(i/w)|0;if(X<x0)x0=X;if(X>x1)x1=X;if(Y<y0)y0=Y;if(Y>y1)y1=Y;}}
  if(x1<0)throw new Error("img");x.putImageData(d,0,0);
  const o=document.createElement("canvas");o.width=x1-x0+1;o.height=y1-y0+1;o.getContext("2d").drawImage(c,-x0,-y0);return o.toDataURL("image/png");}
/* vyberie súbor a uloží ho k účtu; vráti true, keď je podpis pripravený */
function podPick(){return new Promise(res=>{document.querySelectorAll("input[data-podin]").forEach(x=>x.remove());   /* po zrušení výberu */
  const i=document.createElement("input");i.type="file";i.dataset.podin="1";i.accept="image/*";i.style.display="none";document.body.appendChild(i);
  const end=v=>{i.remove();res(v);};
  i.onchange=async()=>{const f=i.files[0];if(!f){end(false);return;}let img="";try{img=await podFile(f);}catch(e){console.error(e);toast("Tento obrázok sa nedá použiť. Vyberte PNG alebo JPG s podpisom.");end(false);return;}
    try{const j=await podReq("POST",{img});if(!j.ok)throw new Error("Podpis sa nepodarilo uložiť.");_pod={can:true,img};end(true);}catch(e){console.error(e);toast("Podpis sa nepodarilo uložiť. Skúste to znova.");end(false);}};
  i.click();});}
const podIn=doc=>doc&&doc.querySelector("img.ctpod");
const POD_W=112,POD_H=62;   /* najväčšia veľkosť podpisu v bodoch (pt) */
async function podPut(doc,img){
  const old=podIn(doc);if(old)old.remove();const td=doc.querySelector("table.sg td");if(!td)return false;
  const m=doc.createElement("img");m.className="ctpod";m.alt="";m.src=img;try{await m.decode();}catch(e){return false;}
  const k=Math.min(POD_W/m.naturalWidth,POD_H/m.naturalHeight),w=Math.round(m.naturalWidth*k),h=Math.round(m.naturalHeight*k);
  m.width=Math.round(w/.75);m.height=Math.round(h/.75);td.style.position="relative";
  m.style.cssText=`position:absolute;left:50%;margin-left:-${w/2}pt;bottom:24pt;width:${w}pt;height:${h}pt`;td.insertBefore(m,td.firstChild);return true;}
/* znenie bez podpisu – to sa ukladá */
const podStrip=body=>{const b=body.cloneNode(true);b.querySelectorAll("img.ctpod").forEach(x=>{if(x.parentElement&&x.parentElement.style){x.parentElement.style.position="";if(!x.parentElement.getAttribute("style"))x.parentElement.removeAttribute("style");}x.remove();});return b.innerHTML;};
