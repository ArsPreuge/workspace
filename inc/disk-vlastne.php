<?php
/**
 * Google Disk – doklady k platbám z vlastných peňazí združenia, teda bez grantu (od 2.3.22, želanie majiteľa: jednotne s grantmi).
 *
 * <zdieľaný disk Ars Preuge>/#FINANCIE/<rok platby>/„01-1 Faktúra – dodávateľ – popis“, „01-2 Potvrdenie z banky – …“.
 *  - číslo = poradie výdavku bez grantu v danom roku podľa dátumu, aj výdavky bez dokladu (chýbajúce číslo = chýba doklad), bez bankových poplatkov; doklady k príjmu sú v tom istom priečinku bez čísla;
 *  - platba bez dátumu ide do „Bez dátumu“ a po doplnení sa presunie do roka; keď platba dostane grant, doklad sa presunie do Vyúčtovania grantu (arsp_gd_work), a naopak;
 *  - nové doklady sú len na Disku (arsp_gd_store), staršie sa skopírujú a na stránke ostanú; súbory, ktoré tam dajú ľudia, sa do Workspacu nepridávajú;
 *  - program premenúva a presúva len vlastné súbory, kým ich na Disku nezmenil človek (arsp_gd_arrange). Nič nemaže, zmazané doklady rieši arsp_gd_clean.
 * Mapa arsp_gd_map: or = priečinok #FINANCIE, oy = {rok: priečinok}; w[súbor].g = „vlastne/<rok>“.
 */
if (!defined('ABSPATH')) exit;

define('ARSP_OWN_ROOT', '#FINANCIE');   /* existujúci priečinok združenia, vedľa GRANTY */
define('ARSP_OWN_NODATE', 'Bez dátumu');

/** platba z vlastných peňazí: nemá grant, spolufinancovaný grant ani rozpočtovú položku grantu */
function arsp_own_is($x) { return is_array($x) && arsp_gd_tx_grant($x) === '' && (empty($x['lineId']) || !arsp_live_doc('budgetLines', (string) $x['lineId'])); }
function arsp_own_year($x) { return isset($x['date']) && preg_match('/^((?:19|20)\d\d)-/', (string) $x['date'], $m) ? $m[1] : ARSP_OWN_NODATE; }
/** poradové čísla výdavkov jedného roka; $T = platby bez grantu {id: záznam} */
function arsp_own_nums($T, $y) {
    return arsp_gd_seq(array_filter($T, function ($x) use ($y) { return (!isset($x['type']) || $x['type'] !== 'prijem') && arsp_own_year($x) === $y && (!isset($x['category']) || $x['category'] !== 'Bankové poplatky'); }));
}
function arsp_own_base($id, $x, $kind, $as, $docs, $nums, $contacts) {
    return arsp_gd_base('transactions', $kind, array(), $x, $contacts, isset($nums[$id]) ? $nums[$id] . '-' . arsp_gd_doc_no($docs, $as) : '');
}

/** Priečinok #FINANCIE (želanie majiteľa; ostatné, čo v ňom je, sa nemení) na zdieľanom disku Ars Preuge. Vráti id, '' (dôvod vo $why) alebo WP_Error. */
function arsp_own_root(&$M, &$why) {
    static $ok = ''; $why = ''; if ($ok !== '' && !empty($M['or']) && $M['or'] === $ok) return $ok;
    if (!empty($M['or'])) {
        $x = arsp_gd_meta($M['or']); if (is_wp_error($x) && !in_array($x->get_error_code(), array('gd_404', 'gd_403'), true)) return $x;
        if (is_wp_error($x) || !empty($x['trashed'])) { $why = 'Priečinok „' . ARSP_OWN_ROOT . '“ je na Disku v koši alebo ho ' . arsp_gd_who() . ' nevidí. Obnovte ho z koša.'; return ''; }
        return $ok = (string) $M['or'];
    }
    $D = arsp_gd_drives(); if (is_wp_error($D)) return $D; $hit = array();
    foreach ($D as $id => $x) if (arsp_gd_norm($x['n']) === arsp_gd_norm(ARSP_LOGO_DRIVE)) $hit[] = (string) $id;
    if (count($hit) !== 1 || !empty($D[$hit[0]]['ro'])) { $why = 'Doklady z vlastných peňazí sa na Disk nedajú uložiť: na zdieľaný disk „' . ARSP_LOGO_DRIVE . '“ nesmie ' . arsp_gd_who() . ' pridávať súbory. Dajte mu tam právo Správca obsahu.'; return ''; }
    $f = arsp_gd_dir_like($hit[0], ARSP_OWN_ROOT); if (is_wp_error($f)) return $f;
    if ($f === '') { $f = arsp_gd_dir_make($hit[0], ARSP_OWN_ROOT); if (is_wp_error($f)) return $f; }
    $M['or'] = $f; update_option('arsp_gd_map', $M, false); return $ok = $f;
}
/** priečinok roka: ten, ktorý už program pozná (aj premenovaný), inak rovnako nazvaný, inak nový */
function arsp_own_dir(&$M, $root, $y) {
    $l = arsp_gd_dirs($root); if (is_wp_error($l)) return $l;
    if (!empty($M['oy'][$y])) foreach ($l as $x) if ($x['id'] === $M['oy'][$y]) return (string) $x['id'];
    $f = arsp_gd_dir_like($root, $y); if ($f === '') $f = arsp_gd_dir_make($root, $y); if (is_wp_error($f)) return $f;
    $M['oy'][$y] = $f; update_option('arsp_gd_map', $M, false); return $f;
}

/** Názov práve nahraného dokladu (číslo sa pri ďalšom prechode dorovná). */
function arsp_own_name($id, $d, $kind, $as, $name) {
    global $wpdb; $T = array(); $used = array(); $con = array(); $y = arsp_own_year($d);
    foreach ((array) $wpdb->get_results('SELECT id,data FROM ' . arsp_table() . " WHERE col='transactions' AND deleted=0", ARRAY_A) as $j) { $x = json_decode($j['data'], true); if (is_array($x) && arsp_own_year($x) === $y && arsp_own_is($x)) $T[(string) $j['id']] = $x; }
    $T[(string) $id] = $d; $D = isset($d['docs']) && is_array($d['docs']) ? $d['docs'] : array(); $have = false;
    foreach ($D as $q) if (is_array($q) && isset($q['asset']) && $q['asset'] === $as) $have = true; if (!$have) $D[] = array('asset' => $as, 'kind' => $kind);
    foreach ($T as $x) foreach (isset($x['docs']) && is_array($x['docs']) ? $x['docs'] : array() as $q) if (is_array($q) && !empty($q['name']) && (empty($q['asset']) || $q['asset'] !== $as)) $used[arsp_gd_stem($q['name'])] = 1;
    if (!empty($d['contactId'])) { $c = arsp_live_doc('contacts', (string) $d['contactId']); if ($c) $con[(string) $d['contactId']] = $c; }
    $o = arsp_gd_names(array(array('name' => $name, 'auto' => null, 'base' => arsp_own_base((string) $id, $d, $kind, $as, $D, arsp_own_nums($T, $y), $con))), $used);
    return isset($o[0]) ? $o[0] : '';
}

/** Prechod: názvy, kópie starších dokladov, dočasne uložené súbory a presuny medzi rokmi. Vráti true alebo WP_Error. */
function arsp_own_work(&$M, $by, $assets, $end, &$n) {
    $Y = array(); foreach ($by['transactions'] as $id => $x) if (arsp_own_is($x)) $Y[arsp_own_year($x)][(string) $id] = $x;
    krsort($Y);   /* najnovší rok prvý */
    foreach ($Y as $y => $T) {
        $y = (string) $y; $g = 'vlastne/' . $y; $up = array(); $E = array(); $used = array(); $nums = arsp_own_nums($T, $y);
        foreach ($T as $id => $x) foreach (isset($x['docs']) && is_array($x['docs']) ? $x['docs'] : array() as $d) {
            if (!is_array($d)) continue; $as = !empty($d['asset']) ? (string) $d['asset'] : ''; $nm = (string) (isset($d['name']) ? $d['name'] : '');
            if ($as === '' || empty($assets[$as])) { $used[arsp_gd_stem($nm)] = 1; continue; }
            $a = (array) $assets[$as]; $key = 'transactions/' . $id . '/' . $as; $fid = isset($M['f'][$key]) ? (string) $M['f'][$key] : (!empty($a['drive']) ? (string) $a['drive'] : '');
            $up[] = array((string) $id, $as, $nm, $key, $fid, $a);
            $E[] = array('name' => $nm, 'auto' => isset($d['auto']) ? (string) $d['auto'] : null, 'base' => arsp_own_base((string) $id, $x, (string) (isset($d['kind']) ? $d['kind'] : ''), $as, $x['docs'], $nums, $by['contacts']), 'disk' => $fid !== '' && isset($M['w'][$fid]) ? $M['w'][$fid]['n'] : '');
        }
        if (!$up) continue;
        if (time() > $end) { arsp_gd_soon(60); return true; }
        $root = arsp_own_root($M, $why); if (is_wp_error($root)) return $root; if ($root === '') { arsp_gd_warn($n, $why); return true; }
        $dir = arsp_own_dir($M, $root, $y); if (is_wp_error($dir)) return $dir;
        $l = arsp_gd_list(arsp_gd_q($dir) . " in parents and mimeType!='" . ARSP_GD_DIR . "'"); if (is_wp_error($l)) return $l;
        $here = array(); $mine = array(); foreach ($l as $f) { $here[(string) $f['id']] = $f; if (!empty($f['appProperties']['arspAsset'])) $mine[(string) $f['appProperties']['arspAsset']] = (string) $f['id']; }
        $set = array(); foreach (arsp_gd_names($E, $used) as $i => $nn) { $set[$up[$i][0]][$up[$i][1]] = array($up[$i][2], $nn); $up[$i][2] = $nn; }
        foreach ($set as $id => $s) arsp_gd_rename('transactions', (string) $id, $s);
        foreach ($up as $i => $u) {
            if (time() > $end) { arsp_gd_soon(60); return true; }
            list(, $as, $nm, $key, $fid, $a) = $u; $nm = $nm !== '' ? $nm : 'Dokument'; $tmp = !empty($a['tmp']); if ($fid === '' && isset($mine[$as])) $fid = $mine[$as];
            if ($fid !== '') {
                $f = isset($here[$fid]) ? $here[$fid] : null;
                if (!$f && isset($M['w'][$fid]) && $M['w'][$fid]['g'] !== $g) {   /* platba zmenila rok alebo prišla o grant; inak ho presunul človek */
                    $f = arsp_gd_api('GET', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id,name,originalFilename,parents,trashed'));
                    if (is_wp_error($f)) { if ($f->get_error_code() !== 'gd_404') return $f; $f = null; } elseif (!empty($f['trashed'])) $f = null;
                }
                if ($f) {
                    $r = arsp_gd_arrange($M, $g, $f, $nm, $E[$i]['name'], $dir, array($dir => ''));
                    if (is_wp_error($r)) { if ($r->get_error_code() !== 'gd_403') return $r; arsp_gd_warn($n, 'Doklady v priečinku „' . ARSP_OWN_ROOT . '“ sa nedali usporiadať – pripojený účet na to nemá právo.'); } elseif ($r) $n['moved']++;
                }
                $M['f'][$key] = $fid; $M['s'][$fid] = 1; if (!$tmp || !isset($mine[$as])) continue;
            }
            $path = isset($a['file']) ? arsp_upload_dir() . '/' . basename($a['file']) : ''; if ($path === '' || !is_file($path) || !filesize($path)) continue;
            if ($fid !== '') { $r = arsp_gd_file($fid); if (is_wp_error($r)) return $r; }   /* nahratý, ale nepotvrdený (prerušené spojenie) */
            else {
                $r = arsp_gd_upload($path, $nm, !empty($a['type']) ? $a['type'] : 'application/octet-stream', $dir, $as); if (is_wp_error($r)) return $r;
                $n['files']++; $M['w'][(string) $r['id']] = array('n' => $nm, 'p' => $dir, 'g' => $g);
            }
            $M['f'][$key] = (string) $r['id']; $M['s'][$r['id']] = 1; update_option('arsp_gd_map', $M, false);
            if ($tmp && !arsp_gd_moved($as, $path, $r)) arsp_gd_warn($n, 'Kópia súboru „' . $nm . '“ na Disku sa nezhoduje s pôvodným súborom, preto ostal aj na stránke.');
        }
        update_option('arsp_gd_map', $M, false);
    }
    return true;
}
