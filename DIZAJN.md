# Dizajn Workspacu Ars Preuge

Toto je jednotný dizajn aplikácie. Vychádza z toho, čo v aplikácii už je, a z dvoch obrazoviek, ktoré majiteľ označil za najlepšie:

1. **Detail podujatia** (napr. Podujatia / NOX:ART, záložka Podklady) – vzor pre **detail záznamu**.
2. **Kontakty s otvoreným bočným panelom** – vzor pre **zoznam** a **bočný panel**.

Keď sa robí nová obrazovka alebo sa upravuje stará, má vyzerať ako tieto dve. Pri každom pravidle je uvedené, ako sa prvok volá v kóde (názov v `zátvorke`), aby sa dal nájsť. Štýly sú v `app/css/` rozdelené podľa kapitol tohto dokumentu (`20-tlacidla.css` = časť 5, `22-zalozky.css` = časť 8 atď.). Čo zatiaľ v aplikácii nesedí, je zapísané v `ZOZNAM-UPRAV.md`.

---

## 0. Zásady (čo robí vzorové obrazovky dobrými)

- **Pokoj.** Veľa voľného miesta, tenké čiary, takmer žiadne tiene. Obsah nie je natlačený v rámikoch.
- **Jedna farba na akciu.** Bronzová (`--accent`, do 2.1.30 modrá) znamená „toto je vybrané“ alebo „toto je hlavná akcia“. Nič iné nie je bronzové. Modrá ostáva len ako farba stavu v štítkoch (Prebieha, Schválené, Tento týždeň).
- **Ikona + nadpis.** Karty v paneli majú malú sivú ikonu a nadpis („Údaje“, „Platby“). Podľa ikony sa dá rýchlo zorientovať.
- **Upravuje sa priamo na mieste.** Polia vyzerajú ako text; rámik sa objaví až pri prechode myšou alebo kliknutí. Nie je tlačidlo „Uložiť“ – ukladá sa samo.
- **Ikonové tlačidlá namiesto slov** tam, kde je význam jasný (ceruzka = upraviť, kôš = zmazať, × = zavrieť, + = pridať).
- **Počty pri záložkách** (Osoby 100, Firmy 78) – človek hneď vidí, koľko čoho je.

## 1. Farby

Aplikácia má **svetlý aj tmavý režim** (podľa nastavenia zariadenia). Každá farba má dve hodnoty, preto sa v kóde **vždy píše pomenovaná farba** (`var(--accent)`), nikdy „holá“ (`#86492B`). Definované sú v `app/css/00-farby.css`.

### Plochy a text

| Názov | Použitie | Svetlý | Tmavý |
|---|---|---|---|
| `--bg` | základná farba pod prechodom | `#F1ECE5` | `#151311` |
| `--bg-grad` | pozadie stránky – farebný prechod (od 2.1.30, želanie majiteľa podľa vzoru, ktorý poslal): tlmená medená žiara pri pravom okraji, inak pokojné (2.1.45–2.1.48 malo viac svetiel, majiteľ sa vrátil k tejto podobe z 2.1.44), od 2.1.42 (zjemnené v 2.1.43 – silnejšie sa majiteľovi nepáčilo) jemné stmavenie od ľavého a horného okraja, len pri samom kraji – zľava po šírku menu (230 px), zhora po horný riadok (96 px) (v svetlom režime len jemné, aby bol sivý text čitateľný), inak pokojný teplý odtieň, v tmavom režime takmer čierny; žiadna modrá | svetlé tóny | tmavé tóny |
| `--glass` (+ `--glass-line` rámik, `--glass-edge` mäkký tieň) | karty a panely – jemne priehľadné sklo, presvitá cez ne prechod (od 2.1.33, želanie majiteľa) | biela, asi 40 % | biela, asi 3 % |
| `--glass2` | stĺpce nástenky, hlavička kalendára | biela 28 % | biela 2,5 % |
| `--bg-top` | farba vrchu stránky: lišta okna aplikácie na Macu a stavový riadok telefónu (to isté číslo je v `theme-color` v `app/index.html`) | `#DACFC4` | `#1A1614` |
| `--glass-float` | dolná lišta na mobile – takmer plné sklo | biela 90 % | tmavá 92 % |
| `--glass-panel` / `--scrim-panel` | ľavé menu a bočný panel (od 2.1.35 pláva 14 px od okrajov, na mobile 8 px, rohy `--rad`) – priehľadné sklo s rozmazaním toho, čo je pod ním / jemné stmavenie stránky za ním | svetlá 66 % / 20 % | tmavá 60 % / 32 % |
| `--pri` | hlavné tlačidlo – medený prechod | | |
| `--btn` / `--field` | bežné tlačidlo / pole (priehľadné) | | |
| `--sel` | práve vybraná položka, záložka, prepínač | biela 70 % | biela 12 % |
| `--surface` | rozbaľovacie ponuky, okná (plná výplň) | `#FFFFFF` | `#24201D` |
| `--surface2` | pozadie štítkov, prázdny obrázok | `#E4DED4` | `#3A3531` |
| `--surface3` | jemné zvýraznenie pri prechode myšou | `#F6F2EC` | `#1E1B18` |
| `--ink` | hlavný text | `#1C222C` | `#F1EDE9` |
| `--muted` | popisky, vedľajší text, ikony | `#505865` | `#A9A19A` |
| `--line` | všetky čiary a rámiky | `#D2C8BA` | `#3B3531` |

### Význam

| Názov | Význam | Svetlý | Tmavý |
|---|---|---|---|
| `--accent` / `--accent-soft` | vybrané, hlavná akcia, odkaz | `#86492B` / `#EDD5C4` | `#E0A685` / `#432F25` |
| `--good` | hotové, potvrdené, príjem | `#3B7456` | `#83B898` |
| `--ochre` | rozpracované, pozor | `#86632A` | `#D2B178` |
| `--bad` / `--bad-soft` | po termíne, chyba, výdavok, mazanie | `#A8362D` / `#F8E4E2` | `#E57F74` / `#3A2224` |

Pravidlá:
- Zelená = v poriadku, okrová = pozor, červená = problém. Tieto tri významy sa nemiešajú s ničím iným.
- Výdavok sa píše červeno so znamienkom **−** („−150,00 €“), príjem zeleno so **+**.
- **Farby štítkov** (stavy, role) sú dnes v osobitnej sade v programe (`OPT`, `GRAY`, `BLUE`…). Cieľ: aj tie brať z pomenovaných farieb, aby sa menili v tmavom režime. Kým sa to neurobí, nové štítky používajú existujúce farby z `OPT`, nevymýšľajú nové.
- **Od 2.1.65 tlmená teplá paleta** (želanie majiteľa): bez modrej a sýtej žltej. Farby stavov: sivá, okrová, hrdzavá (`ORANGE`), svetlá medená (`BLUE` – schválené, prebieha), olivová (`TEAL`), zelená, červená, slivková, staroružová; mená premenných v programe ostali pôvodné. Pruh čerpania je medený, plánovaná časť bledšia medená, prekročenie červené. Bežné sumy sú `--ink`; zelená len prijaté/hotové, červená len záporné a prekročené, okrová len pozor.
- Farba projektu (vyberá sa v projekte) sa používa len ako bodka/pruh pri projekte a ako pozadie karty bez obrázka.

## 2. Písmo

Systémové písmo zariadenia (na Macu San Francisco, na Windows Segoe UI). Nesťahuje sa žiadne. Základ je **15 px**, riadkovanie 1,5.

**Stupnica – používať len tieto veľkosti:**

| Veľkosť | Na čo | Hrúbka |
|---|---|---|
| **30 px** (mobil 25) | názov záznamu v detaile (`h1`): „NOX:ART“; od 2.3.46 menší, rozostup písmen −0,035 em, farba `--title` (v tmavom režime teplá biela #F5F1ED; želanie majiteľa); sekcie veľký nadpis od 2.1.58 nemajú | 600 |
| **22 px** | nadpis v paneli pod záložkami („Údaje o výzve“, „Anotácia“; od 2.3.47, predtým 28 – želanie majiteľa) | 600 |
| **20 px** | názov v bočnom paneli („Alexandra Mutala“) – v jednej výške s ikonami vpravo | 700 |
| **24 px** | veľké čísla v pruhu súhrnov (`strip`) | 700 |
| **18 px** | nadpis panelu (`h2`) | 700 |
| **16 px** | položky zoznamu vľavo (Podklady) | 400 / 600 |
| **15 px** | bežný text, nadpis karty v paneli (`h3`) | 400 / 700 |
| **14 px** | tlačidlá, polia, tabuľky, cesta hore | 400 / 600 |
| **14 px sivé** (`--muted`) | riadok pod názvom (`.sub`; v hlavnej karte grantu od 2.3.48 12 px ako popisky súm) a od 2.1.77 aj dlhé texty v detaile – Žiadosť, Výzva, Zmluva, Podklady, Marketing, Dramaturgia (`.txbody`, `.pkta`, `.gzbody`, riadkovanie 1,65; pri písaní sa nemenia, pomocný text v prázdnom poli je slabší) – želanie majiteľa | 400 |
| **13 px** | popisky polí, vedľajšie údaje (`meta`), malé tlačidlá | 400 |
| **12 px** | štítky, hlavičky tabuliek, malý nadpis veľkými písmenami | 500 / 600 |

**Malý nadpis veľkými písmenami** (`kick`, napr. „TEXTY / NOX:ART“): 12 px, veľké písmená, rozostup písmen 0,14 em, farba `--muted`. Používa sa nad veľkým nadpisom, aby bolo jasné, kde človek je.

Čísla a sumy: rovnako široké číslice, v tabuľkách zarovnané doprava. Formát po slovensky – **sumy** `1 234,50 €` (v súhrnoch bez centov `1 235 €`), **dátumy** `30. 10. 2026`, v rámci aktuálneho roka skrátene `30. 10.`, rozsah bez opakovania mesiaca a roka `29. – 30. 10. 2027`, `29. 10. – 5. 11. 2027`, `30. 12. 2027 – 2. 1. 2028` (vždy cez `frange`, od 2.2.22), s časom `30. 10. 2026, 17:00 – 23:00 h` alebo `29. 10. o 17:00 – 30. 10. 2027 o 23:00` (hodiny s dvojbodkou, od 2.2.21).

## 3. Rozostupy, rohy, tiene

- **Rozostupy:** 4 · 8 · 12 · 16 · 20 · 24 px. Medzi veľkými blokmi (karty, panely) **20 px**; vnútri karty 12–16 px; medzi prvkami v riadku 8 px.
- **Okraje stránky:** hore 28 px, po stranách rovnako 46 px, vľavo od menu aj vpravo od okraja okna (od 2.3.56, predtým 72 – želanie majiteľa; mobil 14 px), obsah najviac 1 320 px široký.
- **Rohy**: od 2.1.38 **jedno zaoblenie všade – 20 px (`--rad`)**, rovnaké ako tlačidlo „+ Nové“: karty, tabuľky, okná, bočný panel, ponuky, polia, položky zoznamu aj zvýraznený riadok tabuľky (prvok vysoký do 40 px tak vyzerá ako pilulka). **`--pill`** majú len úplne okrúhle veci (tlačidlá, záložky, prepínače, pruhy postupu). Iné číslo do štýlov nepísať; výnimka sú drobnosti do 4 px (zaškrtávacie políčko, bodky legendy). Obsah pri rohoch musí mať odsadenie aspoň 14 px, aby ho roh neorezal.
- **Čiary:** 1 px `--line`.
- **Tiene:** pod kartami a blokmi len jemný mäkký tieň (`--glass-edge`), od 2.3.88 všade rovnaký – v zoznamoch, detailoch aj v bočnom paneli (želanie majiteľa; predtým bol takýto jemný len v detaile grantu, podujatia a projektu). Ponuky a pole na prepojenie, ktoré sa otvoria nad stránkou, majú výraznejší `--glass-edge-f`. Svetlý obrys (`--glass-line`) je po celom obvode rovnaký – 1 px; od 2.1.51 bez svetlejšej hornej hrany navyše (hore vyzeral hrubší). Najvýraznejší tieň (`--pop`) len pre to, čo „pláva“ nad stránkou: bočný panel, menu, okno s otázkou.

## 4. Rozloženie stránky

### Kostra
- **Ľavé menu** (od 2.1.52 184 px, želanie majiteľa; dá sa zbaliť na 66 px – ikony, logo, „+“ aj čiary pritom ostávajú presne na svojom mieste, zmiznú len texty; od 2.1.40 pláva ako bočný panel – 14 px od okrajov okna, na mobile 8 px, rohy `--rad`, sklo `--glass-side` s jemným rámikom – od 2.1.50 o kúsok priehľadnejšie než bočný panel (48 % / 42 %), na mobile `--glass-panel`, lebo je nad obsahom): logo, tlačidlo **+ Nové** (bronzové, na celú šírku), potom sekcie s ikonou a pod čiarou pod nimi **Hľadať** (od 2.1.41). Vybraná sekcia = „vybraná položka“ (pozri 7). Dole je len „Zbaliť menu“ (meno prihláseného s fotkou tam od 2.1.76 nie je – želanie majiteľa).
- **Mobil** (do 760 px): plávajúca zaoblená dolná lišta (sklo) so 4 sekciami + Menu; ľavé menu sa vysúva, široké 200 px (od 2.1.89 o tretinu užšie). Obsah a pozadie idú po celej výške displeja až po spodný okraj, dolná lišta a menu sú tesne nad systémovou čiarou telefónu (`--sab`, od 2.1.91, ako v eMoney).
- **Horná lišta** (`navbar`): šípka späť, cesta „Podujatia / NOX:ART“ (posledná časť tučne). Ostáva prilepená hore, pod ňou tenká čiara – od 2.1.58 presne od ľavého po pravý okraj obsahu, hrot šípky späť je na ľavom okraji; vpravo tlačidlá sekcie. Názov je na počítači v jednej výške s „Ars Preuge“ v ľavom menu (od 2.1.59) a obsah pod ňou začína v jednej výške s tlačidlom „+ Nové“ (od 2.1.61). Od 2.1.39 nemá vlastnú farbu ani rozmazanie: je to výrez toho istého prechodu ako pozadie stránky, takže s ním splýva a obsah pod ňou pri posúvaní nepresvitá.

### Zoznam (vzor: Kontakty)
1. Veľký nadpis sekcie sa na stránke neukazuje (od 2.1.58, želanie majiteľa) – názov je v hornej lište a vpravo v nej sú tlačidlá sekcie (malé, `btn sm`; hlavné bronzové, napr. „Nový kontakt“). V kóde `secHead(názov, tlačidlá)`, nadpis ostáva skrytý pre čítačky (`.sr`). Výnimky: Prehľad (pozdrav a dátum), Kalendár (mesiac, 20 px, pri šípkach).
2. Záložky-tabletky s počtom (pozri 8b); vpravo v rovnakom riadku hľadanie a doplnkové tlačidlá. Vo Financiách je hľadanie od 2.3.78 v riadku rokov úplne vpravo (`.yrow`); na telefóne je tam len **ikonka lupy**, ťuknutie otvorí pod rokmi pole na celú šírku, ďalšie ho zatvorí a hľadanie zruší (od 2.1.87).
3. Pod tým riadok filtrov z farebných štítkov (pozri 9b) – ak sekcia nejaké má.
4. Obsah: tabuľka v paneli, alebo galéria kariet (prepínač Galéria / Tabuľka, pozri 8c).
5. Kliknutie na riadok otvorí bočný panel (malé záznamy) alebo stránku (projekt, grant, podujatie). V Kontaktoch sú na telefóne v zozname len mená (`.ctlist`, od 2.1.93).

### Detail (vzor: podujatie)
1. **Hlavná karta** (`hero evc`): vľavo obrázok (**štvrtina šírky, text tri štvrtiny**, 1 : 3 – od 2.3.63 znova, želanie majiteľa, 16 : 10 z 2.3.54 tu už neplatí; karta je vysoká podľa textu, najmenej 245 px; ľavý stĺpec pod záložkami (`.txm`) je rovnako široký, takže pravý panel začína tam, kde končí obrázok; bez obrázka farebný prechod; od 2.3.61 má obrázok rovnaký rámik ako v paneli úprav – 2 px od obrysu karty, všetky štyri rohy zaoblené súbežne s kartou a tenká linka na voľnej strane, bez tieňa, želanie majiteľa), vpravo – všetko **na výšku, jedno pod druhým**:
   - veľký názov `h1`, pod ním pri grante poskytovateľ a výzva; projekt sa v hlavičke podujatia (od 2.1.0) ani grantu (od 2.1.63) neuvádza (želanie majiteľa), priradenie je v paneli pod ceruzkou,
   - vpravo hore **stavový štítok** a **ikonové tlačidlo ceruzka** (upraviť),
   - „fakty“: malý sivý popis nad tučnou hodnotou (Dátum, Miesto),
   - riadok malých tlačidiel s odkazmi („Priečinok na Disku“),
   - prípadne popis.
2. **Záložky** (pozri 8a).
3. Obsah záložky.

### Zoznam + editor (vzor: Podklady podujatia, do 2.0.53 Texty)
Vľavo (¼ – rovnako široko ako obrázok v hlavnej karte, editor začína pod jeho hranou) zoznam položiek: ikona, názov 16 px, pod ním sivý podtitul, vpravo bodka stavu; vybraná položka = „vybraná položka“. Posledný riadok „+ Pridať …“ bez rámika. Vpravo (¾) karta: malý nadpis veľkými písmenami, veľký názov, vpravo hore ikonové tlačidlo kôš; pod tým stavový riadok (bodka + stav, vpravo popis); potom veľké pole na písanie s ikonou Kopírovať v pravom hornom rohu; dole sivá päta (počet slov).

**Posuvníky** sa nikde neukazujú, zvislé ani vodorovné (od 2.1.88, želanie majiteľa); posúvanie funguje bez nich.

## 5. Tlačidlá

| Druh | Vzhľad | Kedy | V kóde |
|---|---|---|---|
| **Hlavné** | bronzové, tučný text | jedna hlavná akcia na obrazovke („Nový kontakt“, „+ Nové“) | `btn pri` |
| **Bežné** | plocha `--surface`, rámik | druhotná akcia, odkaz von („Priečinok na Disku“, „Kopírovať“) | `btn` |
| **Tiché** | bez rámika, sivé pozadie pri prechode | doplnková akcia, odkaz v texte | `btn ghost` |
| **Malé** | o stupeň menšie | akcie vnútri kariet a tabuliek | `btn sm` |
| **Ikonové s rámikom** | kruh 34 px, tenký rámik, sivá ikona; pod myšou sa zafarbia na medenú **čiary ikonky** a pribudne bledučké priesvitné pozadie `--hov` (polovičné krytie `--sel`, od 2.2.29), nikdy tmavé; rámik sa nemení (od 2.2.25, želanie majiteľa); štítok Stav má rovnako medený text a bledučké pozadie, aj keď je jeho ponuka otvorená (od 2.2.27) | hlavička záznamu, kôš a × v rohu bočného panela (na obrázku ako rozmazané sklo) | `evedit`, `dtop-ic .icb` |
| **Ikonové bez rámika** | kruh 28 px, sivá ikona, pri prechode medená ikonka a bledučké pozadie | v kartách a zoznamoch | `tplus` |
| **Nebezpečné** | ikona/text pri prechode červený | zmazať | `danger`, `tdel` |

Pravidlá:
- Na obrazovke je **najviac jedno bronzové tlačidlo**.
- Text tlačidla je sloveso alebo „Nový / Nová …“: „Nová úloha“, „Zapísať platbu“, „Kopírovať“.
- **Pridanie do zoznamu** vnútri karty = tichý riadok „**+ Pridať …**“ na konci zoznamu (ako „+ Pridať text“), alebo ikonové tlačidlo **+** v nadpise karty. V galérii = prerušovaná karta „+ Nový …“ (`gnew`); granty v podujatí a podujatia v grante sa len prepájajú, preto je tam karta „+ Prepojiť …“ (`cardLink`, od 2.2.96); klik otvorí v strede obrazovky oválne pole a pod ním až po začatí písania zoznam existujúcich, ktorý sa písaním filtruje (`linkPick`, `.lkp`, od 2.2.97, želanie majiteľa); pole aj zoznam pod ním majú jemne priehľadnú plochu `--glass-panel` s rozmazaním (od 2.3.10), tenký obrys `--glass-line` aj pri písaní (bez medeného rámika) a jemný tieň, nápoveda („Hľadať…“) má písmo ako nevybraná záložka (14 px, `--muted`, od 2.3.4); rovnaké je „Hľadať“ v menu (od 2.3.3); v zozname projektov (od 2.2.65), grantov a podujatí (od 2.3.45) nie je (želanie majiteľa), pridávajú sa cez **+ Nové** – Platba · Podujatie · Grant · Úloha · Kontakt; Projekt v ponuke od 2.3.45 na želanie majiteľa nie je.
- **Prepojenie s existujúcim záznamom** = tichý riadok „+ Prepojiť existujúce“ (`.addrow.pickrow`, `pickRow`) pod zoznamom; pri tabuľke a zozname s riadkom na pridanie je to ich posledný riadok s rovnakou výškou a deliacou čiarou, „+“ a text sedia so stĺpcami (`.pickln`, od 2.3.15, želanie majiteľa); klik otvorí v strede to isté oválne pole ako pri „+ Prepojiť grant“ a záznamy sa filtrujú písaním – platby podľa popisu, mena, sumy aj dátumu (od 2.3.14, želanie majiteľa; predtým rozbaľovací výber).
- Mazanie vždy cez potvrdzovacie okno.

## 6. Karty a plochy

- Karty sú sklenené (`--glass`). **Nepridávať im `backdrop-filter`** – pod nimi je len hladký prechod, takže by nič nerozmazal, a rozbaľovacie ponuky by sa schovali pod susednú kartu.
- **Panel** (`panel`): `--glass`, rámik, rohy `--rad`, vnútri 18 × 20 px. Nadpis `h2`, vpravo v riadku počet alebo malé tlačidlo.
- **Hlavná karta** (`hero`): pozri časť 4 – Detail.
- **Karta v bočnom paneli** (`dcard`): rámik, rohy `--rad`, vnútri 14 × 16 px, medzi kartami 14 px. Nadpis: **sivá ikona 18 px + tučný text 15 px** („Údaje“, „Platby“). Obsah je buď **zoznam popis – hodnota** (popis vľavo sivý, hodnota vpravo), alebo zoznam riadkov.
- **Karta v galérii** (`gcard`): obrázok 16 : 10 ako v paneli úprav (od 2.3.59, želanie majiteľa; bez obrázka farebný prechod), pod ním názov a 1–2 riadky sivých údajov; pri projektoch len názov (od 2.1.46, želanie majiteľa). Text je 20 px od bočných okrajov; názov je v pokoji sivý (`--muted`) ako položky v ľavom menu a pod myšou sa rozsvieti na medenú (`--accent`) – od 2.1.60, želanie majiteľa. Pri karte úlohy ostáva názov svetlý, pod myšou je tiež medený. Pri prechode myšou sa rámik nemení, okolo karty sa plynulo ukáže veľmi jemná tmavo medená žiara tesne pri karte (`--glow`, od 2.1.52, od 2.1.53 tmavšia a kratšia, želanie majiteľa); od 2.1.54 je najsilnejšia pri kurzore, plynulo ho sleduje a smerom od neho slabne, od 2.1.55 je v prvých pixeloch od okraja žiarivejšia (`.cglow`, `72-ziara.js`; pri obmedzenom pohybe v systéme je rovnomerná) – rovnako pri karte úlohy a čiarkovanej karte „+ Nový…“.
- **Karta na nástenke** (`card`): menšia, v sivom stĺpci; tučný názov, pod ním sivé údaje.
- **Pruh súhrnov** (`strip`): vedľa seba veľké čísla a pod nimi malý sivý popis.
- **Oznámenie** (`notice`): svetlobronzový pás s jednou vetou.
- **Deliace čiary v kartách detailu** (Žiadosť, Výzva, Zmluva, Dokumenty, Podklady, Marketing, Dramaturgia, Zabezpečenie, Úlohy, Spolupráce) nejdú od 2.1.81 od okraja po okraj – začínajú a končia zarovno s textom, vľavo aj vpravo rovnako (`--li` = vnútorný okraj karty: 26 px, na mobile 16 px) – želanie majiteľa.

## 7. Vybraná položka

Jeden vzhľad pre všetko, čo je „práve otvorené“: položka v ľavom menu, vybraný text v zozname textov, (cieľovo aj vybraná položka v iných zoznamoch).
- pozadie `--sel`, rámik `--glass-line`,
- ikona medená (`--accent`), text v menu `--ink`,
- v menu pilulka, v zoznamoch rohy `--rad`,
- pod myšou sa v ľavom menu (aj „Hľadať“ a „Zbaliť menu“) len plynule rozsvieti text s ikonou na medenú (`--accent`), bez plochy – tú má iba vybraná položka (od 2.1.56, želanie majiteľa).
- **ľavé zoznamy v detaile** (`.txi` – Žiadosť, Výzva, Zmluva, Dokumenty, Podklady, Marketing, Dramaturgia, Zabezpečenie, Úlohy, Spolupráce) majú od 2.1.75 rovnaké písmo a farby ako ľavé menu (želanie majiteľa): 15 px, v pokoji sivé 500, vybraný `--ink` 600 s medenou ikonou, ikony 18 px, pod myšou len medený text s ikonou; popis pod názvom ostáva sivý 13 px.

## 8. Záložky

**a) Záložky v detaile záznamu** (`ptabs ntabs`) – grant, podujatie, projekt. Od 2.1.84 vyzerajú rovnako ako prepínač pohľadu vo Financiách (c): tenký obrys okolo celej skupiny, text 14 px, neaktívne sivé, vybraná má plochu `--sel`, obrys `--glass-line` a hrubšie písmo; bez čiary pod riadkom (želanie majiteľa). Od 2.2.63 (želanie majiteľa) je lišta široká presne ako hlavný panel nad ňou a záložky sú v nej pri sebe od ľavého okraja (od 2.2.82, želanie majiteľa). Sú to **samostatné časti** (od 2.2.83, želanie majiteľa): menu je pilulka tesne okolo záložiek (`--glass2`, `--glass-line`) a zvyšok šírky vpravo vypĺňa jeden kraj s plochou `--sel` a obrysom `--glass-line` ako vybraná záložka, s polovičným krytím, hore aj dole o 1 px vyšší ako ona; medzi nimi je medzera 6 px, cez ktorú vidno pozadie stránky, hrana kraja kopíruje oblúk menu a hroty hore a dole sú ostré (tvar počíta `tabFill`); od 2.3.67 (želanie majiteľa) je ten istý kraj zrkadlovo aj pred menu, široký len asi 20 px, a jeho vonkajší okraj lícuje s kartou nad ním (pri nedostatku miesta kraje nie sú a okolo celej lišty je jeden rámik). Záložky v strede s krajmi na oboch stranách sú vo verzii 2.2.81 (commit 3ca85d6); pri projekte je na tú šírku celý rad aj s tlačidlom vpravo. Pred názvom je čiarová ikonka 15 px (`tabIco` v `73-zalozky.js`, od 2.2.65, želanie majiteľa), pri vybranej medená, rovnaká záložka má všade rovnakú. Na úzkej obrazovke sa skupina posúva do strany a vybraná je vždy vidieť. Záložky grantu majú v jednom rámiku dve časti (Rozpočet · Úlohy · Podujatia · Dokumenty a Výzva · Žiadosť · Zmluva · Vyúčtovanie), delí ich krátka zvislá čiara (`.ntsep`, 16 px, `--muted`, od 2.3.65 znova, želanie majiteľa); na mobile je to jeden riadok, ktorý sa posúva do strany. Lišta so záložkami (`.ptbar`) **ostane pri posúvaní hore** pod názvom a obsah ide popod ňu; pozadie má výrez pozadia stránky s jemným stratením dolu, takže nevidno pás. Po prepnutí záložky je pod lištou začiatok nového obsahu (`tabStick`, `tabTop` v `73-zalozky.js`).

**b) Záložky-tabletky s počtom – v zoznamoch** (`ptabs`). Text 15–16 px, za názvom malý sivý počet. Vybraná má pozadie `--sel`, tenký obrys `--glass-line` ako vybraná položka v ľavom menu (od 2.1.69, želanie majiteľa) a hrubšie písmo (600), nevybrané tenšie (400, od 2.1.68, želanie majiteľa); šírka sa drží podľa hrubšieho písma, takže sa pri prepnutí nič neposunie – platí pre všetky záložky a prepínače (`.zw`, `73-zalozky.js`). Slúžia na rozdelenie zoznamu na skupiny (Osoby / Firmy…, Plánované / Prebieha…).

**c) Prepínač pohľadu** (`tabs`): 2–3 spojené gombíky v rámiku, vybraný gombík má `--sel`. Len na prepnutie **spôsobu zobrazenia** (Galéria / Tabuľka, Tabuľa / Zoznam, Po dielach / Podľa ľudí). Nie na skupiny.

**Pod myšou** sa pri všetkých troch druhoch len plynule rozsvieti text na medenú (`--accent`), bez plochy – tú má iba vybraná záložka, rovnako ako v ľavom menu (od 2.1.57, želanie majiteľa).

Iné druhy záložiek sa nepoužívajú.

## 9. Štítky

**a) Stav = `chip`.** Malý okrúhly štítok so sivým pozadím, vľavo farebná bodka, vedľa text. Farba bodky je zo zoznamu `OPT`:

| Čoho | Stavy (farba bodky) |
|---|---|
| Podujatie | Nápad (sivá) · V príprave (okrová) · Prebieha (medená) · Zrealizované (zelená) · Zrušené (červená) |
| Grant | Nápad · Píšeme žiadosť (okrová) · Podané (hrdzavá) · Schválené (medená) · Zrealizované (olivová) · Vyúčtované (zelená) · Nepodporené (červená) · Pozastavené (slivková) |
| Úloha | Inbox (sivá) · Tento týždeň (medená) · Rozpracované (hrdzavá) · Hotové (zelená) |
| Priorita | Urgentné (červená) · Normálne (okrová) · Nízka (zelená) |
| Spolupráca | Osloviť (sivá) · Oslovení (okrová) · Potvrdení (zelená) · Odmietnutí (červená) |

Odkaz na žiadosť je v hlavnej karte grantu oválne tlačidlo s textom **E-grant** (`.evedit.evtxt`), rovnako vysoké a s rovnakým obrysom a písmom ako štítok stavu, a stojí hneď za ním: stav · E-grant · Google Disk · ceruzka (od 2.3.70, želanie majiteľa). Sumy v hlavnej karte grantu sú široké podľa dlhšieho z popisku a sumy, voľné miesto je rozdelené medzi ne; pri zužovaní okna sa zmenší až na 18 px a len potom ide posledná suma na nový riadok, na telefóne sú po troch (od 2.3.64, želanie majiteľa). Keď je obrázok hlavnej karty hore (okno do 860 px, telefón), stav a ikonky sú cez neho v pravom hornom rohu, 12 px od okrajov, na tmavom skle ako pri projekte (od 2.3.60). Medzera medzi sumami, pruhom čerpania a čiarami termínov je na pohľad rovnaká, 18 px (od 2.3.53). Ikonky v pravom hornom rohu hlavnej karty grantu a podujatia sú 20 px od horného aj pravého okraja (od 2.3.52). V užšom okne (do 1 100 px) idú štítok a ikony nad názov, keď sa vedľa neho nezmestia, do 1 000 px sú termíny po dvoch; poskytovateľ a výzva idú na celú šírku karty a zoznam vľavo pod záložkami má aspoň 220 px (od 2.3.51). V hlavnej karte grantu sú sumy, pruh a termíny pri spodnom okraji, medzera pod nimi je rovnaká ako nad tlačidlami hore (od 2.3.50); v nej idú sumy, pruh čerpania a termíny spoločne od ľavého po pravý okraj obsahu karty (od 2.1.71, želanie majiteľa), dovetok za termínom („pred 5 dňami“) má písmo ako popisky, 12 px sivé (od 2.3.49), pruhy aj čiary nad termínmi majú oblé konce (od 2.1.74); okraj vľavo aj vpravo je 30 px (od 2.1.73, aj pri podujatí); percento čerpania nie je vypísané, ukáže sa v bublinke pri myši nad pruhom. Od 2.1.83 sú sumy, pruh aj termíny spolu pri spodnom okraji karty (dole 30 px ako po stranách); počet dní je sivo hneď za dátumom („5. 1. 2027 · o 8 dní“, po termíne červeno) a pri splnenom termíne sa „hotovo“ nepíše – stačí zelená čiara.

Štítok stavu v hlavičke grantu a podujatia je zároveň tlačidlo (od 2.1.11, `stChip`): od 2.1.66 je rovnako vysoký (34 px) a s rovnakým obrysom a sivým textom ako okrúhle tlačidlá vedľa neho (`.hacts`, želanie majiteľa; farebná ostala bodka stavu), pri myši sa jemne vyplní ako ony, klik otvorí pod ním plávajúcu ponuku (rovnaká ako „+ Nové“, `.newmenu.stmenu`) so všetkými stavmi s bodkou, aktuálny je ako vybraná položka; výber sa hneď uloží. Kto nesmie upravovať, vidí obyčajný štítok. Ten istý štítok je od 2.2.17 (želanie majiteľa) aj v poli Stav v bočnom paneli podujatia a grantu. Rovnakú ponuku otvára od 2.3.9 (želanie majiteľa) aj bodka stavu partnera a sponzora v Spoluprácach – pod bodkou, a keď dole nie je miesto, nad ňou; bodku nikdy neprekryje. Ponuka pod štítkom stavu a pod „+ Nové“ je od 2.3.11 (želanie majiteľa) presne taká široká ako jej tlačidlo; štítok má preto v každom stave rovnakú šírku podľa najdlhšieho názvu. Všetky plávajúce ponuky (`.newmenu`) majú od 2.3.12 (želanie majiteľa) sklenenú plochu s tenkým obrysom, sivé písmo ako záložky, vybranú položku ako ľavé menu (`--sel` s obrysom, tučné) a pod myšou len medený text. „+ Nové“ má od 2.3.13 pred položkami ikonky sekcií z ľavého menu, zarovnané s nimi.

V tesných zoznamoch stačí samotná **bodka stavu** (ako pri textoch podujatia), s popisom pri prechode myšou.

**b) Rola / označenie / filter = `tg`.** Okrúhly štítok s farebným rámikom a jemne zafarbeným pozadím („Dobrovoľník“, „Partner“). Vypnutý filter je prerušovaný a sivý. Používa sa na roly kontaktov, filtre nad zoznamom a úlohy ľudí na podujatí.

**c) Termín:** po termíne a „dnes“ červeno tučne (`late`).

Iné druhy štítkov sa nepoužívajú.

## 10. Zoznamy a tabuľky

- **Tabuľka** (`table`): hlavička 12–13 px sivá, riadky oddelené tenkou čiarou, žiadne zvislé čiary. Kliknutie na riadok otvorí záznam. Súčty v pätičke tučne.
- **Filter denníka vo Financiách** (`.ffpick`, `ffBtn`, od 2.3.78, želanie majiteľa): štyri oválne tlačidlá bez šípok v tom istom riadku ako Denník · Projekty · Kategórie, vpravo od ikonky filtra; klik otvorí sklenenú ponuku (`popMenu`, `.lpmenu`), vybraná hodnota je svetlá. V okne do 1100 px sú pod záložkami, na telefóne po dvoch.
- **Rozpočtová položka v tabuľke platieb** (`.lpick`, `lpBtn`, od 2.3.75, želanie majiteľa): len text bez šípok; pod myšou medený na oválnom `--hov`, klik otvorí sklenenú ponuku položiek (`popMenu`, `.lpmenu`) zarovnanú s textom, vybraná je ako vybraná položka, kategórie sú malé nadpisy, dlhý zoznam sa posúva. V Rozpočte grantu tabuľka nemá stĺpec Kategória a označenie „· spolufin.“ je od 2.3.82 za popisom platby v tom istom riadku. Systémový rozbaľovací zoznam do tabuliek nepatrí.
- Prvý stĺpec = názov s ikonou typu (osoba, firma…), tučne.
- E-mail a telefón sú odkazy (dajú sa rovno otvoriť).
- **Riadkový zoznam** (`items`): riadky s tenkou čiarou medzi nimi; vľavo názov, vpravo sivé údaje a suma. Pri prechode sa názov zafarbí bronzovo.
- Odstránenie z prepojeného zoznamu = × vpravo, ktoré sa ukáže pri prechode myšou. Na karte v galérii (granty v podujatí, podujatia v grante) je to ikonka rozpojenia (pretrhnutá reťaz) v pravom hornom rohu obrázka, vzhľad ako okrúhle ikonky v hlavičke detailu (tenký obrys), ikona farbou textu, pod myšou medená, pod ňou polopriehľadná plocha `--glass-float`, cez ktorú vidno obrázok; ukáže sa pod myšou, na dotyku je stále (`.gunl>.icb`, od 2.3.8, želanie majiteľa).

## 11. Formuláre

- Polia: plocha `--surface`, rámik 1 px, rohy 8 px, vnútri 7 × 10 px, text 14 px. Pri písaní je medený len tento rámik, bez obrysu okolo (od 2.2.23, želanie majiteľa); tlačidlá a odkazy majú pri klávesnici obrys ďalej.
- **Komentár** (`cmtBox`, `.cmtbox`) sa od 2.1.80 píše priamo na kartu – pole bez rámika, zarovnané s nadpisom, rastie s textom; vpravo v tom istom riadku je len ikona odoslania (keď je čo odoslať, je medená) – želanie majiteľa.
- **Limit znakov** v Žiadosti (`.galim`) je od 2.1.79 len číslo v štýle okolitého textu – bez rámika a šípok, prázdne ukazuje „—“, pri písaní je medené (želanie majiteľa).
- **Úprava na mieste** (bočný panel, karty): pole bez rámika a pozadia, pri prechode jemné pozadie, po kliknutí rámik. Bez tlačidla Uložiť.
- Popis poľa: v karte vľavo sivý v mriežke „popis – hodnota“, inde nad poľom (13 px, sivý).
- Výber záznamu (projekt, kontakt…): pole s našepkávaním (`combo`), v ktorom sa dá aj vytvoriť nový kontakt.
- **Dátum** (od 2.2.23): v kóde obyčajné `<input type="date">`; na počítači sa samo zmení na textové pole s vlastným kalendárom (`45-vyber-datumu.js`, `.dcal` – sklo, vybraný deň medený, dnešok medený krúžok), na dotykových zariadeniach ostáva výber telefónu. Označený text je všade medený.
- Výber z 2–4 možností: prepínač (`seg`), napr. Výdavok / Príjem.
- Viac možností naraz: štítky `tg` alebo `mchips`.
- Zaškrtnutie: štvorček 17 px, zaškrtnutý zelený s fajkou.
- Krátke pole „+ Pridať …“ s Enterom na rýchle pridanie (úloha, krok).

## 12. Bočný panel (vzor: kontakt)

- Vysúva sa sprava, na počítači je pri všetkých záznamoch široký 320 px (od 2.2.16 o tretinu užší, želanie majiteľa; predtým 420–480 px), na mobile na celú šírku. Zvyšok stránky stmavne. Nové veci v paneli sa musia zmestiť do 290 px (podujatie, grant a projekt do 278 px), v karte do 264 px.
- **Oddeľovače v paneli** (`.psep`, od 2.2.26, želanie majiteľa): tenká čiara ako v ľavom menu, začína presne na hrane názvov polí a vpravo končí rovnako ďaleko od okraja panela (od 2.2.30); pri podujatí pod Stavom (od 2.2.33) a pod Miestom, pri grante (od 2.2.52, želanie majiteľa) pod Stavom a Projektom a potom pod Poskytovateľom, Programom, Číslom výzvy a Číslom zmluvy a (od 2.2.55) nad sumami, ktoré začínajú Dotáciou, pri podujatí, grante a projekte nad odkazmi. Pole Zodpovedný od 2.2.56 (želanie majiteľa) v paneli podujatia, grantu ani projektu nie je; staré hodnoty `lead` ostali v dátach a pri grante ich dostanú úlohy zo zmluvy.
- **Rozsahy v paneli grantu** (`.rng`, od 2.2.47, želanie majiteľa): Podanie žiadosti, Dotácia a Realizácia sú jeden riadok „od – do“ v tvare rozsahu („1. 2. – 31. 12. 2026“, dva rôzne roky bez medzier). Každá polovica sa upravuje klikom na ňu; v dátach ostávajú dve polia. Zoznam je v `RNG`.
- **Sumy v paneli** (od 2.2.51, želanie majiteľa): v pokoji „4 500 €“ alebo „258,62 €“ (`moneyOut`), pri písaní len číslo; číta ich `moneyIn` (čiarka aj bodka, medzery, €). Dotácia od – do má jedno € na konci. Prázdne pole je bez €. Percentá (`t:"pct"`, od 2.2.57) sa správajú rovnako: „20 %“ (`pctOut`).
- **Polia v paneli** (od 2.2.18, želanie majiteľa): pod myšou a pri písaní jemné svetlejšie pozadie `--field`, nikdy tmavé; hodnoty 12,5 px sivou `--muted` ako text štítka Stav, ukážkový text bledší; hodnoty začínajú pod sebou. Od 2.2.20 sú v pokoji bez rámika aj výberové polia (Projekt, Grant…), človek sa mení klikom na jeho krúžok (bez „Zmeniť“) a číselné polia nemajú šípky.
- **Vpravo hore ikonové tlačidlá bez rámika:** ceruzka (upraviť / zobraziť všetky polia), kôš (zmazať), × (zavrieť).
- **Hlavička:** vľavo fotka / ikona / obrázok (rohy `--rad`), vpravo názov (20 px), pod ním organizácia, štítky a riadky kontaktov s ikonou a malou šípkou ↗ „otvoriť“.
- **Telo:** karty `dcard` s ikonou a nadpisom (Údaje, Platby, Projekty…). Prázdne polia sa v režime čítania nezobrazujú; ceruzka ich ukáže.
- Projekt, grant a podujatie (od 2.2.9, želanie majiteľa): bez hornej lišty a bez „Otvoriť stránku“, titulný obrázok je hneď hore v paneli, hore aj po stranách 2 px od jeho obrysu (od 2.2.45, želanie majiteľa), všetky rohy súbežné s panelom, pomer strán 16 : 10 (od 2.3.58, želanie majiteľa) pri každej šírke (od 2.2.42). Dole má tenkú linku `--glass-line`, ktorá sa po stranách stratí (vyššie ho lemuje obrys panela), a jemný tieň `--cov-sh` (od 2.2.44). Obrázok aj rámik ostávajú hore (`#dw-cov`) a posúva sa len obsah pod nimi (od 2.2.62, želanie majiteľa); v nízkom okne (do 560 px) sa posúvajú spolu. Bez fotky je na jej mieste prázdny rámik `.dnocov` (od 2.2.60, želanie majiteľa): rovnaká veľkosť aj rohy, tenká linka dookola, bez tieňa, v strede tlmená ikonka obrázka; kliknutie vyberie obrázok, kto nemôže upravovať, má ho len na pohľad. Názov má tlmenú farbu `--muted` ako hodnoty polí, nie bielu (od 2.2.34, želanie majiteľa), a pod ním je 20 px (od 2.2.39). Vpravo hore sú okrúhle ikonky **obrázka** a **Zavrieť** a ostávajú na mieste aj pri posúvaní. Na počítači sa ukážu, až keď je myš na paneli (od 2.2.46, želanie majiteľa), na dotykových zariadeniach sú vidno stále; od kraja panela sú 10 px zhora aj sprava; panel zavrie aj Esc a klik mimo neho. Ikonka obrázka (od 2.2.31, želanie majiteľa) sa volá „Zmeniť obrázok“ a otvorí ponuku Zmeniť, Posunúť, Odstrániť; pri zázname bez obrázka nie je (od 2.2.61, želanie majiteľa). Mazanie záznamu nie je v rohu, ale pod všetkými poľami: box s tenkým rámikom na šírku čiar (od 2.2.32, želanie majiteľa), v strede sivý kôš a text **Vymazať podujatie / grant / projekt** (`.ddel`), pod myšou červený text na `--hov`; pred zmazaním sa pýta. Vnútorný okraj týchto panelov je vľavo aj vpravo 20 px. Trieda `dtop-cov`, druhy v `DW_COV`. Pri poli **Google Disk** (názov od 2.2.14, kľúč `driveFolder`) je od 2.2.13 (želanie majiteľa) ikonka **Kopírovať odkaz** (`data-copyurl`), nie „Otvoriť“; otvára sa ikonkou Disku na stránke záznamu. Rovnakú ikonku má od 2.2.35 (želanie majiteľa) aj **FB event** pri podujatí a od 2.2.36 **E-grant** pri grante (odkaz na výzvu je od 2.2.50 len v záložke Výzva nad „Načítať výzvu“; Žiadosť / systém je od 2.2.49 zlúčená do E-grantu, želanie majiteľa; „E-grant (starý)“ sa ukáže len pri grante, ktorý mal dva rôzne odkazy); všetky sa otvárajú na stránke záznamu. „Otvoriť“ majú len odkazy v ostatných paneloch. Poznámka sa od 2.2.15 (želanie majiteľa) ukazuje len pri podujatí a grante, ktoré ju už majú vyplnenú.

## 13. Prázdne stavy, načítanie, správy

- **Prázdny stav** (`empty`): sivý text 14 px, jedna-dve vety: **čo tu bude** a **ako to pridať**. Kde sa dá rovno pridať, je pod textom tlačidlo. Nepoužívať holé „Zatiaľ nič.“
  - Príklad: „Zmluvy, technický rider, scenár, plagát… Nahrajte PDF alebo obrázok, alebo vložte odkaz na Google Disk.“
- **V galérii** na stránke projektu je na konci prerušovaná karta „+ Nový …“; prázdna skupina v zozname grantov a podujatí má panel s vetou.
- **Filter bez výsledku:** „V tomto filtri nie sú žiadne … “ (+ tlačidlo „Zrušiť filter“, ak sa dá).
- **Záznam neexistuje:** „Podujatie sa nenašlo.“ + tlačidlo „Späť na podujatia“.
- **Načítanie:** „Načítavam …“ sivým textom.
- **Potvrdenie akcie:** krátka tmavá bublina dole (`toast`): „Uložené.“, „Text skopírovaný.“
- **Otázka pred zmazaním:** okno s vetou („Zmazať kontakt „…“? Toto sa nedá vrátiť.“) a tlačidlami Zrušiť / Zmazať.

## 14. Ikony

Jednoduché čiarové ikony (hrúbka čiary 1,8), veľkosť 18 px (v nadpise karty), 17–18 px v ikonových tlačidlách, 22 px v zozname textov. Farba podľa textu (väčšinou `--muted`). **Nepoužívať emoji** (☑, 💬) – namiesto nich ikonu.

## 15. Texty v aplikácii

- Po slovensky, vykať („Napíšte text…“, „Vyberte…“).
- Tlačidlá: sloveso alebo „Nový / Nová / Nové …“ podľa rodu („Nová úloha“, „Nové podujatie“, „Nový kontakt“).
- Pridávanie: vždy „+ Pridať …“ (nie „+ Nový“, „+ Úloha“, „+ Položka“).
- Placeholder v poli končí tromi bodkami („Hľadať meno, organizáciu, e-mail“ bez bodiek je výnimka pre hľadanie).
- Žiadne zmienky o claude.ai – aplikácia beží vo WordPresse.

---

## Kontrolný zoznam pred odovzdaním zmeny

1. Sú všetky farby pomenované (`var(--…)`)? Funguje to v tmavom aj svetlom režime?
2. Je na obrazovke najviac jedno bronzové tlačidlo?
3. Použil som existujúci druh tlačidla, karty, záložky, štítka – žiadny nový?
4. Sú veľkosti písma zo stupnice (časť 2) a rohy 4 / 8 / 12 / okrúhle?
5. Má každý prázdny zoznam vetu „čo tu bude a ako to pridať“?
6. Vyzerá to dobre na mobile (do 760 px)?
7. Nie sú vzhľadové nastavenia napísané priamo v prvku (`style="…"`), keď existuje pomenovaný štýl?
