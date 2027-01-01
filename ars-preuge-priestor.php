<?php
/**
 * Plugin Name: Ars Preuge – Workspace
 * Description: Tímová aplikácia OZ Ars Preuge (projekty, granty, podujatia, zabezpečenie, financie, kontakty, úlohy). Otvára sa na adrese /workspace/ pre prihlásených členov tímu.
 * Version: 2.3.87
 * Requires at least: 5.8
 * Requires PHP: 7.4
 * Author: OZ Ars Preuge
 * Text Domain: ars-preuge-priestor
 */

if (!defined('ABSPATH')) exit;

define('ARSP_VER', '2.3.87');
define('ARSP_DIR', plugin_dir_path(__FILE__));
define('ARSP_CAP', 'arsp_access');
define('ARSP_SLUG', 'workspace');       /* adresa aplikácie (od 2.1.90) */
define('ARSP_SLUG_OLD', 'priestor');    /* pôvodná adresa – presmeruje na novú, aby fungovali uložené odkazy */

require_once ARSP_DIR . 'inc/claude.php';   /* napojenie na Claude (API kľúč len na serveri) */
require_once ARSP_DIR . 'inc/pristupy.php'; /* prístupy: kto čo vidí a smie meniť */
require_once ARSP_DIR . 'inc/admin.php';    /* administrácia: Prehľad · Prístupy · AI · Záloha */
require_once ARSP_DIR . 'inc/fio.php';      /* Fio banka: pohyby na účte do peňažného denníka (token len na serveri) */
require_once ARSP_DIR . 'inc/mcp.php';      /* pripojenie pre AI agenta (napr. Hermes) – čítanie, pridanie úlohy a uloženie dokumentu */
require_once ARSP_DIR . 'inc/mcp-zmluvy.php'; /* to isté pripojenie: hľadanie platieb a príprava zmluvy k platbe (len s Financiami) */
require_once ARSP_DIR . 'inc/disk.php';     /* Google Disk: priečinok ku každému novému a plánovanému grantu a kópie dokumentov (kľúče len na serveri) */
require_once ARSP_DIR . 'inc/disk-projekty.php'; /* Google Disk: zdieľané disky projektov a priečinky podujatí */
require_once ARSP_DIR . 'inc/disk-vlastne.php';  /* Google Disk: doklady k platbám bez grantu (vlastné peniaze združenia) */
require_once ARSP_DIR . 'inc/disk-loga.php';  /* Google Disk: logá partnerov (priečinok ku kontaktu a kópie v podujatiach) */
require_once ARSP_DIR . 'inc/adresy.php';   /* vlastné adresy grantov, podujatí a projektov */
require_once ARSP_DIR . 'inc/podpis.php';   /* vlastný podpis do zmluvy (vydá sa len svojmu účtu) */
require_once ARSP_DIR . 'inc/skener.php';   /* skener dokumentov do mobilu (/workspace/skener) */
require_once ARSP_DIR . 'inc/oauth.php';    /* prihlásenie pre ChatGPT a Claude (OAuth) – každý svojím účtom */

/* ---------------------------------------------------------------- helpers */

function arsp_table() { global $wpdb; return $wpdb->prefix . 'arsp_docs'; }

function arsp_now_ms() { return (int) round(microtime(true) * 1000); }

function arsp_upload_dir() {
    $u = wp_upload_dir(null, false);
    $dir = trailingslashit($u['basedir']) . 'arsp';
    if (!is_dir($dir)) {
        wp_mkdir_p($dir);
        // block direct web access – files are served only through the plugin with a permission check
        @file_put_contents($dir . '/.htaccess', "Require all denied\nDeny from all\n");
        @file_put_contents($dir . '/index.php', "<?php // silence\n");
    }
    return $dir;
}

/* nahrané súbory: povolené prípony a zápis do zoznamu arsp_assets (spoločné pre nahrávanie z aplikácie aj cez MCP – inc/mcp.php) */
function arsp_asset_exts() {
    return array('pdf','jpg','jpeg','png','gif','webp','svg','doc','docx','xls','xlsx','ppt','pptx','odt','ods','txt','csv','zip','mp3','mp4','mov','heic','ai','eps');
}
function arsp_asset_register($id, $file, $mime) {
    if (substr($file, -8) === '.svg.txt' || preg_match('/html|javascript|xml/i', (string) $mime)) $mime = 'text/plain';   // never serve uploaded svg/html as active content
    arsp_asset_set($id, array('file' => $file, 'type' => $mime, 'at' => arsp_now_ms()));
}
/** zmena jedného súboru v zozname arsp_assets nad čerstvým stavom (nahráva viac ľudí a prechod Disku naraz). Hodnota null pole odstráni.
 * {file, type, at} = súbor na stránke; tmp = nový dokument grantu alebo platby, ktorý čaká na presun na Disk; {drive, md5, size} = je len na Google Disku (od 2.1.98, inc/disk.php); rm = človek ho vo Workspace zmazal */
function arsp_asset_set($id, $patch) {
    global $wpdb; $wpdb->get_var("SELECT GET_LOCK('arsp_assets', 10)");
    wp_cache_delete('arsp_assets', 'options'); $map = get_option('arsp_assets', array()); if (!is_array($map)) $map = array();
    $x = array_merge(isset($map[$id]) ? (array) $map[$id] : array(), $patch); $map[$id] = array_filter($x, function ($v) { return $v !== null; });
    update_option('arsp_assets', $map, false);
    $wpdb->query("SELECT RELEASE_LOCK('arsp_assets')");
}

function arsp_valid_col($c) { return is_string($c) && preg_match('/^[A-Za-z_]{1,40}$/', $c); }
function arsp_valid_id($i)  { return is_string($i) && preg_match('/^[A-Za-z0-9_.\-]{1,80}$/', $i); }

/** živý záznam ako pole, alebo null */
function arsp_live_doc($col, $id) {
    global $wpdb; $d = json_decode((string) $wpdb->get_var($wpdb->prepare('SELECT data FROM ' . arsp_table() . ' WHERE col=%s AND id=%s AND deleted=0', $col, $id)), true);
    return is_array($d) ? $d : null;
}
function arsp_user_id_str($uid) { return 'wp_' . (int) $uid; }

function arsp_profile($u, $with_email = false) {
    // prefer the real name from the WordPress profile over the login name
    $first = trim((string) get_user_meta($u->ID, 'first_name', true));
    $last  = trim((string) get_user_meta($u->ID, 'last_name', true));
    $full  = trim($first . ' ' . $last);
    return array(
        'id'        => arsp_user_id_str($u->ID),
        'name'      => $full !== '' ? $full : ($u->display_name ? $u->display_name : $u->user_login),
        'firstName' => $first,
        'avatarUrl' => get_avatar_url($u->ID, array('size' => 64)),
    ) + ($with_email ? array('email' => strtolower((string) $u->user_email)) : array());
}

/* ------------------------------------------------------- activation/setup */

register_activation_hook(__FILE__, 'arsp_activate');

function arsp_activate() {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $t = arsp_table();
    $charset = $wpdb->get_charset_collate();
    dbDelta("CREATE TABLE $t (
        col varchar(40) NOT NULL,
        id varchar(80) NOT NULL,
        data longtext NOT NULL,
        updated bigint(20) NOT NULL DEFAULT 0,
        deleted tinyint(1) NOT NULL DEFAULT 0,
        PRIMARY KEY  (col,id),
        KEY updated (updated)
    ) $charset;");

    // capability + team role
    foreach (array('administrator', 'editor') as $r) {
        $role = get_role($r);
        if ($role) $role->add_cap(ARSP_CAP);
    }
    if (!get_role('arsp_team')) {
        add_role('arsp_team', 'Tím Ars Preuge', array('read' => true, ARSP_CAP => true));
    }

    arsp_seed();
    arsp_adr_all();
    arsp_egrant_all();
    arsp_own_grants();
    arsp_cash25();
    arsp_reg26();
    arsp_docs_to_tx();
    arsp_rewrite();
    flush_rewrite_rules();
    arsp_gd_soon(30);   /* nové pravidlá Disku začnú platiť hneď po aktualizácii, nie až o hodinu */
    update_option('arsp_version', ARSP_VER);
}

register_deactivation_hook(__FILE__, function () { flush_rewrite_rules(); });

/* safety net: if the plugin was installed/updated without the activation hook (e.g. synced from GitHub), finish setup */
add_action('init', function () {
    if (get_option('arsp_version') !== ARSP_VER) arsp_activate();
}, 20);

/** Odkaz „Žiadosť / systém“ (formUrl) a „E-grant“ (egrantUrl) sú od 2.2.49 jedno pole E-grant (želanie majiteľa). Každý grant sa vybaví raz a zapíše sa to doň (formUrlDone):
 *  „presun“ = odkaz je v E-grante (presunul sa do prázdneho alebo bol rovnaký), „rozne“ = vyplnené boli oba a líšia sa, nič sa neprepísalo a starý ostáva viditeľný (grantOldUrl v aplikácii).
 *  formUrl ostáva v dátach ako záloha. Vybavený grant sa už nemení, ani keď niekto E-grant neskôr vymaže. Obnovená staršia záloha príznak nemá, preto sa vybaví po obnove. */
function arsp_url_same($a, $b) { $f = function ($u) { return rtrim(preg_replace('~^https?://~i', '', trim((string) $u)), '/'); }; return $f($a) === $f($b); }
function arsp_egrant_all() {
    global $wpdb; $t = arsp_table();
    foreach ((array) $wpdb->get_col("SELECT id FROM $t WHERE col='grants' AND deleted=0 AND data LIKE '%\"formUrl\"%'") as $id) {
        arsp_gd_patch('grants', (string) $id, function ($g) {
            $old = isset($g['formUrl']) && is_string($g['formUrl']) ? trim($g['formUrl']) : ''; $now = isset($g['egrantUrl']) && is_string($g['egrantUrl']) ? trim($g['egrantUrl']) : '';
            if ($old === '' || !empty($g['formUrlDone'])) return null;
            if ($now === '') $g['egrantUrl'] = $old;
            $g['formUrlDone'] = $now === '' || arsp_url_same($old, $now) ? 'presun' : 'rozne';
            return $g;
        });
    }
}
add_action('arsp_imported', 'arsp_egrant_all');

/** Príspevky na festival, ktoré boli vedené ako granty, hoci sú to peniaze združenia (od 2.3.26, želanie majiteľa): ich platby ostanú bez grantu,
 *  v rozpočte podujatia sú tak v položke Ars Preuge. Každý sa vybaví raz. Pôvodné prepojenia sú v možnosti arsp_own_moved, zrušený grant a jeho
 *  rozpočtové položky ostávajú v databáze aj s údajmi (deleted=1), dá sa to teda vrátiť. Granty sú určené len odtlačkom id. */
function arsp_own_grants() {
    global $wpdb; $t = arsp_table(); $want = array('6968cf5b93177e405b1c1b5b3366898a', '753b595dd16509db85751ac93acb4cee', '4cce10ab5f0c174a1fb884493cb91afd'); $fond = '4cce10ab5f0c174a1fb884493cb91afd';   /* posledný je súkromný dar – od 2.3.27 v Fonde (gifts) */
    $log = get_option('arsp_own_moved', array()); if (!is_array($log)) $log = array();
    $todo = array(); foreach ($want as $h) if (empty($log[$h]['done'])) $todo[] = $h; if (!$todo) return;
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_own_grants', 0)")) return;
    wp_cache_delete('arsp_own_moved', 'options'); $log = get_option('arsp_own_moved', array()); if (!is_array($log)) $log = array();
    foreach ((array) $wpdb->get_col("SELECT id FROM $t WHERE col='grants' AND deleted=0") as $gid) {
        $gid = (string) $gid; $h = md5($gid); if (!in_array($h, $todo, true) || !empty($log[$h]['done'])) continue;
        $lines = array();
        foreach ((array) $wpdb->get_results("SELECT id,data FROM $t WHERE col='budgetLines' AND deleted=0", ARRAY_A) as $l) { $x = json_decode($l['data'], true); if (is_array($x) && isset($x['grantId']) && (string) $x['grantId'] === $gid) $lines[] = (string) $l['id']; }
        $strip = function ($d) use ($gid, $lines) {   /* vráti [nový záznam, pôvodné hodnoty] */
            $old = array();
            foreach (array('grantId', 'cofinGrantId') as $k) if (isset($d[$k]) && (string) $d[$k] === $gid) { $old[$k] = $d[$k]; $d[$k] = ''; }
            if (isset($d['lineId']) && in_array((string) $d['lineId'], $lines, true)) { $old['lineId'] = $d['lineId']; $d['lineId'] = ''; }
            if (isset($d['grantIds']) && is_array($d['grantIds']) && in_array($gid, array_map('strval', $d['grantIds']), true)) { $old['grantIds'] = $d['grantIds']; $d['grantIds'] = array_values(array_filter($d['grantIds'], function ($x) use ($gid) { return (string) $x !== $gid; })); }
            return array($d, $old);
        };
        $R = array(); foreach ((array) $wpdb->get_results("SELECT col,id,data FROM $t WHERE col IN ('transactions','events','contacts','tasks') AND deleted=0", ARRAY_A) as $r) {
            $d = json_decode($r['data'], true); if (!is_array($d)) continue; $s = $strip($d); if (!$s[1]) continue;
            $R[] = $r; if (!isset($log[$h]['r'][$r['col'] . '/' . $r['id']])) $log[$h]['r'][$r['col'] . '/' . $r['id']] = $s[1];
        }
        if ($h === $fond) {   /* najprv záznam vo fonde, až potom sa grant zruší */
            $g = json_decode((string) $wpdb->get_var($wpdb->prepare("SELECT data FROM $t WHERE col='grants' AND id=%s", $gid)), true); if (!is_array($g)) continue;
            $ev = ''; foreach ($R as $r) if ($r['col'] === 'events') { $ev = (string) $r['id']; break; }
            $amt = 0; foreach (array('approved', 'requested') as $k) if (!$amt && !empty($g[$k])) $amt = (float) $g[$k];
            if (!$amt) foreach ($lines as $l) { $x = arsp_live_doc('budgetLines', $l); $amt += (float) (!empty($x['fromGrant']) ? $x['fromGrant'] : (isset($x['total']) ? $x['total'] : 0)); }
            $now = arsp_now_ms(); $gd = 'dar_' . substr($h, 0, 12);
            if (!$wpdb->get_var($wpdb->prepare("SELECT id FROM $t WHERE col='gifts' AND id=%s", $gd)) && !$wpdb->insert($t, array('col' => 'gifts', 'id' => $gd, 'updated' => $now, 'deleted' => 0,
                'data' => wp_json_encode(array('type' => 'prijem', 'desc' => isset($g['name']) ? (string) $g['name'] : 'Dar', 'amount' => $amt, 'date' => '', 'contactId' => isset($g['providerId']) ? (string) $g['providerId'] : '', 'eventId' => $ev, 'note' => '', 'createdAt' => $now, 'updatedAt' => $now), JSON_UNESCAPED_UNICODE)))) continue;
        }
        $log[$h]['g'] = $gid; $log[$h]['l'] = $lines; update_option('arsp_own_moved', $log, false);   /* záloha skôr, než sa čokoľvek zmení */
        wp_cache_delete('arsp_own_moved', 'options'); $chk = get_option('arsp_own_moved', array()); if (empty($chk[$h]['g'])) break;
        $ok = true; foreach ($R as $r) if (!arsp_gd_patch($r['col'], (string) $r['id'], function ($d) use ($strip) { $s = $strip($d); return $s[1] ? $s[0] : null; })) $ok = false;
        if (!$ok) continue;   /* grant ostane, kým sa neprepoja všetky záznamy; dokončí sa pri ďalšej verzii */
        foreach (array_merge(array(array('grants', $gid)), array_map(function ($l) { return array('budgetLines', $l); }, $lines)) as $x)
            $wpdb->query($wpdb->prepare("UPDATE $t SET deleted=1, updated=%d WHERE col=%s AND id=%s", max(arsp_now_ms(), 1 + (int) $wpdb->get_var($wpdb->prepare("SELECT updated FROM $t WHERE col=%s AND id=%s", $x[0], $x[1]))), $x[0], $x[1]));
        $log[$h]['done'] = arsp_now_ms(); update_option('arsp_own_moved', $log, false);
    }
    $wpdb->get_var("SELECT RELEASE_LOCK('arsp_own_grants')");
}

/** Pokladňa 2025 podľa pokladničnej knihy z účtovníctva (od 2.3.76, súhlas majiteľa): štyri hotovostné výdavky zapísané aj v banke sa zmažú
 *  a štyri platby z banky, ktoré kniha vedie ako výber z účtu, sa zmenia na výber a do pokladne k nim pribudne príjem (ako pri iných výberoch).
 *  Prebehne raz a len vtedy, keď je všetkých osem platieb presne v pôvodnom stave (odtlačok z id, typu, sumy, dátumu a účtu) – inak sa nezmení nič.
 *  Pôvodné záznamy sú v možnosti arsp_cash25, zmazané platby ostávajú v databáze aj s údajmi (deleted=1), dá sa to teda vrátiť. */
function arsp_cash25() {
    global $wpdb; $t = arsp_table(); if (get_option('arsp_cash25')) return;
    $del = array('f2ade28bce24a18f4a18f8ce7f4f940e', '509736482fcb8d92e113c1ae549e0668', '91988a1259509a393fe902da7f8dd4c5', '7c15cae601eaf4867a0d93a10a13c5af');
    $wd = array('70bb3b56ce3c9c9ab383a22834a9b803', '7bb8f35aa265a1d9a65df6dd06c7e433', '2ed32fc1ba6a6f5910b977999d60df91', '44522a953b94c4a0cfe0ae9685b6cdf7');
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_cash25', 0)")) return;
    wp_cache_delete('arsp_cash25', 'options'); wp_cache_delete('notoptions', 'options');
    $D = array(); $W = array(); $old = array();
    if (!get_option('arsp_cash25')) foreach ((array) $wpdb->get_results("SELECT id,data,updated FROM $t WHERE col='transactions' AND deleted=0", ARRAY_A) as $r) {
        $x = json_decode($r['data'], true); if (!is_array($x) || !isset($x['type'], $x['amount'], $x['date'], $x['account'])) continue;
        $h = md5(implode('|', array($r['id'], $x['type'], number_format((float) $x['amount'], 2, '.', ''), $x['date'], $x['account'])));
        if (in_array($h, $del, true)) $D[] = $r; elseif (in_array($h, $wd, true)) $W[] = array('x' => $x) + $r; else continue;
        $old[$r['id']] = $x;
    }
    if (count($D) === count($del) && count($W) === count($wd) && add_option('arsp_cash25', array('old' => $old, 'at' => arsp_now_ms()), '', 'no')) {   /* záloha skôr, než sa čokoľvek zmení */
        $now = arsp_now_ms(); $ok = true; $pid = ''; foreach ($W as $w) if (!empty($w['x']['projectId'])) $pid = (string) $w['x']['projectId'];
        $wpdb->query('START TRANSACTION');
        foreach ($D as $r) $ok = $ok && $wpdb->query($wpdb->prepare("UPDATE $t SET deleted=1, updated=%d WHERE col='transactions' AND id=%s AND deleted=0 AND updated=%d", max($now, 1 + (int) $r['updated']), $r['id'], (int) $r['updated']));
        foreach ($W as $i => $r) {
            $x = $r['x']; $was = trim((string) (isset($x['desc']) ? $x['desc'] : '')); if (empty($x['projectId']) && $pid !== '') $x['projectId'] = $pid;
            $x['desc'] = 'výber z účtu' . ($was !== '' ? ' – ' . $was : ''); $x['category'] = ''; $x['updatedAt'] = $now;
            $in = array('type' => 'prijem', 'amount' => $x['amount'], 'date' => $x['date'], 'account' => 'hotovost', 'state' => 'kryte', 'paid' => true, 'desc' => $x['desc'], 'projectId' => isset($x['projectId']) ? $x['projectId'] : '', 'createdAt' => $now + $i, 'updatedAt' => $now + $i);
            $ok = $ok && $wpdb->query($wpdb->prepare("UPDATE $t SET data=%s, updated=%d WHERE col='transactions' AND id=%s AND deleted=0 AND updated=%d", wp_json_encode((object) $x, JSON_UNESCAPED_UNICODE), max($now, 1 + (int) $r['updated']), $r['id'], (int) $r['updated']))
                && $wpdb->insert($t, array('col' => 'transactions', 'id' => 'vyber_' . $r['id'], 'data' => wp_json_encode($in, JSON_UNESCAPED_UNICODE), 'updated' => $now, 'deleted' => 0));
        }
        $wpdb->query($ok ? 'COMMIT' : 'ROLLBACK');
        if (!$ok) delete_option('arsp_cash25');   /* nič sa nezmenilo, skúsi sa to pri ďalšej verzii */
    }
    $wpdb->get_var("SELECT RELEASE_LOCK('arsp_cash25')");
}

/** Registrácia na 2 % za rok 2026 (od 2.3.77, súhlas majiteľa): chýbajúci hotovostný výdavok k výberu z bankomatu, suma je z príjmu do pokladne. Tri doklady, ktoré Claude
 *  nahral cez MCP do Dokumentov projektu, sa presunú k platbe; na Disku ich prechod presunie do priečinka roka (arsp_own_work). Prebehne raz: platba má pevné id
 *  a keď ju niekto zmaže, znova nevznikne. Záznam a súbory sú určené len odtlačkom. */
function arsp_reg26() {
    global $wpdb; $t = arsp_table(); $id = 'reg2_2026'; $want = array('43fc8dc14922d1e7b5248fdd182308a3', 'b3977a6ddad2d70adbb1c7625c6993d9', 'fc35a62d26b69759e466b6aa9dd05161');
    if (!$wpdb->get_var($wpdb->prepare("SELECT id FROM $t WHERE col='transactions' AND id=%s", $id))) {
        $amt = null; $D = array(); $pid = '';
        foreach ((array) $wpdb->get_results("SELECT col,id,data FROM $t WHERE col IN ('transactions','projects') AND deleted=0", ARRAY_A) as $r) {
            $x = json_decode($r['data'], true); if (!is_array($x)) continue;
            if ($r['col'] === 'projects') {
                foreach (isset($x['docs']) && is_array($x['docs']) ? $x['docs'] : array() as $d) if (is_array($d) && !empty($d['asset']) && ($i = array_search(md5($d['asset']), $want, true)) !== false) {
                    $pid = (string) $r['id']; $D[$i] = array('kind' => 'faktura') + $d; if ($i) $D[$i]['auto'] = '';   /* zápisnica a protokol si nechajú svoj názov, pokladničný doklad dostane názov od programu */
                }
            } elseif (isset($x['type'], $x['amount'], $x['date'], $x['account']) && $x['account'] === 'hotovost') {
                if ($x['type'] !== 'prijem' && $x['date'] === '2026-12-07') return;   /* medzitým ho zapísal človek */
                if (md5(implode('|', array($r['id'], $x['type'], number_format((float) $x['amount'], 2, '.', ''), $x['date'], $x['account']))) === 'a1351abba4edc03d33c7c68a8dc15dcb') $amt = $x['amount'];
            }
        }
        if ($amt === null || count($D) !== count($want)) return;
        ksort($D); $now = arsp_now_ms();
        $x = array('type' => 'vydavok', 'amount' => $amt, 'date' => '2026-12-07', 'account' => 'hotovost', 'state' => 'kryte', 'paid' => true, 'desc' => 'registrácia 2 %', 'projectId' => $pid, 'docs' => array_values($D), 'createdAt' => $now, 'updatedAt' => $now);
        if (!$wpdb->insert($t, array('col' => 'transactions', 'id' => $id, 'data' => wp_json_encode($x, JSON_UNESCAPED_UNICODE), 'updated' => $now, 'deleted' => 0))) return;
    }
    $x = arsp_live_doc('transactions', $id); if (!$x || empty($x['projectId']) || empty($x['docs'])) return;
    $has = array(); foreach ($x['docs'] as $d) if (!empty($d['asset'])) $has[$d['asset']] = 1;
    arsp_gd_patch('projects', (string) $x['projectId'], function ($p) use ($has, $want) {   /* z projektu zmizne len to, čo už je pri platbe */
        if (empty($p['docs']) || !is_array($p['docs'])) return null;
        $L = array_values(array_filter($p['docs'], function ($d) use ($has, $want) { return !(is_array($d) && !empty($d['asset']) && isset($has[$d['asset']]) && in_array(md5($d['asset']), $want, true)); }));
        if (count($L) === count($p['docs'])) return null; $p['docs'] = $L; return $p;
    });
}

/** Doklady k platbám nahraté cez MCP (od 2.3.79, súhlas majiteľa): nástroj uloz_dokument vie súbor dať len do Dokumentov projektu, odtiaľ sa presunie k platbe
 *  a na Disku ho prechod presunie k ostatným dokladom. {odtlačok súboru: odtlačok id platby}; presunie sa len to, čo v Dokumentoch projektu ešte je, inak sa nič nemení. */
function arsp_docs_to_tx() {
    global $wpdb; $t = arsp_table(); $map = array('3f971acdeeb0db3f7ac26ccc1cedfc6c' => '889f7484726e6977268d90c430ee826f'); $todo = array();
    foreach ((array) $wpdb->get_results("SELECT id,data FROM $t WHERE col='projects' AND deleted=0", ARRAY_A) as $r) {
        $x = json_decode($r['data'], true); if (!is_array($x) || empty($x['docs']) || !is_array($x['docs'])) continue;
        foreach ($x['docs'] as $d) if (is_array($d) && !empty($d['asset']) && isset($map[md5($d['asset'])])) $todo[] = array((string) $r['id'], $d, $map[md5($d['asset'])]);
    }
    if (!$todo) return;
    foreach ((array) $wpdb->get_col("SELECT id FROM $t WHERE col='transactions' AND deleted=0") as $id) foreach ($todo as $w) {
        if (md5((string) $id) !== $w[2]) continue; $as = $w[1]['asset'];
        $has = function ($x) use ($as) { foreach (isset($x['docs']) && is_array($x['docs']) ? $x['docs'] : array() as $d) if (is_array($d) && isset($d['asset']) && $d['asset'] === $as) return true; return false; };
        arsp_gd_patch('transactions', (string) $id, function ($x) use ($w, $has) { if ($has($x)) return null; if (!isset($x['docs']) || !is_array($x['docs'])) $x['docs'] = array(); $x['docs'][] = array('kind' => 'faktura') + $w[1]; return $x; });
        if ($has(arsp_live_doc('transactions', (string) $id))) arsp_gd_patch('projects', $w[0], function ($p) use ($as) {   /* z projektu zmizne, až keď je pri platbe */
            if (empty($p['docs']) || !is_array($p['docs'])) return null; $p['docs'] = array_values(array_filter($p['docs'], function ($d) use ($as) { return !(is_array($d) && isset($d['asset']) && $d['asset'] === $as); })); return $p;
        });
    }
}

/** Import bundled data the first time (only into an empty table). */
function arsp_seed() {
    global $wpdb;
    $t = arsp_table();
    $count = (int) $wpdb->get_var("SELECT COUNT(*) FROM $t");
    if ($count > 0 || get_option('arsp_seeded')) return;
    $file = ARSP_DIR . 'data/seed.json';
    if (!file_exists($file)) return;
    arsp_import(file_get_contents($file), (array) glob(ARSP_DIR . 'data/assets/*'));
    // the bundled data are private – remove them from the public plugin folder once imported
    foreach ((array) glob(ARSP_DIR . 'data/assets/*') as $src) @unlink($src);
    @unlink($file);
}

/** Import a data export (JSON keyed by collection → id → document) plus its files. Returns number of records. */
function arsp_import($raw, $files) {
    global $wpdb;
    $t = arsp_table();
    // records created in the original app belong to the person who imports them
    $me = get_current_user_id();
    if ($me) $raw = str_replace('u_Z2WcLSBICP_K2yIrGl43vA', arsp_user_id_str($me), $raw);
    $seed = json_decode($raw, true);
    if (!is_array($seed)) return 0;
    $now = arsp_now_ms(); $n = 0;
    foreach ($seed as $col => $docs) {
        if (!arsp_valid_col($col) || !is_array($docs)) continue;
        foreach ($docs as $id => $doc) {
            if (!arsp_valid_id((string) $id)) continue;
            $wpdb->replace($t, array(
                'col' => $col, 'id' => (string) $id,
                'data' => wp_json_encode($doc, JSON_UNESCAPED_UNICODE),
                'updated' => $now, 'deleted' => 0,
            ), array('%s', '%s', '%s', '%d', '%d'));
            $n++;
        }
    }
    $dir = arsp_upload_dir();
    $map = get_option('arsp_assets', array());
    foreach ($files as $src) {
        $base = basename($src);
        if (!preg_match('/^([0-9a-f]{32})\.([a-z0-9]{2,5})$/', $base, $m)) continue;
        if (@copy($src, $dir . '/' . $base)) {
            $type = wp_check_filetype($base);
            $map[$m[1]] = array('file' => $base, 'type' => $type['type'] ? $type['type'] : 'application/octet-stream');
        }
    }
    update_option('arsp_assets', $map, false);
    update_option('arsp_seeded', 1, false);
    do_action('arsp_imported');   /* inc/disk.php */
    return $n;
}

add_action('admin_post_arsp_import', function () {
    if (!current_user_can('manage_options')) wp_die('Forbidden');
    check_admin_referer('arsp_import');
    $back = admin_url('admin.php?page=arsp-zaloha');
    if (!empty($_FILES['arsp_file']['error']) && in_array($_FILES['arsp_file']['error'], array(UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE), true)) { wp_safe_redirect(add_query_arg('arsp_msg', 'big', $back)); exit; }
    if (empty($_FILES['arsp_file']['tmp_name']) || !empty($_FILES['arsp_file']['error'])) { wp_safe_redirect(add_query_arg('arsp_msg', 'nofile', $back)); exit; }
    $f = $_FILES['arsp_file'];
    $ext = strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
    $n = 0;
    if ($ext === 'json') {
        $n = arsp_import(file_get_contents($f['tmp_name']), array());
    } elseif ($ext === 'zip' && class_exists('ZipArchive')) {
        $tmp = arsp_upload_dir() . '/import-' . wp_generate_password(12, false);
        wp_mkdir_p($tmp);
        $z = new ZipArchive();
        if ($z->open($f['tmp_name']) === true) {
            $json = null; $files = array();
            for ($i = 0; $i < $z->numFiles; $i++) {
                $name = $z->getNameIndex($i); $base = basename($name);
                if ($base === 'seed.json') $json = $z->getFromIndex($i);
                elseif (preg_match('/^[0-9a-f]{32}\.[a-z0-9]{2,5}$/', $base)) { file_put_contents($tmp . '/' . $base, $z->getFromIndex($i)); $files[] = $tmp . '/' . $base; }
            }
            $z->close();
            if ($json) $n = arsp_import($json, $files);
        }
        foreach ((array) glob($tmp . '/*') as $x) @unlink($x);
        @rmdir($tmp);
    }
    wp_safe_redirect(add_query_arg(array('arsp_msg' => $n ? 'ok' : 'bad', 'arsp_n' => $n), $back)); exit;
});

/* ---------------------------------------------------------------- routing */

function arsp_rewrite() {
    add_rewrite_rule('^' . ARSP_SLUG . '/manifest\.json$', 'index.php?arsp_app=manifest', 'top');
    add_rewrite_rule('^(?:' . ARSP_SLUG . '|' . ARSP_SLUG_OLD . ')(?:/[a-z0-9-]+)?/?$', 'index.php?arsp_app=1', 'top');
    add_rewrite_rule('^' . ARSP_SLUG . '/(?:' . implode('|', array_keys(arsp_adr_secs())) . ')/[A-Za-z0-9-]+/?$', 'index.php?arsp_app=1', 'top');   /* od 2.2.6: jeden grant, podujatie, projekt */
}
add_action('init', 'arsp_rewrite');   /* nové pravidlo začne platiť samo – po zmene verzie ho uloží arsp_activate (init 20) */

add_filter('query_vars', function ($v) { $v[] = 'arsp_app'; $v[] = 'arsp_blob'; return $v; });

function arsp_app_url() {
    return get_option('permalink_structure') ? home_url('/' . ARSP_SLUG . '/') : add_query_arg('arsp_app', '1', home_url('/'));
}

/* Aplikácia na ploche telefónu (od 2.1.92): manifest povie, že k nej patria všetky adresy pod /workspace/ – bez neho iPhone berie ako
   aplikáciu len tú sekciu, z ktorej sa ikona pridala, a ostatné otvára s lištami prehliadača. Je verejný (telefón si ho pýta bez prihlásenia)
   a neobsahuje žiadne údaje. Priorita 1 = skôr, než by WordPress k adrese doplnil lomku na konci. */
add_action('template_redirect', function () {
    if (get_query_var('arsp_app') !== 'manifest') return;
    $url = home_url('/' . ARSP_SLUG . '/');
    $ico = plugins_url('app/ikony/', __FILE__);
    header('Content-Type: application/manifest+json; charset=utf-8');
    header('Cache-Control: public, max-age=3600');
    echo wp_json_encode(array(
        'id' => $url, 'name' => 'Ars Preuge – Workspace', 'short_name' => 'Workspace', 'lang' => 'sk',
        'start_url' => $url, 'scope' => $url, 'display' => 'standalone',
        'background_color' => '#1B1715', 'theme_color' => '#1B1715',
        'icons' => array(
            array('src' => $ico . 'ikona-180.png', 'sizes' => '180x180', 'type' => 'image/png'),
            array('src' => $ico . 'ikona-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any maskable'),
        ),
    ), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}, 1);

/** Nová adresa pre požiadavku na starú (/priestor/financie?x=1 → …/workspace/financie?x=1), inak ''. */
function arsp_old_url_target($uri) {
    $base = rtrim((string) wp_parse_url(home_url('/'), PHP_URL_PATH), '/');
    if (!preg_match('~^' . preg_quote($base, '~') . '/' . ARSP_SLUG_OLD . '(/[a-z0-9-]*)?/?(\?.*)?$~', (string) $uri, $m)) return '';
    return home_url('/' . ARSP_SLUG . (!empty($m[1]) ? $m[1] : '/') . (isset($m[2]) ? $m[2] : ''));
}

add_action('template_redirect', function () {
    if (get_query_var('arsp_blob')) { arsp_serve_blob((string) get_query_var('arsp_blob')); exit; }
    if (!get_query_var('arsp_app')) return;
    $new = arsp_old_url_target(isset($_SERVER['REQUEST_URI']) ? wp_unslash($_SERVER['REQUEST_URI']) : '');
    if ($new !== '') { nocache_headers(); wp_safe_redirect($new, 302); exit; }   /* pred prihlásením, aby sa človek po ňom vrátil už na novú adresu */

    if (!is_user_logged_in()) { auth_redirect(); exit; }
    if (!current_user_can(ARSP_CAP)) {
        wp_die('Na Workspace Ars Preuge nemáte prístup. Požiadajte správcu stránky, aby vám pridelil rolu „Tím Ars Preuge“.', 'Bez prístupu', array('response' => 403));
    }
    nocache_headers();
    header('Content-Type: text/html; charset=utf-8');

    if (arsp_skener_is(isset($_SERVER['REQUEST_URI']) ? wp_unslash($_SERVER['REQUEST_URI']) : '')) {
        echo arsp_skener_html((string) wp_parse_url(plugins_url('app/skener/', __FILE__), PHP_URL_PATH), (string) wp_parse_url(arsp_app_url(), PHP_URL_PATH));
        exit;
    }

    $html = file_get_contents(ARSP_DIR . 'app/index.html');
    // štýly sú rozdelené do app/css/*.css – vložia sa priamo do stránky na miesto odkazov (poradie sa zachová)
    $html = preg_replace_callback('~<link rel="stylesheet" href="css/([a-z0-9-]+\.css)">~', function ($m) {
        $f = ARSP_DIR . 'app/css/' . $m[1];
        return is_readable($f) ? '<style>' . "\n" . file_get_contents($f) . '</style>' : '';
    }, $html);
    // program je rozdelený do app/js/*.js – každý riadok „//@subor js/…“ sa nahradí obsahom súboru (poradie sa zachová)
    $html = preg_replace_callback('~^//@subor (js/[a-z0-9-]+(?:/[a-z0-9-]+)?\.js)[ \t]*$~m', function ($m) {
        $f = ARSP_DIR . 'app/' . $m[1];
        return is_readable($f) ? preg_replace('~\n\z~', '', file_get_contents($f), 1) : 'console.error("Chýba súbor ' . $m[1] . '");';
    }, $html);
    $cfg = array(
        'rest'  => esc_url_raw(rest_url('arsp/v1/')),
        'nonce' => wp_create_nonce('wp_rest'),
        'me'    => arsp_profile(wp_get_current_user()),
        'blob'  => home_url('/?arsp_blob='),
        'home'  => home_url('/'),
        'pdf'   => (string) wp_parse_url(plugins_url('app/pdf/', __FILE__), PHP_URL_PATH),   // knižnica a písmo na PDF zmluvy (61-zmluva-pdf.js); len cesta, aby išli z tej istej adresy ako aplikácia
        'base'  => get_option('permalink_structure') ? rtrim((string) wp_parse_url(arsp_app_url(), PHP_URL_PATH), '/') : '',
        'admin' => current_user_can('manage_options') ? admin_url() : '',
        'logout'=> wp_logout_url(home_url('/')),
        'ai'    => arsp_claude_key() !== '' && arsp_acc_can('granty', 2),
        'gd'    => arsp_gd_on(),
        'fio'   => arsp_fio_app(),
        'access'=> arsp_acc_user(),
        'hideAmounts' => arsp_acc_hide_amounts(),
        'link'  => arsp_adr_link(isset($_SERVER['REQUEST_URI']) ? wp_unslash($_SERVER['REQUEST_URI']) : ''),
    );
    $inject = '<script>window.ARSP=' . wp_json_encode($cfg) . ';var ARSP_BLOB=window.ARSP.blob;</script>'
            . '<script>' . file_get_contents(ARSP_DIR . 'app/shim.js') . '</script>';
    $head = '<link rel="apple-touch-icon" href="' . esc_url(plugins_url('app/ikony/ikona-180.png', __FILE__)) . '">'
          . '<link rel="icon" type="image/png" href="' . esc_url(plugins_url('app/ikony/ikona-180.png', __FILE__)) . '">';
    if (get_option('permalink_structure')) $head .= '<link rel="manifest" href="' . esc_url(home_url('/' . ARSP_SLUG . '/manifest.json')) . '">';
    $html = preg_replace('~</title>~', '</title>' . "\n" . $head, $html, 1);
    $pos = strpos($html, '<script>');
    $html = substr($html, 0, $pos) . $inject . "\n" . substr($html, $pos);
    echo $html;
    exit;
});

function arsp_serve_blob($id) {
    if (!is_user_logged_in() || !current_user_can(ARSP_CAP)) { status_header(403); echo 'Forbidden'; return; }
    if (preg_match('/^gd_([A-Za-z0-9_-]{10,100})$/', $id, $gm)) { arsp_gd_serve($gm[1]); return; }   /* súbor, ktorý na Disk dal človek */
    $id = preg_replace('/[^0-9a-f]/', '', strtolower($id));
    $map = get_option('arsp_assets', array());
    if ($id && (!empty($map[$id]['drive']) || empty($map[$id]))) { arsp_gd_serve('', $id); return; }   /* dokument je len na Google Disku (alebo sa tam skúsi nájsť po obnove zo zálohy) */
    if (!$id) { status_header(404); echo 'Not found'; return; }
    $path = arsp_upload_dir() . '/' . basename($map[$id]['file']);
    if (!file_exists($path)) { status_header(404); echo 'Not found'; return; }
    if (!arsp_acc_can_see_ref($id)) { status_header(403); echo 'Forbidden'; return; }   /* súbor patrí k záznamu, ktorý človek nesmie vidieť */
    $type = $map[$id]['type'];
    /* zmenšený náhľad obrázka (?arsp_blob=ID&w=640) – vyrobí sa raz a uloží vedľa originálu (od 2.0.24) */
    $w = isset($_GET['w']) ? (int) $_GET['w'] : 0;
    if ($w > 0 && strpos($type, 'image/') === 0 && $type !== 'image/svg+xml') {
        $w = $w <= 480 ? 480 : ($w <= 960 ? 960 : 1600);
        $thumb = arsp_upload_dir() . '/thumbs/' . $id . '-' . $w . '.jpg';
        if (!file_exists($thumb)) {
            wp_mkdir_p(dirname($thumb));
            $ed = wp_get_image_editor($path);
            if (!is_wp_error($ed)) {
                $sz = $ed->get_size();
                if (!empty($sz['width']) && $sz['width'] > $w) $ed->resize($w, null, false);
                $ed->set_quality(82);
                $sv = $ed->save($thumb, 'image/jpeg');
                if (is_wp_error($sv)) $thumb = '';
            } else $thumb = '';
        }
        if ($thumb && file_exists($thumb)) { $path = $thumb; $type = 'image/jpeg'; }
    }
    /* súbor s daným ID sa nikdy nemení (nový súbor = nové ID) → prehliadač si ho môže pamätať; „private“ = len v prehliadači používateľa */
    $etag = '"' . $id . '-' . filesize($path) . '"';
    header('Cache-Control: private, max-age=31536000, immutable');
    header('ETag: ' . $etag);
    if (isset($_SERVER['HTTP_IF_NONE_MATCH']) && trim($_SERVER['HTTP_IF_NONE_MATCH']) === $etag) { status_header(304); return; }
    header('Content-Type: ' . $type);
    header('Content-Length: ' . filesize($path));
    header('Content-Disposition: inline; filename="' . basename($path) . '"');
    header('X-Content-Type-Options: nosniff');
    readfile($path);
}

/* ------------------------------------------------------------------- REST */

add_action('rest_api_init', function () {
    $perm = function () { return current_user_can(ARSP_CAP); };

    register_rest_route('arsp/v1', '/sync', array(
        'methods' => 'GET', 'permission_callback' => $perm,
        'callback' => function (WP_REST_Request $r) {
            global $wpdb; $t = arsp_table();
            $since = max(0, (int) $r->get_param('since'));
            $now = arsp_now_ms();
            $rows = $wpdb->get_results($wpdb->prepare(
                "SELECT col,id,data,updated,deleted FROM $t WHERE updated > %d ORDER BY updated ASC", $since), ARRAY_A);
            $out = array(); $max = $since;
            foreach ($rows as $row) {
                $u = (int) $row['updated']; if ($u > $max) $max = $u;
                $out[] = array('c' => $row['col'], 'i' => $row['id'], 'u' => $u, 'x' => (int) $row['deleted'],
                    'd' => $row['deleted'] ? null : json_decode($row['data']));
            }
            $docs = arsp_acc_sync($out, $since === 0);
            foreach ($docs as $k => $x) if (!$x['x'] && arsp_adr_has($x['c']) && empty($x['d']->_stub)) $docs[$k]['s'] = arsp_adr_get($x['c'], $x['i']);   /* adresa záznamu */
            return array('now' => $now, 'max' => $max, 'docs' => $docs);
        },
    ));

    register_rest_route('arsp/v1', '/doc', array(
        'methods' => 'POST', 'permission_callback' => $perm,
        'callback' => function (WP_REST_Request $r) {
            global $wpdb; $t = arsp_table();
            $col = (string) $r->get_param('col'); $id = (string) $r->get_param('id'); $op = (string) $r->get_param('op');
            if (!arsp_valid_col($col) || !arsp_valid_id($id) || !in_array($op, array('set', 'update', 'delete'), true)) {
                return new WP_Error('invalid_argument', 'Neplatná požiadavka', array('status' => 400));
            }
            $data = $r->get_param('data');
            $cur = $wpdb->get_row($wpdb->prepare("SELECT data,updated,deleted FROM $t WHERE col=%s AND id=%s", $col, $id), ARRAY_A);
            $upd = arsp_now_ms();
            if ($cur && (int) $cur['updated'] >= $upd) $upd = (int) $cur['updated'] + 1;

            if ($col === 'settings' && $op === 'set' && $cur && !$cur['deleted'] && arsp_acc_user() !== null && is_array($data)) {
                $old = json_decode($cur['data'], true);   /* obmedzený človek nevidí všetky nastavenia – čo neposlal, ostáva */
                if (is_array($old)) $data = array_merge($old, $data);
            }
            $chk = arsp_acc_check_write($col, $op, is_array($data) ? $data : array(), $cur && !$cur['deleted'] ? json_decode($cur['data'], true) : null, arsp_acc_user(), $id);
            if (is_wp_error($chk)) return $chk;

            if ($op === 'delete') {
                $wpdb->replace($t, array('col' => $col, 'id' => $id, 'data' => '{}', 'updated' => $upd, 'deleted' => 1), array('%s', '%s', '%s', '%d', '%d'));
                do_action('arsp_doc_deleted', $col, $id);
                return array('ok' => true, 'u' => $upd);
            }
            if (!is_array($data)) $data = array();
            if ($op === 'update') {
                if (!$cur || $cur['deleted']) return new WP_Error('not_found', 'Záznam neexistuje', array('status' => 404));
                $old = json_decode($cur['data'], true); if (!is_array($old)) $old = array();
                foreach ($data as $k => $v) $old[$k] = $v;
                $data = $old;
            }
            $json = wp_json_encode((object) $data, JSON_UNESCAPED_UNICODE);
            if (strlen($json) > 900000) return new WP_Error('invalid_argument', 'Záznam je príliš veľký', array('status' => 400));
            $wpdb->replace($t, array('col' => $col, 'id' => $id, 'data' => $json, 'updated' => $upd, 'deleted' => 0), array('%s', '%s', '%s', '%d', '%d'));
            do_action('arsp_doc_saved', $col, $id);   /* napr. priečinok na Disku (inc/disk.php) */
            return array('ok' => true, 'u' => $upd, 'd' => json_decode($json)) + (arsp_adr_has($col) ? array('s' => arsp_adr_get($col, $id)) : array());
        },
    ));

    register_rest_route('arsp/v1', '/users', array(
        'methods' => 'GET', 'permission_callback' => $perm,
        'callback' => function (WP_REST_Request $r) {
            $out = array();
            $ids = array_filter(explode(',', (string) $r->get_param('ids')));
            if ($ids) {
                foreach ($ids as $s) {
                    if (!preg_match('/^wp_(\d+)$/', $s, $m)) continue;
                    $u = get_userdata((int) $m[1]);
                    if ($u) $out[$s] = arsp_profile($u);
                }
                return (object) $out;
            }
            /* celý tím s e-mailmi – na prepojenie kontaktov s účtami (kontakt s rovnakým e-mailom = ten istý človek) */
            if ($r->get_param('team')) {
                if (arsp_acc_user() !== null) return array();   /* e-maily tímu len pre plný prístup */
                $list = array();
                foreach (get_users(array('number' => 300, 'orderby' => 'display_name', 'capability' => ARSP_CAP)) as $u) $list[] = arsp_profile($u, true);
                return $list;
            }
            $q = trim((string) $r->get_param('q'));
            $args = array('number' => 20, 'orderby' => 'display_name', 'capability' => ARSP_CAP);
            if ($q !== '') { $args['search'] = '*' . $q . '*'; $args['search_columns'] = array('display_name', 'user_login', 'user_email', 'user_nicename'); }
            $list = array();
            foreach (get_users($args) as $u) $list[] = arsp_profile($u);
            return $list;
        },
    ));

    /* Zdieľaný album z Google Fotiek: server si prečíta verejnú stránku albumu a vráti adresy fotiek (neoficiálne, výsledok sa na 6 hodín uloží) */
    register_rest_route('arsp/v1', '/photos', array(
        'methods' => 'GET', 'permission_callback' => $perm,
        'callback' => function (WP_REST_Request $r) {
            if (!arsp_acc_can('podujatia', 1)) return new WP_Error('forbidden', 'Na fotky podujatí nemáte prístup.', array('status' => 403));
            $url = esc_url_raw(trim((string) $r->get_param('url')));
            if ($url && !arsp_acc_can_see_album($url)) return new WP_Error('forbidden', 'Tento album nepatrí k podujatiu, ku ktorému máte prístup.', array('status' => 403));
            $host = strtolower((string) wp_parse_url($url, PHP_URL_HOST));
            if (!in_array($host, array('photos.app.goo.gl', 'photos.google.com', 'goo.gl'), true)) {
                return new WP_Error('bad_url', 'Podporované sú len odkazy na zdieľané albumy Google Fotiek.', array('status' => 400));
            }
            $key = 'arsp_ph_' . md5($url);
            if (!$r->get_param('refresh')) { $c = get_transient($key); if ($c) return $c; }
            $res = wp_safe_remote_get($url, array(
                'timeout' => 20, 'redirection' => 6,
                'headers' => array(
                    'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
                    'Accept-Language' => 'sk,en;q=0.8',
                    'Cookie' => 'CONSENT=YES+cb; SOCS=CAI',
                ),
            ));
            if (is_wp_error($res) || (int) wp_remote_retrieve_response_code($res) >= 400) {
                return new WP_Error('fetch_failed', 'Album sa nepodarilo načítať z Google Fotiek.', array('status' => 502));
            }
            $body = (string) wp_remote_retrieve_body($res);
            $body = str_replace(array('\\u003d', '\\u0026', '\\/'), array('=', '&', '/'), $body);
            $ids = array();
            if (preg_match_all('#https://lh3\.googleusercontent\.com/pw/([A-Za-z0-9_\-]{20,})#', $body, $m)) {
                foreach ($m[1] as $id) { if (!isset($ids[$id])) $ids[$id] = true; if (count($ids) >= 500) break; }
            }
            $title = '';
            if (preg_match('#<meta[^>]+property="og:title"[^>]+content="([^"]*)"#i', $body, $t)) $title = html_entity_decode($t[1], ENT_QUOTES, 'UTF-8');
            $out = array('title' => $title, 'photos' => array_keys($ids), 'url' => $url);
            if ($out['photos']) set_transient($key, $out, 6 * HOUR_IN_SECONDS);
            return $out;
        },
    ));

    /* Jedna fotka z Google Fotiek v plnej veľkosti cez server (na „Stiahnuť všetky“ – prehliadač by ju priamo nesmel čítať) */
    register_rest_route('arsp/v1', '/photo', array(
        'methods' => 'GET', 'permission_callback' => $perm,
        'callback' => function (WP_REST_Request $r) {
            if (!arsp_acc_can('podujatia', 1)) return new WP_Error('forbidden', 'Na fotky podujatí nemáte prístup.', array('status' => 403));
            $id = (string) $r->get_param('id');
            if (!preg_match('#^[A-Za-z0-9_\-]{20,}$#', $id)) return new WP_Error('bad_id', 'Neplatná fotka.', array('status' => 400));
            $res = wp_safe_remote_get('https://lh3.googleusercontent.com/pw/' . $id . '=d', array('timeout' => 60, 'redirection' => 3, 'limit_response_size' => 80 * 1024 * 1024));
            if (is_wp_error($res) || (int) wp_remote_retrieve_response_code($res) >= 400) return new WP_Error('fetch_failed', 'Fotku sa nepodarilo stiahnuť.', array('status' => 502));
            $type = (string) wp_remote_retrieve_header($res, 'content-type');
            if (!preg_match('#^(image|video)/[a-z0-9.+-]+$#i', $type)) $type = 'application/octet-stream';
            nocache_headers();
            header('Content-Type: ' . $type);
            header('X-Content-Type-Options: nosniff');
            echo wp_remote_retrieve_body($res);
            exit;
        },
    ));

    register_rest_route('arsp/v1', '/upload', array(
        'methods' => 'POST', 'permission_callback' => $perm,
        'callback' => function (WP_REST_Request $r) {
            $acc = arsp_acc_user();
            if ($acc !== null && max($acc) < 2) return new WP_Error('forbidden', 'Na nahrávanie súborov nemáte právo.', array('status' => 403));
            $files = $r->get_file_params();
            if (empty($files['file']) || !empty($files['file']['error'])) return new WP_Error('invalid_argument', 'Súbor chýba', array('status' => 400));
            $f = $files['file'];
            if ($f['size'] > 25 * 1024 * 1024) return new WP_Error('invalid_argument', 'Súbor je väčší ako 25 MB', array('status' => 400));
            $doc = null; $col = (string) $r->get_param('col'); $rec = (string) $r->get_param('rec');   /* ku ktorému záznamu dokument patrí */
            if ((in_array($col, array('grants', 'transactions', 'projects', 'events'), true) || ($col === 'contacts' && (string) $r->get_param('kind') === 'logo')) && arsp_valid_id($rec) && ($d = arsp_live_doc($col, $rec)) !== null) {
                $chk = arsp_acc_check_write($col, 'update', array('docs' => array()), $d, $acc, $rec); if (is_wp_error($chk)) return $chk;
                $doc = array($col, $rec);
            }
            $allowed = arsp_asset_exts();
            $ext = strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
            $type = (string) $r->get_param('type');
            if (!in_array($ext, $allowed, true)) {
                $guess = array('application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif');
                $ext = isset($guess[$f['type']]) ? $guess[$f['type']] : (isset($guess[$type]) ? $guess[$type] : '');
                if (!$ext) return new WP_Error('invalid_argument', 'Tento typ súboru nie je povolený', array('status' => 400));
            }
            if ($ext === 'svg') $ext = 'svg.txt'; // never serve uploaded svg as active content
            $id = bin2hex(random_bytes(16));
            $name = $id . '.' . $ext;
            if (!move_uploaded_file($f['tmp_name'], arsp_upload_dir() . '/' . $name)) {
                return new WP_Error('internal', 'Súbor sa nepodarilo uložiť', array('status' => 500));
            }
            $mime = $type ? $type : ($f['type'] ? $f['type'] : 'application/octet-stream');
            arsp_asset_register($id, $name, $mime);
            /* od 2.1.98: dokument grantu alebo platby (od 2.2.7 aj projektu a podujatia) ide rovno na Google Disk; keď sa to nepodarí, ostane dočasne tu a presunie sa neskôr */
            return array('id' => $id) + ($doc ? arsp_gd_store($doc[0], $doc[1], (string) $r->get_param('kind'), $id, $f['name'], mb_substr((string) $r->get_param('label'), 0, 120)) : array('kde' => 'web'));
        },
    ));

    /* Kde je dokument na Google Disku (ikonka v okne dokumentu) */
    register_rest_route('arsp/v1', '/gd-link', array(
        'methods' => 'GET', 'permission_callback' => $perm,
        'callback' => function (WP_REST_Request $r) { return array('id' => arsp_gd_link((string) $r->get_param('ref'))); },
    ));

    /* Človek zmazal dokument vo Workspace – bez tejto značky sa súbor, ktorý je len na Disku, do koša nikdy nedá */
    register_rest_route('arsp/v1', '/doc-rm', array(
        'methods' => 'POST', 'permission_callback' => $perm,
        'callback' => function (WP_REST_Request $r) {
            $col = (string) $r->get_param('col'); $id = (string) $r->get_param('id'); $as = (string) $r->get_param('asset');
            if (!in_array($col, array('grants', 'transactions', 'projects', 'events', 'contacts'), true) || !arsp_valid_id($id) || !preg_match('/^[0-9a-f]{32}$/', $as)) return array('ok' => false);
            $d = arsp_live_doc($col, $id); if ($d === null) return array('ok' => false);
            $chk = arsp_acc_check_write($col, 'update', array('docs' => array()), $d, arsp_acc_user(), $id); if (is_wp_error($chk)) return $chk;
            $has = arsp_gd_rec_assets($d, arsp_gd_is_pe($col)); $M = arsp_gd_map();
            if ($has === null || isset($has[$as]) || !isset($M['f'][$col . '/' . $id . '/' . $as])) return array('ok' => false);
            arsp_asset_set($as, array('rm' => arsp_now_ms()));
            return array('ok' => true);
        },
    ));
});

/* ------------------------------------------------------------ admin + UI */

add_action('admin_post_arsp_export', function () {
    if (!current_user_can('manage_options')) wp_die('Forbidden');
    check_admin_referer('arsp_export');
    global $wpdb; $t = arsp_table();
    $out = array();
    foreach ($wpdb->get_results("SELECT col,id,data FROM $t WHERE deleted=0", ARRAY_A) as $r) {
        $out[$r['col']][$r['id']] = json_decode($r['data']);
    }
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="ars-preuge-zaloha-' . gmdate('Y-m-d') . '.json"');
    echo wp_json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    exit;
});

/* link in the admin bar for quick access */
add_action('admin_bar_menu', function ($bar) {
    if (!current_user_can(ARSP_CAP)) return;
    $bar->add_node(array('id' => 'arsp', 'title' => 'Workspace', 'href' => arsp_app_url()));
}, 80);

/* shortcode for a button on any page: [ars_preuge_priestor] */
add_shortcode('ars_preuge_priestor', function () {
    return '<a class="wp-element-button" href="' . esc_url(arsp_app_url()) . '">Workspace Ars Preuge</a>';
});

/* team members land in the workspace after login instead of the dashboard */
add_filter('login_redirect', function ($to, $requested, $user) {
    if ($user instanceof WP_User && !is_wp_error($user) && in_array('arsp_team', (array) $user->roles, true)
        && (!$requested || strpos($requested, 'wp-admin') !== false)) {
        return arsp_app_url();
    }
    return $to;
}, 10, 3);
