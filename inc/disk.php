<?php
/**
 * Google Disk – priečinok ku každému novému a plánovanému grantu a kópie dokumentov (od 2.1.95). Ars Preuge → Disk.
 *
 * Prepojenie: vlastná „interná“ aplikácia združenia v Google Cloud (Client ID + Client secret) a účet, ktorým administrátor potvrdí prístup.
 * Program vidí to, čo ten účet – odporúča sa účet, ktorý má na Disku len priečinok s grantmi. Kľúče sú len v databáze (option arsp_gd), v zálohe ani v aplikácii nie sú.
 *
 * Čo robí (WP-Cron: raz za hodinu a pár minút po zmene grantu alebo platby; dá sa aj ručne):
 *  - ku grantu pridanému po zapnutí a (od 2.1.96) aj ku každému staršiemu zo záložky Plánované vytvorí <hlavný priečinok>/<rok realizácie>/<poskytovateľ názov> a odkaz zapíše do poľa driveFolder;
 *    bez dátumu realizácie ide do „Bez roka realizácie“, po doplnení dátumu sa presunie. Grant s ručne vyplneným driveFolder používa ten priečinok.
 *  - nové dokumenty grantov a ich platieb (od 2.1.98, želanie majiteľa) sú LEN na Disku: arsp_gd_store ich pri nahratí uloží rovno do priečinka grantu (aj staršiemu grantu ho založí), v arsp_assets majú {drive, md5, size}
 *    a aplikácia ich otvára cez ten istý odkaz ?arsp_blob= ako súbory na stránke (arsp_gd_serve, rovnaké práva). Keď Disk neodpovie, súbor ostane dočasne na stránke (tmp) a pri ďalšom prechode sa presunie;
 *    zo stránky sa odstráni až po overení (md5 a veľkosť), že na Disku je celý;
 *  - staršie súbory z Dokumentov grantu a doklady jeho platieb tam skopíruje, na stránke ostávajú;
 *  - usporiadanie (od 2.1.99, želanie majiteľa): rok → grant → súbory na jednej úrovni, pomenované podľa sekcie („Žiadosť“, „Žiadosť 2“), rovnako na Disku aj v Dokumentoch; jediný podpriečinok je Vyúčtovanie –
 *    dokumenty sekcie Vyúčtovanie a doklady výdavkov (od 2.3.21 „01-1 Faktúra – dodávateľ – popis platby“, „01-2 Potvrdenie z banky – …“, číslo podľa poradia v tabuľke platieb; doklady k príjmu sú od 2.3.19 priamo v priečinku grantu, pri žiadosti a zmluve); od 2.3.25 vzniká hneď pri schválení grantu, aj prázdny; neschválený ho nemá. Program premenúva a presúva len vlastné súbory, kým ich na Disku nepremenoval alebo nepresunul človek (w v mape, inak originalFilename);
 *    názov, ktorý človek dá dokumentu vo Workspace, má prednosť (v dokumente je auto = názov od programu, orig = pôvodný názov súboru);
 *  - súbor, ktorý do priečinka dal človek, pridá do Dokumentov grantu ako odkaz.
 *  - grant, ktorý raz priečinok dostal, sa spracúva ďalej aj po zmene stavu; staré schválené, zrealizované a nepodporené granty ostávajú bez priečinka.
 *  - dokument, ktorý človek zmazal vo Workspace (od 2.1.97), dá na Disku do koša – len vlastnú kópiu (je v mape a má arspAsset), ktorú nikto neupravil (arsp_gd_clean); súbor, ktorý je len na Disku, iba keď ho človek naozaj zmazal krížikom (rm z /doc-rm).
 * Doklady k platbám bez grantu (od 2.3.22) sú v inc/disk-vlastne.php.
 * Projekty a podujatia (od 2.2.7) sú v inc/disk-projekty.php – tento súbor im dáva spojenie, nahratie, otváranie súborov a kôš.
 * Natrvalo nemaže nič a do koša nedáva súbory od ľudí ani priečinky – okrem prázdnych podpriečinkov sekcií, ktoré sám vytvoril do verzie 2.1.98; keď zmizne celý grant alebo platba, ich kópie ostávajú. Presúva a premenúva len priečinky, ktoré sám vytvoril, a len kým ich človek nepremenoval alebo nepresunul.
 *
 * arsp_gd     = {client, secret, refresh, email, root: {id, name, drive}, since (ms – granty vytvorené odvtedy), err, last_ok}
 * arsp_gd_map = {g: {id grantu: {f: priečinok, p: rodič, n: názov, own, gone, new (starší grant – chodia sem len nové dokumenty a všetky doklady platieb), seen (čo bolo v priečinku od človeka, sa už zaevidovalo), subs: {kľúč: id}}}, f: {"kolekcia/id/súbor": id na Disku}, s: {id na Disku: 1 = už spracovaný}, w: {id na Disku: {n: názov, p: priečinok, g: grant – ako ho naposledy nastavil program}}, k: [názvy upravených kópií, ktoré po zmazaní dokumentu ostali], o: [názvy súborov, ktoré sú len na Disku a nie sú pri žiadnom zázname]}
 */
if (!defined('ABSPATH')) exit;

define('ARSP_GD_NOYEAR', 'Bez roka realizácie');
/** stavy záložky Plánované – rovnaké ako GTABS v app/js/sekcie/granty.js; bez stavu = nápad */
define('ARSP_GD_PLAN', 'napad,priprava,podane,pozastavene');
define('ARSP_GD_DIR', 'application/vnd.google-apps.folder');

function arsp_gd() { $s = get_option('arsp_gd', array()); return is_array($s) ? $s : array(); }
function arsp_gd_set($patch) { $s = array_merge(arsp_gd(), $patch); update_option('arsp_gd', $s, false); return $s; }
function arsp_gd_map() { $m = get_option('arsp_gd_map', array()); return (is_array($m) ? $m : array()) + array('g' => array(), 'f' => array(), 's' => array()); }
function arsp_gd_on() { $s = arsp_gd(); return !empty($s['refresh']) && !empty($s['root']['id']) && !empty($s['since']); }
function arsp_gd_redirect() { return admin_url('admin-post.php?action=arsp_gd_cb'); }

/* ------------------------------------------------------- spustenie */
add_action('arsp_gd_cron', 'arsp_gd_run');
add_action('arsp_gd_soon', 'arsp_gd_run');
add_action('init', function () {
    $next = wp_next_scheduled('arsp_gd_cron');
    if (arsp_gd_on() && !$next) wp_schedule_event(time() + 120, 'hourly', 'arsp_gd_cron');
    elseif (!arsp_gd_on() && $next) wp_clear_scheduled_hook('arsp_gd_cron');
}, 30);
register_deactivation_hook(ARSP_DIR . 'ars-preuge-priestor.php', function () { wp_clear_scheduled_hook('arsp_gd_cron'); wp_clear_scheduled_hook('arsp_gd_soon'); });
function arsp_gd_soon($sec = 180) {
    if (!arsp_gd_on()) return; $nx = wp_next_scheduled('arsp_gd_soon'); if ($nx && $nx <= time() + $sec) return;
    if ($nx) wp_unschedule_event($nx, 'arsp_gd_soon');   /* skorší termín má prednosť */
    wp_schedule_single_event(time() + $sec, 'arsp_gd_soon');
}
/** po uložení záznamu (z aplikácie aj cez MCP) – človek má pár minút na dopísanie názvu */
add_action('arsp_doc_saved', function ($col) { if ($col === 'partnerships') arsp_gd_soon(45); elseif (in_array($col, array('grants', 'transactions', 'events', 'projects', 'contacts'), true)) arsp_gd_soon(); });
add_action('arsp_doc_deleted', function ($col) { if ($col === 'partnerships' || $col === 'contacts') arsp_gd_soon(45); });   /* logá odobratého partnera (inc/disk-loga.php) */

/* ------------------------------------------------------- spojenie s Google */
function arsp_gd_fail($code, $msg = '') {
    if ($code === 'auth') return new WP_Error('gd_auth', 'Prepojenie s Google Diskom prestalo platiť. V Ars Preuge → Disk ho pripojte znova.');
    if ($code === 403) return new WP_Error('gd_403', 'Google Disk to nedovolil – pripojený účet nemá právo upravovať tento priečinok.');
    if ($code === 404) return new WP_Error('gd_404', 'Priečinok sa na Google Disku nenašiel (alebo ho pripojený účet nevidí).');
    return new WP_Error('gd_net', $msg !== '' ? $msg : 'S Google Diskom sa teraz nepodarilo spojiť' . ($code ? ' (kód ' . (int) $code . ')' : '') . '. Skúsi sa to znova samo.');
}
/** výmena kódu alebo obnovovacieho kľúča za prístup */
function arsp_gd_token_req($body) {
    $s = arsp_gd();
    $r = wp_remote_post('https://oauth2.googleapis.com/token', array('timeout' => 25, 'redirection' => 0, 'body' => $body + array('client_id' => isset($s['client']) ? $s['client'] : '', 'client_secret' => isset($s['secret']) ? $s['secret'] : '')));
    if (is_wp_error($r)) return arsp_gd_fail(0);
    $j = json_decode(wp_remote_retrieve_body($r), true); $e = is_array($j) && isset($j['error']) ? (string) $j['error'] : '';
    if (in_array($e, array('invalid_grant', 'unauthorized_client'), true)) return arsp_gd_fail('auth');
    if ($e === 'invalid_client') return new WP_Error('gd_client', 'Google neprijal Client ID alebo Client secret. Skopírujte ich znova.');
    return is_array($j) && !empty($j['access_token']) ? $j : arsp_gd_fail((int) wp_remote_retrieve_response_code($r));
}
function arsp_gd_access($fresh = false) {
    $t = $fresh ? '' : get_transient('arsp_gd_at'); if ($t) return $t;
    $s = arsp_gd(); if (empty($s['refresh'])) return arsp_gd_fail('auth');
    $j = arsp_gd_token_req(array('grant_type' => 'refresh_token', 'refresh_token' => $s['refresh']));
    if (is_wp_error($j)) return $j;
    set_transient('arsp_gd_at', $j['access_token'], max(60, (int) (isset($j['expires_in']) ? $j['expires_in'] : 3600) - 300));
    return $j['access_token'];
}
/** požiadavka na Drive API v3; $body pole = JSON */
function arsp_gd_api($method, $url, $q = array(), $body = null, $head = array(), $raw = false, $args = array()) {
    if (strpos($url, 'https://') !== 0) $url = 'https://www.googleapis.com/drive/v3/' . $url;
    if ($q) $url .= (strpos($url, '?') === false ? '?' : '&') . http_build_query($q, '', '&', PHP_QUERY_RFC3986);
    for ($i = 0; ; $i++) {
        $t = arsp_gd_access($i > 0); if (is_wp_error($t)) return $t;
        $r = wp_remote_request($url, $args + array('method' => $method, 'timeout' => 60, 'redirection' => 0, 'headers' => $head + array('Authorization' => 'Bearer ' . $t) + (is_array($body) ? array('Content-Type' => 'application/json; charset=UTF-8') : array()),
            'body' => is_array($body) ? wp_json_encode($body, JSON_UNESCAPED_UNICODE) : $body));
        if (is_wp_error($r)) return arsp_gd_fail(0);
        $c = (int) wp_remote_retrieve_response_code($r);
        if ($c === 401 && !$i) continue;
        if ($c < 200 || $c > 299) {
            $j = json_decode(wp_remote_retrieve_body($r), true); $why = isset($j['error']['errors'][0]['reason']) ? (string) $j['error']['errors'][0]['reason'] : '';
            if (in_array($why, array('accessNotConfigured', 'SERVICE_DISABLED'), true)) return arsp_gd_fail(0, 'V Google Cloud ešte nie je zapnuté Google Drive API. Zapnite ho a o pár minút to skúste znova.');
            if (preg_match('/rateLimit/i', $why) || $c === 429) return arsp_gd_fail(0, 'Google Disk je teraz zaneprázdnený. Skúsi sa to znova samo.');
            return arsp_gd_fail($c === 401 ? 'auth' : $c);
        }
        return $raw ? $r : (array) json_decode(wp_remote_retrieve_body($r), true);
    }
}
function arsp_gd_q($s) { return "'" . str_replace(array('\\', "'"), array('\\\\', "\\'"), $s) . "'"; }
function arsp_gd_meta($id) { return arsp_gd_api('GET', 'files/' . rawurlencode($id), array('supportsAllDrives' => 'true', 'fields' => 'id,name,mimeType,trashed,parents,driveId,webViewLink,capabilities(canAddChildren)')); }
function arsp_gd_list($q) {
    $out = array(); $page = '';
    do {
        $r = arsp_gd_api('GET', 'files', array('q' => $q . ' and trashed=false', 'supportsAllDrives' => 'true', 'includeItemsFromAllDrives' => 'true', 'corpora' => 'allDrives', 'pageSize' => 200, 'orderBy' => 'createdTime',
            'fields' => 'nextPageToken,files(id,name,originalFilename,mimeType,md5Checksum,parents,webViewLink,createdTime,appProperties)') + ($page !== '' ? array('pageToken' => $page) : array()));
        if (is_wp_error($r)) return $r;
        $out = array_merge($out, isset($r['files']) ? (array) $r['files'] : array()); $page = isset($r['nextPageToken']) ? (string) $r['nextPageToken'] : '';
    } while ($page !== '' && count($out) < 2000);
    return $out;
}
function arsp_gd_mkdir($name, $parent, $props = array()) {
    return arsp_gd_api('POST', 'files', array('supportsAllDrives' => 'true', 'fields' => 'id,name,webViewLink'), array('name' => $name, 'mimeType' => ARSP_GD_DIR, 'parents' => array($parent)) + ($props ? array('appProperties' => $props) : array()));
}
/** podpriečinok podľa názvu; keď nie je, vytvorí ho */
function arsp_gd_dir($name, $parent, $like = false) {   /* $like: vezme aj priečinok od človeka, ktorý sa líši len dĺžňami, mäkčeňmi alebo veľkosťou písmen („Vyučtovanie“, od 2.3.37) */
    $l = arsp_gd_list(arsp_gd_q($parent) . " in parents and mimeType='" . ARSP_GD_DIR . "' and name=" . arsp_gd_q($name)); if (is_wp_error($l)) return $l;
    if ($l) return $l[0]['id'];
    if ($like) {
        $l = arsp_gd_list(arsp_gd_q($parent) . " in parents and mimeType='" . ARSP_GD_DIR . "'"); if (is_wp_error($l)) return $l;
        foreach ($l as $x) if (arsp_gd_norm($x['name']) === arsp_gd_norm($name)) return $x['id'];
    }
    $r = arsp_gd_mkdir($name, $parent); return is_wp_error($r) ? $r : (string) $r['id'];
}
function arsp_gd_upload($path, $name, $mime, $parent, $asset) {
    $size = filesize($path); if (preg_match('/\.svg$/i', $name)) $mime = 'image/svg+xml';   /* na stránke je z bezpečnosti text/plain */
    $r = arsp_gd_api('POST', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,md5Checksum,size', array(), array('name' => $name, 'parents' => array($parent), 'appProperties' => array('arspAsset' => $asset)),
        array('X-Upload-Content-Type' => $mime, 'X-Upload-Content-Length' => (string) $size), true);
    if (is_wp_error($r)) return $r;
    $to = (string) wp_remote_retrieve_header($r, 'location');
    if (strpos($to, 'https://www.googleapis.com/') !== 0) return arsp_gd_fail(0);
    $r = arsp_gd_api('PUT', $to, array(), (string) file_get_contents($path), array('Content-Type' => $mime));
    return is_wp_error($r) ? $r : (!empty($r['id']) ? $r : arsp_gd_fail(0));
}

/* ------------------------------------------------------- granty */
/** zmena záznamu, ktorá neprepíše súbežnú úpravu: $fn dostane pole a vráti zmenené, alebo null = nič */
function arsp_gd_patch($col, $id, $fn) {
    global $wpdb; $t = arsp_table();
    for ($i = 0; $i < 4; $i++) {
        $c = $wpdb->get_row($wpdb->prepare("SELECT data,updated FROM $t WHERE col=%s AND id=%s AND deleted=0", $col, $id), ARRAY_A);
        $d = $c ? json_decode($c['data'], true) : null; if (!is_array($d)) return false;
        $n = $fn($d); if ($n === null) return true;
        $j = wp_json_encode((object) $n, JSON_UNESCAPED_UNICODE); if (!$j || strlen($j) > 900000) return false;
        if ($wpdb->query($wpdb->prepare("UPDATE $t SET data=%s, updated=%d WHERE col=%s AND id=%s AND deleted=0 AND updated=%d", $j, max(arsp_now_ms(), (int) $c['updated'] + 1), $col, $id, (int) $c['updated']))) return true;
    }
    return false;
}
function arsp_gd_folder_id($u) { return preg_match('~folders/([A-Za-z0-9_-]{10,})~', (string) $u, $m) || preg_match('~[?&]id=([A-Za-z0-9_-]{10,})~', (string) $u, $m) || preg_match('~^([A-Za-z0-9_-]{20,})$~', trim((string) $u), $m) ? $m[1] : ''; }
function arsp_gd_year($g) { foreach (array('realFrom', 'realTo') as $k) if (!empty($g[$k]) && preg_match('/^((?:19|20)\d\d)-/', (string) $g[$k], $m)) return $m[1]; return ARSP_GD_NOYEAR; }
function arsp_gd_name($g, $contacts) {
    $n = trim((string) (isset($g['name']) ? $g['name'] : '')); $pid = isset($g['providerId']) ? (string) $g['providerId'] : '';
    $p = $pid !== '' && !empty($contacts[$pid]['name']) ? trim((string) $contacts[$pid]['name']) : trim((string) (isset($g['provider']) ? $g['provider'] : ''));
    if ($p !== '' && mb_stripos($n, $p) === false) $n = $p . ' ' . $n;
    return mb_substr(trim(preg_replace('/[\/\\\\\x00-\x1f\s]+/u', ' ', $n)), 0, 150);
}

/** má grant dostať priečinok? nový, plánovaný, alebo taký, čo ho už má */
function arsp_gd_wants($g, $known, $since) {
    if (trim((string) (isset($g['name']) ? $g['name'] : '')) === '') return false;
    return $known || (int) (isset($g['createdAt']) ? $g['createdAt'] : 0) >= $since || in_array(!empty($g['status']) ? (string) $g['status'] : 'napad', explode(',', ARSP_GD_PLAN), true);
}

/** ktorému grantu patria doklady platby: jeho grant, a keď ho nemá, grant, ktorý spolufinancuje (od 2.3.19) – aj tá platba je v jeho rozpočte */
function arsp_gd_tx_grant($x) { return !empty($x['grantId']) ? (string) $x['grantId'] : (!empty($x['cofinGrantId']) ? (string) $x['cofinGrantId'] : ''); }

/** podpriečinok roka v hlavnom priečinku (raz za požiadavku) */
function arsp_gd_year_dir($y) {
    static $years = array(); $s = arsp_gd(); $k = $s['root']['id'] . '/' . $y;
    if (!isset($years[$k])) { $r = arsp_gd_dir($y, $s['root']['id']); if (is_wp_error($r)) return $r; $years[$k] = $r; }
    return $years[$k];
}
/** Priečinok grantu: nájde, založí, premenuje alebo presunie podľa roka. $wants = arsp_gd_wants; inak ide o starší grant, ktorému pribudol nový dokument. Vráti záznam z mapy, null (priečinok zmazal človek, účet ho nevidí, grant nemá názov) alebo WP_Error. */
function arsp_gd_grant_dir(&$M, $gid, $g, $contacts, $wants, &$n) {
    $m = isset($M['g'][$gid]) ? $M['g'][$gid] : null; $link = arsp_gd_folder_id(isset($g['driveFolder']) ? $g['driveFolder'] : '');
    if ($m && $link !== '' && $link !== $m['f']) $m = null;   /* človek vybral iný priečinok */
    if (trim((string) (isset($g['name']) ? $g['name'] : '')) === '') return null;
    $name = arsp_gd_name($g, $contacts); $new = !$wants && (!isset($M['g'][$gid]) || !empty($M['g'][$gid]['new']));

    if (!$m && $link !== '') {
        $x = arsp_gd_meta($link);
        if (is_wp_error($x)) { if (in_array($x->get_error_code(), array('gd_404', 'gd_403'), true)) { $n['warn'] = 'Priečinok vyplnený pri grante „' . $g['name'] . '“ pripojený účet nevidí.'; return null; } return $x; }
        if (!empty($x['trashed']) || $x['mimeType'] !== ARSP_GD_DIR) return null;
        $m = array('f' => $link, 'own' => 0, 'subs' => array());
    } elseif (!$m) {
        $p = arsp_gd_year_dir(arsp_gd_year($g)); if (is_wp_error($p)) return $p;
        $l = arsp_gd_list("mimeType='" . ARSP_GD_DIR . "' and appProperties has { key='arspGrant' and value=" . arsp_gd_q($gid) . ' }'); if (is_wp_error($l)) return $l;   /* vytvorený, ale nezapísaný (prerušené spojenie) */
        $same = array();   /* od 2.3.19: priečinok s rovnakým názvom, ktorý v roku už založil človek, sa len prepojí – nevznikne druhý vedľa neho */
        if (!$l) {
            $same = arsp_gd_list(arsp_gd_q($p) . " in parents and mimeType='" . ARSP_GD_DIR . "'"); if (is_wp_error($same)) return $same;
            $taken = array(); foreach ($M['g'] as $x) $taken[$x['f']] = 1;
            $same = array_values(array_filter($same, function ($x) use ($name, $taken) { return !isset($taken[$x['id']]) && empty($x['appProperties']['arspGrant']) && arsp_gd_norm($x['name']) === arsp_gd_norm($name); }));
        }
        if ($same) $m = array('f' => (string) $same[0]['id'], 'own' => 0, 'subs' => array());
        elseif (!$l) { $r = arsp_gd_mkdir($name, $p, array('arspGrant' => $gid)); if (is_wp_error($r)) return $r; $n['folders']++; $m = array('f' => (string) $r['id'], 'p' => $p, 'n' => $name, 'own' => 1, 'subs' => array()); }
        else $m = array('f' => (string) $l[0]['id'], 'p' => isset($l[0]['parents'][0]) ? $l[0]['parents'][0] : $p, 'n' => $l[0]['name'], 'own' => 1, 'subs' => array());
    } else {
        $x = arsp_gd_meta($m['f']);
        if (is_wp_error($x) && $x->get_error_code() !== 'gd_404') return $x;
        if (is_wp_error($x) || !empty($x['trashed'])) { $M['g'][$gid]['gone'] = 1; return null; }   /* človek priečinok zmazal – znova sa nevytvára */
        unset($m['gone']);   /* vrátil ho z koša */
        $p = !empty($m['own']) ? arsp_gd_year_dir(arsp_gd_year($g)) : ''; if (is_wp_error($p)) return $p;
        if (!empty($m['own']) && ($p !== $m['p'] || $name !== $m['n'])) {   /* zmenil sa rok alebo názov grantu */
            $q = array('supportsAllDrives' => 'true', 'fields' => 'id'); $b = array(); $par = isset($x['parents'][0]) ? $x['parents'][0] : '';
            if ($p !== $m['p'] && $par === $m['p']) $q += array('addParents' => $p, 'removeParents' => $m['p']);
            if ($name !== $m['n'] && ($x['name'] === $m['n'] || $x['name'] === '#' . $m['n'])) $b['name'] = ($x['name'] === $m['n'] ? '' : '#') . $name;   /* mriežku schváleného grantu nechá */
            if ($b || isset($q['addParents'])) { $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($m['f']), $q, $b ? $b : array('name' => $x['name'])); if (is_wp_error($r)) return $r; }
            $m['p'] = $p; $m['n'] = $name;
        }
    }
    if ($new) $m['new'] = 1; else unset($m['new']);
    $M['g'][$gid] = $m; update_option('arsp_gd_map', $M, false);
    if ($link === '') arsp_gd_patch('grants', $gid, function ($d) use ($m) { if (!empty($d['driveFolder'])) return null; $d['driveFolder'] = 'https://drive.google.com/drive/folders/' . $m['f']; return $d; });
    return $m;
}
function arsp_gd_approved($g) { return in_array(isset($g['status']) ? (string) $g['status'] : '', array('schvalene', 'zrealizovane', 'vyuctovane'), true); }
/** Neschválený grant prázdny podpriečinok Vyúčtovanie nemá (od 2.3.25): do koša ide len prázdny a len v priečinku, ktorý vytvoril program. */
function arsp_gd_no_settle(&$M, $gid, $k, $label) {
    $m = $M['g'][$gid]; if (empty($m['subs'][$k])) return true; $id = (string) $m['subs'][$k];
    $x = arsp_gd_meta($id); if (is_wp_error($x) && $x->get_error_code() !== 'gd_404') return $x;
    if (!is_wp_error($x) && empty($x['trashed'])) {
        if (empty($m['own']) || $x['name'] !== $label || $x['mimeType'] !== ARSP_GD_DIR || (isset($x['parents'][0]) ? $x['parents'][0] : '') !== $m['f']) return true;
        $l = arsp_gd_api('GET', 'files', array('q' => arsp_gd_q($id) . ' in parents and trashed=false', 'supportsAllDrives' => 'true', 'includeItemsFromAllDrives' => 'true', 'corpora' => 'allDrives', 'pageSize' => 1, 'fields' => 'incompleteSearch,files(id)'));
        if (is_wp_error($l)) return $l;
        if (!isset($l['files']) || $l['files'] || !empty($l['incompleteSearch'])) return true;
        $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($id), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('trashed' => true)); if (is_wp_error($r)) return $r->get_error_code() === 'gd_403' ? true : $r;
    }
    unset($M['g'][$gid]['subs'][$k]); update_option('arsp_gd_map', $M, false); return true;
}
/** všetky priečinky v priečinkoch rokov */
function arsp_gd_year_subs() {
    $s = arsp_gd(); $dirs = " and mimeType='" . ARSP_GD_DIR . "'"; $l = arsp_gd_list(arsp_gd_q($s['root']['id']) . ' in parents' . $dirs); if (is_wp_error($l)) return $l;
    $y = array(); foreach ($l as $x) if ($x['name'] === ARSP_GD_NOYEAR || preg_match('/^(?:19|20)\d\d$/', $x['name'])) $y[] = arsp_gd_q((string) $x['id']) . ' in parents';
    return $y ? arsp_gd_list('(' . implode(' or ', $y) . ')' . $dirs) : array();
}
/** staršie granty, ktorých priečinok sa volá inak a určil ho majiteľ: {odtlačok ID grantu: odtlačok ID priečinka} – repozitár je verejný, preto len odtlačky */
function arsp_gd_grant_old() { return array('3e47038a3d1f450b' => 'ae7465d7d1b3cac2', '86be735314e17a74' => 'e6eaa0a3bf23c117', '1878031d0f53e1f6' => '87cf60d2eda9546c', 'a7cc84e4f75e0746' => '67514291a2c4428c', '6812d25296196e95' => 'acfa15fca2bd1e1f', 'e2f0757379904960' => '7ec3edccafb19cbc', '7de45518e17a8544' => '5306f09efe775b43'); }
/** Prepojí ich (od 2.3.24) – raz a len grant, ktorý odkaz na priečinok nemá; keď ho človek neskôr zmaže alebo zmení, platí jeho voľba (lk v mape). */
function arsp_gd_link_old(&$M, &$grants) {
    $T = arsp_gd_grant_old(); $l = null;
    foreach ($grants as $gid => $g) {
        $k = substr(sha1((string) $gid), 0, 16); if (!isset($T[$k]) || !empty($M['lk'][$k])) continue;
        if (!empty($g['driveFolder']) || isset($M['g'][$gid])) { $M['lk'][$k] = 1; continue; }
        if ($l === null) { $l = arsp_gd_year_subs(); if (is_wp_error($l)) return $l; }
        foreach ($l as $x) if (substr(sha1((string) $x['id']), 0, 16) === $T[$k]) {
            $u = 'https://drive.google.com/drive/folders/' . $x['id'];
            if (arsp_gd_patch('grants', $gid, function ($d) use ($u) { if (!empty($d['driveFolder'])) return null; $d['driveFolder'] = $u; return $d; })) { $grants[$gid]['driveFolder'] = $u; $M['lk'][$k] = 1; }
        }
    }
    return true;
}
/**
 * Mriežka pred názvom priečinka schváleného grantu („#FPÚ Galéria ulice“) v priečinkoch rokov, od 2.3.23 (želanie majiteľa: odoslané a schválené granty sa majú dať rozlíšiť).
 * Platí aj pre priečinky, ktoré založil človek, ak sú prepojené s grantom (driveFolder); neprepojené ostávajú, ako sú. Mení sa len začiatok názvu.
 * Mriežku, ktorú dal program (h v mape), po zrušení schválenia zasa odstráni; keď ju zmaže človek, znova ju nepridá a mriežku od človeka nemení.
 */
function arsp_gd_marks(&$M, $grants, &$n) {
    $ok = array();   /* {priečinok: je pri ňom schválený grant?} – jeden priečinok môže mať viac grantov */
    foreach ($grants as $gid => $g) {
        $f = arsp_gd_folder_id(isset($g['driveFolder']) ? $g['driveFolder'] : ''); if ($f === '' && isset($M['g'][$gid]['f'])) $f = (string) $M['g'][$gid]['f'];
        if ($f !== '') $ok[$f] = !empty($ok[$f]) || arsp_gd_approved($g);
    }
    if (!$ok) return true;
    $l = arsp_gd_year_subs(); if (is_wp_error($l)) return $l;
    foreach ($l as $x) {
        $f = (string) $x['id']; if (!isset($ok[$f])) continue; $has = strpos($x['name'], '#') === 0; $my = !empty($M['h'][$f]);
        if ($ok[$f] ? ($has || $my) : !($has && $my)) { if (!$ok[$f]) unset($M['h'][$f]); continue; }
        $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($f), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('name' => $ok[$f] ? '#' . $x['name'] : substr($x['name'], 1)));
        if (is_wp_error($r)) { if ($r->get_error_code() !== 'gd_403') return $r; arsp_gd_warn($n, 'Priečinok „' . $x['name'] . '“ sa nedal premenovať – pripojený účet na to nemá právo.'); continue; }
        if ($ok[$f]) $M['h'][$f] = 1; else unset($M['h'][$f]);
        update_option('arsp_gd_map', $M, false); $n['moved']++;
    }
    return true;
}
/** Podpriečinok sekcie ($k = kľúč, $label = názov) v priečinku grantu; $seen = už overené v tomto prechode */
function arsp_gd_sub(&$M, $gid, $k, $label, &$seen) {
    $m = $M['g'][$gid]; if ($label === '') return $m['f'];
    if (!empty($m['subs'][$k]) && !isset($seen[$m['subs'][$k]])) {   /* podpriečinok niekto zmazal → vznikne nový */
        $x = arsp_gd_meta($m['subs'][$k]); if (is_wp_error($x) && $x->get_error_code() !== 'gd_404') return $x;
        if (is_wp_error($x) || !empty($x['trashed'])) unset($m['subs'][$k]); else $seen[$m['subs'][$k]] = 1;
    }
    if (empty($m['subs'][$k])) { $r = arsp_gd_dir($label, $m['f'], true); if (is_wp_error($r)) return $r; $m['subs'][$k] = $r; $seen[$r] = 1; $M['g'][$gid] = $m; update_option('arsp_gd_map', $M, false); }
    return $m['subs'][$k];
}
/** kam patrí dokument: array(kľúč podpriečinka, názov); prázdny názov = priamo do priečinka grantu. $x = záznam: doklady k príjmu (dotácia podľa zmluvy) do Vyúčtovania nepatria, sú pri žiadosti a zmluve (od 2.3.19, želanie majiteľa) */
function arsp_gd_place($col, $kind, $x = array()) { return $col === 'transactions' ? (isset($x['type']) && $x['type'] === 'prijem' ? array('', '') : array('vyuctovanie', 'Vyúčtovanie')) : ($kind === 'vyuctovanie' ? array('vyuctovanie', 'Vyúčtovanie') : array('', '')); }
/**
 * Poradové čísla výdavkov grantu {id platby: „01“} v poradí tabuľky platieb v záložke Rozpočet (grant-rozpocet.js – meniť spolu): podľa dátumu, plánované bez dátumu na konci.
 * Príjmy sa nerátajú, výdavky bez dokladu áno – chýbajúce číslo tak ukáže, kde doklad ešte nie je (od 2.3.21, želanie majiteľa). $T = platby {id: záznam}.
 */
function arsp_gd_nums($T, $gid) {
    return arsp_gd_seq(array_filter($T, function ($x) use ($gid) { return (!isset($x['type']) || $x['type'] !== 'prijem') && ((isset($x['grantId']) && (string) $x['grantId'] === (string) $gid) || (isset($x['cofinGrantId']) && (string) $x['cofinGrantId'] === (string) $gid)); }));
}
/** zoradí platby a očísluje ich (aj pre doklady bez grantu – inc/disk-vlastne.php) */
function arsp_gd_seq($T) {
    $L = array(); foreach ($T as $id => $x)
        $L[] = array(empty($x['date']) ? 1 : 0, empty($x['date']) ? '' : (string) $x['date'], isset($x['ord']) && (is_int($x['ord']) || is_float($x['ord'])) ? (float) $x['ord'] : INF, (string) $id);
    usort($L, function ($a, $b) { return ($a[0] <=> $b[0]) ?: strcmp($a[1], $b[1]) ?: ($a[2] <=> $b[2]) ?: strcmp($a[3], $b[3]); });
    $o = array(); $w = max(2, strlen((string) count($L))); foreach ($L as $i => $x) $o[$x[3]] = str_pad((string) ($i + 1), $w, '0', STR_PAD_LEFT);
    return $o;
}
/** poradie dokladu pri platbe: zmluva, faktúra, ostatné, potvrdenie z banky (odkazy sa nerátajú) */
function arsp_gd_doc_no($docs, $as) {
    $R = array('zmluva' => 0, 'faktura' => 1, 'banka' => 3); $L = array();
    foreach (array_values($docs) as $i => $d) if (is_array($d) && !empty($d['asset'])) { $k = isset($d['kind']) ? (string) $d['kind'] : ''; $L[] = array(isset($R[$k]) ? $R[$k] : 2, $i, (string) $d['asset']); }
    sort($L); foreach ($L as $i => $x) if ($x[2] === (string) $as) return $i + 1;
    return count($L) + 1;
}
/** Ako sa má súbor volať (bez prípony): podľa sekcie, pri doklade výdavku „01-1 Faktúra – dodávateľ – popis platby“ ($no = „01-1“), pri príjme „Zmluva – popis platby“. Prázdne = ostáva pôvodný názov (Ostatné). */
function arsp_gd_base($col, $kind, $secs, $x = array(), $contacts = array(), $no = '') {
    if ($col !== 'transactions') $b = isset($secs[$kind]) ? (string) $secs[$kind] : '';
    else {
        $L = array('zmluva' => 'Zmluva', 'faktura' => 'Faktúra', 'banka' => 'Potvrdenie z banky'); $b = isset($L[$kind]) ? $L[$kind] : 'Doklad';
        $w = preg_replace(array('~\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b~', '~\b(?:\d{1,6}-)?\d{6,10}\s?/\s?\d{3,4}\b~'), ' ', (string) (isset($x['desc']) ? $x['desc'] : ''));   /* čísla účtov do názvu nepatria */
        $c = !empty($x['contactId']) && !empty($contacts[$x['contactId']]['name']) ? trim((string) $contacts[$x['contactId']]['name']) : '';
        if (trim($w) === '') { $w = $c; $c = ''; }
        if (trim($w) === '' && !empty($x['date'])) $w = (string) $x['date'];
        $w = trim($w); $l = $w !== '' && mb_stripos($w, $b) === 0;   /* popis sa už začína slovom Zmluva alebo Faktúra */
        if ($no !== '' && $c !== '' && mb_stripos($w, $c) === false) $w = $l ? $w . ' – ' . $c : $c . ' – ' . $w;
        if ($w !== '') $b = $l ? $w : $b . ' – ' . $w;
        if ($no !== '') $b = $no . ' ' . $b;
    }
    return trim(mb_substr(trim(preg_replace('/[\/\\\\:*?"<>|\x00-\x1f\s]+/u', ' ', $b)), 0, $no !== '' ? 140 : 100));
}
function arsp_gd_ext($n) { return preg_match('/\.[A-Za-z0-9]{1,5}$/', (string) $n, $m) ? $m[0] : ''; }
function arsp_gd_stem($n) { $n = (string) $n; return mb_strtolower(trim(substr($n, 0, strlen($n) - strlen(arsp_gd_ext($n))))); }
/**
 * Názvy dokumentov grantu. $E = zoznam array(name, auto, base, disk = názov, ktorý už má na Disku od programu); $used = obsadené názvy (bez prípony, malými).
 * Vráti {poradie: nový názov} len pre tie, ktoré sa majú zmeniť. Číslo, ktoré dokument raz dostal, sa nemení; ďalší dostane o jedno vyššie, ako je najvyššie použité.
 */
function arsp_gd_names($E, $used = array()) {
    $out = array(); $todo = array();
    $fits = function ($n, $base) { $b = mb_strtolower($base); $s = arsp_gd_stem($n); return $s === $b || preg_match('/^' . preg_quote($b, '/') . ' \d{1,4}$/u', $s); };
    foreach ($E as $i => $e) {
        $st = arsp_gd_stem($e['name']); $auto = $e['auto'] !== null && $e['auto'] === $e['name'];
        if ($e['base'] === '' || ($e['auto'] !== null && !$auto) || ($auto && $fits($e['name'], $e['base']) && !isset($used[$st]))) $used[$st] = 1; else $todo[] = $i;
    }
    foreach ($todo as $i) {
        $e = $E[$i]; $d = isset($e['disk']) ? (string) $e['disk'] : '';
        if ($d !== '' && $fits($d, $e['base']) && !isset($used[arsp_gd_stem($d)])) $n = $d;
        else {
            $b = mb_strtolower($e['base']); $max = 0;
            foreach ($used as $k => $one) { $k = (string) $k; if ($k === $b) $max = max($max, 1); elseif (preg_match('/^' . preg_quote($b, '/') . ' (\d{1,4})$/u', $k, $q)) $max = max($max, (int) $q[1]); }
            $n = $e['base'] . ($max ? ' ' . ($max + 1) : '') . arsp_gd_ext($e['name']);
        }
        $used[arsp_gd_stem($n)] = 1; if ($n !== $e['name'] || $e['auto'] === null) $out[$i] = $n;
    }
    return $out;
}
/** zapíše názvy do záznamu: $set = {súbor: array(doterajší názov, nový)}; dokument, ktorý medzitým niekto premenoval, nechá tak */
function arsp_gd_rename($col, $id, $set) {
    return arsp_gd_patch($col, $id, function ($d) use ($set) {
        if (!isset($d['docs']) || !is_array($d['docs'])) return null; $ch = false;
        foreach ($d['docs'] as $i => $x) if (is_array($x) && !empty($x['asset']) && isset($set[$x['asset']]) && (string) (isset($x['name']) ? $x['name'] : '') === $set[$x['asset']][0]) {
            if (!isset($x['orig'])) $x['orig'] = $set[$x['asset']][0];
            $x['name'] = $x['auto'] = $set[$x['asset']][1]; $d['docs'][$i] = $x; $ch = true;
        }
        return $ch ? $d : null;
    });
}
/** sekcia pre súbor, ktorý do priečinka grantu dal človek: podľa začiatku názvu („Zmluva podpísaná.pdf“ → Zmluva), inak Ostatné */
function arsp_gd_guess($name, $secs) {
    $s = arsp_mcp_norm(arsp_gd_stem($name)); $best = ''; $len = 0;
    foreach ($secs as $k => $l) { $l = arsp_mcp_norm($l); if ($l !== '' && strlen($l) > $len && strpos($s, $l) === 0 && !preg_match('/^[a-z0-9]/', substr($s, strlen($l)))) { $best = (string) $k; $len = strlen($l); } }
    return $best;
}
/** Vlastný súbor na Disku premenuje a presunie na miesto – len to, čo na ňom človek nezmenil. $f = údaje z Disku, $in = priečinky grantu. Vráti true, false (nič) alebo WP_Error. */
function arsp_gd_arrange(&$M, $gid, $f, $name, $old, $to, $in) {
    $fid = (string) $f['id']; $w = isset($M['w'][$fid]) ? $M['w'][$fid] : null; $par = isset($f['parents'][0]) ? (string) $f['parents'][0] : '';
    $on = $w ? $f['name'] === $w['n'] : $f['name'] === (isset($f['originalFilename']) ? $f['originalFilename'] : $old); $op = $w ? $par === $w['p'] : isset($in[$par]);
    $q = array('supportsAllDrives' => 'true', 'fields' => 'id'); $b = array(); $mv = $op && $par !== $to;
    if ($on && $f['name'] !== $name) $b['name'] = $name;
    if ($mv) $q += array('addParents' => $to, 'removeParents' => $par);
    if ($b || $mv) { $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($fid), $q, $b ? $b : array('name' => $f['name'])); if (is_wp_error($r)) return $r; }
    $M['w'][$fid] = array('n' => $on ? $name : ($w ? $w['n'] : ''), 'p' => $op ? $to : ($w ? $w['p'] : ''), 'g' => $gid);
    return $b || $mv;
}
/** Podpriečinky sekcií z verzií 2.1.95 až 2.1.98: prázdny ide do koša, ak je v priečinku, ktorý vytvoril program, a nikto ho nepremenoval. S čímkoľvek vnútri (aj súborom od človeka) ostane. */
function arsp_gd_old_subs(&$M, $gid, $secs) {
    $m = $M['g'][$gid]; if (empty($m['own'])) return true;
    $ok = array_merge(array_values($secs), array('Výzva', 'Žiadosť', 'Zmluva', 'Zmluvy k platbám', 'Faktúry a doklady', 'Potvrdenia z banky'));
    foreach ($m['subs'] as $k => $id) {
        if ($k === 'vyuctovanie') continue;
        $x = arsp_gd_meta($id); if (is_wp_error($x) && $x->get_error_code() !== 'gd_404') return $x;
        if (is_wp_error($x) || !empty($x['trashed'])) { unset($M['g'][$gid]['subs'][$k]); continue; }
        if ($x['mimeType'] !== ARSP_GD_DIR || !in_array($x['name'], $ok, true) || (isset($x['parents'][0]) ? $x['parents'][0] : '') !== $m['f']) continue;
        $l = arsp_gd_api('GET', 'files', array('q' => arsp_gd_q((string) $id) . ' in parents and trashed=false', 'supportsAllDrives' => 'true', 'includeItemsFromAllDrives' => 'true', 'corpora' => 'allDrives', 'pageSize' => 1, 'fields' => 'incompleteSearch,files(id)'));
        if (is_wp_error($l)) return $l;
        if (!isset($l['files']) || $l['files'] || !empty($l['incompleteSearch'])) continue;
        $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($id), array('supportsAllDrives' => 'true', 'fields' => 'id'), array('trashed' => true));
        if (is_wp_error($r)) { if ($r->get_error_code() === 'gd_403') continue; return $r; }
        unset($M['g'][$gid]['subs'][$k]);
    }
    return true;
}
function arsp_gd_secs($g, $col = 'grants') { $o = array(); foreach (arsp_mcp_doc_secs($col, $g) as $x) $o[(string) $x['id']] = $x['nazov']; return $o; }

/** Celý prechod. Vráti array(folders, files, links, trash, moved) alebo WP_Error. */
function arsp_gd_run() {
    global $wpdb;
    if (!arsp_gd_on()) return new WP_Error('gd_off', 'Prepojenie s Google Diskom nie je dokončené.');
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 0)")) return new WP_Error('gd_busy', 'Práve to už beží. Skúste to o chvíľu.');
    if (function_exists('set_time_limit')) @set_time_limit(180);
    /* poistka: keď hosting dlhý prechod preruší, o 5 min sa pokračuje (nanajvýš 12-krát za sebou, potom až hodinovým prechodom) */
    $try = (int) get_option('arsp_gd_try', 0); $guard = 0;
    if ($try < 12 && !wp_next_scheduled('arsp_gd_soon')) { $guard = time() + 300; wp_schedule_single_event($guard, 'arsp_gd_soon'); }
    update_option('arsp_gd_try', $try + 1, false);
    try {
        wp_cache_delete('arsp_gd_map', 'options'); wp_cache_delete('arsp_gd', 'options'); wp_cache_delete('arsp_assets', 'options');
        $r = arsp_gd_work();
        if ($guard) wp_unschedule_event($guard, 'arsp_gd_soon');
        update_option('arsp_gd_try', 0, false);
        if (is_wp_error($r)) arsp_gd_set(array('err' => $r->get_error_message()));
        else arsp_gd_set(array('err' => isset($r['warn']) ? $r['warn'] : '', 'last_ok' => time()));
        return $r;
    } finally { $wpdb->query("SELECT RELEASE_LOCK('arsp_gd')"); }
}

/** záznamy, z ktorých prechod vychádza: {kolekcia: {id: údaje}} */
function arsp_gd_load() {
    global $wpdb; $by = array('grants' => array(), 'transactions' => array(), 'contacts' => array(), 'projects' => array(), 'events' => array(), 'partnerships' => array());
    foreach ((array) $wpdb->get_results('SELECT col,id,data FROM ' . arsp_table() . " WHERE deleted=0 AND col IN ('" . implode("','", array_keys($by)) . "')", ARRAY_A) as $r) { $d = json_decode($r['data'], true); if (is_array($d)) $by[$r['col']][(string) $r['id']] = $d; }
    return $by;
}
function arsp_gd_work() {
    global $wpdb; $t = arsp_table(); $S = arsp_gd(); $M = arsp_gd_map(); $end = time() + 40; $n = array('folders' => 0, 'files' => 0, 'links' => 0, 'trash' => 0, 'moved' => 0);
    $save = function () use (&$M) { update_option('arsp_gd_map', $M, false); };
    $by = arsp_gd_load();
    $e = arsp_gd_link_old($M, $by['grants']); $save(); if (is_wp_error($e)) return $e;
    $assets = get_option('arsp_assets', array()); $seen = array();
    $wait = array();   /* granty bez priečinka, ktoré ho už potrebujú: čaká dočasne uložený nový dokument, alebo k nim prešla platba s dokladom, ktorý je len na Disku */
    foreach (array('grants', 'transactions') as $c) foreach ($by[$c] as $id => $d) foreach ((array) arsp_gd_rec_assets($d) as $as => $one) {
        $w = $c === 'grants' ? (string) $id : arsp_gd_tx_grant($d); if ($w === '' || empty($assets[$as])) continue; $a = $assets[$as];
        if ($c === 'transactions' && !empty($a['file']) && !isset($M['f'][$c . '/' . $id . '/' . $as]) && !empty($by['grants'][$w]['driveFolder'])) $wait[$w] = 1;   /* od 2.3.20: staršie doklady platieb sa skopírujú aj do starších grantov, ktoré majú vyplnený priečinok */
        $fid = $c === 'transactions' && isset($M['f'][$c . '/' . $id . '/' . $as]) ? $M['f'][$c . '/' . $id . '/' . $as] : '';
        if ($fid !== '' && isset($M['w'][$fid]) && $M['w'][$fid]['g'] !== $w && !empty($by['grants'][$w]['driveFolder'])) $wait[$w] = 1;   /* platba bez grantu ho dostala – kópia sa presunie k nemu (od 2.3.22) */
        if (!empty($a['tmp']) || (!empty($a['drive']) && isset($M['w'][$a['drive']]) && $M['w'][$a['drive']]['g'] !== $w)) $wait[$w] = 1;
    }

    foreach ($by['grants'] as $gid => $g) {
        $wants = arsp_gd_wants($g, isset($M['g'][$gid]) && empty($M['g'][$gid]['new']), (int) $S['since']);
        if (!$wants && !isset($M['g'][$gid]) && !isset($wait[$gid]) && !(!empty($g['driveFolder']) && !empty($M['lk'][substr(sha1((string) $gid), 0, 16)]))) continue;   /* lk: starší grant, ktorý prepojil majiteľ – Vyúčtovanie dostane, aj keď nemá doklady */
        if (time() > $end) { arsp_gd_soon(60); break; }
        if (!isset($M['g'][$gid]) && arsp_gd_folder_id(isset($g['driveFolder']) ? $g['driveFolder'] : '') === '' && arsp_now_ms() - (int) (isset($g['updatedAt']) ? $g['updatedAt'] : 0) < 120000) { arsp_gd_soon(); continue; }   /* človek ho ešte vypĺňa */
        $m = arsp_gd_grant_dir($M, $gid, $g, $by['contacts'], $wants, $n); if (is_wp_error($m)) return $m;
        if ($m === null) {
            if (!empty($M['g'][$gid]['gone'])) foreach (array_keys((array) arsp_gd_rec_assets($g)) as $as) if (!empty($assets[$as]['drive'])) { $n['warn'] = 'Priečinok grantu „' . $g['name'] . '“ je na Disku v koši alebo zmazaný. Sú v ňom dokumenty, ktoré nikde inde nie sú. Obnovte ho z koša, Google ho tam drží 30 dní.'; break; }
            continue;
        }
        /* podpriečinok Vyúčtovanie má každý schválený grant s priečinkom hneď, aj prázdny (od 2.3.18, od 2.3.25 len schválené – želanie majiteľa) */
        $v = arsp_gd_place('grants', 'vyuctovanie'); $v = arsp_gd_approved($g) ? arsp_gd_sub($M, $gid, $v[0], $v[1], $seen) : arsp_gd_no_settle($M, $gid, $v[0], $v[1]);
        if (is_wp_error($v)) { if ($v->get_error_code() !== 'gd_403') return $v; $n['warn'] = 'V priečinku grantu „' . $g['name'] . '“ sa nedal vytvoriť podpriečinok Vyúčtovanie – pripojený účet na to nemá právo.'; }
        $m = $M['g'][$gid];

        /* 1. čo je v priečinku: vlastné kópie sa zapamätajú, súbory od ľudí pribudnú v Dokumentoch grantu */
        $secs = arsp_gd_secs($g);
        $in = array($m['f'] => ''); foreach ($m['subs'] as $k => $id) $in[$id] = isset($secs[$k]) ? (string) $k : '';
        $l = arsp_gd_list('(' . implode(' or ', array_map(function ($id) { return arsp_gd_q((string) $id) . ' in parents'; }, array_keys($in))) . ") and mimeType!='" . ARSP_GD_DIR . "'"); if (is_wp_error($l)) return $l;
        $mine = array(); $add = array(); $here = array(); $base = !empty($m['new']) && empty($m['own']) && empty($m['seen']);   /* priečinok staršieho grantu od človeka: čo v ňom už bolo, sa do Dokumentov nepridáva, až nové súbory (od 2.3.20) */
        foreach ($l as $f) {
            $id = (string) $f['id']; $here[$id] = $f; $as = isset($f['appProperties']['arspAsset']) ? (string) $f['appProperties']['arspAsset'] : '';
            if ($as !== '') { $mine[$as] = $id; $M['s'][$id] = 1; continue; }
            if (isset($M['s'][$id])) continue;
            if ($base) { $M['s'][$id] = 1; continue; }
            $add[] = array('name' => (string) $f['name'], 'url' => isset($f['webViewLink']) ? (string) $f['webViewLink'] : 'https://drive.google.com/file/d/' . $id . '/view', 'driveId' => $id, 'drive' => true,
                'kind' => !empty($in[isset($f['parents'][0]) ? $f['parents'][0] : '']) ? $in[$f['parents'][0]] : arsp_gd_guess($f['name'], $secs), 'at' => arsp_now_ms());
        }
        if ($base) $M['g'][$gid]['seen'] = $m['seen'] = 1;
        if ($add) {
            $ok = arsp_gd_patch('grants', $gid, function ($d) use ($add) {
                $docs = isset($d['docs']) && is_array($d['docs']) ? $d['docs'] : array(); $has = array(); foreach ($docs as $x) if (is_array($x) && !empty($x['driveId'])) $has[$x['driveId']] = 1;
                $c = count($docs); foreach ($add as $x) if (!isset($has[$x['driveId']])) $docs[] = $x;
                if (count($docs) === $c) return null; $d['docs'] = $docs; return $d;
            });
            if ($ok) { foreach ($add as $x) $M['s'][$x['driveId']] = 1; $n['links'] += count($add); }
        }
        $save();

        /* 2. názvy podľa sekcií, súbory z Workspacu, ktoré na Disku ešte nie sú, a usporiadanie tých, čo tam sú */
        $up = array(); $E = array(); $EE = array(); $used = array(); $set = array(); $nos = arsp_gd_nums($by['transactions'], $gid);   /* názvy sú jedinečné zvlášť v priečinku grantu a zvlášť vo Vyúčtovaní */
        $R = array(array('grants', $gid, $g)); foreach ($by['transactions'] as $xid => $x) if (arsp_gd_tx_grant($x) === (string) $gid) $R[] = array('transactions', (string) $xid, $x);
        foreach ($R as $rec) foreach ((isset($rec[2]['docs']) && is_array($rec[2]['docs']) ? $rec[2]['docs'] : array()) as $d) {
            if (!is_array($d)) continue; $nm = (string) (isset($d['name']) ? $d['name'] : ''); $as = !empty($d['asset']) ? (string) $d['asset'] : ''; $key = $rec[0] . '/' . $rec[1] . '/' . $as; $a = isset($assets[$as]) ? (array) $assets[$as] : array();
            $kd = (string) (isset($d['kind']) ? $d['kind'] : ''); $pl = arsp_gd_place($rec[0], $kd, $rec[2]);
            if ($as === '' || ($rec[0] !== 'transactions' && !empty($m['new']) && !isset($M['f'][$key]) && empty($a['drive']) && empty($a['tmp']))) { $used[$pl[0]][arsp_gd_stem($nm)] = 1; continue; }   /* odkaz, súbor od človeka alebo starý súbor, ktorý na Disk nejde – len obsadzuje názov */
            $fid = isset($M['f'][$key]) ? $M['f'][$key] : (isset($a['drive']) ? $a['drive'] : ''); $i = count($up); $up[] = array($rec[0] . '/' . $rec[1], $d, $pl);
            $E[$i] = $EE[$pl[0]][$i] = array('name' => $nm, 'auto' => isset($d['auto']) ? (string) $d['auto'] : null, 'base' => arsp_gd_base($rec[0], $kd, $secs, $rec[2], $by['contacts'], $rec[0] === 'transactions' && isset($nos[$rec[1]]) ? $nos[$rec[1]] . '-' . arsp_gd_doc_no($rec[2]['docs'], $as) : ''), 'disk' => $fid !== '' && isset($M['w'][$fid]) ? $M['w'][$fid]['n'] : '');
        }
        foreach ($EE as $k => $e) foreach (arsp_gd_names($e, isset($used[$k]) ? $used[$k] : array()) as $i => $nn) { $set[$up[$i][0]][(string) $up[$i][1]['asset']] = array($E[$i]['name'], $nn); $up[$i][1]['name'] = $nn; }
        foreach ($set as $rk => $x) { list($c, $id) = explode('/', $rk, 2); arsp_gd_rename($c, $id, $x); }
        $done = array();
        $put = function ($fid, $u, $i) use (&$M, &$here, &$done, &$seen, &$n, $gid, $g, $in, $E) {   /* usporiada súbor, ktorý na Disku už je */
            if (isset($done[$fid])) return true; $done[$fid] = 1; $f = isset($here[$fid]) ? $here[$fid] : null;
            if (!$f) {   /* nie je v priečinku grantu: presunul ho človek, alebo sa platba priradila k inému grantu */
                if (!isset($M['w'][$fid]) || $M['w'][$fid]['g'] === (string) $gid) return true;
                $f = arsp_gd_api('GET', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id,name,originalFilename,parents,trashed'));
                if (is_wp_error($f)) return $f->get_error_code() === 'gd_404' ? true : $f; if (!empty($f['trashed'])) return true;
            }
            $to = arsp_gd_sub($M, $gid, $u[2][0], $u[2][1], $seen); if (is_wp_error($to)) return $to;
            $r = arsp_gd_arrange($M, (string) $gid, $f, (string) $u[1]['name'], $E[$i]['name'], $to, $in);
            if (is_wp_error($r)) { if ($r->get_error_code() !== 'gd_403') return $r; $n['warn'] = 'Súbory v priečinku grantu „' . $g['name'] . '“ sa nedali usporiadať – pripojený účet na to nemá právo. Dajte mu v zdieľanom disku právo Správca obsahu.'; return true; }
            if ($r) $n['moved']++; return true;
        };
        foreach ($up as $i => $u) {
            if (time() > $end) { arsp_gd_soon(60); $save(); break 2; }
            $as = (string) $u[1]['asset']; $key = $u[0] . '/' . $as; if (isset($M['f'][$key])) { $r = $put($M['f'][$key], $u, $i); if (is_wp_error($r)) { $save(); return $r; } continue; }
            $a = isset($assets[$as]) ? (array) $assets[$as] : array(); $tmp = !empty($a['tmp']);
            if (!empty($a['drive'])) { $M['f'][$key] = $a['drive']; $M['s'][$a['drive']] = 1; $r = $put($a['drive'], $u, $i); if (is_wp_error($r)) { $save(); return $r; } continue; }   /* je len na Disku – napr. platba sa priradila ku grantu */
            if (isset($mine[$as]) && !$tmp) { $M['f'][$key] = $mine[$as]; $r = $put($mine[$as], $u, $i); $save(); if (is_wp_error($r)) return $r; continue; }
            $path = isset($a['file']) ? arsp_upload_dir() . '/' . basename($a['file']) : '';
            if ($path === '' || !is_file($path) || !filesize($path)) continue;
            if (isset($mine[$as])) { $r = arsp_gd_file($mine[$as]); if (is_wp_error($r)) return $r; $x = $put($mine[$as], $u, $i); if (is_wp_error($x)) return $x; }   /* nahratý, ale nepotvrdený (prerušené spojenie) */
            else {
                $to = arsp_gd_sub($M, $gid, $u[2][0], $u[2][1], $seen); if (is_wp_error($to)) return $to;
                $r = arsp_gd_upload($path, (string) (!empty($u[1]['name']) ? $u[1]['name'] : 'Dokument'), !empty($a['type']) ? $a['type'] : 'application/octet-stream', $to, $as); if (is_wp_error($r)) return $r;
                $n['files']++; $M['w'][(string) $r['id']] = array('n' => (string) (!empty($u[1]['name']) ? $u[1]['name'] : 'Dokument'), 'p' => $to, 'g' => (string) $gid);
            }
            $M['f'][$key] = (string) $r['id']; $M['s'][$r['id']] = 1; $mine[$as] = (string) $r['id']; $save();
            if ($tmp && !arsp_gd_moved($as, $path, $r)) $n['warn'] = 'Kópia súboru „' . $u[1]['name'] . '“ na Disku sa nezhoduje s pôvodným súborom, preto ostal aj na stránke.';
        }
        $r = arsp_gd_old_subs($M, $gid, $secs); $save(); if (is_wp_error($r)) return $r;
    }
    $e = arsp_gd_marks($M, $by['grants'], $n); $save(); if (is_wp_error($e)) return $e;   /* mriežka pred schválenými (od 2.3.23) */
    $e = arsp_own_work($M, $by, $assets, max($end, time() + 12), $n); $save(); if (is_wp_error($e)) return $e;   /* doklady k platbám bez grantu (od 2.3.22) */
    $T = arsp_logo_contacts($M, $by, $assets, max($end, time() + 8), $n); $save(); if (is_wp_error($T)) return $T;   /* logá partnerov: priečinky kontaktov, kópie v podujatiach robí arsp_gd_pe_work */
    $e = arsp_gd_pe_work($M, $by, $assets, max($end, time() + 8), $n, $T); $save(); if (is_wp_error($e)) return $e;
    wp_cache_delete('arsp_assets', 'options'); $assets = get_option('arsp_assets', array());
    $e = arsp_gd_clean($M, $by, $assets, $end, $n); $save(); if ($n['trash']) arsp_gd_soon(60);   /* po koši mohol ostať prázdny podpriečinok */
    return is_wp_error($e) ? $e : $n;
}

/** Dočasne uložený súbor je na Disku → keď sedí odtlačok aj veľkosť, zapíše sa, že je len tam, a zo stránky sa odstráni. */
function arsp_gd_moved($as, $path, $r) {
    if (empty($r['md5Checksum']) || !isset($r['size']) || md5_file($path) !== $r['md5Checksum'] || (int) $r['size'] !== (int) filesize($path)) return false;
    arsp_asset_set($as, array('drive' => (string) $r['id'], 'md5' => (string) $r['md5Checksum'], 'size' => (int) $r['size'], 'tmp' => null));
    wp_cache_delete('arsp_assets', 'options'); $map = get_option('arsp_assets', array());
    if (empty($map[$as]['drive'])) return false;
    @unlink($path); foreach ((array) glob(arsp_upload_dir() . '/thumbs/' . $as . '-*.jpg') as $x) @unlink($x);
    return true;
}
/** Názov nového dokumentu podľa sekcie. Obsadené sú názvy v grante a jeho platbách a súbory nahraté pred chvíľou, ktoré sa do záznamu ešte len zapisujú. */
function arsp_gd_new_name($col, $id, $d, $gid, $g, $kind, $as, $name) {
    global $wpdb; $used = array(); $has = array(); $R = array(array('grants', $g)); $con = array(); $pl = arsp_gd_place($col, $kind, $d); $T = array(); $no = '';
    foreach ((array) $wpdb->get_results($wpdb->prepare('SELECT id,data FROM ' . arsp_table() . " WHERE col='transactions' AND deleted=0 AND data LIKE %s", '%' . $wpdb->esc_like('"' . $gid . '"') . '%'), ARRAY_A) as $j) { $x = json_decode($j['data'], true); if (is_array($x)) $T[(string) $j['id']] = $x; if (is_array($x) && arsp_gd_tx_grant($x) === (string) $gid) $R[] = array('transactions', $x); }
    foreach ($R as $x) foreach ((isset($x[1]['docs']) && is_array($x[1]['docs']) ? $x[1]['docs'] : array()) as $y) if (is_array($y)) { if (!empty($y['asset'])) $has[$y['asset']] = 1; if (arsp_gd_place($x[0], isset($y['kind']) ? $y['kind'] : '', $x[1]) !== $pl) continue; if (empty($y['asset']) || $y['asset'] !== $as) $used[arsp_gd_stem(isset($y['name']) ? $y['name'] : '')] = 1; }
    foreach ((array) get_option('arsp_assets', array()) as $k => $a) if ((string) $k !== $as && isset($a['g'], $a['n']) && $a['g'] === $gid . '/' . $pl[0] && empty($a['rm']) && !isset($has[$k]) && (isset($a['at']) ? $a['at'] : 0) > arsp_now_ms() - 600000) $used[arsp_gd_stem($a['n'])] = 1;
    if ($col === 'transactions' && !empty($d['contactId'])) { $c = arsp_live_doc('contacts', (string) $d['contactId']); if ($c) $con[(string) $d['contactId']] = $c; }
    if ($col === 'transactions') {   /* číslo sa pri ďalšom prechode dorovná, keď sa poradie zmení */
        $D = isset($d['docs']) && is_array($d['docs']) ? $d['docs'] : array(); if (!isset($has[$as])) $D[] = array('asset' => $as, 'kind' => $kind);
        $T[(string) $id] = $d; $no = arsp_gd_nums($T, $gid); $no = isset($no[(string) $id]) ? $no[(string) $id] . '-' . arsp_gd_doc_no($D, $as) : '';
    }
    $o = arsp_gd_names(array(array('name' => $name, 'auto' => null, 'base' => arsp_gd_base($col, $kind, arsp_gd_secs($g), $d, $con, $no))), $used);
    return isset($o[0]) ? $o[0] : '';
}
/** Práve nahratý dokument grantu alebo platby (súbor je už na stránke) → rovno na Disk. Vráti array(kde => disk|tmp|web, sprava, nazov = názov podľa sekcie). Volá sa z /upload a z inc/mcp.php, práva overil volajúci. Projekt a podujatie (od 2.2.7) rieši inc/disk-projekty.php; $label = názov podkladu, podľa ktorého sa súbor podujatia volá. */
function arsp_gd_store($col, $id, $kind, $as, $name, $label = '') {
    global $wpdb; $s = arsp_gd(); if (empty($s['since'])) return array('kde' => 'web');   /* Disk ešte nikdy nebol zapnutý */
    arsp_asset_set($as, array('tmp' => 1)); $nn = '';
    $wait = function ($why) use (&$nn) { arsp_gd_soon(); return array('kde' => 'tmp', 'nazov' => $nn, 'sprava' => 'Súbor je zatiaľ uložený na stránke. ' . $why . ' Na Disk sa potom presunie sám.'); };
    $d = arsp_live_doc($col, $id); $pe = arsp_gd_is_pe($col); $gid = $col === 'grants' ? $id : ($col === 'transactions' && is_array($d) ? arsp_gd_tx_grant($d) : '');
    $g = $gid !== '' ? ($col === 'grants' ? $d : arsp_live_doc('grants', $gid)) : null;
    $ct = $col === 'contacts';   /* logo kontaktu (od 2.2.90) */
    $own = $col === 'transactions' && $gid === '' && arsp_own_is($d); $og = $own ? 'vlastne/' . arsp_own_year($d) : '';   /* platba z vlastných peňazí (od 2.3.22, inc/disk-vlastne.php) */
    if (!$g && !$pe && !$ct && !$own) return array('kde' => 'web');
    $nn = $ct ? '' : ($own ? arsp_own_name($id, $d, $kind, $as, $name) : ($pe ? arsp_gd_pe_name($col, $id, $d, $kind, $label, $as, $name) : arsp_gd_new_name($col, $id, $d, $gid, $g, $kind, $as, $name)));
    if ($nn !== '') { arsp_asset_set($as, array('n' => $nn, 'g' => $own ? $og : ($pe ? $col . '/' . $id : $gid . '/' . arsp_gd_place($col, $kind, $d)[0]))); arsp_gd_rename($col, $id, array($as => array($name, $nn))); $name = $nn; }   /* cez MCP je už v zázname */
    if (!arsp_gd_on()) return $wait('Google Disk nie je pripojený, administrátor ho pripojí v Ars Preuge → Disk.');
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 10)")) return $wait('Google Disk je práve zaneprázdnený.');
    if (function_exists('set_time_limit')) @set_time_limit(180);
    try {
        wp_cache_delete('arsp_gd_map', 'options'); $M = arsp_gd_map(); $n = array('folders' => 0); $seen = array();
        if ($ct) {
            $why = ''; $m = arsp_logo_root($M, $why); if ($m === '') return $wait($why);
            if (!is_wp_error($m)) { $n += array('files' => 0); $m = arsp_logo_dir($M, $id, $d, $m, $n, true); if ($m === null) return $wait('Kontakt ešte nemá názov.'); if (!is_wp_error($m)) $m = $m['f']; }
        } elseif ($own) {
            $why = ''; $m = arsp_own_root($M, $why); if ($m === '') return $wait($why);
            if (!is_wp_error($m)) $m = arsp_own_dir($M, $m, arsp_own_year($d));
        } elseif ($pe) {
            $pid = $col === 'events' && !empty($d['projectId']) ? (string) $d['projectId'] : ''; $p = $pid !== '' ? arsp_live_doc('projects', $pid) : null; $why = '';
            $m = arsp_gd_pe_dir($M, $col, $id, $d, $p ? array($pid => $p) : array(), $n, $why);
            if (is_wp_error($m) && in_array($m->get_error_code(), array('gd_403', 'gd_404'), true)) { $why = $m->get_error_message(); $m = null; }
            if (!$m) { update_option('arsp_gd_map', $M, false); return $wait($why); }
        } else {
        $con = !empty($g['providerId']) ? arsp_live_doc('contacts', (string) $g['providerId']) : null;
        $m = arsp_gd_grant_dir($M, $gid, $g, $con ? array((string) $g['providerId'] => $con) : array(), arsp_gd_wants($g, isset($M['g'][$gid]) && empty($M['g'][$gid]['new']), (int) $s['since']), $n);
        if ($m === null) { update_option('arsp_gd_map', $M, false); return $wait(trim((string) (isset($g['name']) ? $g['name'] : '')) === '' ? 'Grant ešte nemá názov.' : 'Priečinok grantu je na Disku v koši alebo ho pripojený účet nevidí.'); }
        if (!is_wp_error($m)) { $p = arsp_gd_place($col, $kind, $d); $m = arsp_gd_sub($M, $gid, $p[0], $p[1], $seen); }
        }
        wp_cache_delete('arsp_assets', 'options'); $map = get_option('arsp_assets', array()); $path = arsp_upload_dir() . '/' . basename($map[$as]['file']);
        $r = is_wp_error($m) ? $m : arsp_gd_upload($path, $name, $map[$as]['type'], $m, $as);
        if (is_wp_error($r)) { if ($r->get_error_code() === 'gd_auth') arsp_gd_set(array('err' => $r->get_error_message())); return $wait($r->get_error_message()); }
        $M['f'][$col . '/' . $id . '/' . $as] = (string) $r['id']; $M['s'][$r['id']] = 1; $M['w'][(string) $r['id']] = array('n' => $name, 'p' => (string) $m, 'g' => $own ? $og : ($pe || $ct ? $col . '/' . $id : (string) $gid)); if ($ct) { $M['cw'][(string) $r['id']] = (string) $id; arsp_gd_soon(); } update_option('arsp_gd_map', $M, false);
        return arsp_gd_moved($as, $path, $r) ? array('kde' => 'disk', 'nazov' => $nn) : $wait('Kópia na Disku sa nedala overiť.');
    } finally { $wpdb->query("SELECT RELEASE_LOCK('arsp_gd')"); }
}

/* ------------------------------------------------------- otváranie súborov z Disku */
/** údaje o súbore, ktorý sa dá vydať; v koši, zmazaný alebo nedostupný → zrozumiteľná chyba */
function arsp_gd_file($fid) {
    $x = arsp_gd_api('GET', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id,name,mimeType,trashed,md5Checksum,size,modifiedTime,appProperties'), null, array(), false, array('timeout' => 20));
    if (is_wp_error($x)) {
        if ($x->get_error_code() === 'gd_404') return new WP_Error('gd_gone', 'Tento súbor na Google Disku už nie je, alebo ho pripojený účet nevidí.');
        if ($x->get_error_code() === 'gd_auth') return new WP_Error('gd_auth', 'Google Disk nie je pripojený, preto sa dokument nedá otvoriť. Administrátor ho pripojí v Ars Preuge → Disk.');
        return new WP_Error($x->get_error_code(), 'Google Disk teraz neodpovedá, preto sa dokument nedá otvoriť. Skúste to o chvíľu.');
    }
    return !empty($x['trashed']) ? new WP_Error('gd_trash', 'Tento súbor je na Google Disku v koši. Dá sa tam obnoviť, potom sa tu znova otvorí.') : $x;
}
/** ID originálu na Disku pre okno dokumentu (/gd-link): $ref = id súboru z Workspacu alebo gd_<id>. Aj pre staršie dokumenty, ktoré majú na Disku kópiu. Prázdne, keď tam nie je alebo človek dokument nesmie vidieť. */
function arsp_gd_link($ref) {
    global $wpdb; $M = arsp_gd_map(); $fid = '';
    if (preg_match('/^gd_([A-Za-z0-9_-]{10,100})$/', $ref, $m)) { $q = '"driveId":"' . $m[1] . '"'; if (isset($M['s'][$m[1]])) $fid = $m[1]; }
    elseif (preg_match('/^[0-9a-f]{32}$/', $ref)) {
        $q = $ref; $map = get_option('arsp_assets', array()); $fid = !empty($map[$ref]['drive']) ? (string) $map[$ref]['drive'] : '';
        if ($fid === '') foreach ($M['f'] as $k => $v) if (substr((string) $k, -33) === '/' . $ref) { $fid = (string) $v; break; }
    }
    if ($fid === '' || !(int) $wpdb->get_var($wpdb->prepare('SELECT COUNT(*) FROM ' . arsp_table() . ' WHERE deleted=0 AND data LIKE %s', '%' . $wpdb->esc_like($q) . '%')) || !arsp_acc_can_see_ref($q)) return '';
    return $fid;
}
/** stiahne súbor ($x z arsp_gd_file) do dočasného súboru, ktorý sa po požiadavke zmaže; Google Dokumenty, Tabuľky, Prezentácie a Kresby ako PDF */
function arsp_gd_fetch($x) {
    $gx = arsp_gd_native($x); if ($gx === 0) return new WP_Error('gd_kind', 'Tento druh súboru sa dá otvoriť len na Google Disku.');
    $tmp = tempnam(get_temp_dir(), 'arsp'); if (!$tmp) return arsp_gd_fail(0);
    register_shutdown_function(function () use ($tmp) { @unlink($tmp); });
    $r = arsp_gd_api('GET', 'files/' . rawurlencode($x['id']) . ($gx ? '/export' : ''), $gx ? array('mimeType' => 'application/pdf') : array('alt' => 'media', 'supportsAllDrives' => 'true'), null, array(), true, array('stream' => true, 'filename' => $tmp));
    if (is_wp_error($r)) return new WP_Error($r->get_error_code(), $gx ? 'Dokument sa nepodarilo pripraviť ako PDF. Otvorte ho na Google Disku.' : 'Súbor sa z Google Disku nepodarilo stiahnuť. Skúste to o chvíľu.');
    if (!$gx && !empty($x['md5Checksum']) && md5_file($tmp) !== $x['md5Checksum']) return new WP_Error('gd_part', 'Súbor sa z Google Disku nestiahol celý. Skúste to znova.');
    return $tmp;
}
/** 1 = vlastný formát Google, ktorý sa dá uložiť ako PDF; 0 = nedá sa otvoriť (priečinok, formulár, odkaz); null = obyčajný súbor */
function arsp_gd_native($x) {
    $t = (string) $x['mimeType']; if (strpos($t, 'application/vnd.google-apps.') !== 0) return null;
    return in_array(substr($t, 28), array('document', 'spreadsheet', 'presentation', 'drawing'), true) ? 1 : 0;
}
/**
 * Vydá súbor z Disku prihlásenému človeku. $asset = dokument z Workspacu, $fid = súbor, ktorý do priečinka grantu dal človek.
 * Len súbor, ktorý program sám spracoval (arsp_assets alebo M['s']), je v nejakom zázname a človek ten záznam smie vidieť – nikdy nie ľubovoľné ID z Disku.
 */
function arsp_gd_serve($fid, $asset = '') {
    global $wpdb; $ref = $asset !== '' ? $asset : '"driveId":"' . $fid . '"';
    $err = function ($code, $msg, $link = '') { status_header($code); nocache_headers(); header('Content-Type: text/plain; charset=utf-8'); header('X-Arsp-Msg: 1'); if ($link !== '') header('X-Arsp-Gd: ' . $link); echo $msg; };
    $c = (int) $wpdb->get_var($wpdb->prepare('SELECT COUNT(*) FROM ' . arsp_table() . ' WHERE deleted=0 AND data LIKE %s', '%' . $wpdb->esc_like($ref) . '%'));
    $M = arsp_gd_map(); $map = get_option('arsp_assets', array());
    if (!$c || ($asset === '' && !isset($M['s'][$fid]))) return $err(404, $asset === '' ? 'Tento súbor sa dá otvoriť len na Google Disku.' : 'Súbor sa nenašiel.', $fid);
    if (!arsp_acc_can_see_ref($ref)) return $err(403, 'Na tento dokument nemáte prístup.');
    if ($asset !== '') {
        if (empty($map[$asset]['drive'])) {   /* zoznam súborov ho nepozná (obnova zo zálohy) – na Disku je označený */
            $l = arsp_gd_on() ? arsp_gd_list("appProperties has { key='arspAsset' and value=" . arsp_gd_q($asset) . ' }') : array(); if (is_wp_error($l) || !$l) return $err(404, 'Súbor sa nenašiel.');
            $y = arsp_gd_file($l[0]['id']); if (is_wp_error($y) || empty($y['md5Checksum'])) return $err(404, 'Súbor sa nenašiel.');
            $ext = strtolower(pathinfo((string) $y['name'], PATHINFO_EXTENSION)); if (!in_array($ext, arsp_asset_exts(), true)) $ext = 'bin'; elseif ($ext === 'svg') $ext = 'svg.txt';
            arsp_asset_register($asset, $asset . '.' . $ext, (string) $y['mimeType']);
            arsp_asset_set($asset, array('drive' => (string) $y['id'], 'md5' => (string) $y['md5Checksum'], 'size' => (int) $y['size'])); $map = get_option('arsp_assets', array());
        }
        $fid = $map[$asset]['drive'];
    }
    $x = arsp_gd_file($fid); if (is_wp_error($x)) return $err(in_array($x->get_error_code(), array('gd_gone', 'gd_trash'), true) ? 410 : 502, $x->get_error_message(), $x->get_error_code() === 'gd_gone' ? '' : $fid);
    $gx = arsp_gd_native($x); $type = $gx ? 'application/pdf' : ($asset !== '' ? (string) $map[$asset]['type'] : (string) $x['mimeType']);
    if (preg_match('/html|javascript|xml(?!formats)/i', $type)) $type = 'text/plain';   /* nikdy nie ako aktívny obsah */
    if (!preg_match('~^[a-z]+/[a-z0-9.+-]+$~i', $type)) $type = 'application/octet-stream';
    $etag = '"' . $x['id'] . '-' . ($gx ? md5((string) $x['modifiedTime']) : (string) $x['md5Checksum']) . '"';
    header('Cache-Control: private, max-age=600, stale-while-revalidate=604800'); header('ETag: ' . $etag); if ($gx) header('X-Arsp-Gd: ' . $x['id']);
    if (isset($_SERVER['HTTP_IF_NONE_MATCH']) && trim((string) wp_unslash($_SERVER['HTTP_IF_NONE_MATCH'])) === $etag) { status_header(304); return; }
    if (!empty($_GET['w'])) {   /* malý náhľad loga (SVG, AI, EPS, PDF) kreslí Google; adresa náhľadu musí byť jeho, lebo sa na ňu posiela prístup */
        $h = arsp_gd_api('GET', 'files/' . rawurlencode($x['id']), array('supportsAllDrives' => 'true', 'fields' => 'thumbnailLink')); $u = !is_wp_error($h) && !empty($h['thumbnailLink']) ? preg_replace('/=s\d+$/', '=s480', (string) $h['thumbnailLink']) : '';
        $h = preg_match('~^https://[a-z0-9-]+\.googleusercontent\.com/~', $u) ? arsp_gd_api('GET', $u, array(), null, array(), true) : null; $ty = $h && !is_wp_error($h) ? (string) wp_remote_retrieve_header($h, 'content-type') : '';
        if (!preg_match('~^image/(png|jpeg|webp|gif)$~', $ty)) { header_remove('ETag'); return $err(404, 'Náhľad nie je.'); }
        header('Content-Type: ' . $ty); header('Content-Disposition: inline'); header('X-Content-Type-Options: nosniff'); echo wp_remote_retrieve_body($h); return;
    }
    $tmp = arsp_gd_fetch($x); if (is_wp_error($tmp)) { header_remove('ETag'); return $err(502, $tmp->get_error_message(), $fid); }
    header('Content-Type: ' . $type); header('Content-Length: ' . filesize($tmp)); header('Content-Disposition: inline'); header('X-Content-Type-Options: nosniff');
    readfile($tmp);
}

/** prílohy záznamu, alebo null, keď sa nedajú spoľahlivo prečítať; projekt a podujatie ($pe) ich majú aj vnorené */
function arsp_gd_rec_assets($d, $pe = false) {
    if ($pe) { if (!is_array($d)) return null; $o = array(); foreach (arsp_gd_flat($d) as $x) $o[(string) $x['asset']] = 1; return $o; }
    if (!is_array($d) || !isset($d['docs']) || !is_array($d['docs'])) return null;
    $o = array(); foreach ($d['docs'] as $x) { if (!is_array($x)) return null; foreach (array('asset', 'prevAsset') as $k) if (!empty($x[$k])) $o[(string) $x[$k]] = 1; }
    return $o;
}
/** Kópie dokumentov, ktoré človek vo Workspace zmazal → kôš na Disku. Záznam (grant, platba) musí existovať a dať sa prečítať a súbor nesmie používať žiadny iný záznam. */
function arsp_gd_clean(&$M, $by, $assets, $end, &$n) {
    global $wpdb; $t = arsp_table(); $kept = array(); $lost = array(); $noright = 0;
    foreach ($M['f'] as $key => $fid) {
        $k = explode('/', (string) $key); if (count($k) !== 3 || !preg_match('/^[0-9a-f]{32}$/', $k[2]) || !isset($by[$k[0]][$k[1]])) continue;
        $has = arsp_gd_rec_assets($by[$k[0]][$k[1]], arsp_gd_is_pe($k[0])); if ($has === null || isset($has[$k[2]])) continue;
        if (time() > $end) { arsp_gd_soon(60); break; }
        $c = $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM $t WHERE deleted=0 AND data LIKE %s", '%' . $wpdb->esc_like($k[2]) . '%'));   /* čerstvý stav: súbor medzitým nikto nevrátil a nepoužíva ho iný záznam */
        if ($c === null || $wpdb->last_error !== '' || (int) $c > 0) continue;
        $only = !empty($assets[$k[2]]['drive']);   /* jediný exemplár – na stránke nie je */
        if ($only && $assets[$k[2]]['drive'] !== $fid) continue;
        if ($only && empty($assets[$k[2]]['rm']) && (int) (isset($assets[$k[2]]['at']) ? $assets[$k[2]]['at'] : 0) > arsp_now_ms() - 600000) { arsp_gd_soon(600); continue; }   /* práve nahratý, záznam sa ešte ukladá */
        $x = arsp_gd_api('GET', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id,name,mimeType,trashed,md5Checksum,appProperties,capabilities(canTrash)'));
        if (is_wp_error($x)) { if ($x->get_error_code() !== 'gd_404') return $x; unset($M['f'][$key]); continue; }
        if (!empty($x['trashed'])) { unset($M['f'][$key]); continue; }   /* človek ju už zmazal */
        if ($x['mimeType'] === ARSP_GD_DIR || (isset($x['appProperties']['arspAsset']) ? $x['appProperties']['arspAsset'] : '') !== $k[2]) continue;
        if ($only && empty($assets[$k[2]]['rm'])) { $lost[] = (string) $x['name']; continue; }   /* zo záznamu zmizol, ale nikto ho nezmazal krížikom */
        $path = isset($assets[$k[2]]['file']) ? arsp_upload_dir() . '/' . basename($assets[$k[2]]['file']) : '';
        $md5 = $only ? (string) $assets[$k[2]]['md5'] : ($path !== '' && is_file($path) ? (string) md5_file($path) : '');
        if ($md5 === '' || empty($x['md5Checksum']) || $md5 !== $x['md5Checksum']) { $kept[] = (string) $x['name']; continue; }   /* na Disku ju niekto upravil */
        if (isset($x['capabilities']['canTrash']) && !$x['capabilities']['canTrash']) { $noright++; continue; }
        $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id,trashed'), array('trashed' => true));
        if (is_wp_error($r)) { if ($r->get_error_code() === 'gd_404') { unset($M['f'][$key]); continue; } if ($r->get_error_code() !== 'gd_403') return $r; $noright++; continue; }
        unset($M['f'][$key], $M['w'][$fid]); $n['trash']++;
    }
    $M['k'] = array_values(array_unique($kept)); $M['o'] = array_values(array_unique($lost));
    if ($noright) $n['warn'] = (isset($n['warn']) ? $n['warn'] . ' ' : '') . 'Kópie dokumentov zmazaných vo Workspace (' . $noright . ') sa nedali presunúť do koša – pripojený účet na to nemá právo. Dajte mu v zdieľanom disku právo Správca obsahu.';
    return true;
}
/** Po obnove zo zálohy môžu v záznamoch chýbať novšie dokumenty – nie preto, že ich niekto zmazal. Také kópie sa pustia z evidencie a na Disku ostanú. */
add_action('arsp_imported', function () {
    global $wpdb; $t = arsp_table(); if (!get_option('arsp_gd_map')) return;
    $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 70)"); wp_cache_delete('arsp_gd_map', 'options'); $M = arsp_gd_map();   /* počká, kým dobehne prechod */
    foreach (array_keys($M['f']) as $key) {
        $k = explode('/', (string) $key); if (count($k) !== 3) continue;
        $has = arsp_gd_rec_assets(json_decode((string) $wpdb->get_var($wpdb->prepare("SELECT data FROM $t WHERE col=%s AND id=%s", $k[0], $k[1])), true), arsp_gd_is_pe($k[0]));
        if ($has === null || !isset($has[$k[2]])) unset($M['f'][$key]);
    }
    update_option('arsp_gd_map', $M, false); $wpdb->query("SELECT RELEASE_LOCK('arsp_gd')");
});

/* ------------------------------------------------------- administrácia (Ars Preuge → Disk) */
add_action('admin_menu', function () { add_submenu_page('arsp', 'Ars Preuge – Disk', 'Disk', 'manage_options', 'arsp-disk', 'arsp_admin_page_disk', 5); }, 11);

function arsp_admin_page_disk() {
    if (!current_user_can('manage_options')) return;
    arsp_admin_top('Google Disk', 'Ku každému novému a plánovanému grantu vznikne priečinok podľa roku realizácie a ukladajú sa doň dokumenty. Projekty sú prepojené so svojimi zdieľanými diskami a podujatia majú priečinok na disku svojho projektu.');
    $s = arsp_gd(); $msg = get_transient('arsp_gd_msg_' . get_current_user_id());
    if (is_array($msg)) { delete_transient('arsp_gd_msg_' . get_current_user_id()); echo '<div class="notice notice-' . ($msg[0] ? 'success' : 'error') . '"><p>' . esc_html($msg[1]) . '</p></div>'; }
    $key = !empty($s['client']) && !empty($s['secret']); $con = !empty($s['refresh']); $on = arsp_gd_on();
    $form = function ($do, $inner, $btn, $pri = true, $conf = '') {
        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">'; wp_nonce_field('arsp_gd');
        echo '<input type="hidden" name="action" value="arsp_gd"><input type="hidden" name="arsp_do" value="' . esc_attr($do) . '">' . $inner . '<p><button class="button' . ($pri ? ' button-primary' : '') . '"' . ($conf ? ' onclick="return confirm(\'' . esc_js($conf) . '\')"' : '') . '>' . esc_html($btn) . '</button></p></form>';
    };
    echo '<div class="arsp-card"><h2>Stav</h2><p><span class="arsp-status"><span class="arsp-dot' . ($on && empty($s['err']) ? ' ok' : '') . '"></span>' . ($on ? (!empty($s['err']) ? 'Treba niečo opraviť' : 'Zapnuté') : 'Ešte nie je dokončené') . '</span></p>';
    if (!empty($s['err'])) echo '<p>' . esc_html($s['err']) . '</p>';
    if ($con) echo '<table class="arsp-facts"><tr><th>Účet</th><td>' . esc_html(isset($s['email']) ? $s['email'] : '') . '</td></tr>'
        . (!empty($s['root']['id']) ? '<tr><th>Hlavný priečinok</th><td><a href="' . esc_url('https://drive.google.com/drive/folders/' . $s['root']['id']) . '" target="_blank" rel="noopener">' . esc_html($s['root']['name']) . '</a></td></tr>' : '')
        . (!empty($s['last_ok']) ? '<tr><th>Naposledy</th><td>' . esc_html(wp_date('j. n. Y H:i', (int) $s['last_ok'])) . '</td></tr>' : '') . '</table>';
    $kept = arsp_gd_map(); $lost = !empty($kept['o']) ? (array) $kept['o'] : array(); $kept = !empty($kept['k']) ? (array) $kept['k'] : array();
    if ($on && $lost) echo '<p class="description">Tieto súbory sú na Disku, ale vo Workspace už nie sú pri žiadnom zázname: ' . esc_html(implode(', ', array_slice($lost, 0, 20))) . '. Program ich nechal na Disku.</p>';
    if ($on && $kept) echo '<p class="description">Tieto kópie niekto na Disku upravil, preto tam po zmazaní dokumentu vo Workspace ostali: ' . esc_html(implode(', ', array_slice($kept, 0, 20))) . '. Ak ich netreba, zmažte ich na Disku ručne.</p>';
    if ($on) $form('run', '', 'Skontrolovať teraz', false);
    echo '</div><div class="arsp-card"><h2>1. Kľúč z Google Cloud</h2><ol><li>Na <b>console.cloud.google.com</b> sa prihláste účtom správcu arspreuge.sk a vytvorte projekt, napr. „Workspace“.</li>'
        . '<li>V <b>APIs &amp; Services → Library</b> nájdite <b>Google Drive API</b> a dajte <b>Enable</b>.</li>'
        . '<li>V <b>Google Auth Platform</b> kliknite na <b>Get started</b>, vyplňte názov a e-mail a pri <b>Audience</b> zvoľte <b>Internal</b>.</li>'
        . '<li>V časti <b>Clients</b> dajte <b>Create client</b>, typ <b>Web application</b>, a do <b>Authorized redirect URIs</b> vložte adresu nižšie.</li><li>Client ID a Client secret skopírujte sem.</li></ol>'
        . '<p><input type="text" readonly class="large-text code" value="' . esc_attr(arsp_gd_redirect()) . '" onclick="this.select()" aria-label="Authorized redirect URI"></p>';
    $form('key', '<table class="form-table" role="presentation"><tbody><tr><th><label for="gd-c">Client ID</label></th><td><input type="text" id="gd-c" name="client" class="large-text" required autocomplete="off" value="' . esc_attr($key ? $s['client'] : '') . '"></td></tr>'
        . '<tr><th><label for="gd-s">Client secret</label></th><td><input type="password" id="gd-s" name="secret" class="regular-text" autocomplete="off" placeholder="' . ($key ? 'uložený – vyplňte len pri výmene' : '') . '"><p class="description">Uloží sa len na tomto serveri. V aplikácii ani v zálohe nie je.</p></td></tr></tbody></table>', 'Uložiť kľúč', !$key);
    echo '</div>';
    if ($key) {
        echo '<div class="arsp-card"><h2>2. Pripojiť účet</h2><p>Program uvidí na Disku všetko, čo vidí pripojený účet. Bezpečnejšie je preto pripojiť spoločný účet združenia, nie váš osobný. V priečinku s grantmi a v zdieľaných diskoch projektov mu dajte právo <b>Správca obsahu</b>.</p>';
        $form('connect', '', $con ? 'Pripojiť iný účet' : 'Pripojiť Google Disk', !$con);
        if ($con) $form('off', '', 'Odpojiť', false, 'Odpojiť Google Disk? Priečinky a súbory na Disku ostanú, ale dokumenty, ktoré sú len na Disku, sa vo Workspace neotvoria, kým ho znova nepripojíte.');
        echo '</div>';
    }
    if ($con) {
        echo '<div class="arsp-card"><h2>3. Hlavný priečinok</h2><p>Otvorte na Disku priečinok, v ktorom majú byť roky, a vložte sem jeho adresu. Kto má prístup do tohto priečinka, uvidí aj zmluvy a doklady ku grantom, vrátane adries a čísel účtov v nich.</p>';
        $form('root', '<p><input type="url" name="root" class="large-text" required placeholder="https://drive.google.com/drive/folders/…" value="' . esc_attr(!empty($s['root']['id']) ? 'https://drive.google.com/drive/folders/' . $s['root']['id'] : '') . '" aria-label="Adresa priečinka"></p>', $on ? 'Zmeniť priečinok' : 'Uložiť a zapnúť', !$on);
        echo '<p class="description">Priečinok dostanú všetky granty zo záložky Plánované a každý grant pridaný po zapnutí. Ostane im aj po zmene stavu. Staršie schválené, zrealizované a nepodporené granty dostanú priečinok, až keď k nim pribudne nový dokument; keď ho už majú vyplnený, skopírujú sa doň aj staršie doklady platieb. Grant bez dátumu realizácie pôjde do „' . esc_html(ARSP_GD_NOYEAR) . '“ a po doplnení dátumu sa sám presunie. V priečinku grantu sú súbory na jednej úrovni a volajú sa podľa sekcie, zvlášť je len podpriečinok Vyúčtovanie, aj s dokladmi výdavkov. Doklady k príjmu sú priamo v priečinku grantu, pri žiadosti a zmluve. Doklady k platbám bez grantu sú na zdieľanom disku Ars Preuge v priečinku „' . esc_html(ARSP_OWN_ROOT) . '“ podľa rokov. Podpriečinok Vyúčtovanie sa vytvorí pri každom schválenom grante hneď, aj keď je zatiaľ prázdny. Čo na Disku premenujete alebo presuniete, program nechá tak. Nové dokumenty ku grantom a ich platbám sa ukladajú len na Disk a vo Workspace sa otvárajú ako doteraz; staršie ostávajú aj na stránke. Dokument zmazaný na Disku alebo pri odpojenom Disku Workspace neotvorí. Keď vo Workspace zmažete dokument, na Disku pôjde do koša, odkiaľ sa dá 30 dní vrátiť. Súbory, ktoré na Disk vložili ľudia, a upravené kópie program nechá tak.</p></div>';
    }
    if ($on) arsp_gd_admin_projects();
    echo '</div>';
}
function arsp_gd_back($ok, $txt) { set_transient('arsp_gd_msg_' . get_current_user_id(), array($ok, $txt), 300); wp_safe_redirect(admin_url('admin.php?page=arsp-disk')); exit; }

add_action('admin_post_arsp_gd', function () {
    if (!current_user_can('manage_options')) wp_die('Forbidden');
    check_admin_referer('arsp_gd');
    $do = sanitize_key(isset($_POST['arsp_do']) ? $_POST['arsp_do'] : ''); $p = function ($k) { return isset($_POST[$k]) && is_string($_POST[$k]) ? trim((string) wp_unslash($_POST[$k])) : ''; }; $s = arsp_gd();
    if ($do === 'key') {
        if (!preg_match('/^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/', $p('client'))) arsp_gd_back(0, 'Client ID má končiť na .apps.googleusercontent.com. Nič sa neuložilo.');
        $sec = $p('secret') !== '' ? $p('secret') : (isset($s['secret']) ? $s['secret'] : '');
        if (!preg_match('/^[\x21-\x7e]{10,200}$/', $sec)) arsp_gd_back(0, 'Chýba Client secret. Nič sa neuložilo.');
        arsp_gd_set(array('client' => $p('client'), 'secret' => $sec)); arsp_gd_back(1, 'Kľúč je uložený. Teraz pripojte účet.');
    }
    if ($do === 'connect' && !empty($s['client'])) {
        $st = wp_generate_password(40, false, false); set_transient('arsp_gd_st_' . get_current_user_id(), hash('sha256', $st), 900);
        wp_redirect('https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query(array('client_id' => $s['client'], 'redirect_uri' => arsp_gd_redirect(), 'response_type' => 'code', 'scope' => 'https://www.googleapis.com/auth/drive',
            'access_type' => 'offline', 'prompt' => 'consent select_account', 'state' => $st), '', '&', PHP_QUERY_RFC3986)); exit;
    }
    if ($do === 'off') {
        if (!empty($s['refresh'])) wp_remote_post('https://oauth2.googleapis.com/revoke', array('timeout' => 15, 'body' => array('token' => $s['refresh'])));
        delete_transient('arsp_gd_at'); arsp_gd_set(array('refresh' => '', 'email' => '', 'err' => '')); arsp_gd_back(1, 'Google Disk je odpojený. Priečinky a súbory na ňom ostali.');
    }
    if ($do === 'root') {
        $id = arsp_gd_folder_id($p('root')); if ($id === '') arsp_gd_back(0, 'Toto nevyzerá ako adresa priečinka na Google Disku.');
        $x = arsp_gd_meta($id); if (is_wp_error($x)) arsp_gd_back(0, $x->get_error_message());
        if ($x['mimeType'] !== ARSP_GD_DIR || !empty($x['trashed'])) arsp_gd_back(0, 'Toto nie je priečinok, alebo je v koši.');
        if (empty($x['capabilities']['canAddChildren'])) arsp_gd_back(0, 'Pripojený účet nesmie do tohto priečinka pridávať súbory. Dajte mu právo Správca obsahu.');
        arsp_gd_set(array('root' => array('id' => $id, 'name' => (string) $x['name']), 'since' => !empty($s['since']) ? $s['since'] : arsp_now_ms(), 'err' => ''));
        arsp_gd_back(1, 'Hotovo. Plánované granty a granty pridané odteraz dostanú priečinok v „' . $x['name'] . '“.');
    }
    if ($do === 'run') { $r = arsp_gd_run(); arsp_gd_back(is_wp_error($r) ? 0 : 1, is_wp_error($r) ? $r->get_error_message() : sprintf('Skontrolované. Nové priečinky: %d, skopírované súbory: %d, pridané odkazy z Disku: %d, do koša: %d, premenované alebo presunuté: %d.', $r['folders'], $r['files'], $r['links'], $r['trash'], $r['moved']) . (!empty($r['nodisk']) ? ' Bez zdieľaného disku: ' . implode(', ', $r['nodisk']) . '.' : '')); }
    arsp_gd_back(0, 'Nič sa nezmenilo.');
});

/** návrat z Google po potvrdení prístupu */
add_action('admin_post_arsp_gd_cb', function () {
    if (!current_user_can('manage_options')) wp_die('Forbidden');
    $g = function ($k) { return isset($_GET[$k]) && is_string($_GET[$k]) ? (string) wp_unslash($_GET[$k]) : ''; };
    $k = 'arsp_gd_st_' . get_current_user_id(); $st = (string) get_transient($k); delete_transient($k);
    if ($st === '' || !hash_equals($st, hash('sha256', $g('state')))) arsp_gd_back(0, 'Pripojenie vypršalo. Skúste to znova.');
    if ($g('code') === '') arsp_gd_back(0, 'Prístup nebol potvrdený, nič sa nezmenilo.');
    $j = arsp_gd_token_req(array('grant_type' => 'authorization_code', 'code' => $g('code'), 'redirect_uri' => arsp_gd_redirect()));
    if (is_wp_error($j)) arsp_gd_back(0, $j->get_error_message());
    if (empty($j['refresh_token']) || strpos(isset($j['scope']) ? $j['scope'] : '', 'auth/drive') === false) arsp_gd_back(0, 'Google neposlal trvalý prístup k Disku. Skúste to znova a prístup k Disku potvrďte.');
    set_transient('arsp_gd_at', $j['access_token'], 3000); arsp_gd_set(array('refresh' => $j['refresh_token'], 'err' => ''));
    $a = arsp_gd_api('GET', 'about', array('fields' => 'user(emailAddress)'));
    arsp_gd_set(array('email' => !is_wp_error($a) && isset($a['user']['emailAddress']) ? (string) $a['user']['emailAddress'] : ''));
    if (is_wp_error($a)) arsp_gd_back(0, $a->get_error_message());
    arsp_gd_back(1, 'Účet je pripojený. Teraz vložte adresu hlavného priečinka.');
});
