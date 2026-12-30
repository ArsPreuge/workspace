<?php
/**
 * Google Disk – logá partnerov (od 2.2.90, želanie majiteľa). Spojenie a spúšťanie má inc/disk.php, priečinok podujatia inc/disk-projekty.php.
 *
 *  - Každá firma, organizácia a médium z Kontaktov má vlastný priečinok: <zdieľaný disk Ars Preuge>/LOGÁ/<názov kontaktu>. Sú v ňom všetky verzie loga, odkaz je v kontakte v poli logoFolder.
 *    Čo sa nahrá v karte Logo, ide rovno sem; čo sem vloží človek na Disku (aj do podpriečinka), pribudne v karte Logo. Platí to, čo je v karte Logo – súbor, ktorý z nej človek odoberie, sa ďalej nekopíruje.
 *  - V priečinku podujatia je podpriečinok Logá a v ňom kópia priečinka každého partnera: kontakty zo sekcií Spoluprác (okrem Tímu a Dobrovoľníkov) a poskytovatelia schválených grantov podujatia. Kto odmietol, ten nie.
 *    Pridaný partner sa skopíruje, odobratý ide do koša (len kópia v podujatí, hlavný priečinok organizácie nikdy). Zmena loga sa prejaví aj v kópiách. Partner bez loga priečinok v podujatí nemá.
 *    Samo vzniká pri podujatiach, ktoré ešte neboli (alebo sú bez dátumu); pri minulom, až keď si človek vypýta odkaz (/logo-link).
 *  - Odkaz pre grafika (/logo-link) dorovná priečinok a nastaví, že ho otvorí každý, kto má odkaz (len na čítanie). Bez tohto kliknutia sa zdieľanie nemení.
 *  - Do koša idú len kópie, ktoré program sám vytvoril. Súbor, ktorý do kópie partnera vložil človek, ostane aj s priečinkom.
 *
 * V arsp_gd_map: lr: hlavný priečinok LOGÁ, c: {id kontaktu: {f: priečinok, own, n: názov na Disku, b: názov kontaktu, gone}}, cw: {id súboru: kontakt, ku ktorému patrí},
 *                l: {id podujatia: {d: priečinok podujatia, f: priečinok Logá, sig: odtlačok toho, čo je hotové, c: {id kontaktu: {f: priečinok, n: názov, x: {id originálu: {i: id kópie, v: md5, n: názov}}}}}}.
 */
if (!defined('ABSPATH')) exit;

define('ARSP_LOGO_DRIVE', 'Ars Preuge');
define('ARSP_LOGO_ROOT', 'LOGÁ');   /* do 2.2.91 „Logá partnerov“ (želanie majiteľa) */

function arsp_logo_is_org($c) { return is_array($c) && !empty($c['ctype']) && $c['ctype'] !== 'osoba'; }
function arsp_logo_clean($s) { return mb_substr(trim(preg_replace('/[\/\\\\\x00-\x1f\s]+/u', ' ', (string) $s)), 0, 150); }
function arsp_logo_miss($e) { return is_wp_error($e) && in_array($e->get_error_code(), array('gd_404', 'gd_403'), true); }
function arsp_logo_trash($id) {
    $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($id), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('trashed' => true));
    return is_wp_error($r) && $r->get_error_code() !== 'gd_404' ? $r : true;
}

/** Hlavný priečinok LOGÁ: ID, '' (nedá sa – dôvod je vo $why) alebo WP_Error. */
function arsp_logo_root(&$M, &$why) {
    static $ok = ''; $why = ''; if ($ok !== '' && !empty($M['lr']) && $M['lr'] === $ok) return $ok;
    if (!empty($M['lr'])) {
        $x = arsp_gd_meta($M['lr']); if (is_wp_error($x) && !arsp_logo_miss($x)) return $x;
        if (is_wp_error($x) || !empty($x['trashed'])) { $why = 'Priečinok „' . ARSP_LOGO_ROOT . '“ je na Disku v koši alebo ho ' . arsp_gd_who() . ' nevidí. Obnovte ho z koša.'; return ''; }
        if ($x['name'] === 'Logá partnerov') { arsp_gd_api('PATCH', 'files/' . rawurlencode($M['lr']), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('name' => ARSP_LOGO_ROOT)); }   /* keď sa to nepodarí, skúsi sa to pri ďalšom prechode */
        return $ok = (string) $M['lr'];
    }
    $D = arsp_gd_drives(); if (is_wp_error($D)) return $D; $hit = array();
    foreach ($D as $id => $x) if (arsp_gd_norm($x['n']) === arsp_gd_norm(ARSP_LOGO_DRIVE)) $hit[] = (string) $id;
    if (count($hit) !== 1) { $why = 'Priečinky s logami sa nedajú založiť: zdieľaný disk „' . ARSP_LOGO_DRIVE . '“ ' . arsp_gd_who() . ' nevidí.'; return ''; }
    if (!empty($D[$hit[0]]['ro'])) { $why = 'Priečinky s logami sa nedajú založiť: na disk „' . ARSP_LOGO_DRIVE . '“ nesmie ' . arsp_gd_who() . ' pridávať súbory. Dajte mu tam právo Správca obsahu.'; return ''; }
    $f = arsp_gd_dir_like($hit[0], ARSP_LOGO_ROOT); if (is_wp_error($f)) return $f;
    if ($f === '') { $f = arsp_gd_dir_make($hit[0], ARSP_LOGO_ROOT); if (is_wp_error($f)) return $f; }
    $M['lr'] = $f; update_option('arsp_gd_map', $M, false); return $ok = $f;
}

/** Priečinok jedného kontaktu. $force = založiť nový, aj keď pôvodný človek zmazal (nahráva sa logo). Vráti záznam z mapy, null (nemá ho) alebo WP_Error. */
function arsp_logo_dir(&$M, $cid, $c, $root, &$n, $force = false) {
    $cid = (string) $cid; $name = arsp_logo_clean(arsp_gd_title($c)); $m = isset($M['c'][$cid]) ? $M['c'][$cid] : null; $was = $m; if ($name === '') return null;
    $L = arsp_gd_dirs($root); if (is_wp_error($L)) return $L;
    if ($m) {
        $x = null; foreach ($L as $y) if ($y['id'] === $m['f']) $x = $y;
        if (!$x) {   /* presunutý inam, v koši alebo zmazaný */
            $x = arsp_gd_meta($m['f']); if (is_wp_error($x) && !arsp_logo_miss($x)) return $x;
            if (is_wp_error($x) || !empty($x['trashed'])) { if (!$force) { $M['c'][$cid]['gone'] = 1; return null; } $m = null; }
        }
        if ($m) {
            unset($m['gone']);
            if (!empty($m['own']) && $m['b'] !== $name) {
                if ($x['name'] === $m['n']) { $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($m['f']), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('name' => $name)); if (is_wp_error($r)) return $r; $m['n'] = $name; }
                $m['b'] = $name;
            }
        }
    }
    if (!$m) {
        $taken = array(); foreach (isset($M['c']) ? $M['c'] : array() as $k => $y) if ((string) $k !== $cid) $taken[$y['f']] = 1;
        foreach ($L as $y) {
            $own = isset($y['appProperties']['arspLogo']) ? (string) $y['appProperties']['arspLogo'] : '';
            if ($own === $cid) { $m = array('f' => (string) $y['id'], 'own' => 1, 'n' => (string) $y['name'], 'b' => $name); break; }   /* vytvorený, ale nezapísaný */
            if (!$m && $own === '' && !isset($taken[$y['id']]) && arsp_gd_norm($name) !== '' && arsp_gd_norm($y['name']) === arsp_gd_norm($name)) $m = array('f' => (string) $y['id'], 'own' => 0, 'n' => (string) $y['name'], 'b' => $name);
        }
        if (!$m) { $r = arsp_gd_dir_make($root, $name, array('arspLogo' => $cid)); if (is_wp_error($r)) return $r; $n['folders']++; $m = array('f' => $r, 'own' => 1, 'n' => $name, 'b' => $name); }
    }
    if ($m !== $was) { $M['c'][$cid] = $m; update_option('arsp_gd_map', $M, false); }
    $u = arsp_gd_url($m['f']); if (!isset($c['logoFolder']) || $c['logoFolder'] !== $u) arsp_gd_patch('contacts', $cid, function ($d) use ($u) { if (isset($d['logoFolder']) && $d['logoFolder'] === $u) return null; $d['logoFolder'] = $u; return $d; });
    return $m;
}

/**
 * Priečinky kontaktov a čo v nich je. $only = len tieto kontakty (null = všetky).
 * Vráti {id kontaktu: zoznam {id, name, v}} – súbory, ktoré sú na Disku aj v karte Logo (null pri kontakte = jeho priečinok niekto zmazal, kópie v podujatiach ostanú); null = nestihlo sa alebo nedá (kópie v podujatiach sa vtedy nemenia); alebo WP_Error.
 */
function arsp_logo_contacts(&$M, $by, $assets, $end, &$n, $only = null) {
    $why = ''; $root = arsp_logo_root($M, $why); if (is_wp_error($root)) { if (!arsp_logo_miss($root)) return $root; $why = 'Logá partnerov: ' . $root->get_error_message(); $root = ''; }
    if ($root === '') { arsp_gd_warn($n, $why); return null; }
    $F = array(); $T = array();
    foreach ($by['contacts'] as $cid => $c) {
        $cid = (string) $cid; if (!arsp_logo_is_org($c) || ($only !== null && !in_array($cid, $only, true))) continue; $T[$cid] = array();
        if (time() > $end) { arsp_gd_soon(60); return null; }
        if ($only === null && !isset($M['c'][$cid]) && arsp_now_ms() - (int) (isset($c['updatedAt']) ? $c['updatedAt'] : 0) < 120000) { arsp_gd_soon(); continue; }   /* človek ho ešte vypĺňa */
        $m = arsp_logo_dir($M, $cid, $c, $root, $n);
        if (is_wp_error($m)) { if (!arsp_logo_miss($m)) return $m; arsp_gd_warn($n, 'Priečinok s logami „' . arsp_gd_title($c) . '“: ' . $m->get_error_message()); return null; }
        if ($m) $F[$m['f']] = $cid; else $T[$cid] = null;
    }
    /* obsah priečinkov naraz, aj podpriečinky do druhej úrovne */
    $I = array(); $level = array(); foreach ($F as $f => $cid) $level[(string) $f] = array($cid, '');
    for ($depth = 0; $depth < 3 && $level; $depth++) {
        $next = array();
        foreach (array_chunk(array_keys($level), 40) as $part) {
            $l = arsp_gd_list('(' . implode(' or ', array_map(function ($id) { return arsp_gd_q((string) $id) . ' in parents'; }, $part)) . ')'); if (is_wp_error($l)) { if (!arsp_logo_miss($l)) return $l; arsp_gd_warn($n, 'Logá partnerov: ' . $l->get_error_message()); return null; }
            foreach ($l as $x) {
                $p = isset($x['parents'][0]) ? (string) $x['parents'][0] : ''; if (!isset($level[$p])) continue; list($cid, $pre) = $level[$p];
                if ($x['mimeType'] === ARSP_GD_DIR) { $next[(string) $x['id']] = array($cid, $pre . $x['name'] . ' – '); continue; }
                if (strpos($x['mimeType'], 'application/vnd.google-apps.') === 0) continue;   /* skratky a Google Dokumenty nie sú logá */
                $I[$cid][(string) $x['id']] = array('id' => (string) $x['id'], 'name' => $pre . $x['name'], 'v' => isset($x['md5Checksum']) ? (string) $x['md5Checksum'] : '', 'as' => isset($x['appProperties']['arspAsset']) ? (string) $x['appProperties']['arspAsset'] : '');
            }
        }
        $level = $next;
    }
    foreach ($F as $f => $cid) {
        $f = (string) $f; $c = $by['contacts'][$cid]; $docs = isset($c['docs']) && is_array($c['docs']) ? $c['docs'] : array(); $in = isset($I[$cid]) ? $I[$cid] : array();
        $has = array(); $mine = array(); foreach ($in as $x) if ($x['as'] !== '') $mine[$x['as']] = $x;
        foreach ($docs as $d) if (is_array($d) && !empty($d['driveId'])) $has[$d['driveId']] = 1;
        $add = array();
        foreach ($in as $id => $x) if ($x['as'] === '' && !isset($M['s'][$id]) && !isset($has[$id])) $add[] = array('name' => $x['name'], 'url' => 'https://drive.google.com/file/d/' . $id . '/view', 'driveId' => (string) $id, 'drive' => true, 'kind' => 'logo', 'at' => arsp_now_ms());
        if ($add) {
            $ok = arsp_gd_patch('contacts', $cid, function ($d) use ($add) {
                $o = isset($d['docs']) && is_array($d['docs']) ? $d['docs'] : array(); $h = array(); foreach ($o as $x) if (is_array($x) && !empty($x['driveId'])) $h[$x['driveId']] = 1;
                foreach ($add as $x) if (!isset($h[$x['driveId']])) $o[] = $x; $d['docs'] = $o; return $d;
            });
            if ($ok) { foreach ($add as $x) { $M['s'][$x['driveId']] = 1; $M['cw'][$x['driveId']] = $cid; $docs[] = $x; } $n['links'] += count($add); update_option('arsp_gd_map', $M, false); }
        }
        foreach ($docs as $d) {
            if (!is_array($d) || (isset($d['kind']) ? $d['kind'] : '') !== 'logo') continue;
            $as = !empty($d['asset']) ? (string) $d['asset'] : ''; $a = $as !== '' && isset($assets[$as]) ? (array) $assets[$as] : array(); $key = 'contacts/' . $cid . '/' . $as;
            $fid = $as !== '' ? (!empty($a['drive']) ? (string) $a['drive'] : '') : (string) (!empty($d['driveId']) ? $d['driveId'] : '');
            if ($as !== '' && $fid === '') {   /* starší alebo dočasne uložený súbor zo stránky → do priečinka */
                $path = !empty($a['file']) ? arsp_upload_dir() . '/' . basename($a['file']) : ''; if ($path === '' || !is_file($path) || !filesize($path)) continue;
                if (time() > $end) { arsp_gd_soon(60); return null; } $name = (string) (!empty($d['name']) ? $d['name'] : 'Logo');
                $r = isset($mine[$as]) ? arsp_gd_file($mine[$as]['id']) : arsp_gd_upload($path, $name, !empty($a['type']) ? $a['type'] : 'application/octet-stream', $f, $as); if (is_wp_error($r)) { if (!arsp_logo_miss($r)) return $r; arsp_gd_warn($n, 'Logo „' . $name . '“: ' . $r->get_error_message()); return null; }
                $fid = (string) $r['id']; $n['files']++; $M['f'][$key] = $fid; $M['s'][$fid] = 1; $M['cw'][$fid] = $cid; $M['w'][$fid] = array('n' => $name, 'p' => $f, 'g' => 'contacts/' . $cid); update_option('arsp_gd_map', $M, false);
                if (!arsp_gd_moved($as, $path, $r)) arsp_gd_warn($n, 'Kópia loga „' . $name . '“ na Disku sa nezhoduje s pôvodným súborom, preto ostalo aj na stránke.');
                $in[$fid] = array('id' => $fid, 'name' => $name, 'v' => isset($r['md5Checksum']) ? (string) $r['md5Checksum'] : '');
            } elseif ($fid !== '' && !isset($in[$fid]) && isset($M['cw'][$fid]) && $M['cw'][$fid] !== $cid) {   /* kontakty sa zlúčili → logo prejde do priečinka toho, ktorý ostal */
                $x = arsp_gd_api('GET', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id,name,parents,trashed,md5Checksum')); if (is_wp_error($x)) { if (!arsp_logo_miss($x)) return $x; continue; }
                if (!empty($x['trashed'])) continue;
                $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id', 'addParents' => $f) + (isset($x['parents'][0]) ? array('removeParents' => $x['parents'][0]) : array()), array('name' => $x['name'])); if (is_wp_error($r)) { if (!arsp_logo_miss($r)) return $r; continue; }
                $n['moved']++; $M['cw'][$fid] = $cid; $in[$fid] = array('id' => $fid, 'name' => (string) $x['name'], 'v' => isset($x['md5Checksum']) ? (string) $x['md5Checksum'] : '');
            }
            if ($as !== '' && $fid !== '' && !isset($M['f'][$key])) $M['f'][$key] = $fid;
            if ($fid !== '' && isset($in[$fid])) $T[$cid][$fid] = array('id' => $fid, 'name' => $in[$fid]['name'], 'v' => $in[$fid]['v']);
        }
        $T[$cid] = array_values($T[$cid]);
    }
    update_option('arsp_gd_map', $M, false);
    return $T;
}

/** Kontakty, ktorých logá patria k podujatiu (len firmy, organizácie a médiá). */
function arsp_logo_members($eid, $e, $by) {
    $eid = (string) $eid; $st = array(); $o = array(); $roles = isset($e['roles']) && is_array($e['roles']) ? $e['roles'] : array();
    foreach ($by['partnerships'] as $p) if ((isset($p['eventId']) ? (string) $p['eventId'] : '') === $eid && !empty($p['contactId'])) $st[(string) $p['contactId']] = isset($p['state']) ? (string) $p['state'] : '';
    $secs = array('partner', 'sponzor'); if (isset($e['teamSecs']) && is_array($e['teamSecs'])) { $secs = array(); foreach ($e['teamSecs'] as $s) if (is_array($s) && isset($s[0])) $secs[] = (string) $s[0]; }
    $secs = array_diff($secs, array('tim', 'dobrovolnik'));
    foreach ($by['contacts'] as $cid => $c) {
        $cid = (string) $cid; if (!arsp_logo_is_org($c)) continue;
        if (!isset($st[$cid]) && !in_array($eid, isset($c['eventIds']) && is_array($c['eventIds']) ? array_map('strval', $c['eventIds']) : array(), true)) continue;
        $r = !empty($roles[$cid]) ? (string) $roles[$cid] : (isset($st[$cid]) ? 'partner' : '');
        if (in_array($r, $secs, true) && (!isset($st[$cid]) || $st[$cid] !== 'odmietnuty')) $o[$cid] = 1;
    }
    foreach (isset($e['grantIds']) && is_array($e['grantIds']) ? $e['grantIds'] : array() as $g) {
        $g = is_scalar($g) && isset($by['grants'][$g]) ? $by['grants'][$g] : null; $cid = $g && !empty($g['providerId']) ? (string) $g['providerId'] : '';
        if ($cid !== '' && in_array(isset($g['status']) ? $g['status'] : '', array('schvalene', 'zrealizovane', 'vyuctovane'), true) && isset($by['contacts'][$cid]) && arsp_logo_is_org($by['contacts'][$cid])) $o[$cid] = 1;
    }
    return array_map('strval', array_keys($o));
}

/** Dorovná priečinok Logá v priečinku podujatia $dir. $T = arsp_logo_contacts, $force = založiť aj pri minulom podujatí. Vráti ID priečinka, '' (netreba alebo sa nestihlo) alebo WP_Error. */
function arsp_logo_event(&$M, $eid, $e, $dir, $by, $T, $end, &$n, $force = false) {
    $eid = (string) $eid; $m = isset($M['l'][$eid]) && $M['l'][$eid]['d'] === $dir ? $M['l'][$eid] : null; $want = array(); $keep = array();
    foreach (arsp_logo_members($eid, $e, $by) as $cid) if (!array_key_exists($cid, $T) || $T[$cid] === null) $keep[$cid] = 1; elseif (!empty($T[$cid])) $want[$cid] = array('n' => arsp_logo_clean(arsp_gd_title($by['contacts'][$cid])), 'x' => $T[$cid]);
    ksort($want);
    if (!$m && !$force) {
        $to = !empty($e['dateTo']) ? (string) $e['dateTo'] : (string) (isset($e['date']) ? $e['date'] : '');
        if (!$want || (isset($e['status']) ? $e['status'] : '') === 'zrusene' || ($to !== '' && $to < wp_date('Y-m-d'))) return '';
    }
    $sig = md5(wp_json_encode($want)); if ($m && !$force && isset($m['sig']) && $m['sig'] === $sig) return $m['f'];
    $save = function () use (&$M, &$m, $eid) { $M['l'][$eid] = $m; update_option('arsp_gd_map', $M, false); };
    if ($m) { $x = arsp_gd_meta($m['f']); if (is_wp_error($x) && !arsp_logo_miss($x)) return $x; if (is_wp_error($x) || !empty($x['trashed'])) $m = null; }   /* zmazaný priečinok vznikne pri zmene partnerov znova */
    if (!$m) {
        $f = arsp_gd_dir_like($dir, 'Logá'); if (is_wp_error($f)) return $f;
        if ($f === '') { $f = arsp_gd_dir_make($dir, 'Logá'); if (is_wp_error($f)) return $f; $n['folders']++; }
        $m = array('d' => $dir, 'f' => $f, 'c' => array()); $save();
    }
    unset($m['sig']);
    foreach (array_keys($m['c']) as $cid) if (!isset($want[$cid]) && !isset($keep[$cid])) {   /* partner odobratý alebo už nemá logo */
        if (time() > $end) { arsp_gd_soon(60); $save(); return ''; }
        $z = $m['c'][$cid]; $ids = array(); foreach ($z['x'] as $y) $ids[$y['i']] = 1;
        $l = arsp_gd_list(arsp_gd_q((string) $z['f']) . ' in parents'); if (is_wp_error($l) && $l->get_error_code() !== 'gd_404') return $l;
        $alien = false; if (!is_wp_error($l)) foreach ($l as $y) if (!isset($ids[$y['id']])) $alien = true;
        foreach ($alien ? array_keys($ids) : array($z['f']) as $id) { $r = arsp_logo_trash((string) $id); if (is_wp_error($r)) return $r; $n['trash']++; }
        unset($m['c'][$cid]); $save();
    }
    foreach ($want as $cid => $w) {
        $z = isset($m['c'][$cid]) ? $m['c'][$cid] : null; $have = array();
        if ($z) {
            $x = arsp_gd_meta($z['f']); if (is_wp_error($x) && !arsp_logo_miss($x)) return $x;
            if (is_wp_error($x) || !empty($x['trashed'])) $z = null;
            else {
                $l = arsp_gd_list(arsp_gd_q((string) $z['f']) . ' in parents'); if (is_wp_error($l)) return $l; foreach ($l as $y) $have[$y['id']] = 1;
                if ($z['n'] !== $w['n']) { if ($x['name'] === $z['n']) { $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($z['f']), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('name' => $w['n'])); if (is_wp_error($r)) return $r; } $z['n'] = $w['n']; }
            }
        }
        if (!$z) { $r = arsp_gd_mkdir($w['n'], $m['f']); if (is_wp_error($r)) return $r; $z = array('f' => (string) $r['id'], 'n' => $w['n'], 'x' => array()); }
        $m['c'][$cid] = $z; $save(); $cur = array();
        foreach ($w['x'] as $s) {
            $cur[$s['id']] = 1; $y = isset($z['x'][$s['id']]) ? $z['x'][$s['id']] : null;
            if ($y && isset($have[$y['i']]) && $y['v'] === $s['v'] && $y['n'] === $s['name']) continue;
            if (time() > $end) { arsp_gd_soon(60); return ''; }
            $r = arsp_gd_api('POST', 'files/' . rawurlencode($s['id']) . '/copy', array('supportsAllDrives' => 'true', 'fields' => 'id'), array('name' => $s['name'], 'parents' => array($z['f']), 'appProperties' => array('arspAsset' => null, 'arspLogoOf' => $s['id'])));
            if (is_wp_error($r)) return $r; $n['files']++;
            $z['x'][$s['id']] = array('i' => (string) $r['id'], 'v' => $s['v'], 'n' => $s['name']); $m['c'][$cid] = $z; $save();
            if ($y && isset($have[$y['i']])) { $r = arsp_logo_trash($y['i']); if (is_wp_error($r)) return $r; $n['trash']++; }   /* staršia verzia toho istého súboru */
        }
        foreach ($z['x'] as $src => $y) if (!isset($cur[$src])) { $r = arsp_logo_trash($y['i']); if (is_wp_error($r)) return $r; $n['trash']++; unset($z['x'][$src]); $m['c'][$cid] = $z; $save(); }
    }
    $m['sig'] = $sig; $save(); return $m['f'];
}

/** Odkaz pre grafika: hneď dorovná priečinok Logá podujatia a sprístupní ho každému, kto má odkaz (len na čítanie). */
function arsp_logo_link($eid) {
    global $wpdb; $err = function ($t) { return new WP_Error('gd', $t, array('status' => 409)); };
    if (!arsp_gd_on()) return $err('Google Disk nie je pripojený, administrátor ho pripojí v Ars Preuge → Disk.');
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 25)")) return $err('Google Disk je práve zaneprázdnený. Skúste to o minútu.');
    if (function_exists('set_time_limit')) @set_time_limit(180);
    try {
        wp_cache_delete('arsp_gd_map', 'options'); wp_cache_delete('arsp_assets', 'options'); $M = arsp_gd_map(); $end = time() + 50; $why = '';
        $n = array('folders' => 0, 'files' => 0, 'links' => 0, 'trash' => 0, 'moved' => 0); $by = arsp_gd_load();
        if (!isset($by['events'][$eid])) return $err('Podujatie sa nenašlo.'); $e = $by['events'][$eid]; $ids = arsp_logo_members($eid, $e, $by);
        if (!$ids) return $err('Podujatie zatiaľ nemá partnerov ani sponzorov, ktorých logá by sa dali pripraviť.');
        $T = arsp_logo_contacts($M, $by, get_option('arsp_assets', array()), $end, $n, $ids); if (is_wp_error($T)) return $err($T->get_error_message());
        if ($T === null) return $err(!empty($n['warn']) ? $n['warn'] : 'Logá sa ešte pripravujú. Skúste to o chvíľu.');
        $miss = array(); foreach ($ids as $c) if (empty($T[$c])) $miss[] = arsp_gd_title($by['contacts'][$c]);
        if (count($miss) === count($ids)) return $err('Zatiaľ nie je nahraté žiadne logo. Chýba: ' . implode(', ', $miss) . '.');
        $pid = (string) (isset($e['projectId']) ? $e['projectId'] : ''); $d = arsp_gd_event_dir($M, $eid, $e, isset($by['projects'][$pid]) ? $by['projects'][$pid] : null, true, $n, $why);
        if (is_wp_error($d)) return $err($d->get_error_message()); if (!$d) return $err($why);
        $f = arsp_logo_event($M, $eid, $e, $d['f'], $by, $T, $end, $n, true); if (is_wp_error($f)) return $err($f->get_error_message());
        if ($f === '') return $err('Logá sa ešte kopírujú. Skúste to o chvíľu.');
        return array('url' => arsp_gd_url($f), 'verejny' => arsp_logo_public($f), 'chyba' => $miss);
    } finally { $wpdb->query("SELECT RELEASE_LOCK('arsp_gd')"); }
}
/** Otvorený kontakt: hneď dorovná jeho priečinok s logami s kartou Logo. Keď Disk práve pracuje, nečaká sa – dobehne to bežný prechod. Vráti počet zmien. */
function arsp_logo_now($cid) {
    global $wpdb; if (!arsp_gd_on() || !(int) $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 3)")) return 0;
    try {
        wp_cache_delete('arsp_gd_map', 'options'); wp_cache_delete('arsp_assets', 'options'); $M = arsp_gd_map(); $n = array('folders' => 0, 'files' => 0, 'links' => 0, 'trash' => 0, 'moved' => 0);
        $T = arsp_logo_contacts($M, arsp_gd_load(), get_option('arsp_assets', array()), time() + 20, $n, array((string) $cid));
        $c = is_wp_error($T) ? 0 : $n['files'] + $n['links'] + $n['moved']; if ($c) arsp_gd_soon(45);   /* kópie v podujatiach */
        return $c;
    } finally { $wpdb->query("SELECT RELEASE_LOCK('arsp_gd')"); }
}
/** Odkaz na priečinok, ktorý už existuje – hneď, bez prechádzania partnerov (od 2.3.17; kontrolu log spustí aplikácia na pozadí). null = priečinok ešte nie je alebo sa podujatie presunulo, treba arsp_logo_link. */
function arsp_logo_quick($eid) {
    if (!arsp_gd_on()) return null; wp_cache_delete('arsp_gd_map', 'options'); $M = arsp_gd_map(); $by = arsp_gd_load(); if (!isset($by['events'][$eid], $M['l'][$eid])) return null;
    $e = $by['events'][$eid]; $m = $M['l'][$eid]; $pid = (string) (isset($e['projectId']) ? $e['projectId'] : '');
    if (empty($m['c']) || arsp_gd_folder_id(isset($e['driveFolder']) ? $e['driveFolder'] : '') !== $m['d'] || (isset($M['e'][$eid]['pid']) && (string) $M['e'][$eid]['pid'] !== $pid)) return null;
    $miss = array(); $ids = arsp_logo_members($eid, $e, $by);
    foreach ($ids as $c) { $has = false; foreach (isset($by['contacts'][$c]['docs']) && is_array($by['contacts'][$c]['docs']) ? $by['contacts'][$c]['docs'] : array() as $d) if (is_array($d) && (isset($d['kind']) ? $d['kind'] : '') === 'logo' && (!empty($d['asset']) || !empty($d['driveId']))) $has = true; if (!$has) $miss[] = arsp_gd_title($by['contacts'][$c]); }
    if (count($miss) === count($ids)) return null;
    $x = arsp_gd_meta($m['f']); if (is_wp_error($x) || !empty($x['trashed'])) return null;
    return array('url' => arsp_gd_url($m['f']), 'verejny' => arsp_logo_public($m['f']), 'chyba' => $miss);
}
/** čítanie pre každého, kto má odkaz */
function arsp_logo_public($f) {
    return !is_wp_error(arsp_gd_api('POST', 'files/' . rawurlencode($f) . '/permissions', array('supportsAllDrives' => 'true', 'fields' => 'id'), array('type' => 'anyone', 'role' => 'reader', 'allowFileDiscovery' => false)));
}
add_action('rest_api_init', function () {
    register_rest_route('arsp/v1', '/logo-sync', array(
        'methods' => 'POST', 'permission_callback' => function () { return current_user_can(ARSP_CAP); },
        'callback' => function (WP_REST_Request $r) {
            $id = (string) $r->get_param('id'); $d = arsp_valid_id($id) ? arsp_live_doc('contacts', $id) : null; if ($d === null) return new WP_Error('not_found', 'Kontakt sa nenašiel.', array('status' => 404));
            $chk = arsp_acc_check_write('contacts', 'update', array('logoFolder' => ''), $d, arsp_acc_user(), $id); if (is_wp_error($chk)) return $chk;
            return array('nove' => arsp_logo_now($id));
        },
    ));
    register_rest_route('arsp/v1', '/logo-link', array(
        'methods' => 'POST', 'permission_callback' => function () { return current_user_can(ARSP_CAP); },
        'callback' => function (WP_REST_Request $r) {
            $id = (string) $r->get_param('id'); $d = arsp_valid_id($id) ? arsp_live_doc('events', $id) : null; if ($d === null) return new WP_Error('not_found', 'Podujatie sa nenašlo.', array('status' => 404));
            $chk = arsp_acc_check_write('events', 'update', array('driveFolder' => ''), $d, arsp_acc_user(), $id); if (is_wp_error($chk)) return $chk;
            if ($r->get_param('hned')) { $q = arsp_logo_quick($id); return $q ? $q : array('url' => ''); }
            return arsp_logo_link($id);
        },
    ));
});
