/* ===== Generátor zmluvy o dielo / autorskej zmluvy (z platby v bočnom paneli) – znenie sa dá pred tlačou upraviť (od 2.1.23), potom Word, tlač alebo uloženie k platbe.
   Časť programu – plugin ju vloží do app/index.html na miesto riadku //@subor js/61-zmluvy.js. Nie je to samostatný skript. ===== */
/* ===== Generátor zmlúv o dielo (Občiansky zákonník / Autorský zákon) ===== */
const CT_REP="Tomáš Pekár";
/* meno s titulmi do zmluvy: „Mgr. art. Jana Nová, PhD.“ (v tabuľkách sa tituly neukazujú) */
function ctFull(c){const n=[c.titleBefore,c.name].map(x=>String(x||"").trim()).filter(Boolean).join(" "),a=String(c.titleAfter||"").trim();return a?n+", "+a:n;}
function ctEur(n){return(Number(n)||0).toLocaleString("sk-SK",{minimumFractionDigits:2,maximumFractionDigits:2})+" EUR";}
function ctCss(){return`body{font-family:"Times New Roman",serif;font-size:11.5pt;line-height:1.35;color:#000}h1{text-align:center;font-size:15pt;margin:0 0 6pt}.c2{text-align:center;font-weight:bold;font-size:11.5pt;margin:0 0 4pt}h2{text-align:center;font-size:11.5pt;margin:16pt 0 6pt}p{margin:0 0 5pt;text-align:justify}table.st td{vertical-align:top;padding:0 0 1pt}table.st td.l{width:105pt;font-weight:bold}table.sg{width:100%;margin-top:34pt}table.sg td{width:50%;text-align:center;vertical-align:bottom;padding-top:34pt}ol{margin:0;padding-left:20pt}li{margin-bottom:4pt;text-align:justify}`;}
const ctPers=c=>!c.ctype||c.ctype==="osoba";
/* dátum narodenia, rodné číslo a číslo OP (od 2.3.82 z kontaktu, želanie majiteľa) – v uloženom znení sú len prázdne riadky, hodnoty z kontaktu vloží ctFill
   až v okne so znením (span.ctid) a ctUnfill ich pred uložením vyberie: rodné číslo tak nie je v údajoch platby. Čo v kontakte chýba, ostane prázdne na vyplnenie rukou. */
const CT_IDS=["Dátum narodenia","Rodné číslo","Číslo OP"],CT_LN="____________________";
const ctIdVals=c=>ctPers(c)?[fdate(c.birthDate||rcDate(c.birthNo)||""),String(c.birthNo||"").trim(),String(c.idNo||"").trim()]:["","",""];
const ctIds=(c,o)=>o.idl?CT_IDS.map(l=>`${l}: ${CT_LN}<br>`).join(""):"";
function ctFill(body,c){const V=ctIdVals(c);const h=document.implementation.createHTMLDocument("");h.body.innerHTML=body;const td=[...h.querySelectorAll("table.st td:not(.l)")].pop();if(!td)return body;
  for(const n of [...td.childNodes]){if(n.nodeType!==3)continue;const m=/^(\s*(Dátum narodenia|Rodné číslo|Číslo OP):\s*)_{5,}\s*$/.exec(n.nodeValue);if(!m)continue;const v=V[CT_IDS.indexOf(m[2])];if(!v)continue;
    const x=h.createElement("span");x.className="ctid";x.textContent=v;n.nodeValue=m[1];td.insertBefore(x,n.nextSibling);}
  return h.body.innerHTML;}
function ctUnfill(body,c){const V=ctIdVals(c);const h=document.implementation.createHTMLDocument("");h.body.innerHTML=body;
  h.querySelectorAll("span.ctid").forEach(x=>{x.replaceWith(h.createTextNode(V.includes(x.textContent.trim())?CT_LN:x.textContent));});h.body.normalize();return h.body.innerHTML;}
/* nepodpísané znenie uložené do 2.3.79: „V Prievidza dňa 1. 10. 2026“ → „V Prievidzi dňa ____“ (dátum sa doplní rukou) */
function ctBlankDate(body){const h=document.implementation.createHTMLDocument("");h.body.innerHTML=body;const p=[...h.querySelectorAll("p")].pop(),m=p&&/^\s*V (.+) dňa \d{1,2}\. ?\d{1,2}\. ?\d{4}\s*$/.exec(p.textContent);if(!m)return body;
  p.textContent=`V ${CT_LOC[m[1]]||m[1]} dňa ${CT_LN}`;return h.body.innerHTML;}
/* to isté do už uloženého znenia – pod bydlisko druhej strany; text, ktorý ich už má, sa nemení */
function ctAddIds(body){const h=document.implementation.createHTMLDocument("");h.body.innerHTML=body;const td=[...h.querySelectorAll("table.st td:not(.l)")].find(d=>/ďalej ako „(zhotoviteľ|autor)“/.test(d.textContent));
  if(!td||/Rodné č|Číslo OP/.test(td.textContent))return body;
  let at=null,ln="";for(const n of td.childNodes){if(n.nodeName==="BR"){if(/^\s*(Bydlisko|Sídlo):/.test(ln)){at=n.nextSibling;break;}ln="";}else{if(!at&&!ln&&/^\s*IBAN:/.test(n.textContent)){at=n;break;}ln+=n.textContent;}}
  if(!at)at=td.lastChild;const t=h.createElement("template");t.innerHTML=ctIds(null,{idl:true});td.insertBefore(h.importNode(t.content,true),at);return h.body.innerHTML;}
function ctParty(kind,c,o){
  const row=(l,v)=>v?`${l}${esc(v)}<br>`:"";
  const lab=kind==="oz"?"Zhotoviteľ:":"Autor:",short=kind==="oz"?"zhotoviteľ":"autor";
  return`<table class="st"><tr><td class="l">Objednávateľ:</td><td>Názov: ${esc(ORG.name)}<br>So sídlom: ${esc(ORG.seat)}<br>Zastúpená: ${esc(CT_REP)}<br>IČO: ${esc(ORG.ico)}<br>DIČ: ${esc(ORG.dic)}<br>(ďalej ako „objednávateľ“)</td></tr></table><p>a</p>
  <table class="st"><tr><td class="l">${lab}</td><td>${row("Názov / meno a priezvisko: ",c.legalName||ctFull(c))}${row((c.ctype&&c.ctype!=="osoba")?"Sídlo: ":"Bydlisko: ",c.address)}${ctIds(c,o)}${row("IBAN: ",fmtIban(c.iban))}(ďalej ako „${short}“)</td></tr></table>`;
}
/* „V Prievidzi dňa …“ – miesto podpisu sa píše v základnom tvare, do zmluvy ide skloňované (od 2.3.71); neznáme mesto ostane, ako je napísané */
const CT_LOC={"Prievidza":"Prievidzi","Bojnice":"Bojniciach","Handlová":"Handlovej","Nováky":"Novákoch","Partizánske":"Partizánskom","Trenčín":"Trenčíne","Bratislava":"Bratislave","Nitra":"Nitre","Žilina":"Žiline","Martin":"Martine","Košice":"Košiciach","Banská Bystrica":"Banskej Bystrici"};
function ctSign(o,short){return`<p style="margin-top:30pt">V ${esc(CT_LOC[o.place]||o.place)} dňa ${o.signDate?esc(fdate(o.signDate)):"____________________"}</p><table class="sg"><tr><td>______________________<br>objednávateľ</td><td>______________________<br>${short}</td></tr></table>`;}
function ctBody(kind,c,o){
  const subj=`${esc(o.subject)}${o.event?` v rámci podujatia ${esc(o.event)}`:""}`;
  const more=(o.extra||[]).map(x=>`<li>${esc(x)}</li>`).join("");   /* ďalšie ustanovenia na koniec čl. IV (od 2.1.94) */
  const sum=esc(ctEur(o.amount)),due=esc(fdate(o.due)),when=esc(fdate(o.when));
  let b;
  if(kind==="oz"){
    b=`<h1>Zmluva o dielo</h1><p class="c2">uzatvorená v zmysle § 631 a nasl. zákona č. 40/1964 Zb. Občiansky zákonník</p><p class="c2">medzi</p>${ctParty("oz",c,o)}
<h2>I.<br>Vymedzenie diela</h2><ol><li>V tejto zmluve sa dielom rozumie: ${subj}.</li></ol>
<h2>II.<br>Predmet zmluvy</h2><ol><li>Predmetom tejto zmluvy je záväzok zhotoviteľa vykonať pre objednávateľa dielo uvedené v čl. I tejto zmluvy a záväzok objednávateľa prevziať dielo uvedené v čl. I tejto zmluvy a zaplatiť zaň zhotoviteľovi dojednanú odmenu uvedenú v čl. III tejto zmluvy, a to všetko za podmienok dohodnutých v tejto zmluve.</li></ol>
<h2>III.<br>Odmena a platobné podmienky</h2><ol><li>Objednávateľ sa týmto zaväzuje uhradiť zhotoviteľovi dohodnutú odmenu za dielo uvedené v čl. I tejto zmluvy, t. j. za ${subj} vo výške <b>${sum}</b>. Odmena podľa odseku 1 tohto článku bude uhradená zhotoviteľovi jednorazovo bankovým prevodom na účet IBAN: ${esc(fmtIban(c.iban)||"……………………")} <b>do ${due}.</b></li><li>Zhotoviteľ je povinný splniť si všetky daňové a odvodové povinnosti a iné príspevky vyplývajúce zo všeobecne záväzných právnych predpisov.</li><li>Zmluvné strany týmto vyhlasujú, že sa na odmene uvedenej v čl. III ods. 1 tejto zmluvy vzájomne dohodli, rešpektujúc príslušné ustanovenia Občianskeho zákonníka a považujú ju za spravodlivú, zodpovedajúcu spôsobu, rozsahu, účelu a času použitia diela.</li></ol>
<h2>IV.<br>Práva a povinnosti zmluvných strán</h2><ol><li>Zmluvné strany sa dohodli, že dielo uvedené v čl. I tejto zmluvy vykoná sám zhotoviteľ, na svoje nebezpečenstvo, pričom nie je oprávnený prenechať vykonanie predmetného diela tretej osobe bez súhlasu objednávateľa.</li><li>Zhotoviteľ sa zaväzuje vykonať dielo riadne a včas, postupovať s odbornou starostlivosťou a v súlade so záujmami objednávateľa.</li><li>Zmluvné strany sa dohodli, že zhotoviteľ vykoná dielo uvedené v čl. I tejto zmluvy dňa <b>${when}</b>. V prípade udalosti, ktorá znemožňuje vykonanie diela v uvedenej lehote a ktorú nebolo možné predvídať (napr. prírodná katastrofa), sa predlžuje lehota na vykonanie diela podľa prvej vety tohto odseku o čas trvania tejto udalosti.</li><li>Zhotoviteľ je povinný pri realizácii diela dodržať všeobecne záväzné predpisy, príslušné technické normy, dojednania tejto zmluvy a pokyny objednávateľa.</li><li>V prípade, ak zhotoviteľovi bude akákoľvek časť zadania nejasná, má právo informovať sa u objednávateľa, resp. vyžiadať si detailnejšie informácie. Objednávateľ sa zaväzuje poskytnúť potrebnú súčinnosť bez zbytočného odkladu.</li>${more}</ol>
<h2>V.<br>Odovzdanie diela</h2><ol><li>Objednávateľ je povinný vykonané dielo prevziať.</li><li>Zmluvné strany sa dohodli, že časom a miestom odovzdania a prevzatia diela je čas a miesto riadneho vykonania diela uvedeného v čl. I tejto zmluvy.</li></ol>
<h2>VI.<br>Zmluvná pokuta</h2><ol><li>Zmluvné strany sa dohodli, že v prípade, ak zhotoviteľ nevykoná dielo v lehote uvedenej v čl. IV ods. 3 tejto zmluvy, zaplatí objednávateľovi pokutu vo výške 0,05 % z dohodnutej ceny diela uvedenej v čl. III ods. 1 tejto zmluvy, a to za každý aj začatý deň omeškania.</li><li>Zmluvné strany sa dohodli, že v prípade, ak objednávateľ bude v omeškaní so splnením si svojho peňažného záväzku uvedeného v čl. III ods. 1 tejto zmluvy, zaplatí zhotoviteľovi pokutu vo výške 0,05 % z dohodnutej ceny diela uvedenej v čl. III ods. 1 tejto zmluvy, a to za každý aj začatý deň omeškania.</li></ol>
<h2>VII.<br>Odstúpenie od zmluvy</h2><ol><li>Zhotoviteľ je oprávnený odstúpiť od zmluvy, ak mu objednávateľ neposkytne súčinnosť potrebnú na zhotovenie diela, ak ho zhotoviteľ upozornil na tento následok.</li><li>Objednávateľ je oprávnený odstúpiť od zmluvy:<br>a) až do zhotovenia diela. V takomto prípade je však povinný zaplatiť zhotoviteľovi sumu, ktorá pripadá na už vykonané práce, pokiaľ zhotoviteľ nemôže ich výsledok použiť inak, a nahradiť mu účelne vynaložené náklady;<br>b) ak zhotoviteľ nevykonal dielo v lehote uvedenej v čl. IV ods. 3 tejto zmluvy, ak mu vo vykonaní diela v tejto lehote nebránili vážne okolnosti.</li><li>Odstúpenie od zmluvy je účinné doručením písomného oznámenia o odstúpení druhej zmluvnej strane. Odstúpením od zmluvy sa zmluva zrušuje a zmluvné strany sú si povinné vrátiť vzájomne poskytnuté plnenia.</li></ol>
<h2>VIII.<br>Záverečné ustanovenia</h2><ol><li>Zmluva nadobúda platnosť a účinnosť dňom jej podpísania zmluvnými stranami.</li><li>Zmluva je vyhotovená v dvoch rovnopisoch, pričom každá zmluvná strana obdrží jeden rovnopis.</li><li>Meniť a dopĺňať ustanovenia tejto zmluvy je možné len písomnou formou za súhlasu oboch zmluvných strán.</li><li>Veci neupravené touto zmluvou sa spravujú ustanoveniami Občianskeho zákonníka.</li><li>V prípade, že je alebo ak sa stane niektoré ustanovenie tejto zmluvy neplatné, zostávajú ostatné ustanovenia tejto zmluvy platné a účinné. Miesto neplatného ustanovenia sa použijú ustanovenia všeobecne záväzných právnych predpisov upravujúce otázku vzájomného vzťahu zmluvných strán. Zmluvné strany sa potom zaväzujú upraviť svoj vzťah prijatím iného ustanovenia, ktoré svojím obsahom a povahou najlepšie zodpovedá zámeru neplatného ustanovenia.</li><li>Zmluvné strany prehlasujú, že ich prejavy vôle byť viazaní touto zmluvou sú slobodné, jasné, určité a zrozumiteľné. Zmluvná voľnosť oboch zmluvných strán nie je ničím obmedzená a zmluvu nepodpisujú v tiesni, v omyle ani za nápadne nevýhodných podmienok.</li><li>Zmluvné strany prehlasujú, že sú plne spôsobilé k uzavretiu tejto zmluvy. Pred podpisom tejto zmluvy si ju prečítali, obsahu porozumeli a plne s ním súhlasia. Na znak svojej vôle byť viazaní touto zmluvou ju vlastnoručne podpisujú.</li></ol>${ctSign(o,"zhotoviteľ")}`;
  }else{
    b=`<h1>Zmluva o dielo</h1><p class="c2">uzatvorená v zmysle § 631 a nasl. zákona č. 40/1964 Zb. Občiansky zákonník<br>a zákona č. 185/2015 Z. z. Autorský zákon v znení neskorších predpisov</p><p class="c2">medzi</p>${ctParty("az",c,o)}
<h2>I.<br>Účel zmluvy</h2><p>Účelom tejto zmluvy je úprava práv a povinností zmluvných strán, spočívajúca najmä v záväzku autora vytvoriť dielo na vlastné nebezpečenstvo a na základe požiadaviek objednávateľa a záväzok objednávateľa uhradiť autorovi dohodnutú odmenu, a úprava práv v zmysle zákona č. 185/2015 Z. z. Autorský zákon v znení neskorších predpisov (ďalej len „Autorský zákon“).</p>
<h2>II.<br>Predmet zmluvy</h2><p>Predmetom tejto zmluvy je záväzok autora vytvoriť a objednávateľovi odovzdať: ${subj}, a to v termíne ${when} (ďalej len „dielo“).</p>
<h2>III.<br>Odmena a platobné podmienky</h2><ol><li>Objednávateľ sa týmto zaväzuje uhradiť autorovi po realizácii predmetu zmluvy bezhotovostným prevodom na účet IBAN: ${esc(fmtIban(c.iban)||"……………………")} dohodnutú odmenu vo výške <b>${sum}</b>, a to do <b>${due}</b>.</li><li>Vo vyššie uvedenej odmene sú zahrnuté aj všetky udelené autorské práva a autor týmto nemá nárok na žiadne iné dodatočné finančné plnenia.</li><li>Všetky náklady v súvislosti s plnením tejto zmluvy, súvisiace s materiálnym zabezpečením vlastnej činnosti, znáša autor.</li><li>Autor je povinný splniť si všetky daňové a odvodové povinnosti a iné príspevky vyplývajúce zo všeobecne záväzných právnych predpisov.</li><li>Zmluvné strany týmto vyhlasujú, že sa na odmene uvedenej v čl. III ods. 1 tejto zmluvy vzájomne dohodli, rešpektujúc príslušné ustanovenia Autorského zákona, a považujú ju za spravodlivú, zodpovedajúcu spôsobu, rozsahu, účelu a času použitia diela.</li></ol>
<h2>IV.<br>Práva a povinnosti zmluvných strán</h2><ol><li>Autor je povinný dielo odovzdať riadne a v termíne určenom dodatočne objednávateľom v zodpovedajúcej umeleckej a odbornej kvalite, bez akýchkoľvek faktických alebo právnych vád, a ku ktorému nadobúda dňom jeho odovzdania vlastnícke právo.</li><li>Autor sa touto zmluvou zaväzuje pri tvorbe diela postupovať odborne a podľa pokynov objednávateľa, a zapracovať prípadné pripomienky k dielu bez zbytočného odkladu, najneskôr do 5 pracovných dní odo dňa doručenia objednávateľových pripomienok.</li><li>Autor zodpovedá za pôvodnosť diela a za prípadné, i keď neúmyselné porušenie cudzích autorských práv, a v nadväznosti na to za prípadnú škodu, ktorá objednávateľovi v tejto súvislosti vznikne.</li><li>Autor týmto potvrdzuje, že je jediným tvorcom tohto diela, na diele neviaznu žiadne práva tretích osôb a nie je zaťažené ani inými ťarchami.</li><li>Autor týmto vyhlasuje, že dielo neobsahuje skutočnosti, ktoré by mohli bez právneho dôvodu zasiahnuť do práv alebo právom chránených záujmov tretích osôb, alebo ktoré by mohli byť v rozpore s dobrými mravmi, prípadne všeobecne záväznými právnymi predpismi.</li><li>Autor sa zaväzuje zachovávať mlčanlivosť o všetkých skutočnostiach, ktoré sa dozvedel pri vykonávaní svojej činnosti pre objednávateľa v súvislosti s plnením tejto zmluvy.</li><li>Objednávateľ je povinný poskytnúť autorovi bezodkladnú súčinnosť, po predložení jeho žiadosti.</li><li>Objednávateľ sa zaväzuje najneskôr do 5 pracovných dní odo dňa odovzdania diela zaslať autorovi svoje pripomienky, inak sa predpokladá, že dielo prijíma bez výhrady.</li><li>Objednávateľ má právo vykonať korektúru diela, prípadne vykonať inú technickú úpravu diela, a to podľa vlastnej potreby odôvodnenej naplnením účelu tejto zmluvy.</li>${more}</ol>
<h2>V.<br>Autorské práva</h2><ol><li>Autor týmto udeľuje objednávateľovi súhlas na použitie diela ako celku, prípadne jeho jednotlivých častí v zmysle § 19 ods. 4 Autorského zákona v časovo, územne a vecne neobmedzenom rozsahu, pričom zahŕňa aj právo na úpravu, prepracovanie a vykonanie zmien diela; ide o výhradnú licenciu s možnosťou poskytnutia sublicencie tretím osobám a autor nevyžaduje, aby ho o tom objednávateľ informoval.</li><li>Autor je povinný zdržať sa použitia diela, prípadne udeliť súhlas na použitie diela tretím osobám.</li><li>V prípade, ak na vytvorenie diela autor použije iné diela autorsky chránené v prospech iných autorov, je autor povinný zabezpečiť súhlasy týchto autorov a vysporiadať všetky ich autorskoprávne nároky; to neplatí v prípade, ak ide o použitie diel poskytnutých autorovi zo strany objednávateľa.</li><li>V prípade, ak by sa tretie osoby prihlásili so svojimi autorskými nárokmi, autor sa zaväzuje na svoje náklady a riziko urobiť všetky právne kroky na zabezpečenie ochrany objednávateľa a zaväzuje sa uhradiť všetky náklady, ktoré objednávateľovi vzniknú, v súvislosti s ochranou svojich práv a prípadným zaviazaním k úhrade škody tretím osobám v súvislosti so súdnym konaním o porušení autorského práva.</li><li>Zmluvné strany s cieľom vyhnúť sa akýmkoľvek pochybnostiam zhodne potvrdzujú, že zo zmluvy nevyplýva povinnosť objednávateľa dielo použiť.</li></ol>
<h2>VI.<br>Zodpovednosť za vady</h2><ol><li>Autor zodpovedá za vady, ktoré má dielo pri prevzatí objednávateľom.</li><li>Autor je povinný na svoje náklady vadu odstrániť, a to najneskôr do 5 pracovných dní odo dňa oznámenia vady; zmluvné strany sa môžu dohodnúť na inej primeranej lehote.</li></ol>
<h2>VII.<br>Odstúpenie od zmluvy a zmluvná pokuta</h2><ol><li>Objednávateľ má právo odstúpiť od zmluvy v prípade, ak má dielo nedostatky, ktoré bránia tomu, aby sa mohlo použiť na účel dohodnutý v zmluve a v prípade, ak autor neodstráni uvedené nedostatky v stanovenej lehote, ktorú mu objednávateľ poskytne.</li><li>Objednávateľ je tiež oprávnený od zmluvy odstúpiť v prípade, ak autor nevytvorí dielo v dohodnutom čase a v súlade s pokynmi objednávateľa.</li><li>V prípadoch uvedených v ods. 1 a ods. 2 tohto článku nepatrí autorovi odmena ani náhrada vynaložených nákladov.</li><li>Autor je oprávnený od zmluvy odstúpiť v prípade, ak mu objednávateľ neposkytne potrebnú súčinnosť, a to ani po opakovanom upozornení. V takomto prípade má autor nárok na úhradu nákladov vynaložených v súvislosti s vytvorením diela, ktoré je povinný riadne preukázať v lehote 15 dní odo dňa odstúpenia od zmluvy.</li><li>Zmluvná strana je oprávnená odstúpiť od tejto zmluvy, ak druhá zmluvná strana poruší povinnosti vyplývajúce z tejto zmluvy podstatným spôsobom a napriek písomnej výzve druhej zmluvnej strany nevykoná nápravu v primeranej lehote, ktorá nesmie byť kratšia ako 15 dní.</li><li>Odstúpenie od zmluvy je účinné dňom doručenia druhej zmluvnej strane.</li><li>V prípade, ak autor neodovzdá dielo riadne a včas z dôvodov zapríčinených na strane autora, je povinný uhradiť objednávateľovi zmluvnú pokutu vo výške 30 % z odmeny vyčíslenej v čl. III ods. 1 tejto zmluvy. Zaplatením zmluvnej pokuty nie je dotknuté právo objednávateľa obrátiť sa so svojimi nárokmi na príslušný všeobecný súd.</li></ol>
<h2>VIII.<br>Záverečné ustanovenia</h2><ol><li>Zmluva sa uzatvára na dobu určitú, do odovzdania diela riadne a včas, bez vád, v súlade s touto zmluvou, respektíve do splnenia povinností zmluvných strán.</li><li>Ukončenie zmluvy, odovzdanie diela alebo akékoľvek iné ukončenie zmluvy nemá vplyv na trvanie využitie diela v zmysle čl. V tejto zmluvy.</li><li>Akékoľvek zmeny a dodatky k tejto zmluve môžu byť vykonané výlučne písomnou formou a so súhlasom obidvoch zmluvných strán.</li><li>Zmluvné strany sa ďalej dohodli, že všetky spory, tejto zmluvy sa týkajúce alebo z nej vyplývajúce, budú riešiť prednostne vzájomným rokovaním a dohodou zmluvných strán.</li><li>Táto zmluva sa vyhotovuje v dvoch rovnopisoch v slovenskom jazyku, po jednom vyhotovení pre každú zmluvnú stranu.</li><li>Zmluvné strany vzájomne vyhlasujú, že si zmluvu riadne prečítali, jej obsahu porozumeli a svojim vlastnoručným podpisom potvrdzujú, že súhlasia s obsahom zmluvy, ktorá ako celok vyjadruje ich skutočnú, vážnu a slobodnú vôľu, a že túto neuzatvorili v tiesni, pod nátlakom, uvedením do omylu, prípadne za nápadne nevýhodných podmienok.</li></ol>${ctSign(o,"autor")}`;
  }
  return b;
}
/* celý dokument (Word aj tlač) okolo znenia zmluvy */
function ctWrap(b){return`<!doctype html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>Zmluva o dielo</title><style>${ctCss()}@page{size:A4;margin:2.2cm}</style></head><body>${b}</body></html>`;}
function ctDoc(kind,c,o){return ctWrap(ctBody(kind,c,o));}
/* upravené znenie z editora – bez skriptov, rámov a udalostí (keby sa niečo také dostalo do textu) */
function ctClean(root){root.querySelectorAll("script,iframe,object,embed,link,meta,style,form,input,button,textarea,select").forEach(x=>x.remove());
  root.querySelectorAll("*").forEach(x=>[...x.attributes].forEach(a=>{if(/^on/i.test(a.name)||/^\s*javascript:/i.test(a.value)||a.name==="contenteditable")x.removeAttribute(a.name);}));return root.innerHTML;}
/* podujatia priradené ku grantu (bez zrušených) */
const ctGrantEvs=id=>S.d.events.filter(e=>e.status!=="zrusene"&&(e.grantIds||[]).includes(id));
/* podujatie zmluvy: z platby; keď ho platba nemá, podujatie priradené ku grantu platby – len ak je jediné (od 2.1.26) */
function ctEvent(r){
  const e=get("events",r.eventId);if(e)return e;
  for(const id of [r.grantId,r.cofinGrantId]){const a=id?ctGrantEvs(id):[];if(a.length)return a.length===1?a[0]:undefined;}
}
/* predvyplnené dátumy zmluvy (od 2.1.25): termín plnenia = dátum podujatia; splatnosť = dokedy sa dá z grantu najneskôr platiť – koniec realizácie,
   bez neho posledný deň podujatia grantu (od 2.1.26, nie však po termíne vyúčtovania), inak termín vyúčtovania; pri dvoch grantoch (aj spolufinancovanie)
   skorší z nich. Čo chýba, ide z dátumu platby. */
function ctDates(r,ev){
  const last=g=>[...ctGrantEvs(g.id),ev].map(e=>e&&(e.dateTo||e.date)||"").sort().pop()||"";
  const lim=g=>{const e=last(g),s=g.settleDue||"";return g.realTo||(e&&(!s||e<=s)?e:s);};
  const due=[...new Set([r.grantId,r.cofinGrantId])].map(id=>id&&get("grants",id)).filter(Boolean).map(lim).filter(Boolean).sort()[0];
  return{when:ev&&ev.date||r.date||"",due:due||r.date||""};
}
/* rozpracované znenie podľa platby – drží sa, kým je stránka otvorená (zavretie okna ho nezmaže) */
const CT_DRAFT={};
/* Okno „Vytvoriť zmluvu“: 1. údaje zmluvy, 2. znenie na úpravu (od 2.1.23) – text sa dá pred tlačou alebo stiahnutím prepísať,
   tlačí / sťahuje / ukladá sa upravené znenie. Rozpracované znenie si okno pamätá v CT_DRAFT, kým je stránka otvorená.
   Od 2.1.94 môže mať platba pripravenú zmluvu (pole contract – zapíše ju Claude cez inc/mcp-zmluvy.php; sú v ňom len údaje z kroku 1):
   údaje sa predvyplnia a karta „Zmluva pripravená“ v riadku Zmluva (ctReady) otvorí rovno znenie (ready=true). */
const ctPrep=r=>r&&r.contract&&typeof r.contract==="object"&&r.contract.subject?r.contract:null;
function ctReady(r){
  const dr=ctDraft(r),C=dr?ctC(r):ctPrep(r);if(!C||C.done&&!dr||S.readOnly||r._masked||!accEditRec("ledger",r))return"";   /* dr = uložené znenie čaká na podpis (od 2.3.71) */
  return`<div class="dth"><button type="button" class="dthb" data-ctready="${esc(r.id)}" title="${dr?"Otvoriť zmluvu – upraviť, vytlačiť alebo stiahnuť PDF":"Otvoriť pripravenú zmluvu"}${C.subject?": "+esc(C.subject):""}"><span class="dfi">${DOCICO.zmluva}<span>Zmluva<br>${dr?"na podpis":"pripravená"}</span></span></button>${DW&&DW.edit?`<button type="button" class="x" data-ctdrop="${esc(r.id)}" aria-label="Odstrániť" title="Odstrániť">×</button>`:""}</div>`;
}
async function ctModal(lid,ready){
  const r=get("ledger",lid);if(!r)return;const c=get("contacts",r.contactId)||{},ev=ctEvent(r);
  const src=ctOld(r),C0=ctC(r);
  const L=$("#layer2"),v=x=>esc(x==null?"":x),q=s=>L.querySelector(s);
  const D=CT_DRAFT[lid]||(CT_DRAFT[lid]={f:null,key:"",body:"",edited:false}),C=ctPrep(r)||{};
  /* pripravená zmluva je novšia než to, čo si okno pamätá → údaje z nej (upravený text ostane, ponúkne sa „Pokračovať v úprave“) */
  const fresh=(C.at||0)!==(D.at||0);if(fresh){D.at=C.at||0;D.f=null;}
  /* uložená zmluva sa otvorí s posledným uloženým znením (od 2.3.71); neuložené úpravy v tomto okne majú prednosť */
  const load=async()=>{if(D.dirty||!C0.body&&!src||C0.body&&(!C0.done||D.v===C0.done))return;const b=C0.body?ctBodyClean(C0.body):D.edited?"":await ctLoad(src);if(!b)return;
    D.body=C0.idl==null&&ctPers(c)?ctAddIds(b):b;if(C0.pod==null&&!ctSig(r).length)D.body=ctBlankDate(D.body);D.f=null;D.edited=true;D.v=C0.done;};
  const nm=("Zmluva o dielo "+(c.name||"")).trim().replace(/[\\/:*?"<>|]+/g,"_");
  const close=()=>{L.innerHTML="";};
  const DT=ctDates(r,ev),am=C.amt!=null?C.amt:r.amount;
  const start=()=>D.f||{kind:C.kind==="az"?"az":"oz",subject:C.subject||"",event:C.event!=null?C.event:ev&&ev.name||"",amt:am!=null?String(am).replace(".",","):"",when:C.when||DT.when,due:C.due||DT.due,place:C.place||"Prievidza",signDate:C.signDate||"",idl:C.idl!=null?!!C.idl:ctPers(c),extra:C.extra||[]};
  const gen=f=>{const n=parseFloat(String(f.amt).replace(/[^\d,.\-]/g,"").replace(",","."));
    return ctBody(f.kind,c,{subject:f.subject,event:f.event,amount:isFinite(n)?n:0,when:f.when,due:f.due,place:f.place||"Prievidza",signDate:f.signDate||"",idl:f.idl,extra:f.extra});};
  /* ---- krok 1: údaje ---- */
  const formStep=()=>{
    const F=start();
    const miss=[["address",(c.ctype&&c.ctype!=="osoba")?"sídlo":"bydlisko"],["iban","IBAN"]].filter(([k])=>!c[k]).map(x=>x[1]).concat(ctPers(c)?ctIdVals(c).map((v,i)=>v?"":["dátum narodenia","rodné číslo","číslo OP"][i]).filter(Boolean):[]);
    L.innerHTML=`<div class="scrim"><div class="modal ctm" role="dialog" aria-modal="true" aria-label="Vytvoriť zmluvu"><h2 style="margin:0 0 12px">Vytvoriť zmluvu</h2>
  <div class="dfld"><label>Typ zmluvy</label><div class="tabs seg" role="group"><button type="button" data-ctk="oz" aria-pressed="${F.kind==="oz"}">Občiansky zákonník</button><button type="button" data-ctk="az" aria-pressed="${F.kind==="az"}">Autorský zákon</button></div></div>
  <p class="meta" style="white-space:normal;margin:10px 0">${c.name?`<b>${esc(ctFull(c))}</b>`:`<span class="neg">Platba nemá vybraný kontakt „Komu / od koho“.</span>`}${miss.length?` <span class="neg">V kontakte chýba: ${esc(miss.join(", "))}.</span>`:""}</p>
  <div class="dfld"><label for="ct-subj">Predmet zmluvy</label><textarea id="ct-subj" rows="2" placeholder="napr. Prednáška s názvom …" style="width:100%">${v(F.subject)}</textarea></div>
  <div class="dgrid g2" style="margin-top:10px"><div class="dfld"><label for="ct-ev">Na podujatie</label><input type="text" id="ct-ev" value="${v(F.event)}" placeholder="názov podujatia"></div>
  <div class="dfld"><label for="ct-amt">Odmena (€)</label><input type="text" inputmode="decimal" id="ct-amt" value="${v(F.amt)}"></div>
  <div class="dfld"><label for="ct-when">Termín plnenia</label><input type="date" id="ct-when" value="${v(F.when)}"></div>
  <div class="dfld"><label for="ct-due">Splatnosť odmeny</label><input type="date" id="ct-due" value="${v(F.due)}"></div>
  <div class="dfld"><label for="ct-place">Miesto podpisu</label><input type="text" id="ct-place" value="${v(F.place)}"></div>
  <div class="dfld"><label for="ct-sd">Dátum podpisu (prázdny doplníte rukou)</label><input type="date" id="ct-sd" value="${v(F.signDate)}"></div></div>
  ${(F.extra||[]).length?`<div class="dfld" style="margin-top:10px"><label for="ct-ext">Ďalšie ustanovenia (každé na nový riadok)</label><textarea id="ct-ext" rows="3" style="width:100%">${v(F.extra.join("\n"))}</textarea></div>`:""}
  <label class="row" style="gap:8px;margin:12px 0;cursor:pointer;flex-wrap:nowrap"><input type="checkbox" id="ct-idl"${F.idl?" checked":""}><span class="small muted">Uviesť dátum narodenia, rodné číslo a číslo OP z kontaktu (čo chýba, vyplní sa rukou)</span></label>
  <div class="ctfoot">${D.edited?`<p class="small muted" style="margin:0 0 8px">Máte rozpracované upravené znenie tejto zmluvy.</p>`:""}
  <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"><button class="btn" data-ctx>Zrušiť</button>${D.edited?`<button class="btn" data-ctgo="keep">Pokračovať v úprave</button>`:""}<button class="btn pri" data-ctgo="new">${D.edited?"Vytvoriť znenie nanovo":"Pokračovať na znenie"}</button></div></div></div></div>`;
    let kind=F.kind;
    L.querySelectorAll("[data-ctk]").forEach(b=>b.onclick=()=>{kind=b.dataset.ctk;L.querySelectorAll("[data-ctk]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));});
    q("[data-ctx]").onclick=close;
    const read=()=>({kind,subject:q("#ct-subj").value.trim(),event:q("#ct-ev").value.trim(),amt:q("#ct-amt").value,when:q("#ct-when").value,due:q("#ct-due").value,place:q("#ct-place").value.trim(),signDate:q("#ct-sd").value,idl:q("#ct-idl").checked,extra:q("#ct-ext")?q("#ct-ext").value.split("\n").map(x=>x.trim()).filter(Boolean):[]});
    L.querySelectorAll("[data-ctgo]").forEach(b=>b.onclick=()=>{
      if(b.dataset.ctgo==="keep"){D.f=read();editStep();return;}
      const f=read();if(!f.subject){toast("Doplňte predmet zmluvy.");q("#ct-subj").focus();return;}
      const go=()=>{D.f=f;D.key=JSON.stringify(f);D.body=gen(f);D.edited=false;D.dirty=true;editStep();};
      if(!D.edited){go();return;}
      /* úpravy textu by sa stratili – opýtať sa priamo v okne (ask() by okno zavrel) */
      const ft=q(".ctfoot");ft.innerHTML=`<p class="small" style="margin:0 0 8px"><b>Vytvoriť znenie nanovo?</b> Vaše úpravy textu sa stratia a zmluva sa poskladá znova z údajov vyššie.</p><div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"><button class="btn" data-ctn>Nie, ponechať úpravy</button><button class="btn pri" data-cty>Áno, vytvoriť nanovo</button></div>`;
      q("[data-cty]").onclick=go;q("[data-ctn]").onclick=()=>{D.f=read();formStep();};});
    setTimeout(()=>q("#ct-subj").focus(),50);
  };
  /* ---- krok 2: znenie na úpravu ---- */
  const editStep=()=>{
    L.innerHTML=`<div class="scrim mid"><div class="modal cted" role="dialog" aria-modal="true" aria-label="Upraviť znenie zmluvy">
  <div class="cted-h"><h2 style="margin:0">Znenie zmluvy</h2><span class="small muted">Kliknite do textu a prepíšte, čo treba. Tlačí sa, sťahuje aj ukladá upravené znenie. Uloženú zmluvu môžete neskôr znova otvoriť a upraviť.</span></div>
  <div class="cted-t"><button class="btn sm" data-cte="back" title="Späť k údajom zmluvy">← Údaje</button><span class="cted-sep"></span>
  <button class="btn sm" data-cmd="bold" title="Tučné písmo"><b>B</b></button><button class="btn sm" data-cmd="italic" title="Kurzíva"><i>I</i></button><button class="btn sm" data-cmd="underline" title="Podčiarknuť"><u>U</u></button>
  <span class="cted-sep"></span><button class="btn sm" data-cmd="undo" title="Vrátiť poslednú zmenu">↶</button><button class="btn sm" data-cmd="redo" title="Znova">↷</button><span class="cted-sep" data-podsep hidden></span><button class="btn sm" data-pod aria-pressed="false" title="Vložiť môj podpis nad čiaru objednávateľa" hidden>Môj podpis</button><button class="btn sm" data-podnew title="Vybrať iný obrázok podpisu" hidden>Zmeniť podpis</button></div>
  <iframe class="cted-f" title="Znenie zmluvy na úpravu"></iframe>
  <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" data-cte="close">Zavrieť</button><button class="btn" data-cte="save" title="Uloží znenie k platbe na podpis; na Google Disk ide až podpísaný sken">Uložiť k platbe</button><button class="btn" data-cte="print">Tlačiť</button><button class="btn" data-cte="doc">Stiahnuť Word</button><button class="btn pri" data-cte="pdf">Stiahnuť PDF</button></div></div></div>`;
    const fr=q(".cted-f");let doc=null;const raw=()=>ctUnfill(podStrip(doc.body),c);   /* znenie bez obrázka podpisu a bez osobných čísel z kontaktu */
    const podUi=()=>{const b=q("[data-pod]"),on=!!podIn(doc);if(!b)return;b.setAttribute("aria-pressed",String(on));b.title=on?"Odstrániť môj podpis zo zmluvy":"Vložiť môj podpis nad čiaru objednávateľa";q("[data-podnew]").hidden=!on;};
    const podOn=async()=>{const p=await podGet();if(!p.img||!doc)return;if(!await podPut(doc,p.img)){toast("V znení chýba miesto na podpis.");return;}D.pod=true;podUi();};
    podGet().then(p=>{const b=q("[data-pod]");if(!p.can||!b)return;b.hidden=q("[data-podsep]").hidden=false;b.onclick=async()=>{if(podIn(doc)){podIn(doc).remove();D.pod=false;podUi();return;}if((await podGet()).img||await podPick())await podOn();};
      q("[data-podnew]").onclick=async()=>{if(await podPick())await podOn();};}).catch(e=>console.error(e));
    fr.addEventListener("load",()=>{doc=fr.contentDocument;if(!doc||!doc.body)return;const B=doc.body;B.contentEditable="true";B.spellcheck=true;
      B.addEventListener("input",()=>{D.body=raw();podUi();D.edited=true;D.dirty=true;});
      /* vložený a pretiahnutý text ide ako obyčajný text (bez formátovania z Wordu či webu) */
      const plain=(e,t)=>{e.preventDefault();if(t)doc.execCommand("insertText",false,t);};
      B.addEventListener("paste",e=>plain(e,e.clipboardData&&e.clipboardData.getData("text/plain")));
      B.addEventListener("drop",e=>plain(e,e.dataTransfer&&e.dataTransfer.getData("text/plain")));
      setTimeout(()=>B.focus(),50);if(D.pod==null)D.pod=!!C0.pod&&C0.pod===meId();if(D.pod)podOn().catch(e=>console.error(e));});
    fr.srcdoc=`<!doctype html><html lang="sk"><head><meta charset="utf-8"><style>${ctCss()}html{background:#e6e6e9}body{background:#fff;max-width:16.6cm;margin:14px auto;padding:1.8cm 2cm;box-shadow:0 1px 8px rgba(0,0,0,.25);outline:none;min-height:24cm;box-sizing:content-box}@media(max-width:700px){body{padding:16px;margin:0;min-height:0}}</style></head><body>${ctFill(D.body,c)}</body></html>`;
    L.querySelectorAll("[data-cmd]").forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>{if(!doc)return;doc.execCommand(b.dataset.cmd,false,null);doc.body.focus();D.body=raw();podUi();D.dirty=true;if(!/undo|redo/.test(b.dataset.cmd))D.edited=true;};});
    const html=()=>{const t=document.implementation.createHTMLDocument("");t.body.innerHTML=doc?doc.body.innerHTML:D.body;return ctWrap(ctClean(t.body));};
    L.querySelectorAll("[data-cte]").forEach(b=>b.onclick=async()=>{const a=b.dataset.cte;if(doc)D.body=raw();
      if(a==="back"){formStep();return;}
      if(a==="close"){close();return;}
      if(a==="print"){const w=window.open("","_blank");if(!w){toast("Prehliadač zablokoval okno na tlač.");return;}w.document.write(html());w.document.close();setTimeout(()=>w.print(),400);return;}
      if(a==="doc"){const x=document.createElement("a");x.href=URL.createObjectURL(new Blob(["\uFEFF",html().replace(/(<img class="ctpod"[^>]*>)/,"$1<br>")],{type:"application/msword"}));x.download=nm+".doc";document.body.appendChild(x);x.click();setTimeout(()=>{URL.revokeObjectURL(x.href);x.remove();},500);toast("Zmluva stiahnutá.");return;}
      if(a==="pdf"||a==="save"){b.disabled=true;try{await savePdf(a);}catch(e){console.error(e);toast(a==="save"?"Zmluvu sa nepodarilo uložiť. Skúste to znova.":"PDF sa nepodarilo vytvoriť. Skúste to znova alebo použite Tlačiť → Uložiť ako PDF.",9000);}b.disabled=false;}});
    const savePdf=async a=>{if(!doc)return;const body=ctBodyClean(raw());
      if(a==="pdf"){const blob=await ctPdf(doc,nm);const x=document.createElement("a");x.href=URL.createObjectURL(blob);x.download=nm+".pdf";document.body.appendChild(x);x.click();setTimeout(()=>{URL.revokeObjectURL(x.href);x.remove();},500);toast("Zmluva stiahnutá v PDF.");return;}
      /* uloží sa znenie, nie súbor – na Google Disk ide až podpísaný sken (želanie majiteľa) */
      const now=get("ledger",lid);if(!now)return;const old=ctOld(now),sg=ctSig(now).length>0;
      const F=D.f,n=F?parseFloat(String(F.amt).replace(/[^\d,.\-]/g,"").replace(",",".")):NaN,t=Date.now();
      const K=Object.assign({at:t,by:meId()||""},ctC(now),F?{kind:F.kind,subject:F.subject,event:F.event,when:F.when,due:F.due,place:F.place,signDate:F.signDate,idl:!!F.idl,extra:F.extra||[]}:{idl:ctC(now).idl!=null?!!ctC(now).idl:ctPers(c)},isFinite(n)?{amt:n}:{},{done:t,body,redo:sg,pod:podIn(doc)?meId()||"":""});
      const ok=await upd("ledger",lid,Object.assign({contract:K},old?{docs:(now.docs||[]).filter(d=>d.asset!==old.asset)}:{}));if(ok===false)return;
      if(old)docGone("ledger",lid,[old]);
      Object.assign(D,{v:t,at:K.at,dirty:false,edited:true,body});
      if(DW&&DW.id===lid)drawerRefresh(true);toast("Zmluva uložená, čaká na podpis. Podpísaný sken nahrajte do riadka Zmluva.");};
  };
  if(ctSig(r).length&&!ctWait(r)&&!await ask("Zmluva je už podpísaná. Po oprave ju treba podpísať nanovo. Doterajšia ostane pri platbe označená ako neplatná, kým nenahráte novú podpísanú.","Opraviť zmluvu"))return;
  await load();
  if(D.edited&&D.body&&(!fresh||D.v&&D.v===C0.done||src&&!C0.body))editStep();
  else if(ready&&!D.edited&&C.subject){D.f=start();D.body=gen(D.f);editStep();}
  else formStep();
}
document.addEventListener("click",async e=>{const t=e.target.closest&&e.target.closest("[data-ctready],[data-ctdrop]");if(!t)return;e.preventDefault();e.stopPropagation();
  if(t.dataset.ctready){ctModal(t.dataset.ctready,true);return;}
  const id=t.dataset.ctdrop;if(await ask("Odstrániť pripravenú zmluvu?","Odstrániť")){delete CT_DRAFT[id];const r=get("ledger",id);await upd("ledger",id,{contract:ctSig(r).length?Object.assign({},ctC(r),{done:ctC(r).done||Date.now(),redo:false}):null});if(DW&&DW.id===id)drawerRefresh(true);}},true);
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-mkcontract]");if(b){e.preventDefault();ctModal(b.dataset.mkcontract);}});

