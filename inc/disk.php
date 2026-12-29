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
 *  - súbory z Dokumentov grantu a doklady jeho platieb tam skopíruje (podpriečinky podľa sekcie);
 *  - súbor, ktorý do priečinka dal človek, pridá do Dokumentov grantu ako odkaz.
 *  - grant, ktorý raz priečinok dostal, sa spracúva ďalej aj po zmene stavu; staré schválené, zrealizované a nepodporené granty ostávajú bez priečinka.
 *  - dokument, ktorý človek zmazal vo Workspace (od 2.1.97), dá na Disku do koša – len vlastnú kópiu (je v mape a má arspAsset), ktorú nikto neupravil (arsp_gd_clean).
 * Natrvalo nemaže nič a do koša nedáva priečinky ani súbory od ľudí; keď zmizne celý grant alebo platba, ich kópie ostávajú. Presúva a premenúva len priečinky, ktoré sám vytvoril, a len kým ich človek nepremenoval alebo nepresunul.
 *
 * arsp_gd     = {client, secret, refresh, email, root: {id, name, drive}, since (ms – granty vytvorené odvtedy), err, last_ok}
 * arsp_gd_map = {g: {id grantu: {f: priečinok, p: rodič, n: názov, own, gone, subs: {kľúč: id}}}, f: {"kolekcia/id/súbor": id na Disku}, s: {id na Disku: 1 = už spracovaný}, k: [názvy upravených kópií, ktoré po zmazaní dokumentu ostali]}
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
function arsp_gd_soon($sec = 180) { if (arsp_gd_on() && !wp_next_scheduled('arsp_gd_soon')) wp_schedule_single_event(time() + $sec, 'arsp_gd_soon'); }
/** po uložení záznamu (z aplikácie aj cez MCP) – človek má pár minút na dopísanie názvu */
add_action('arsp_doc_saved', function ($col) { if ($col === 'grants' || $col === 'transactions') arsp_gd_soon(); });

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
function arsp_gd_api($method, $url, $q = array(), $body = null, $head = array(), $raw = false) {
    if (strpos($url, 'https://') !== 0) $url = 'https://www.googleapis.com/drive/v3/' . $url;
    if ($q) $url .= (strpos($url, '?') === false ? '?' : '&') . http_build_query($q, '', '&', PHP_QUERY_RFC3986);
    for ($i = 0; ; $i++) {
        $t = arsp_gd_access($i > 0); if (is_wp_error($t)) return $t;
        $r = wp_remote_request($url, array('method' => $method, 'timeout' => 60, 'redirection' => 0, 'headers' => $head + array('Authorization' => 'Bearer ' . $t) + (is_array($body) ? array('Content-Type' => 'application/json; charset=UTF-8') : array()),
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
            'fields' => 'nextPageToken,files(id,name,mimeType,parents,webViewLink,createdTime,appProperties)') + ($page !== '' ? array('pageToken' => $page) : array()));
        if (is_wp_error($r)) return $r;
        $out = array_merge($out, isset($r['files']) ? (array) $r['files'] : array()); $page = isset($r['nextPageToken']) ? (string) $r['nextPageToken'] : '';
    } while ($page !== '' && count($out) < 2000);
    return $out;
}
function arsp_gd_mkdir($name, $parent, $props = array()) {
    return arsp_gd_api('POST', 'files', array('supportsAllDrives' => 'true', 'fields' => 'id,name,webViewLink'), array('name' => $name, 'mimeType' => ARSP_GD_DIR, 'parents' => array($parent)) + ($props ? array('appProperties' => $props) : array()));
}
/** podpriečinok podľa názvu; keď nie je, vytvorí ho */
function arsp_gd_dir($name, $parent) {
    $l = arsp_gd_list(arsp_gd_q($parent) . " in parents and mimeType='" . ARSP_GD_DIR . "' and name=" . arsp_gd_q($name)); if (is_wp_error($l)) return $l;
    if ($l) return $l[0]['id'];
    $r = arsp_gd_mkdir($name, $parent); return is_wp_error($r) ? $r : (string) $r['id'];
}
function arsp_gd_upload($path, $name, $mime, $parent, $asset) {
    $size = filesize($path);
    $r = arsp_gd_api('POST', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id', array(), array('name' => $name, 'parents' => array($parent), 'appProperties' => array('arspAsset' => $asset)),
        array('X-Upload-Content-Type' => $mime, 'X-Upload-Content-Length' => (string) $size), true);
    if (is_wp_error($r)) return $r;
    $to = (string) wp_remote_retrieve_header($r, 'location');
    if (strpos($to, 'https://www.googleapis.com/') !== 0) return arsp_gd_fail(0);
    $r = arsp_gd_api('PUT', $to, array(), (string) file_get_contents($path), array('Content-Type' => $mime));
    return is_wp_error($r) ? $r : (!empty($r['id']) ? (string) $r['id'] : arsp_gd_fail(0));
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

/** Celý prechod. Vráti array(folders, files, links, trash) alebo WP_Error. */
function arsp_gd_run() {
    global $wpdb;
    if (!arsp_gd_on()) return new WP_Error('gd_off', 'Prepojenie s Google Diskom nie je dokončené.');
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 0)")) return new WP_Error('gd_busy', 'Práve to už beží. Skúste to o chvíľu.');
    if (function_exists('set_time_limit')) @set_time_limit(180);
    try {
        wp_cache_delete('arsp_gd_map', 'options'); wp_cache_delete('arsp_gd', 'options');
        $r = arsp_gd_work();
        if (is_wp_error($r)) arsp_gd_set(array('err' => $r->get_error_message()));
        else arsp_gd_set(array('err' => isset($r['warn']) ? $r['warn'] : '', 'last_ok' => time()));
        return $r;
    } finally { $wpdb->query("SELECT RELEASE_LOCK('arsp_gd')"); }
}

function arsp_gd_work() {
    global $wpdb; $t = arsp_table(); $S = arsp_gd(); $M = arsp_gd_map(); $end = time() + 60; $n = array('folders' => 0, 'files' => 0, 'links' => 0, 'trash' => 0);
    $save = function () use (&$M) { update_option('arsp_gd_map', $M, false); };
    $by = array('grants' => array(), 'transactions' => array(), 'contacts' => array());
    foreach ($wpdb->get_results("SELECT col,id,data FROM $t WHERE deleted=0 AND col IN ('grants','transactions','contacts')", ARRAY_A) as $r) { $d = json_decode($r['data'], true); if (is_array($d)) $by[$r['col']][(string) $r['id']] = $d; }
    $assets = get_option('arsp_assets', array()); $years = array(); $seen = array(); $root = $S['root']['id'];
    $yearDir = function ($y) use (&$years, $root) { if (!isset($years[$y])) { $r = arsp_gd_dir($y, $root); if (is_wp_error($r)) return $r; $years[$y] = $r; } return $years[$y]; };

    foreach ($by['grants'] as $gid => $g) {
        if (!arsp_gd_wants($g, isset($M['g'][$gid]), (int) $S['since'])) continue;
        if (time() > $end) { arsp_gd_soon(60); break; }
        $m = isset($M['g'][$gid]) ? $M['g'][$gid] : null; $link = arsp_gd_folder_id(isset($g['driveFolder']) ? $g['driveFolder'] : '');
        if (!$m && $link === '' && arsp_now_ms() - (int) (isset($g['updatedAt']) ? $g['updatedAt'] : 0) < 120000) { arsp_gd_soon(); continue; }   /* človek ho ešte vypĺňa */
        if ($m && $link !== '' && $link !== $m['f']) $m = null;   /* človek vybral iný priečinok */
        if ($m && !empty($m['gone'])) continue;
        $name = arsp_gd_name($g, $by['contacts']);

        if (!$m && $link !== '') {
            $x = arsp_gd_meta($link);
            if (is_wp_error($x)) { if (in_array($x->get_error_code(), array('gd_404', 'gd_403'), true)) { $n['warn'] = 'Priečinok vyplnený pri grante „' . $g['name'] . '“ pripojený účet nevidí.'; continue; } return $x; }
            if (!empty($x['trashed']) || $x['mimeType'] !== ARSP_GD_DIR) continue;
            $m = array('f' => $link, 'own' => 0, 'subs' => array());
        } elseif (!$m) {
            $p = $yearDir(arsp_gd_year($g)); if (is_wp_error($p)) return $p;
            $l = arsp_gd_list("mimeType='" . ARSP_GD_DIR . "' and appProperties has { key='arspGrant' and value=" . arsp_gd_q($gid) . ' }'); if (is_wp_error($l)) return $l;   /* vytvorený, ale nezapísaný (prerušené spojenie) */
            if (!$l) { $r = arsp_gd_mkdir($name, $p, array('arspGrant' => $gid)); if (is_wp_error($r)) return $r; $n['folders']++; $m = array('f' => (string) $r['id'], 'p' => $p, 'n' => $name, 'own' => 1, 'subs' => array()); }
            else $m = array('f' => (string) $l[0]['id'], 'p' => isset($l[0]['parents'][0]) ? $l[0]['parents'][0] : $p, 'n' => $l[0]['name'], 'own' => 1, 'subs' => array());
        } else {
            $x = arsp_gd_meta($m['f']);
            if (is_wp_error($x) && $x->get_error_code() !== 'gd_404') return $x;
            if (is_wp_error($x) || !empty($x['trashed'])) { $M['g'][$gid]['gone'] = 1; $save(); continue; }   /* človek priečinok zmazal – znova sa nevytvára */
            $p = !empty($m['own']) ? $yearDir(arsp_gd_year($g)) : ''; if (is_wp_error($p)) return $p;
            if (!empty($m['own']) && ($p !== $m['p'] || $name !== $m['n'])) {   /* zmenil sa rok alebo názov grantu */
                $q = array('supportsAllDrives' => 'true', 'fields' => 'id'); $b = array(); $par = isset($x['parents'][0]) ? $x['parents'][0] : '';
                if ($p !== $m['p'] && $par === $m['p']) $q += array('addParents' => $p, 'removeParents' => $m['p']);
                if ($name !== $m['n'] && $x['name'] === $m['n']) $b['name'] = $name;
                if ($b || isset($q['addParents'])) { $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($m['f']), $q, $b ? $b : array('name' => $x['name'])); if (is_wp_error($r)) return $r; }
                $m['p'] = $p; $m['n'] = $name;
            }
        }
        $M['g'][$gid] = $m; $save();
        if ($link === '') arsp_gd_patch('grants', $gid, function ($d) use ($m) { if (!empty($d['driveFolder'])) return null; $d['driveFolder'] = 'https://drive.google.com/drive/folders/' . $m['f']; return $d; });

        /* 1. čo je v priečinku: vlastné kópie sa zapamätajú, súbory od ľudí pribudnú v Dokumentoch grantu */
        $secs = array(); foreach (arsp_mcp_doc_secs('grants', $g) as $x) $secs[(string) $x['id']] = $x['nazov'];
        $in = array($m['f'] => ''); foreach ($m['subs'] as $k => $id) $in[$id] = isset($secs[$k]) ? (string) $k : '';
        $l = arsp_gd_list('(' . implode(' or ', array_map(function ($id) { return arsp_gd_q((string) $id) . ' in parents'; }, array_keys($in))) . ") and mimeType!='" . ARSP_GD_DIR . "'"); if (is_wp_error($l)) return $l;
        $mine = array(); $add = array();
        foreach ($l as $f) {
            $id = (string) $f['id']; $as = isset($f['appProperties']['arspAsset']) ? (string) $f['appProperties']['arspAsset'] : '';
            if ($as !== '') { $mine[$as] = $id; $M['s'][$id] = 1; continue; }
            if (isset($M['s'][$id])) continue;
            $add[] = array('name' => (string) $f['name'], 'url' => isset($f['webViewLink']) ? (string) $f['webViewLink'] : 'https://drive.google.com/file/d/' . $id . '/view', 'driveId' => $id, 'drive' => true,
                'kind' => isset($in[isset($f['parents'][0]) ? $f['parents'][0] : '']) ? $in[$f['parents'][0]] : '', 'at' => arsp_now_ms());
        }
        if ($add) {
            $ok = arsp_gd_patch('grants', $gid, function ($d) use ($add) {
                $docs = isset($d['docs']) && is_array($d['docs']) ? $d['docs'] : array(); $has = array(); foreach ($docs as $x) if (is_array($x) && !empty($x['driveId'])) $has[$x['driveId']] = 1;
                $c = count($docs); foreach ($add as $x) if (!isset($has[$x['driveId']])) $docs[] = $x;
                if (count($docs) === $c) return null; $d['docs'] = $docs; return $d;
            });
            if ($ok) { foreach ($add as $x) $M['s'][$x['driveId']] = 1; $n['links'] += count($add); }
        }
        $save();

        /* 2. súbory z Workspacu, ktoré na Disku ešte nie sú */
        $up = array();
        foreach ((isset($g['docs']) && is_array($g['docs']) ? $g['docs'] : array()) as $d) if (is_array($d) && !empty($d['asset'])) { $k = isset($d['kind']) ? (string) $d['kind'] : ''; $up[] = array('grants/' . $gid, $d, isset($secs[$k]) ? $k : '', isset($secs[$k]) ? $secs[$k] : ''); }
        $PK = array('zmluva' => 'Zmluvy k platbám', 'faktura' => 'Faktúry a doklady', 'banka' => 'Potvrdenia z banky');
        foreach ($by['transactions'] as $xid => $x) if ((isset($x['grantId']) ? $x['grantId'] : '') === (string) $gid) foreach ((isset($x['docs']) && is_array($x['docs']) ? $x['docs'] : array()) as $d)
            if (is_array($d) && !empty($d['asset'])) { $k = isset($d['kind']) && isset($PK[$d['kind']]) ? $d['kind'] : 'faktura'; $up[] = array('transactions/' . $xid, $d, 'tx_' . $k, $PK[$k]); }
        foreach ($up as $u) {
            $as = (string) $u[1]['asset']; $key = $u[0] . '/' . $as; if (isset($M['f'][$key])) continue;
            if (isset($mine[$as])) { $M['f'][$key] = $mine[$as]; $save(); continue; }
            $path = isset($assets[$as]['file']) ? arsp_upload_dir() . '/' . basename($assets[$as]['file']) : '';
            if ($path === '' || !is_file($path) || !filesize($path)) continue;
            if (time() > $end) { arsp_gd_soon(60); break 2; }
            $to = $m['f'];
            if ($u[3] !== '') {
                if (!empty($m['subs'][$u[2]]) && !isset($seen[$m['subs'][$u[2]]])) {   /* podpriečinok niekto zmazal → vznikne nový */
                    $x = arsp_gd_meta($m['subs'][$u[2]]); if (is_wp_error($x) && $x->get_error_code() !== 'gd_404') return $x;
                    if (is_wp_error($x) || !empty($x['trashed'])) unset($m['subs'][$u[2]]); else $seen[$m['subs'][$u[2]]] = 1;
                }
                if (empty($m['subs'][$u[2]])) { $r = arsp_gd_dir($u[3], $m['f']); if (is_wp_error($r)) return $r; $m['subs'][$u[2]] = $r; $seen[$r] = 1; $M['g'][$gid] = $m; $save(); }
                $to = $m['subs'][$u[2]];
            }
            $r = arsp_gd_upload($path, (string) (!empty($u[1]['name']) ? $u[1]['name'] : 'Dokument'), !empty($assets[$as]['type']) ? $assets[$as]['type'] : 'application/octet-stream', $to, $as);
            if (is_wp_error($r)) return $r;
            $M['f'][$key] = $r; $M['s'][$r] = 1; $mine[$as] = $r; $n['files']++; $save();
        }
    }
    $e = arsp_gd_clean($M, $by, $assets, $end, $n); $save();
    return is_wp_error($e) ? $e : $n;
}

/** prílohy záznamu, alebo null, keď sa nedajú spoľahlivo prečítať */
function arsp_gd_rec_assets($d) {
    if (!is_array($d) || !isset($d['docs']) || !is_array($d['docs'])) return null;
    $o = array(); foreach ($d['docs'] as $x) { if (!is_array($x)) return null; foreach (array('asset', 'prevAsset') as $k) if (!empty($x[$k])) $o[(string) $x[$k]] = 1; }
    return $o;
}
/** Kópie dokumentov, ktoré človek vo Workspace zmazal → kôš na Disku. Záznam (grant, platba) musí existovať a dať sa prečítať a súbor nesmie používať žiadny iný záznam. */
function arsp_gd_clean(&$M, $by, $assets, $end, &$n) {
    global $wpdb; $t = arsp_table(); $kept = array(); $noright = 0;
    foreach ($M['f'] as $key => $fid) {
        $k = explode('/', (string) $key); if (count($k) !== 3 || !preg_match('/^[0-9a-f]{32}$/', $k[2]) || !isset($by[$k[0]][$k[1]])) continue;
        $has = arsp_gd_rec_assets($by[$k[0]][$k[1]]); if ($has === null || isset($has[$k[2]])) continue;
        if (time() > $end) { arsp_gd_soon(60); break; }
        $c = $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM $t WHERE deleted=0 AND data LIKE %s", '%' . $wpdb->esc_like($k[2]) . '%'));   /* čerstvý stav: súbor medzitým nikto nevrátil a nepoužíva ho iný záznam */
        if ($c === null || $wpdb->last_error !== '' || (int) $c > 0) continue;
        $x = arsp_gd_api('GET', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id,name,mimeType,trashed,md5Checksum,appProperties,capabilities(canTrash)'));
        if (is_wp_error($x)) { if ($x->get_error_code() !== 'gd_404') return $x; unset($M['f'][$key]); continue; }
        if (!empty($x['trashed'])) { unset($M['f'][$key]); continue; }   /* človek ju už zmazal */
        if ($x['mimeType'] === ARSP_GD_DIR || (isset($x['appProperties']['arspAsset']) ? $x['appProperties']['arspAsset'] : '') !== $k[2]) continue;
        $path = isset($assets[$k[2]]['file']) ? arsp_upload_dir() . '/' . basename($assets[$k[2]]['file']) : '';
        if ($path === '' || !is_file($path) || empty($x['md5Checksum']) || md5_file($path) !== $x['md5Checksum']) { $kept[] = (string) $x['name']; continue; }   /* na Disku ju niekto upravil */
        if (isset($x['capabilities']['canTrash']) && !$x['capabilities']['canTrash']) { $noright++; continue; }
        $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($fid), array('supportsAllDrives' => 'true', 'fields' => 'id,trashed'), array('trashed' => true));
        if (is_wp_error($r)) { if ($r->get_error_code() === 'gd_404') { unset($M['f'][$key]); continue; } if ($r->get_error_code() !== 'gd_403') return $r; $noright++; continue; }
        unset($M['f'][$key]); $n['trash']++;
    }
    $M['k'] = array_values(array_unique($kept));
    if ($noright) $n['warn'] = (isset($n['warn']) ? $n['warn'] . ' ' : '') . 'Kópie dokumentov zmazaných vo Workspace (' . $noright . ') sa nedali presunúť do koša – pripojený účet na to nemá právo. Dajte mu v zdieľanom disku právo Správca obsahu.';
    return true;
}
/** Po obnove zo zálohy môžu v záznamoch chýbať novšie dokumenty – nie preto, že ich niekto zmazal. Také kópie sa pustia z evidencie a na Disku ostanú. */
add_action('arsp_imported', function () {
    global $wpdb; $t = arsp_table(); if (!get_option('arsp_gd_map')) return;
    $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 70)"); wp_cache_delete('arsp_gd_map', 'options'); $M = arsp_gd_map();   /* počká, kým dobehne prechod */
    foreach (array_keys($M['f']) as $key) {
        $k = explode('/', (string) $key); if (count($k) !== 3) continue;
        $has = arsp_gd_rec_assets(json_decode((string) $wpdb->get_var($wpdb->prepare("SELECT data FROM $t WHERE col=%s AND id=%s", $k[0], $k[1])), true));
        if ($has === null || !isset($has[$k[2]])) unset($M['f'][$key]);
    }
    update_option('arsp_gd_map', $M, false); $wpdb->query("SELECT RELEASE_LOCK('arsp_gd')");
});

/* ------------------------------------------------------- administrácia (Ars Preuge → Disk) */
add_action('admin_menu', function () { add_submenu_page('arsp', 'Ars Preuge – Disk', 'Disk', 'manage_options', 'arsp-disk', 'arsp_admin_page_disk', 5); }, 11);

function arsp_admin_page_disk() {
    if (!current_user_can('manage_options')) return;
    arsp_admin_top('Google Disk', 'Ku každému novému a plánovanému grantu vznikne priečinok podľa roku realizácie a dokumenty sa doň kopírujú.');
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
    $kept = arsp_gd_map(); $kept = !empty($kept['k']) ? (array) $kept['k'] : array();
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
        echo '<div class="arsp-card"><h2>2. Pripojiť účet</h2><p>Program uvidí na Disku všetko, čo vidí pripojený účet. Bezpečnejšie je preto pripojiť účet, ktorý má na Disku len priečinok s grantmi (v zdieľanom disku mu ho sprístupnite s právom <b>Správca obsahu</b>), nie váš osobný.</p>';
        $form('connect', '', $con ? 'Pripojiť iný účet' : 'Pripojiť Google Disk', !$con);
        if ($con) $form('off', '', 'Odpojiť', false, 'Odpojiť Google Disk? Priečinky a súbory na Disku ostanú.');
        echo '</div>';
    }
    if ($con) {
        echo '<div class="arsp-card"><h2>3. Hlavný priečinok</h2><p>Otvorte na Disku priečinok, v ktorom majú byť roky, a vložte sem jeho adresu. Kto má prístup do tohto priečinka, uvidí aj zmluvy a doklady ku grantom, vrátane adries a čísel účtov v nich.</p>';
        $form('root', '<p><input type="url" name="root" class="large-text" required placeholder="https://drive.google.com/drive/folders/…" value="' . esc_attr(!empty($s['root']['id']) ? 'https://drive.google.com/drive/folders/' . $s['root']['id'] : '') . '" aria-label="Adresa priečinka"></p>', $on ? 'Zmeniť priečinok' : 'Uložiť a zapnúť', !$on);
        echo '<p class="description">Priečinok dostanú všetky granty zo záložky Plánované a každý grant pridaný po zapnutí. Ostane im aj po zmene stavu. Staršie schválené, zrealizované a nepodporené granty priečinok nedostanú. Grant bez dátumu realizácie pôjde do „' . esc_html(ARSP_GD_NOYEAR) . '“ a po doplnení dátumu sa sám presunie. Keď vo Workspace zmažete dokument, jeho kópia na Disku pôjde do koša, odkiaľ sa dá 30 dní vrátiť. Súbory, ktoré na Disk vložili ľudia, a upravené kópie program nechá tak.</p></div>';
    }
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
    if ($do === 'run') { $r = arsp_gd_run(); arsp_gd_back(is_wp_error($r) ? 0 : 1, is_wp_error($r) ? $r->get_error_message() : sprintf('Skontrolované. Nové priečinky: %d, skopírované súbory: %d, pridané odkazy z Disku: %d, do koša: %d.', $r['folders'], $r['files'], $r['links'], $r['trash'])); }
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
