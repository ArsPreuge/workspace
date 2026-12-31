<?php
/**
 * Pripojenie pre Claude a ChatGPT – platby a zmluvy (od 2.1.94): nástroj „platby“ (nájde platby v peňažnom denníku) a „vytvor_zmluvu“
 * (pripraví zmluvu o dielo k platbe). Volá ich inc/mcp.php.
 *
 * Len pre človeka, ktorý sa pripojil svojím účtom (OAuth) a má Financie: hľadať smie pri práve čítať, zmluvu pripraviť pri práve upravovať.
 * Spoločný kľúč agenta (Hermes) platby nevidí. Rodné číslo, OP, číslo účtu, adresa ani poznámky sa nikdy neposielajú; keby boli napísané v popise platby, vynechajú sa.
 *
 * Zmluva sa neukladá ako hotový text: do platby sa zapíše len to, čo sa v okne „Vytvoriť zmluvu“ vypĺňa (pole contract). Znenie z toho poskladá
 * aplikácia až pri otvorení (app/js/61-zmluvy.js) a údaje človeka si doplní z kontaktu – v odpovedi ani v platbe preto nie sú.
 * contract = {kind: oz|az, subject, event?, amt?, when?, due?, place?, signDate?, extra?: [ustanovenia], at, by, done?} – čo chýba, doplní aplikácia
 * (dátumy podľa podujatia a grantu, odmena podľa platby); done = zmluva už bola uložená k platbe ako súbor.
 */
if (!defined('ABSPATH')) exit;

/** Smie prihlásený cez toto pripojenie pracovať s platbami? ($lvl 1 = hľadať, 2 = pripraviť zmluvu) */
function arsp_mcp_fin_can($lvl) { return arsp_mcp_personal() && arsp_acc_can('financie', $lvl) && !arsp_acc_hide_amounts(); }

/** Text z platby bez čísla účtu, rodného čísla a OP (aj tých, ktoré sú v kontaktoch). */
function arsp_mcp_pay_text($s) {
    static $secret = null;
    if ($secret === null) {
        $secret = array(); $D = arsp_mcp_data();
        foreach ((isset($D['contacts']) ? $D['contacts'] : array()) as $c) foreach (array('iban', 'birthNo', 'idNo') as $k) {
            $v = preg_replace('/[^A-Za-z0-9]/', '', isset($c[$k]) && is_scalar($c[$k]) ? (string) $c[$k] : '');
            if (strlen($v) >= 6) $secret[] = implode('[\s\/.-]*', str_split($v));
        }
    }
    $s = (string) $s;
    foreach (array_chunk($secret, 100) as $x) $s = preg_replace('~(?<![A-Za-z0-9])(?:' . implode('|', $x) . ')(?![A-Za-z0-9])~i', '…', $s);
    $s = preg_replace('~\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b~', '…', $s);      /* IBAN */
    $s = preg_replace('~\b(?:\d{1,6}-)?\d{6,10}\s?/\s?\d{3,4}\b~', '…', $s);                              /* číslo účtu/banka, rodné číslo s lomkou */
    return trim($s);
}

/** Názov prepojeného záznamu platby. */
function arsp_mcp_pay_name($x, $k, $col) { return arsp_mcp_name($col, isset($x[$k]) ? $x[$k] : ''); }

/** Koľko dokladov má platba a koľko z nich je na Google Disku (od 2.3.19), napr. „2, na Disku 1“. */
function arsp_mcp_pay_docs($x) {
    static $A = null, $F = null; if ($A === null) { $A = (array) get_option('arsp_assets', array()); $m = get_option('arsp_gd_map', array()); $F = isset($m['f']) ? $m['f'] : array(); }
    $n = 0; $on = 0;
    foreach ((isset($x['docs']) && is_array($x['docs']) ? $x['docs'] : array()) as $d) {
        if (!is_array($d)) continue; $n++; $as = !empty($d['asset']) ? (string) $d['asset'] : '';
        if (!empty($d['driveId']) || ($as !== '' && (!empty($A[$as]['drive']) || isset($F['transactions/' . $x['id'] . '/' . $as])))) $on++;
    }
    return $n ? $n . ', na Disku ' . $on : '';
}
/** Príjem rozdelený na viac grantov: grant a suma, ktorá mu z platby patrí. */
function arsp_mcp_pay_split($x) {
    $s = arsp_tx_split($x); if (!$s) return array(); $m = !empty($x['_masked']); $o = array(); $main = isset($x['grantId']) ? (string) $x['grantId'] : '';
    $rest = (isset($x['amount']) ? (float) $x['amount'] : 0) - array_sum($s);
    if ($main !== '') $s = array($main => $rest + (isset($s[$main]) ? $s[$main] : 0)) + $s;
    foreach ($s as $id => $a) $o[] = array('grant' => arsp_mcp_pay_name(array('g' => (string) $id), 'g', 'grants'), 'suma' => $m ? 'skrytá' : round($a, 2));
    return $o;
}
function arsp_mcp_pay_out($x) {
    $plan = empty($x['date']) || (isset($x['paid']) && $x['paid'] === false);
    $files = 0; foreach ((isset($x['docs']) && is_array($x['docs']) ? $x['docs'] : array()) as $d) if (is_array($d) && isset($d['kind']) && $d['kind'] === 'zmluva') $files++;
    $draft = !empty($x['contract']) && is_array($x['contract']) && empty($x['contract']['done']);
    $line = arsp_mcp_get('budgetLines', isset($x['lineId']) ? $x['lineId'] : '');
    $lg = $line && isset($line['grantId']) ? $line['grantId'] : null;   /* položka platí, len kým je platba pri jej grante (ako onLine v aplikácii) */
    $line = $lg !== null && in_array($lg, array(isset($x['grantId']) ? $x['grantId'] : '', isset($x['cofinGrantId']) ? $x['cofinGrantId'] : ''), true) ? $line : null;
    return arsp_mcp_clean(array(
        'id' => $x['id'], 'typ' => isset($x['type']) && $x['type'] === 'prijem' ? 'príjem' : 'výdavok',
        'suma' => !empty($x['_masked']) ? 'skrytá' : (isset($x['amount']) && $x['amount'] !== '' ? round((float) $x['amount'], 2) : ''),
        'datum' => isset($x['date']) ? (string) $x['date'] : '', 'stav' => $plan ? 'plánovaná (nezaplatená)' : 'zaplatená',
        'ucet' => isset($x['account']) && $x['account'] === 'hotovost' ? 'hotovosť' : 'banka',
        'popis' => arsp_mcp_cut(arsp_mcp_pay_text(isset($x['desc']) ? $x['desc'] : ''), 300),
        'kontakt' => arsp_mcp_pay_name($x, 'contactId', 'contacts'), 'kontakt_id' => isset($x['contactId']) ? (string) $x['contactId'] : '',
        'protistrana_v_banke' => arsp_mcp_pay_text(isset($x['bank']['name']) ? $x['bank']['name'] : ''),
        'projekt' => arsp_mcp_pay_name($x, 'projectId', 'projects'), 'podujatie' => arsp_mcp_pay_name($x, 'eventId', 'events'),
        'grant' => arsp_mcp_pay_name($x, 'grantId', 'grants'), 'rozdelenie_na_granty' => arsp_mcp_pay_split($x), 'spolufinancovanie_grantu' => arsp_mcp_pay_name($x, 'cofinGrantId', 'grants'),
        'rozpoctova_polozka' => $line && isset($line['name']) ? (string) $line['name'] : '', 'kategoria' => isset($x['category']) ? (string) $x['category'] : '',
        'zmluva' => $files ? 'uložená' : ($draft ? 'pripravená, ešte neuložená' : (!empty($x['contract']['body']) ? 'na podpis' : '')),
        'udaje_v_kontakte' => !$files && !empty($x['contract']) && !empty($x['contactId']) && arsp_mcp_get('contacts', (string) $x['contactId']) ? (($m = arsp_mcp_pay_miss((string) $x['contactId'])) ? 'chýba: ' . implode(', ', $m) : 'úplné') : '',   /* pripravená alebo nepodpísaná zmluva */
        'doklady' => arsp_mcp_pay_docs($x),
    ));
}

/** Čo druhej strane zmluvy chýba v kontakte – len názvy údajov, nikdy hodnoty (dátum narodenia vie aplikácia zistiť aj z rodného čísla). */
function arsp_mcp_pay_miss($cid) {
    $c = arsp_mcp_get('contacts', $cid); if (!$c || !empty($c['_stub'])) return array();
    $p = empty($c['ctype']) || $c['ctype'] === 'osoba'; $m = array();
    if (empty($c['address'])) $m[] = $p ? 'bydlisko' : 'sídlo';
    if (empty($c['iban'])) $m[] = 'IBAN';
    if ($p) { if (empty($c['birthDate']) && empty($c['birthNo'])) $m[] = 'dátum narodenia'; if (empty($c['birthNo'])) $m[] = 'rodné číslo'; if (empty($c['idNo'])) $m[] = 'číslo OP'; }
    return $m;
}

/** Suma z parametra („400“, „400,50“, 400.5) alebo null. */
function arsp_mcp_pay_num($a, $k, $label) {
    if (!isset($a[$k]) || $a[$k] === '') return null;
    $v = is_string($a[$k]) ? str_replace(array(' ', "\xc2\xa0", '€', ','), array('', '', '', '.'), $a[$k]) : $a[$k];
    if (!is_numeric($v) || $v < 0) throw new Exception($label . ' musí byť číslo, napr. 400 alebo 400.50.');
    return round((float) $v, 2);
}
function arsp_mcp_pay_date($a, $k, $label) {
    if (empty($a[$k])) return '';
    if (!arsp_mcp_isdate($a[$k]) || !checkdate((int) substr($a[$k], 5, 2), (int) substr($a[$k], 8, 2), (int) substr($a[$k], 0, 4))) throw new Exception($label . ' musí byť dátum v tvare RRRR-MM-DD.');
    return $a[$k];
}

/* ------------------------------------------------------------------ platby */

function arsp_mcp_platby($a) {
    if (!arsp_mcp_fin_can(1)) throw new Exception('Platby vidí len človek, ktorý sa pripojil svojím účtom a má prístup k Financiám (Ars Preuge → Prístupy).');
    $words = function ($s) { return array_values(array_filter(preg_split('/[^\p{L}\p{N}]+/u', arsp_mcp_norm($s)), 'strlen')); };
    $who = $words(isset($a['kto']) ? $a['kto'] : ''); $q = $words(isset($a['hladaj']) ? $a['hladaj'] : '');
    $sum = arsp_mcp_pay_num($a, 'suma', 'Suma'); $min = arsp_mcp_pay_num($a, 'suma_od', 'Suma od'); $max = arsp_mcp_pay_num($a, 'suma_do', 'Suma do');
    $from = arsp_mcp_pay_date($a, 'datum_od', 'Dátum od'); $to = arsp_mcp_pay_date($a, 'datum_do', 'Dátum do');
    $gr = !empty($a['grant']) ? arsp_mcp_find('grants', $a['grant'], 'Grant') : null;
    $ev = !empty($a['podujatie']) ? arsp_mcp_find('events', $a['podujatie'], 'Podujatie') : null;
    $pr = !empty($a['projekt']) ? arsp_mcp_find('projects', $a['projekt'], 'Projekt') : null;
    $typ = isset($a['typ']) ? (string) $a['typ'] : ''; $lim = max(1, min(100, (int) (isset($a['limit']) ? $a['limit'] : 30)));
    $f = function ($x, $k) { return isset($x[$k]) && is_scalar($x[$k]) ? (string) $x[$k] : ''; };
    $has = function ($hay, $need) use ($words) {   /* každé slovo musí byť začiatkom niektorého slova – na poradí, dĺžňoch a veľkosti písma nezáleží */
        $H = $words($hay);
        foreach ($need as $n) { $ok = false; foreach ($H as $h) if (strpos($h, $n) === 0) { $ok = true; break; } if (!$ok) return false; }
        return true;
    };
    $ok = function ($x, $wait) use ($who, $q, $sum, $min, $max, $from, $to, $gr, $ev, $pr, $typ, $f, $has) {
        $am = isset($x['amount']) && empty($x['_masked']) ? round((float) $x['amount'], 2) : null; $d = $f($x, 'date');
        $t = $f($x, 'type') === 'prijem' ? 'prijem' : 'vydavok';
        if ($typ !== '' && $typ !== 'vsetko' && $t !== $typ) return false;
        if ($sum !== null && ($am === null || abs($am - $sum) > 0.004)) return false;
        if ($min !== null && ($am === null || $am < $min - 0.004)) return false;
        if ($max !== null && ($am === null || $am > $max + 0.004)) return false;
        if ($from !== '' && ($d === '' || $d < $from)) return false;
        if ($to !== '' && ($d === '' || $d > $to)) return false;
        if ($gr && ($wait || ($f($x, 'grantId') !== $gr['id'] && $f($x, 'cofinGrantId') !== $gr['id'] && !isset(arsp_tx_split($x)[$gr['id']])))) return false;
        if ($ev && ($wait || $f($x, 'eventId') !== $ev['id'])) return false;
        if ($pr && ($wait || $f($x, 'projectId') !== $pr['id'])) return false;
        $b = isset($x['bank']) && is_array($x['bank']) ? $x['bank'] : array(); $c = arsp_mcp_get('contacts', $f($x, 'contactId'));
        $names = ($c ? $f($c, 'name') . ' ' . $f($c, 'legalName') : '') . ' ' . arsp_mcp_pay_text($f($b, 'name'));
        $txt = arsp_mcp_pay_text($f($x, 'desc') . ' ' . $f($b, 'msg'));
        if ($who && !$has($names, $who) && !$has($names . ' ' . $txt, $who)) return false;
        if ($q && !$has($names . ' ' . $txt . ' ' . $f($x, 'category') . ' ' . $f($x, 'docNo'), $q)) return false;
        return true;
    };
    $new = function ($x, $y) { return strcmp(!empty($y['date']) ? $y['date'] : '9999', !empty($x['date']) ? $x['date'] : '9999'); };
    $T = array(); foreach (arsp_mcp_list('transactions') as $x) if ($ok($x, false)) $T[] = $x;
    $W = array(); foreach (arsp_mcp_list('bankMoves') as $x) if ($ok($x, true)) $W[] = $x;
    usort($T, $new); usort($W, $new);
    $out = array('pocet' => count($T), 'platby' => array_map('arsp_mcp_pay_out', array_slice($T, 0, $lim)));
    if ($W) {   /* stiahnuté z banky, ale človek ešte nerozhodol, či už v denníku sú */
        $out['cakaju_na_potvrdenie'] = array_map(function ($x) {
            return arsp_mcp_clean(array('typ' => isset($x['type']) && $x['type'] === 'prijem' ? 'príjem' : 'výdavok', 'suma' => round((float) (isset($x['amount']) ? $x['amount'] : 0), 2), 'datum' => isset($x['date']) ? (string) $x['date'] : '',
                'protistrana_v_banke' => arsp_mcp_pay_text(isset($x['bank']['name']) ? $x['bank']['name'] : ''), 'popis' => arsp_mcp_cut(arsp_mcp_pay_text(isset($x['bank']['msg']) ? $x['bank']['msg'] : ''), 300)));
        }, array_slice($W, 0, $lim));
        $out['poznamka'] = 'Pohyby v cakaju_na_potvrdenie treba najprv potvrdiť v aplikácii: Financie → Z banky. Až potom sa k nim dá pripraviť zmluva.';
    }
    return $out;
}

/* ------------------------------------------------------------------ zmluva k platbe */

function arsp_mcp_vytvor_zmluvu($a) {
    global $wpdb; $t = arsp_table();
    if (!arsp_mcp_fin_can(2)) throw new Exception('Zmluvu môže pripraviť len človek, ktorý sa pripojil svojím účtom a smie upravovať Financie (Ars Preuge → Prístupy).');
    $id = trim((string) (isset($a['platba']) ? $a['platba'] : ''));
    $x = $id !== '' && arsp_valid_id($id) ? arsp_mcp_get('transactions', $id) : null;
    if (!$x || !empty($x['_stub'])) throw new Exception('Platba s týmto id sa nenašla. Vyhľadajte ju nástrojom platby a zadajte jej id.');
    if (isset($x['type']) && $x['type'] === 'prijem') throw new Exception('Toto je príjem. Zmluva o dielo sa pripravuje len k výdavku (platíme my).');
    $txt = function ($v, $n) {   /* text do zmluvy sa nikdy potichu neskráti */
        $v = is_scalar($v) ? trim(preg_replace('/\s+/u', ' ', (string) $v)) : '';
        if (mb_strlen($v) > $n) throw new Exception('Text „' . mb_substr($v, 0, 40) . '…“ je príliš dlhý (najviac ' . $n . ' znakov).');
        return $v;
    };
    $str = function ($k, $n) use ($a, $txt) { return isset($a[$k]) ? $txt($a[$k], $n) : ''; };

    $subject = rtrim($str('predmet', 1500), " .;,");
    if ($subject === '') throw new Exception('Chýba predmet zmluvy – čo má človek vytvoriť alebo urobiť.');
    $kinds = array('obciansky' => 'oz', 'autorska' => 'az');
    $kind = isset($a['typ']) && $a['typ'] !== '' ? (string) $a['typ'] : 'obciansky';
    if (!isset($kinds[$kind])) throw new Exception('Typ zmluvy je „obciansky“ alebo „autorska“.');
    $c = array('kind' => $kinds[$kind], 'subject' => $subject);
    if (isset($a['podujatie']) && is_scalar($a['podujatie'])) $c['event'] = $str('podujatie', 200);
    foreach (array('termin_plnenia' => array('when', 'Termín plnenia'), 'splatnost' => array('due', 'Splatnosť'), 'datum_podpisu' => array('signDate', 'Dátum podpisu')) as $k => $m) { $v = arsp_mcp_pay_date($a, $k, $m[1]); if ($v !== '') $c[$m[0]] = $v; }
    if ($str('miesto_podpisu', 100) !== '') $c['place'] = $str('miesto_podpisu', 100);
    $amt = arsp_mcp_pay_num($a, 'odmena', 'Odmena'); if ($amt !== null) $c['amt'] = $amt;
    if ($amt === null && empty($x['amount'])) throw new Exception('Platba nemá sumu – zadajte odmenu.');
    $ex = array(); foreach ((isset($a['dalsie_ustanovenia']) && is_array($a['dalsie_ustanovenia']) ? $a['dalsie_ustanovenia'] : array()) as $v) { $v = $txt($v, 1500); if ($v !== '') $ex[] = $v; }
    if (count($ex) > 10) throw new Exception('Ďalších ustanovení môže byť najviac 10.');
    if ($ex) $c['extra'] = $ex;

    /* kontakt: z platby; keď ho platba nemá, doplní sa zadaný. Iný kontakt, než má platba, sa neprepíše. */
    $cid = isset($x['contactId']) ? (string) $x['contactId'] : ''; $setCt = false;
    if (!empty($a['kontakt'])) {
        if (!arsp_acc_can('kontakty', 1)) throw new Exception('Tento účet nemá prístup ku kontaktom (Ars Preuge → Prístupy).');
        $k = arsp_mcp_find('contacts', $a['kontakt'], 'Kontakt');
        if ($cid !== '' && $cid !== $k['id']) throw new Exception('Platba patrí kontaktu „' . arsp_mcp_name('contacts', $cid) . '“, nie „' . arsp_mcp_name('contacts', $k['id']) . '“. Skontrolujte, či je to správna platba; kontakt pri platbe mení človek v aplikácii.');
        if ($cid === '') { $cid = $k['id']; $setCt = true; }
    }
    if ($cid === '' || !arsp_mcp_get('contacts', $cid)) throw new Exception('Platba nemá kontakt „Komu / od koho“. Zadajte kontakt (id alebo meno z nástroja kontakty); keď vo Workspace ešte nie je, treba ho najprv pridať v aplikácii.');

    $cur = $wpdb->get_row($wpdb->prepare("SELECT data,updated,deleted FROM $t WHERE col='transactions' AND id=%s", $id), ARRAY_A);
    $old = $cur && !$cur['deleted'] ? json_decode($cur['data'], true) : null;
    if (!is_array($old)) throw new Exception('Platbu medzitým niekto zmazal.');
    if (empty($a['prepisat'])) {
        $has = empty($old['contract']) ? '' : (empty($old['contract']['done']) ? 'pripravená zmluva' : (!empty($old['contract']['body']) ? 'zmluva na podpis' : ''));
        foreach ((isset($old['docs']) && is_array($old['docs']) ? $old['docs'] : array()) as $d) if (is_array($d) && isset($d['kind']) && $d['kind'] === 'zmluva') $has = 'uložená zmluva';
        if ($has !== '') throw new Exception('Pri tejto platbe už je ' . $has . '. Ak ju má nahradiť nová príprava, opýtajte sa človeka a zavolajte nástroj znova s prepisat=true (uložené súbory ostanú).');
    }
    $now = arsp_now_ms(); $me = arsp_user_id_str(get_current_user_id());
    $keep = array_intersect_key(isset($old['contract']) && is_array($old['contract']) ? $old['contract'] : array(), array('signed' => 1));   // ktorý súbor je podpísaný originál (app/js/61-zmluva-pdf.js)
    $patch = array('contract' => $c + array('at' => $now, 'by' => $me) + $keep, 'updatedAt' => $now, 'updatedBy' => $me);
    if ($setCt) { if (!empty($old['contactId'])) throw new Exception('Platbe medzitým niekto vybral kontakt. Skúste to znova.'); $patch['contactId'] = $cid; }
    if (is_wp_error(arsp_acc_check_write('transactions', 'update', $patch, $old, arsp_acc_user(), $id))) throw new Exception('Tento účet nemá právo upravovať túto platbu (Ars Preuge → Prístupy).');
    $json = wp_json_encode((object) array_merge($old, $patch), JSON_UNESCAPED_UNICODE);
    if (!$json || strlen($json) > 900000) throw new Exception('Zmluvu sa nepodarilo zapísať.');
    /* zapíše sa, len ak platbu medzitým nikto nezmenil (napr. sťahovanie z banky) */
    if (!$wpdb->query($wpdb->prepare("UPDATE $t SET data=%s, updated=%d WHERE col='transactions' AND id=%s AND deleted=0 AND updated=%d", $json, max($now, (int) $cur['updated'] + 1), $id, (int) $cur['updated']))) throw new Exception('Platbu práve niekto upravil. Skúste to znova.');

    $miss = arsp_mcp_pay_miss($cid);   /* len čo chýba, nie hodnoty */
    $auto = array(); foreach (array('when' => 'termín plnenia', 'due' => 'splatnosť', 'signDate' => 'dátum podpisu (prázdne miesto na doplnenie rukou)') as $k => $l) if (!isset($c[$k])) $auto[] = $l;
    return arsp_mcp_clean(array('pripravene' => true, 'platba' => arsp_mcp_pay_out(array_merge($x, $patch, array('id' => $id))),
        'zmluva' => arsp_mcp_clean(array('typ' => $kind === 'autorska' ? 'podľa Autorského zákona' : 'podľa Občianskeho zákonníka', 'predmet' => $subject, 'odmena' => $amt !== null ? $amt : round((float) $x['amount'], 2),
            'termin_plnenia' => isset($c['when']) ? $c['when'] : '', 'splatnost' => isset($c['due']) ? $c['due'] : '', 'datum_podpisu' => isset($c['signDate']) ? $c['signDate'] : '', 'dalsie_ustanovenia' => $ex)),
        'doplni_aplikacia' => $auto, 'v_kontakte_chyba' => $miss, 'kontakt_doplneny_k_platbe' => $setCt ? true : '',
        'kde' => 'Workspace → Financie → otvoriť platbu → riadok Zmluva → „Zmluva pripravená“. Tam sa dá znenie upraviť, vytlačiť, stiahnuť (PDF, Word) a uložiť k platbe.'));
}
