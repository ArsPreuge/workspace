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
 *  - staršie súbory z Dokumentov grantu a doklady jeho platieb tam skopíruje (podpriečinky podľa sekcie), na stránke ostávajú;
 *  - súbor, ktorý do priečinka dal človek, pridá do Dokumentov grantu ako odkaz.
 *  - grant, ktorý raz priečinok dostal, sa spracúva ďalej aj po zmene stavu; staré schválené, zrealizované a nepodporené granty ostávajú bez priečinka.
 *  - dokument, ktorý človek zmazal vo Workspace (od 2.1.97), dá na Disku do koša – len vlastnú kópiu (je v mape a má arspAsset), ktorú nikto neupravil (arsp_gd_clean); súbor, ktorý je len na Disku, iba keď ho človek naozaj zmazal krížikom (rm z /doc-rm).
 * Natrvalo nemaže nič a do koša nedáva priečinky ani súbory od ľudí; keď zmizne celý grant alebo platba, ich kópie ostávajú. Presúva a premenúva len priečinky, ktoré sám vytvoril, a len kým ich človek nepremenoval alebo nepresunul.
 *
 * arsp_gd     = {client, secret, refresh, email, root: {id, name, drive}, since (ms – granty vytvorené odvtedy), err, last_ok}
 * arsp_gd_map = {g: {id grantu: {f: priečinok, p: rodič, n: názov, own, gone, new (starší grant – chodia sem len nové dokumenty), subs: {kľúč: id}}}, f: {"kolekcia/id/súbor": id na Disku}, s: {id na Disku: 1 = už spracovaný}, k: [názvy upravených kópií, ktoré po zmazaní dokumentu ostali], o: [názvy súborov, ktoré sú len na Disku a nie sú pri žiadnom zázname]}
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
        if (!$l) { $r = arsp_gd_mkdir($name, $p, array('arspGrant' => $gid)); if (is_wp_error($r)) return $r; $n['folders']++; $m = array('f' => (string) $r['id'], 'p' => $p, 'n' => $name, 'own' => 1, 'subs' => array()); }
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
            if ($name !== $m['n'] && $x['name'] === $m['n']) $b['name'] = $name;
            if ($b || isset($q['addParents'])) { $r = arsp_gd_api('PATCH', 'files/' . rawurlencode($m['f']), $q, $b ? $b : array('name' => $x['name'])); if (is_wp_error($r)) return $r; }
            $m['p'] = $p; $m['n'] = $name;
        }
    }
    if ($new) $m['new'] = 1; else unset($m['new']);
    $M['g'][$gid] = $m; update_option('arsp_gd_map', $M, false);
    if ($link === '') arsp_gd_patch('grants', $gid, function ($d) use ($m) { if (!empty($d['driveFolder'])) return null; $d['driveFolder'] = 'https://drive.google.com/drive/folders/' . $m['f']; return $d; });
    return $m;
}
/** Podpriečinok sekcie ($k = kľúč, $label = názov) v priečinku grantu; $seen = už overené v tomto prechode */
function arsp_gd_sub(&$M, $gid, $k, $label, &$seen) {
    $m = $M['g'][$gid]; if ($label === '') return $m['f'];
    if (!empty($m['subs'][$k]) && !isset($seen[$m['subs'][$k]])) {   /* podpriečinok niekto zmazal → vznikne nový */
        $x = arsp_gd_meta($m['subs'][$k]); if (is_wp_error($x) && $x->get_error_code() !== 'gd_404') return $x;
        if (is_wp_error($x) || !empty($x['trashed'])) unset($m['subs'][$k]); else $seen[$m['subs'][$k]] = 1;
    }
    if (empty($m['subs'][$k])) { $r = arsp_gd_dir($label, $m['f']); if (is_wp_error($r)) return $r; $m['subs'][$k] = $r; $seen[$r] = 1; $M['g'][$gid] = $m; update_option('arsp_gd_map', $M, false); }
    return $m['subs'][$k];
}
/** kam patrí dokument: array(kľúč podpriečinka, názov); prázdny názov = priamo do priečinka grantu */
function arsp_gd_place($col, $kind, $secs) {
    $PK = array('zmluva' => 'Zmluvy k platbám', 'faktura' => 'Faktúry a doklady', 'banka' => 'Potvrdenia z banky');
    if ($col === 'transactions') { $k = isset($PK[$kind]) ? $kind : 'faktura'; return array('tx_' . $k, $PK[$k]); }
    return isset($secs[$kind]) ? array($kind, $secs[$kind]) : array('', '');
}
function arsp_gd_secs($g) { $o = array(); foreach (arsp_mcp_doc_secs('grants', $g) as $x) $o[(string) $x['id']] = $x['nazov']; return $o; }

/** Celý prechod. Vráti array(folders, files, links, trash) alebo WP_Error. */
function arsp_gd_run() {
    global $wpdb;
    if (!arsp_gd_on()) return new WP_Error('gd_off', 'Prepojenie s Google Diskom nie je dokončené.');
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 0)")) return new WP_Error('gd_busy', 'Práve to už beží. Skúste to o chvíľu.');
    if (function_exists('set_time_limit')) @set_time_limit(180);
    try {
        wp_cache_delete('arsp_gd_map', 'options'); wp_cache_delete('arsp_gd', 'options'); wp_cache_delete('arsp_assets', 'options');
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
    $assets = get_option('arsp_assets', array()); $seen = array();
    $wait = array();   /* granty, pri ktorých čaká dočasne uložený nový dokument */
    foreach (array('grants', 'transactions') as $c) foreach ($by[$c] as $id => $d) foreach ((array) arsp_gd_rec_assets($d) as $as => $one) if (!empty($assets[$as]['tmp'])) { $w = $c === 'grants' ? (string) $id : (string) (isset($d['grantId']) ? $d['grantId'] : ''); if ($w !== '') $wait[$w] = 1; }

    foreach ($by['grants'] as $gid => $g) {
        $wants = arsp_gd_wants($g, isset($M['g'][$gid]) && empty($M['g'][$gid]['new']), (int) $S['since']);
        if (!$wants && !isset($M['g'][$gid]) && !isset($wait[$gid])) continue;
        if (time() > $end) { arsp_gd_soon(60); break; }
        if (!isset($M['g'][$gid]) && arsp_gd_folder_id(isset($g['driveFolder']) ? $g['driveFolder'] : '') === '' && arsp_now_ms() - (int) (isset($g['updatedAt']) ? $g['updatedAt'] : 0) < 120000) { arsp_gd_soon(); continue; }   /* človek ho ešte vypĺňa */
        $m = arsp_gd_grant_dir($M, $gid, $g, $by['contacts'], $wants, $n); if (is_wp_error($m)) return $m;
        if ($m === null) {
            if (!empty($M['g'][$gid]['gone'])) foreach (array_keys((array) arsp_gd_rec_assets($g)) as $as) if (!empty($assets[$as]['drive'])) { $n['warn'] = 'Priečinok grantu „' . $g['name'] . '“ je na Disku v koši alebo zmazaný. Sú v ňom dokumenty, ktoré nikde inde nie sú. Obnovte ho z koša, Google ho tam drží 30 dní.'; break; }
            continue;
        }

        /* 1. čo je v priečinku: vlastné kópie sa zapamätajú, súbory od ľudí pribudnú v Dokumentoch grantu */
        $secs = arsp_gd_secs($g);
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
        foreach ((isset($g['docs']) && is_array($g['docs']) ? $g['docs'] : array()) as $d) if (is_array($d) && !empty($d['asset'])) $up[] = array('grants/' . $gid, $d, arsp_gd_place('grants', isset($d['kind']) ? (string) $d['kind'] : '', $secs));
        foreach ($by['transactions'] as $xid => $x) if ((isset($x['grantId']) ? $x['grantId'] : '') === (string) $gid) foreach ((isset($x['docs']) && is_array($x['docs']) ? $x['docs'] : array()) as $d)
            if (is_array($d) && !empty($d['asset'])) $up[] = array('transactions/' . $xid, $d, arsp_gd_place('transactions', isset($d['kind']) ? (string) $d['kind'] : '', $secs));
        foreach ($up as $u) {
            $as = (string) $u[1]['asset']; $key = $u[0] . '/' . $as; if (isset($M['f'][$key])) continue;
            $a = isset($assets[$as]) ? (array) $assets[$as] : array(); $tmp = !empty($a['tmp']);
            if (!empty($a['drive'])) { $M['f'][$key] = $a['drive']; $M['s'][$a['drive']] = 1; continue; }   /* je len na Disku – napr. platba sa priradila ku grantu */
            if (!empty($m['new']) && !$tmp) continue;   /* starší grant: doterajšie súbory ostávajú len na stránke */
            if (isset($mine[$as]) && !$tmp) { $M['f'][$key] = $mine[$as]; $save(); continue; }
            $path = isset($a['file']) ? arsp_upload_dir() . '/' . basename($a['file']) : '';
            if ($path === '' || !is_file($path) || !filesize($path)) continue;
            if (time() > $end) { arsp_gd_soon(60); break 2; }
            if (isset($mine[$as])) { $r = arsp_gd_file($mine[$as]); if (is_wp_error($r)) return $r; }   /* nahratý, ale nepotvrdený (prerušené spojenie) */
            else {
                $to = arsp_gd_sub($M, $gid, $u[2][0], $u[2][1], $seen); if (is_wp_error($to)) return $to;
                $r = arsp_gd_upload($path, (string) (!empty($u[1]['name']) ? $u[1]['name'] : 'Dokument'), !empty($a['type']) ? $a['type'] : 'application/octet-stream', $to, $as); if (is_wp_error($r)) return $r;
                $n['files']++;
            }
            $M['f'][$key] = (string) $r['id']; $M['s'][$r['id']] = 1; $mine[$as] = (string) $r['id']; $save();
            if ($tmp && !arsp_gd_moved($as, $path, $r)) $n['warn'] = 'Kópia súboru „' . $u[1]['name'] . '“ na Disku sa nezhoduje s pôvodným súborom, preto ostal aj na stránke.';
        }
    }
    $e = arsp_gd_clean($M, $by, $assets, $end, $n); $save();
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
/** Práve nahratý dokument grantu alebo platby (súbor je už na stránke) → rovno na Disk. Vráti array(kde => disk|tmp|web, sprava). Volá sa z /upload a z inc/mcp.php, práva overil volajúci. */
function arsp_gd_store($col, $id, $kind, $as, $name) {
    global $wpdb; $s = arsp_gd(); if (empty($s['since'])) return array('kde' => 'web');   /* Disk ešte nikdy nebol zapnutý */
    arsp_asset_set($as, array('tmp' => 1));
    $wait = function ($why) { arsp_gd_soon(); return array('kde' => 'tmp', 'sprava' => 'Súbor je zatiaľ uložený na stránke. ' . $why . ' Na Disk sa potom presunie sám.'); };
    if (!arsp_gd_on()) return $wait('Google Disk nie je pripojený, administrátor ho pripojí v Ars Preuge → Disk.');
    $d = arsp_live_doc($col, $id); $gid = $col === 'grants' ? $id : (string) (isset($d['grantId']) ? $d['grantId'] : '');
    $g = $gid !== '' ? ($col === 'grants' ? $d : arsp_live_doc('grants', $gid)) : null;
    if (!$g) return array('kde' => 'web');   /* platba bez grantu nemá na Disku priečinok; keď ju niekto ku grantu priradí, doklad sa presunie */
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_gd', 10)")) return $wait('Google Disk je práve zaneprázdnený.');
    if (function_exists('set_time_limit')) @set_time_limit(180);
    try {
        wp_cache_delete('arsp_gd_map', 'options'); $M = arsp_gd_map(); $n = array('folders' => 0); $seen = array();
        $con = !empty($g['providerId']) ? arsp_live_doc('contacts', (string) $g['providerId']) : null;
        $m = arsp_gd_grant_dir($M, $gid, $g, $con ? array((string) $g['providerId'] => $con) : array(), arsp_gd_wants($g, isset($M['g'][$gid]) && empty($M['g'][$gid]['new']), (int) $s['since']), $n);
        if ($m === null) { update_option('arsp_gd_map', $M, false); return $wait(trim((string) (isset($g['name']) ? $g['name'] : '')) === '' ? 'Grant ešte nemá názov.' : 'Priečinok grantu je na Disku v koši alebo ho pripojený účet nevidí.'); }
        if (!is_wp_error($m)) { $p = arsp_gd_place($col, $kind, arsp_gd_secs($g)); $m = arsp_gd_sub($M, $gid, $p[0], $p[1], $seen); }
        wp_cache_delete('arsp_assets', 'options'); $map = get_option('arsp_assets', array()); $path = arsp_upload_dir() . '/' . basename($map[$as]['file']);
        $r = is_wp_error($m) ? $m : arsp_gd_upload($path, $name, $map[$as]['type'], $m, $as);
        if (is_wp_error($r)) { if ($r->get_error_code() === 'gd_auth') arsp_gd_set(array('err' => $r->get_error_message())); return $wait($r->get_error_message()); }
        $M['f'][$col . '/' . $id . '/' . $as] = (string) $r['id']; $M['s'][$r['id']] = 1; update_option('arsp_gd_map', $M, false);
        return arsp_gd_moved($as, $path, $r) ? array('kde' => 'disk') : $wait('Kópia na Disku sa nedala overiť.');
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
    $tmp = arsp_gd_fetch($x); if (is_wp_error($tmp)) { header_remove('ETag'); return $err(502, $tmp->get_error_message(), $fid); }
    header('Content-Type: ' . $type); header('Content-Length: ' . filesize($tmp)); header('Content-Disposition: inline'); header('X-Content-Type-Options: nosniff');
    readfile($tmp);
}

/** prílohy záznamu, alebo null, keď sa nedajú spoľahlivo prečítať */
function arsp_gd_rec_assets($d) {
    if (!is_array($d) || !isset($d['docs']) || !is_array($d['docs'])) return null;
    $o = array(); foreach ($d['docs'] as $x) { if (!is_array($x)) return null; foreach (array('asset', 'prevAsset') as $k) if (!empty($x[$k])) $o[(string) $x[$k]] = 1; }
    return $o;
}
/** Kópie dokumentov, ktoré človek vo Workspace zmazal → kôš na Disku. Záznam (grant, platba) musí existovať a dať sa prečítať a súbor nesmie používať žiadny iný záznam. */
function arsp_gd_clean(&$M, $by, $assets, $end, &$n) {
    global $wpdb; $t = arsp_table(); $kept = array(); $lost = array(); $noright = 0;
    foreach ($M['f'] as $key => $fid) {
        $k = explode('/', (string) $key); if (count($k) !== 3 || !preg_match('/^[0-9a-f]{32}$/', $k[2]) || !isset($by[$k[0]][$k[1]])) continue;
        $has = arsp_gd_rec_assets($by[$k[0]][$k[1]]); if ($has === null || isset($has[$k[2]])) continue;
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
        unset($M['f'][$key]); $n['trash']++;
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
        $has = arsp_gd_rec_assets(json_decode((string) $wpdb->get_var($wpdb->prepare("SELECT data FROM $t WHERE col=%s AND id=%s", $k[0], $k[1])), true));
        if ($has === null || !isset($has[$k[2]])) unset($M['f'][$key]);
    }
    update_option('arsp_gd_map', $M, false); $wpdb->query("SELECT RELEASE_LOCK('arsp_gd')");
});

/* ------------------------------------------------------- administrácia (Ars Preuge → Disk) */
add_action('admin_menu', function () { add_submenu_page('arsp', 'Ars Preuge – Disk', 'Disk', 'manage_options', 'arsp-disk', 'arsp_admin_page_disk', 5); }, 11);

function arsp_admin_page_disk() {
    if (!current_user_can('manage_options')) return;
    arsp_admin_top('Google Disk', 'Ku každému novému a plánovanému grantu vznikne priečinok podľa roku realizácie a ukladajú sa doň dokumenty.');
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
    if ($on && $lost) echo '<p class="description">Tieto súbory sú na Disku, ale vo Workspace už nie sú pri žiadnom grante ani platbe: ' . esc_html(implode(', ', array_slice($lost, 0, 20))) . '. Program ich nechal na Disku.</p>';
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
        if ($con) $form('off', '', 'Odpojiť', false, 'Odpojiť Google Disk? Priečinky a súbory na Disku ostanú, ale dokumenty, ktoré sú len na Disku, sa vo Workspace neotvoria, kým ho znova nepripojíte.');
        echo '</div>';
    }
    if ($con) {
        echo '<div class="arsp-card"><h2>3. Hlavný priečinok</h2><p>Otvorte na Disku priečinok, v ktorom majú byť roky, a vložte sem jeho adresu. Kto má prístup do tohto priečinka, uvidí aj zmluvy a doklady ku grantom, vrátane adries a čísel účtov v nich.</p>';
        $form('root', '<p><input type="url" name="root" class="large-text" required placeholder="https://drive.google.com/drive/folders/…" value="' . esc_attr(!empty($s['root']['id']) ? 'https://drive.google.com/drive/folders/' . $s['root']['id'] : '') . '" aria-label="Adresa priečinka"></p>', $on ? 'Zmeniť priečinok' : 'Uložiť a zapnúť', !$on);
        echo '<p class="description">Priečinok dostanú všetky granty zo záložky Plánované a každý grant pridaný po zapnutí. Ostane im aj po zmene stavu. Staršie schválené, zrealizované a nepodporené granty dostanú priečinok, až keď k nim pribudne nový dokument. Grant bez dátumu realizácie pôjde do „' . esc_html(ARSP_GD_NOYEAR) . '“ a po doplnení dátumu sa sám presunie. Nové dokumenty ku grantom a ich platbám sa ukladajú len na Disk a vo Workspace sa otvárajú ako doteraz; staršie ostávajú aj na stránke. Dokument zmazaný na Disku alebo pri odpojenom Disku Workspace neotvorí. Keď vo Workspace zmažete dokument, na Disku pôjde do koša, odkiaľ sa dá 30 dní vrátiť. Súbory, ktoré na Disk vložili ľudia, a upravené kópie program nechá tak.</p></div>';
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
