<?php
/**
 * Google Disk – projekty a podujatia (od 2.2.7, želanie majiteľa). Spojenie, spúšťanie, nahrávanie a kôš má inc/disk.php, granty tiež.
 *
 *  - Projekt = jeho zdieľaný disk. Nájde sa podľa názvu bez medzier, diakritiky a znamienok (NOX:ART = NOXART), odkaz sa zapíše do driveFolder. Disk ani priečinok projektu program nezakladá; ručne vyplnený odkaz má prednosť.
 *  - Podujatie má priečinok na disku svojho projektu v priečinku Podujatia (použije sa existujúci, aj PODUJATIA). Priečinok s rovnakým názvom, ktorý tam alebo priamo na disku už je, sa len prepojí – platí aj pre staré podujatia.
 *    Odkaz podujatia, ktorý vedie do priečinka GRANTY (staré ručne vložené odkazy na granty), sa od 2.2.84 (želanie majiteľa) nahradí jeho vlastným priečinkom; keď ho nemá, založí sa aj staršiemu. Priečinok grantu ostáva, ako je. Iné ručne vložené odkazy platia ďalej.
 *    Priečinok má každé podujatie s projektom, aj staré a zrealizované (od 2.2.85, želanie majiteľa); bez projektu ho dostane, keď mu človek projekt vyberie. Staršie podujatia, ktorých priečinok sa volá inak, sú v arsp_gd_event_old. Po zmene projektu dostane nový na disku nového projektu, pôvodný aj so súbormi ostane, kde bol.
 *  - Nové dokumenty sú len na Disku: podujatia (Podklady, Marketing, Dramaturgia) priamo v jeho priečinku, projektu na jeho disku v priečinku Dokumenty. Volajú sa podľa podkladu alebo vlastnej sekcie, inak ostáva názov súboru.
 *    Staršie súbory ostávajú na stránke a nekopírujú sa. Čo na Disk dali ľudia, sa do Workspacu nepridáva (na rozdiel od grantov) – vedie tam ikonka Disku.
 *  - Premenuje len priečinok a súbor, ktorý sám vytvoril a človek ho nepremenoval; nič nepresúva (medzi zdieľanými diskami sa priečinky presúvať nedajú).
 *
 * V arsp_gd_map: p: {id projektu: {f: disk alebo priečinok, n: názov, ro: 1 = účet doň nesmie pridávať, why: none|many|link – prečo prepojený nie je}},
 *                e: {id podujatia: {f: priečinok, own, n: názov na Disku, b: názov podujatia, keď ho program naposledy nastavil, gone, chk: 1 = odkaz nevedie na granty (overuje sa raz), was: priečinok, na ktorý odkaz viedol predtým, pid: projekt, na ktorého disku priečinok je, auto: 1 = existujúci priečinok našiel program podľa názvu}}. Súbory sú vo f a w ako pri grantoch, w.g = „events/id“.
 */
if (!defined('ABSPATH')) exit;

function arsp_gd_is_pe($col) { return $col === 'events' || $col === 'projects'; }
function arsp_gd_norm($s) { return preg_replace('/[^a-z0-9]+/', '', strtolower(remove_accents((string) $s))); }
function arsp_gd_title($d) { return trim((string) (isset($d['name']) ? $d['name'] : '')); }
function arsp_gd_url($id) { return 'https://drive.google.com/drive/folders/' . $id; }
/** kto má dostať prístup – do hlášok pre človeka */
function arsp_gd_who() { $s = arsp_gd(); return !empty($s['email']) ? 'účet ' . $s['email'] : 'pripojený účet'; }
function arsp_gd_warn(&$n, $t) { if (!isset($n['warn'])) $n['warn'] = $t; elseif (strpos($n['warn'], $t) === false) $n['warn'] .= ' ' . $t; }

/** zdieľané disky, ktoré vidí pripojený účet: {id: array(n, ro)} (raz za požiadavku) */
function arsp_gd_drives() {
    static $D = null; if ($D !== null) return $D; $o = array(); $page = '';
    do {
        $r = arsp_gd_api('GET', 'drives', array('pageSize' => 100, 'fields' => 'nextPageToken,drives(id,name,capabilities(canAddChildren))') + ($page !== '' ? array('pageToken' => $page) : array())); if (is_wp_error($r)) return $r;
        foreach (isset($r['drives']) ? (array) $r['drives'] : array() as $x) $o[(string) $x['id']] = array('n' => (string) $x['name'], 'ro' => empty($x['capabilities']['canAddChildren']) ? 1 : 0);
        $page = isset($r['nextPageToken']) ? (string) $r['nextPageToken'] : '';
    } while ($page !== '' && count($o) < 1000);
    return $D = $o;
}
/** priečinky v priečinku (raz za požiadavku); $add = práve vytvorený */
function arsp_gd_dirs($parent, $add = null) {
    static $L = array();
    if (!isset($L[$parent])) { $l = arsp_gd_list(arsp_gd_q((string) $parent) . " in parents and mimeType='" . ARSP_GD_DIR . "'"); if (is_wp_error($l)) return $l; $L[$parent] = $l; }
    if ($add) { $have = false; foreach ($L[$parent] as $x) if ($x['id'] === $add['id']) $have = true; if (!$have) $L[$parent][] = $add; }
    return $L[$parent];
}
/** odtlačok názvu bez medzier, diakritiky a znamienok (pre arsp_gd_event_old) */
function arsp_gd_hash($s) { return substr(sha1(arsp_gd_norm($s)), 0, 12); }
/** priečinok s daným názvom (na veľkosti písmen a diakritike nezáleží), alebo '' */
function arsp_gd_dir_like($parent, $name) {
    $l = arsp_gd_dirs($parent); if (is_wp_error($l)) return $l;
    foreach ($l as $x) if (arsp_gd_norm($x['name']) === arsp_gd_norm($name)) return (string) $x['id'];
    return '';
}
function arsp_gd_dir_make($parent, $name, $props = array()) {
    $r = arsp_gd_mkdir($name, $parent, $props); if (is_wp_error($r)) return $r;
    arsp_gd_dirs($parent, array('id' => (string) $r['id'], 'name' => $name, 'appProperties' => $props)); return (string) $r['id'];
}

/** Disk projektu. Vráti záznam z mapy, null (nemá ho, alebo ho účet nevidí – dôvod je v why) alebo WP_Error. */
function arsp_gd_project(&$M, $pid, $p) {
    static $ok = array(); $link = arsp_gd_folder_id(isset($p['driveFolder']) ? $p['driveFolder'] : ''); $k = $pid . '|' . $link . '|' . arsp_gd_title($p);
    if (isset($ok[$k]) && isset($M['p'][$pid])) return $M['p'][$pid]['f'] !== '' ? $M['p'][$pid] : null;
    if ($link === '' && arsp_gd_title($p) === '') return null;
    $D = arsp_gd_drives(); if (is_wp_error($D)) return $D; $why = ''; $m = null;
    if ($link === '') {
        $hit = array(); $nn = arsp_gd_norm($p['name']); foreach ($D as $id => $x) if ($nn !== '' && arsp_gd_norm($x['n']) === $nn) $hit[] = (string) $id;
        if (count($hit) === 1) { $m = array('f' => $hit[0]) + $D[$hit[0]]; arsp_gd_patch('projects', $pid, function ($d) use ($m) { if (!empty($d['driveFolder'])) return null; $d['driveFolder'] = arsp_gd_url($m['f']); return $d; }); }
        else $why = $hit ? 'many' : 'none';
    } elseif (isset($D[$link])) $m = array('f' => $link) + $D[$link];
    else {
        $x = arsp_gd_meta($link);
        if (is_wp_error($x)) { if (!in_array($x->get_error_code(), array('gd_404', 'gd_403'), true)) return $x; $why = 'link'; }
        elseif (!empty($x['trashed']) || $x['mimeType'] !== ARSP_GD_DIR) $why = 'link';
        else $m = array('f' => $link, 'n' => (string) $x['name'], 'ro' => empty($x['capabilities']['canAddChildren']) ? 1 : 0);
    }
    $M['p'][$pid] = $m ? $m : array('f' => '', 'why' => $why); $ok[$k] = 1;
    return $m;
}
/** prečo dokument alebo podujatie projektu na Disk ísť nemôže; prázdne = môže */
function arsp_gd_project_why($M, $pid, $p) {
    $m = isset($M['p'][$pid]) ? $M['p'][$pid] : array('f' => '', 'why' => 'none'); $t = '„' . arsp_gd_title($p) . '“';
    if ($m['f'] === '') return $m['why'] === 'link' ? 'Priečinok vyplnený pri projekte ' . $t . ' ' . arsp_gd_who() . ' nevidí.' : ($m['why'] === 'many' ? 'Zdieľaných diskov s názvom projektu ' . $t . ' je viac, vložte odkaz na ten správny do projektu.' : 'Zdieľaný disk s názvom projektu ' . $t . ' neexistuje alebo ho ' . arsp_gd_who() . ' nevidí.');
    return !empty($m['ro']) ? 'Na disk „' . $m['n'] . '“ nesmie ' . arsp_gd_who() . ' pridávať súbory. Dajte mu tam právo Správca obsahu.' : '';
}

/** priečinok a všetko nad ním až po disk: {id: názov bez medzier a diakritiky}, alebo WP_Error. Čo účet nevidí, v ceste chýba. */
function arsp_gd_path($id) {
    static $X = array(); $o = array();
    while ($id !== '' && !isset($o[$id]) && count($o) < 15) {
        if (!isset($X[$id])) { $x = arsp_gd_meta($id); if (is_wp_error($x)) { if (!in_array($x->get_error_code(), array('gd_404', 'gd_403'), true)) return $x; $x = array(); } $X[$id] = array(isset($x['name']) ? arsp_gd_norm($x['name']) : '', isset($x['parents'][0]) ? (string) $x['parents'][0] : ''); }
        $o[$id] = $X[$id][0]; $id = $X[$id][1];
    }
    return $o;
}
/** je to priečinok GRANTY (na ktoromkoľvek disku) alebo niečo v ňom? Áno, nie, alebo WP_Error. */
function arsp_gd_in_grants($id) {
    $s = arsp_gd(); $o = arsp_gd_path($id); if (is_wp_error($o)) return $o;
    return in_array('granty', $o, true) || (!empty($s['root']['id']) && isset($o[$s['root']['id']]));
}

/**
 * Staršie podujatia, ktoré už na Disku priečinok mali, len sa volá inak (od 2.2.86, porovnané ručne podľa názvov, obsahu a dátumov; želanie majiteľa: prepojiť, nezakladať vedľa neho prázdny).
 * {id podujatia: array(projekt, na ktorého disku priečinok je, cesta k nemu)}. Bez cesty = sedí viac priečinkov alebo jeden viacerým podujatiam, rozhodne človek odkazom v poli Google Disk; dovtedy sa nezakladá nič.
 * Repozitár je verejný, preto sú tu namiesto názvov projektov a priečinkov len ich odtlačky (arsp_gd_hash).
 * Vráti null (nie je v zozname), cestu, alebo false (čaká na človeka – aj keď je podujatie v inom projekte ako priečinok).
 */
function arsp_gd_event_old($eid, $p) {
    static $T = array(
        'zlzzk7mli0luf6ls' => array('99bd9db22ea5', '23085c9c4329'),
        'n-286929fe9f0980378340df164303d56d' => array('99bd9db22ea5', '4527a67712da'),
        'n-285929fe9f098093a367dbc838c61303' => array('99bd9db22ea5', 'c834217f1a2a'),
        '4br7mihz1tdsrdgc' => array('99bd9db22ea5', 'a60c68c22cb2'),
        'ndcl6c1juicu26m0' => array('99bd9db22ea5', '168a3cd90d52'),
        '99jmvhgs0tqgdijc' => array('99bd9db22ea5', 'b57150eb67ac'),
        'n-285929fe9f09809db2c7f063c0ba2576' => array('c94bd8484cb9', '1b4a550859d1', '8a7387b773b3'),
        'n-285929fe9f0980faaa5dc3ac16dcd7ac' => array('c94bd8484cb9', '1b4a550859d1', '434a9ece1471'),
        'n-285929fe9f098052b090f19161bb0598' => array('c94bd8484cb9', '1b4a550859d1', 'bf3a98e23828'),
        /* priečinok je na disku iného projektu, ako má podujatie */
        'a1er5k4ti8dc4i61' => array('99bd9db22ea5', '5960a9bc6192'),
        'w4fvebxwxzdm8me5' => array('99bd9db22ea5', '959ae1194e2c'),
        /* jeden priečinok sedí viacerým podujatiam alebo viac priečinkov jednému */
        'n-286929fe9f0980ab86e3e80058ccd58d' => array(''), 'n-286929fe9f0980ecb3c3f99ea696b7b2' => array(''), 'n-286929fe9f098047adaef43fc4241737' => array(''),
        'n-286929fe9f098082b67ee513cb18a6c2' => array(''),
        'n-286929fe9f0980eeb06df85cd3d68123' => array(''), 'n-286929fe9f0980fb8d68e2327fcad81a' => array(''),
        'n-286929fe9f0980e98f3df6cb7058ef19' => array(''),
    );
    if (!isset($T[$eid])) return null; $w = $T[$eid]; $on = array_shift($w);
    return $w && $p && $on === arsp_gd_hash(arsp_gd_title($p)) ? $w : false;
}

/**
 * Priečinok podujatia. $p = jeho projekt (alebo null), $check = overiť, že na Disku ešte je (pred uložením súboru).
 * Vráti záznam z mapy, null (nemá ho – dôvod je vo $why) alebo WP_Error.
 */
function arsp_gd_event_dir(&$M, $eid, $e, $p, $check, &$n, &$why) {
    $why = ''; $name = mb_substr(trim(preg_replace('/[\/\\\\\x00-\x1f\s]+/u', ' ', arsp_gd_title($e))), 0, 150); $link = arsp_gd_folder_id(isset($e['driveFolder']) ? $e['driveFolder'] : '');
    $m = isset($M['e'][$eid]) ? $M['e'][$eid] : null; $was = ''; $pid = $p ? (string) $e['projectId'] : '';
    if ($name !== '' && $link !== '' && !($m && $m['f'] === $link && (!empty($m['own']) || !empty($m['chk'])))) {   /* nevedie odkaz na granty? */
        $bad = arsp_gd_in_grants($link); if (is_wp_error($bad)) return $bad;
        if ($bad) { $was = $link; $link = ''; $n['gr'][$eid] = 1; if ($m && $m['f'] === $was) $m = null; }
        elseif ($m && $m['f'] === $link) $m['chk'] = $M['e'][$eid]['chk'] = 1;
    }
    if ($m && $link !== '' && $link !== $m['f']) $m = null;   /* človek vybral iný priečinok */
    if ($name !== '' && $m && $pid !== '' && (!empty($m['own']) || !empty($m['auto'])) && (isset($m['pid']) ? $m['pid'] : '') !== $pid) {   /* zmenil sa projekt? */
        $pr = arsp_gd_project($M, $pid, $p); if (is_wp_error($pr)) return $pr;
        if ($pr) {
            $o = arsp_gd_path($m['f']); if (is_wp_error($o)) return $o;
            if (isset($o[$pr['f']])) $m['pid'] = $M['e'][$eid]['pid'] = $pid;
            elseif (arsp_gd_project_why($M, $pid, $p) === '') { $was = $m['f']; $link = ''; $m = null; }   /* kým sa na nový disk nedá zapisovať, platí doterajší */
        }
    }
    $old = arsp_gd_event_old((string) $eid, $p); if ($name !== '' && $old && $m && !empty($m['own'])) { $was = $m['f']; $link = ''; $m = null; }   /* nový prázdny z 2.2.85 → starší priečinok */
    if ($name === '') { $why = 'Podujatie ešte nemá názov.'; return null; }
    if ($m || $link !== '') {
        $ren = $m && !empty($m['own']) && $m['b'] !== $name;
        if ($m && !$check && !$ren) { if ($link === '') arsp_gd_event_link($eid, $m['f'], $was); if ($was !== '') { $M['e'][$eid]['was'] = $was; unset($n['gr'][$eid]); } return $m; }
        $x = arsp_gd_meta($m ? $m['f'] : $link); $no = is_wp_error($x) && in_array($x->get_error_code(), array('gd_404', 'gd_403'), true); if (is_wp_error($x) && !$no) return $x;
        if ($no || !empty($x['trashed']) || $x['mimeType'] !== ARSP_GD_DIR) { if ($m) $M['e'][$eid]['gone'] = 1; $why = 'Priečinok podujatia je na Disku v koši alebo ho ' . arsp_gd_who() . ' nevidí.'; return null; }
        if (!$m) $m = array('f' => $link, 'own' => 0, 'chk' => 1); unset($m['gone']);
        if ($ren) {
            if ($x['name'] === $m['n']) { $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($m['f']), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('name' => $name)); if (is_wp_error($r) && $r->get_error_code() !== 'gd_403') return $r; if (!is_wp_error($r)) $m['n'] = $name; }
            $m['b'] = $name;
        }
        if ($check && empty($x['capabilities']['canAddChildren'])) { $why = 'Do priečinka podujatia nesmie ' . arsp_gd_who() . ' pridávať súbory. Dajte mu tam právo Správca obsahu.'; $M['e'][$eid] = $m; return null; }
    } else {
        if ($pid === '') { $why = 'Podujatie nemá vybraný projekt.'; return null; }
        $pr = arsp_gd_project($M, $pid, $p); if (is_wp_error($pr)) return $pr; if (!$pr) { $why = arsp_gd_project_why($M, $pid, $p); return null; }
        if ($old === false) { $why = 'Na Disku je starší priečinok, ktorý k nemu môže patriť. Vložte odkaz naň do poľa Google Disk pri podujatí.'; return null; }
        if ($old) {
            $f = $pr['f'];
            foreach ($old as $h) {
                $l = arsp_gd_dirs($f); if (is_wp_error($l)) return $l; $f = '';
                foreach ($l as $x) if ($f === '' && arsp_gd_hash($x['name']) === $h) $f = (string) $x['id'];
                if ($f === '') { $why = 'Jeho starší priečinok sa na disku projektu nenašiel.'; return null; }
            }
            $m = array('f' => $f, 'own' => 0, 'chk' => 1);
        }
        $taken = array(); foreach (isset($M['e']) ? $M['e'] : array() as $k => $x) if ((string) $k !== (string) $eid) $taken[$x['f']] = 1;
        $pod = $m ? '' : arsp_gd_dir_like($pr['f'], 'Podujatia'); if (is_wp_error($pod)) return $pod; $dup = false;
        if (!$m) foreach ($pod !== '' ? array($pod, $pr['f']) : array($pr['f']) as $in) {
            $l = arsp_gd_dirs($in); if (is_wp_error($l)) return $l;
            foreach ($l as $x) {
                $own = isset($x['appProperties']['arspEvent']) ? (string) $x['appProperties']['arspEvent'] : '';
                if ($own === (string) $eid) { $m = array('f' => (string) $x['id'], 'own' => 1, 'n' => (string) $x['name'], 'b' => $name, 'pid' => $pid); break 2; }   /* vytvorený, ale nezapísaný (prerušené spojenie) */
                if ($x['id'] === $pod || arsp_gd_norm($x['name']) !== arsp_gd_norm($name)) continue;
                if ($own !== '' || isset($taken[$x['id']]) || isset($x['appProperties']['arspGrant'])) { $dup = true; continue; }
                if (!$m) $m = array('f' => (string) $x['id'], 'own' => 0, 'auto' => 1, 'pid' => $pid);
            }
            if ($m) break;
        }
        if (!$m) {
            $why = arsp_gd_project_why($M, $pid, $p); if ($why !== '') return null;
            if ($pod === '') { $pod = arsp_gd_dir_make($pr['f'], 'Podujatia'); if (is_wp_error($pod)) return $pod; }
            $fn = $name . ($dup && !empty($e['date']) ? ' (' . $e['date'] . ')' : '');   /* rovnaký názov už má iné podujatie */
            $r = arsp_gd_dir_make($pod, $fn, array('arspEvent' => (string) $eid)); if (is_wp_error($r)) return $r;
            $n['folders']++; $m = array('f' => $r, 'own' => 1, 'n' => $fn, 'b' => $name, 'pid' => $pid);
        }
    }
    if ($was !== '') { $m['was'] = $was; unset($n['gr'][$eid]); }
    $M['e'][$eid] = $m; update_option('arsp_gd_map', $M, false);
    if ($link === '') arsp_gd_event_link($eid, $m['f'], $was);
    return $m;
}
/** zapíše odkaz do podujatia, keď je prázdny alebo ešte vedie na priečinok grantu $was; čo medzitým vložil človek, ostane */
function arsp_gd_event_link($eid, $f, $was = '') { return arsp_gd_patch('events', $eid, function ($d) use ($f, $was) { if (!empty($d['driveFolder']) && ($was === '' || arsp_gd_folder_id($d['driveFolder']) !== $was)) return null; $d['driveFolder'] = arsp_gd_url($f); return $d; }); }

/** Kam uložiť dokument projektu alebo podujatia: ID priečinka, null (nedá sa – dôvod je vo $why) alebo WP_Error. */
function arsp_gd_pe_dir(&$M, $col, $id, $d, $projects, &$n, &$why) {
    $why = '';
    if ($col === 'events') { $pid = (string) (isset($d['projectId']) ? $d['projectId'] : ''); $m = arsp_gd_event_dir($M, $id, $d, isset($projects[$pid]) ? $projects[$pid] : null, true, $n, $why); return is_wp_error($m) || !$m ? $m : $m['f']; }
    $m = arsp_gd_project($M, $id, $d); if (is_wp_error($m)) return $m;
    $why = arsp_gd_project_why($M, $id, $d); if ($why !== '') return null;
    $f = arsp_gd_dir_like($m['f'], 'Dokumenty'); if (is_wp_error($f) || $f !== '') return $f;
    return arsp_gd_dir_make($m['f'], 'Dokumenty');
}

/** Všetky súbory v zázname, aj vnorené (podklady, marketing, mapa podujatia): zoznam polí s asset. */
function arsp_gd_flat($d) {
    $o = array(); if (!is_array($d)) return $o;
    if (!empty($d['asset']) && is_string($d['asset'])) $o[] = $d;
    foreach ($d as $x) if (is_array($x)) $o = array_merge($o, arsp_gd_flat($x));
    return $o;
}
/** Názov nového súboru: podľa podkladu ($label) alebo vlastnej sekcie projektu; prázdne = ostáva názov súboru. */
function arsp_gd_pe_name($col, $id, $d, $kind, $label, $as, $name) {
    $secs = array(); if ($col === 'projects') { if ($kind !== '') $secs = arsp_gd_secs($d, 'projects'); } elseif (trim((string) $label) !== '') $secs = array($kind => (string) $label);
    $used = array(); $has = array(); foreach (arsp_gd_flat($d) as $x) { $has[$x['asset']] = 1; if ($x['asset'] !== $as && isset($x['name'])) $used[arsp_gd_stem($x['name'])] = 1; }
    foreach ((array) get_option('arsp_assets', array()) as $k => $a) if ((string) $k !== $as && isset($a['g'], $a['n']) && $a['g'] === $col . '/' . $id && empty($a['rm']) && !isset($has[$k]) && (isset($a['at']) ? $a['at'] : 0) > arsp_now_ms() - 600000) $used[arsp_gd_stem($a['n'])] = 1;   /* nahraté pred chvíľou */
    $o = arsp_gd_names(array(array('name' => $name, 'auto' => null, 'base' => arsp_gd_base($col, $kind, $secs))), $used);
    return isset($o[0]) ? $o[0] : '';
}

/** Prechod projektmi a podujatiami (volá ho arsp_gd_work): prepojí disky a priečinky, uloží dokumenty, ktoré čakajú na stránke, a premenuje súbory premenované vo Workspace. */
function arsp_gd_pe_work(&$M, $by, $assets, $end, &$n, $logos = null) {
    $nodisk = array();
    $skip = function ($r, $what) use (&$n) {   /* jeden nedostupný priečinok nezastaví ostatné */
        if (!in_array($r->get_error_code(), array('gd_403', 'gd_404'), true)) return false; arsp_gd_warn($n, $what . ': ' . $r->get_error_message()); return true;
    };
    foreach ($by['projects'] as $id => $p) {
        $id = (string) $id; $r = arsp_gd_project($M, $id, $p); if (is_wp_error($r)) { if ($skip($r, 'Projekt „' . arsp_gd_title($p) . '“')) continue; return $r; }
        if (!$r && arsp_gd_title($p) !== '') $nodisk[] = arsp_gd_title($p);
        $r = arsp_gd_pe_files($M, 'projects', $id, $p, $by['projects'], $assets, $end, $n); if (is_wp_error($r) && !$skip($r, 'Projekt „' . arsp_gd_title($p) . '“')) return $r;
    }
    if ($nodisk) $n['nodisk'] = $nodisk;
    $E = $by['events']; uasort($E, function ($a, $b) { return strcmp((string) (isset($a['date']) ? $a['date'] : ''), (string) (isset($b['date']) ? $b['date'] : '')); });
    foreach ($E as $id => $e) {
        $id = (string) $id; $pid = (string) (isset($e['projectId']) ? $e['projectId'] : ''); $p = isset($by['projects'][$pid]) ? $by['projects'][$pid] : null; $why = '';
        if (time() > $end) { arsp_gd_soon(60); break; }
        if (!isset($M['e'][$id]) && arsp_gd_folder_id(isset($e['driveFolder']) ? $e['driveFolder'] : '') === '' && arsp_now_ms() - (int) (isset($e['updatedAt']) ? $e['updatedAt'] : 0) < 120000) { arsp_gd_soon(); continue; }   /* človek ho ešte vypĺňa */
        $m = arsp_gd_event_dir($M, $id, $e, $p, false, $n, $why);
        if (is_wp_error($m)) { if ($skip($m, 'Podujatie „' . arsp_gd_title($e) . '“')) continue; return $m; }
        if (!$m && isset($n['gr'][$id])) arsp_gd_warn($n, 'Odkaz na Disk pri podujatí „' . arsp_gd_title($e) . '“ vedie na granty. ' . $why);
        elseif (!$m && $p && $why !== '' && arsp_gd_event_old($id, $p) !== false) arsp_gd_warn($n, 'Podujatie „' . arsp_gd_title($e) . '“ nemá na Disku priečinok. ' . $why);
        $r = arsp_gd_pe_files($M, 'events', $id, $e, $by['projects'], $assets, $end, $n); if (is_wp_error($r) && !$skip($r, 'Podujatie „' . arsp_gd_title($e) . '“')) return $r;
        if ($m && $logos !== null) { $r = arsp_logo_event($M, $id, $e, $m['f'], $by, $logos, $end, $n); if (is_wp_error($r) && !$skip($r, 'Logá podujatia „' . arsp_gd_title($e) . '“')) return $r; }
    }
    unset($n['gr']); update_option('arsp_gd_map', $M, false);
    return true;
}
/** Dokumenty jedného projektu alebo podujatia: čo čaká na stránke, ide na Disk; premenované vo Workspace sa premenuje aj na Disku. */
function arsp_gd_pe_files(&$M, $col, $id, $d, $projects, $assets, $end, &$n) {
    $to = null; $seen = array();
    foreach (arsp_gd_flat($d) as $x) {
        $as = (string) $x['asset']; $a = isset($assets[$as]) ? (array) $assets[$as] : array(); $key = $col . '/' . $id . '/' . $as; $name = (string) (!empty($x['name']) ? $x['name'] : 'Dokument');
        if (isset($seen[$as])) continue; $seen[$as] = 1;
        if (!empty($a['drive'])) {
            $fid = (string) $a['drive']; if (!isset($M['f'][$key])) { $M['f'][$key] = $fid; $M['s'][$fid] = 1; }
            $w = isset($M['w'][$fid]) ? $M['w'][$fid] : null;
            if ($w && $w['g'] === $col . '/' . $id && $w['n'] !== '' && !empty($x['name']) && $w['n'] !== $name) {
                $f = arsp_gd_meta($fid); if (is_wp_error($f)) { if ($f->get_error_code() === 'gd_404') continue; return $f; }
                if ($f['name'] === $w['n']) { $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('name' => $name)); if (is_wp_error($r)) return $r; $n['moved']++; }
                $M['w'][$fid]['n'] = $f['name'] === $w['n'] ? $name : '';   /* na Disku ho premenoval človek – odteraz sa nemení */
            }
            continue;
        }
        if (empty($a['tmp']) || empty($a['file'])) continue;   /* starší súbor ostáva na stránke */
        if (time() > $end) { arsp_gd_soon(60); break; }
        $path = arsp_upload_dir() . '/' . basename($a['file']); if (!is_file($path) || !filesize($path)) continue;
        if ($to === null) {
            $why = ''; $to = arsp_gd_pe_dir($M, $col, $id, $d, $projects, $n, $why); if (is_wp_error($to)) return $to;
            if (!$to) { if ($col === 'projects' || !empty($d['projectId'])) arsp_gd_warn($n, 'Dokumenty ' . ($col === 'events' ? 'podujatia' : 'projektu') . ' „' . arsp_gd_title($d) . '“ čakajú na stránke. ' . $why); return true; }
        }
        $l = arsp_gd_list("appProperties has { key='arspAsset' and value=" . arsp_gd_q($as) . ' }'); if (is_wp_error($l)) return $l;   /* nahratý, ale nepotvrdený (prerušené spojenie) */
        if ($l) { $r = arsp_gd_file($l[0]['id']); if (is_wp_error($r)) return $r; }
        else { $r = arsp_gd_upload($path, $name, !empty($a['type']) ? $a['type'] : 'application/octet-stream', $to, $as); if (is_wp_error($r)) return $r; $n['files']++; }
        $M['f'][$key] = (string) $r['id']; $M['s'][$r['id']] = 1; $M['w'][(string) $r['id']] = array('n' => $l ? (string) $l[0]['name'] : $name, 'p' => $to, 'g' => $col . '/' . $id); update_option('arsp_gd_map', $M, false);
        if (!arsp_gd_moved($as, $path, $r)) arsp_gd_warn($n, 'Kópia súboru „' . $name . '“ na Disku sa nezhoduje s pôvodným súborom, preto ostal aj na stránke.');
    }
    return true;
}

/** Prehľad projektov a ich diskov v Ars Preuge → Disk – hneď vidno, kam pripojený účet nemá prístup. */
function arsp_gd_admin_projects() {
    global $wpdb; $M = arsp_gd_map(); $rows = '';
    foreach ($wpdb->get_results('SELECT id,data FROM ' . arsp_table() . " WHERE deleted=0 AND col='projects'", ARRAY_A) as $r) {
        $p = json_decode($r['data'], true); if (!is_array($p) || arsp_gd_title($p) === '') continue; $m = isset($M['p'][$r['id']]) ? $M['p'][$r['id']] : null; $why = $m ? arsp_gd_project_why($M, $r['id'], $p) : 'Ešte neskontrolované.';
        $rows .= '<tr><th>' . esc_html(arsp_gd_title($p)) . '</th><td>' . ($m && $m['f'] !== '' ? '<a href="' . esc_url(arsp_gd_url($m['f'])) . '" target="_blank" rel="noopener">' . esc_html($m['n']) . '</a>' . ($why !== '' ? ' – ' : '') : '') . esc_html($why) . '</td></tr>';
    }
    if ($rows === '') return;
    echo '<div class="arsp-card"><h2>Projekty a podujatia</h2><p>Projekt sa prepojí so zdieľaným diskom, ktorý sa volá rovnako, alebo s tým, na ktorý vložíte odkaz do projektu. Podujatia majú priečinok na disku svojho projektu v priečinku Podujatia. '
        . esc_html(mb_strtoupper(mb_substr(arsp_gd_who(), 0, 1)) . mb_substr(arsp_gd_who(), 1)) . ' musí byť členom každého z týchto diskov s právom <b>Správca obsahu</b>.</p><table class="arsp-facts">' . $rows . '</table>'
        . '<p class="description">Priečinok má každé podujatie, ktoré má vybraný projekt, aj staré. Priečinok s rovnakým názvom, ktorý na Disku už je, sa len prepojí. Po zmene projektu dostane podujatie priečinok na disku nového projektu a pôvodný ostane aj so súbormi. Nové dokumenty podujatia sú v jeho priečinku, dokumenty projektu na jeho disku v priečinku Dokumenty. Staršie súbory ostávajú na stránke.</p></div>';
}
