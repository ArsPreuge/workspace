<?php
/**
 * Fio banka – automatické sťahovanie pohybov na účte do peňažného denníka (od 2.1.78).
 *
 * Token je uložený len na serveri (option arsp_fio_token), prehliadač ho nikdy nedostane. Je súčasťou adresy požiadavky,
 * preto sa pôvodné chybové hlásenia spojenia nikam nevypisujú – vždy len vlastný text (arsp_fio_err).
 * Token má mať v banke právo „Sledovanie účtu“ – program aj tak len číta (adresa periods), platobné príkazy posielať nevie.
 *
 * Každý pohyb z banky (ID pohybu) sa spracuje práve raz:
 *  - v denníku je tá istá platba zapísaná ručne (rovnaká suma aj typ, účet banka, jediná možnosť do 3 dní) → len sa s ním spáruje (fioId, bank);
 *  - podobných platieb je viac, dátum je ďalej alebo je platba len plánovaná → pohyb čaká na človeka (kolekcia bankMoves, Financie → Z banky);
 *  - inak vznikne nová platba transactions/fio_<ID pohybu>, zatiaľ bez priradenia.
 * Spracovaný pohyb spozná podľa: riadku transactions/fio_<ID> alebo bankMoves/fio_<ID> (aj zmazaného – zmazaná platba sa nevráti), alebo fioId v platbe.
 *
 * Banka: jeden token najviac raz za 30 sekúnd (409), pohyby staršie ako 90 dní len po odomknutí v internetbankingu (422),
 * neplatný alebo vypršaný token (500). Dokumentácia: https://www.fio.sk/docs/cz/API_Bankovnictvi.pdf
 */
if (!defined('ABSPATH')) exit;

define('ARSP_FIO_URL', 'https://fioapi.fio.cz/v1/rest/');
define('ARSP_FIO_SURE_DAYS', 3);    /* spáruje sa samo, ak je dátum najviac o toľko dní iný */
define('ARSP_FIO_MAYBE_DAYS', 20);  /* do toľkých dní sa spýta človeka; to isté číslo je v app/js/67-banka.js */

function arsp_fio_token() { return trim((string) get_option('arsp_fio_token', '')); }
/** Stav: from (od kedy sťahovať), covered (od kedy je už stiahnuté), last_ok, last_try (sekundy), err, iban, balance. */
function arsp_fio_state() { $s = get_option('arsp_fio_state', array()); return is_array($s) ? $s : array(); }
function arsp_fio_state_set($patch) { $s = array_merge(arsp_fio_state(), $patch); update_option('arsp_fio_state', $s, false); return $s; }
function arsp_fio_today() { return wp_date('Y-m-d', null, new DateTimeZone('Europe/Bratislava')); }
function arsp_fio_valid_date($d) { return is_string($d) && preg_match('/^(\d{4})-(\d\d)-(\d\d)$/', $d, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1]); }
function arsp_fio_days($a, $b) { return (int) abs(round((strtotime($a . ' 12:00 UTC') - strtotime($b . ' 12:00 UTC')) / 86400)); }

/* ------------------------------------------------------- pravidelné sťahovanie (raz za hodinu) */
add_action('arsp_fio_cron', 'arsp_fio_sync');
add_action('init', function () {
    $on = arsp_fio_token() !== ''; $next = wp_next_scheduled('arsp_fio_cron');
    if ($on && !$next) wp_schedule_event(time() + 60, 'hourly', 'arsp_fio_cron');
    elseif (!$on && $next) wp_clear_scheduled_hook('arsp_fio_cron');
}, 30);
register_deactivation_hook(ARSP_DIR . 'ars-preuge-priestor.php', function () { wp_clear_scheduled_hook('arsp_fio_cron'); });

/* ------------------------------------------------------- čítanie z banky */
function arsp_fio_err($code) {
    if ($code === 409) return new WP_Error('fio_wait', 'Banka dovolí sťahovať najviac raz za 30 sekúnd. Skúste to o chvíľu.', array('status' => 429));
    if ($code === 422) return new WP_Error('fio_old', 'Banka nevydá pohyby staršie ako 90 dní bez potvrdenia. V internetbankingu otvorte Nastavenia → API, pri tokene kliknite na zámok, potvrďte to a do 10 minút tu dajte „Stiahnuť teraz“. Alebo zvoľte neskorší dátum.', array('status' => 502));
    if ($code === 500) return new WP_Error('fio_token', 'Banka neprijala token – je neplatný, vypršal, alebo ešte neubehlo 5 minút od jeho vytvorenia. Skontrolujte ho v internetbankingu (Nastavenia → API).', array('status' => 502));
    if ($code === 413) return new WP_Error('fio_many', 'Pohybov je naraz príliš veľa – zvoľte neskorší dátum.', array('status' => 502));
    return new WP_Error('fio_net', 'S bankou sa teraz nepodarilo spojiť' . ($code ? ' (kód ' . (int) $code . ')' : '') . '. Skúsi sa to znova samo.', array('status' => 502));
}

/** Dátum pohybu: „2026-12-28+0100“ alebo milisekundy (polnoc nášho času). */
function arsp_fio_date($v) {
    if (is_int($v) || is_float($v) || (is_string($v) && preg_match('/^\d{11,}$/', $v))) return wp_date('Y-m-d', (int) floor($v / 1000), new DateTimeZone('Europe/Bratislava'));
    $d = substr((string) $v, 0, 10);
    return arsp_fio_valid_date($d) ? $d : '';
}

/** Odpoveď banky → array(info, pohyby) alebo WP_Error. */
function arsp_fio_parse($body) {
    $j = json_decode((string) $body, true, 512, JSON_BIGINT_AS_STRING);
    $st = is_array($j) && isset($j['accountStatement']) && is_array($j['accountStatement']) ? $j['accountStatement'] : null;
    if ($st === null || !isset($st['info'])) return new WP_Error('fio_data', 'Odpoveď banky sa nepodarilo prečítať. Skúsi sa to znova samo.', array('status' => 502));
    $info = (array) $st['info'];
    if (strtoupper((string) (isset($info['currency']) ? $info['currency'] : '')) !== 'EUR') return new WP_Error('fio_cur', 'Účet k tomuto tokenu nie je v eurách, denník počíta len s eurami.', array('status' => 502));
    $list = isset($st['transactionList']['transaction']) ? (array) $st['transactionList']['transaction'] : array();
    $out = array();
    foreach ($list as $t) {
        $c = function ($n) use ($t) { return isset($t['column' . $n]['value']) ? $t['column' . $n]['value'] : ''; };
        $s = function ($n) use ($c) { return trim(preg_replace('/\s+/u', ' ', (string) $c($n))); };
        $id = preg_replace('/\D/', '', (string) $c(22)); $date = arsp_fio_date($c(0)); $am = round((float) $c(1), 2);
        /* neúplný pohyb nesmie ticho chýbať – celé sťahovanie sa zastaví s chybou */
        if ($id === '' || $date === '' || !is_numeric($c(1))) return new WP_Error('fio_data', 'Banka poslala pohyb, ktorý sa nedá prečítať. Dajte o tom vedieť správcovi aplikácie.', array('status' => 502));
        if ($am == 0) continue;
        $acc = $s(2); $bc = $s(3); $sym = function ($n) use ($s) { return ltrim($s($n), '0'); };
        $msg = $s(16) !== '' ? $s(16) : ($s(25) !== '' ? $s(25) : $s(7));
        $out[] = array('id' => $id, 'date' => $date, 'amount' => abs($am), 'type' => $am > 0 ? 'prijem' : 'vydavok',
            'bank' => array_filter(array('name' => $s(10), 'acc' => $acc !== '' && $bc !== '' && !preg_match('/^[A-Z]{2}\d\d/i', $acc) ? $acc . '/' . $bc : $acc,
                'vs' => $sym(5), 'ks' => $sym(4), 'ss' => $sym(6), 'msg' => $msg, 'kind' => $s(8)), 'strlen'));
    }
    usort($out, function ($a, $b) { return strcmp($a['date'], $b['date']) ?: strnatcmp($a['id'], $b['id']); });
    return array($info, $out);
}

/** Stiahne nové pohyby a zapíše ich. Vráti array(added, matched, pending) alebo WP_Error. */
function arsp_fio_sync() {
    global $wpdb;
    $tok = arsp_fio_token();
    if ($tok === '') return new WP_Error('fio_off', 'Sťahovanie z banky nie je nastavené.', array('status' => 400));
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_fio', 0)")) return arsp_fio_err(409);
    try {
        wp_cache_delete('arsp_fio_state', 'options');
        $s = arsp_fio_state(); $now = time();
        if (!empty($s['last_try']) && $now - (int) $s['last_try'] < 31) return arsp_fio_err(409);
        $today = arsp_fio_today();
        $from = !empty($s['from']) ? $s['from'] : $today;
        if ($from > $today) return array('added' => 0, 'matched' => 0, 'pending' => 0, 'later' => $from);
        /* už stiahnuté obdobie sa číta znova len 10 dní dozadu (banka občas doplní pohyb neskôr) */
        $start = $from;
        if (!empty($s['covered']) && $s['covered'] <= $from && !empty($s['last_ok'])) $start = max($from, wp_date('Y-m-d', (int) $s['last_ok'] - 10 * 86400, new DateTimeZone('Europe/Bratislava')));
        arsp_fio_state_set(array('last_try' => $now));
        $res = wp_remote_get(ARSP_FIO_URL . 'periods/' . rawurlencode($tok) . '/' . $start . '/' . $today . '/transactions.json', array('timeout' => 40, 'redirection' => 0));
        $code = is_wp_error($res) ? 0 : (int) wp_remote_retrieve_response_code($res);
        $p = $code === 200 ? arsp_fio_parse(wp_remote_retrieve_body($res)) : arsp_fio_err($code);
        if (is_wp_error($p)) {
            if ($p->get_error_code() !== 'fio_wait') arsp_fio_state_set(array('err' => $p->get_error_message()));
            return $p;
        }
        $r = arsp_fio_process($p[1], $from);
        if (is_wp_error($r)) { arsp_fio_state_set(array('err' => $r->get_error_message())); return $r; }
        arsp_fio_state_set(array('covered' => $from, 'last_ok' => $now, 'err' => '', 'iban' => (string) (isset($p[0]['iban']) ? $p[0]['iban'] : ''),
            'balance' => isset($p[0]['closingBalance']) ? round((float) $p[0]['closingBalance'], 2) : null));
        return $r;
    } finally {
        $wpdb->query("SELECT RELEASE_LOCK('arsp_fio')");
    }
}

/* ------------------------------------------------------- zápis do denníka */
/** Zápis záznamu; $new = len ak taký riadok ešte nie je (ani zmazaný). Vráti, či sa zapísalo. */
function arsp_fio_put($col, $id, $data, $new = true, $deleted = 0) {
    global $wpdb; $t = arsp_table();
    $upd = arsp_now_ms();
    $json = $deleted ? '{}' : wp_json_encode((object) $data, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    if ($new) return (bool) $wpdb->query($wpdb->prepare("INSERT IGNORE INTO $t (col,id,data,updated,deleted) VALUES (%s,%s,%s,%d,%d)", $col, $id, $json, $upd, $deleted));
    $cur = (int) $wpdb->get_var($wpdb->prepare("SELECT updated FROM $t WHERE col=%s AND id=%s", $col, $id));
    if ($cur >= $upd) $upd = $cur + 1;
    return false !== $wpdb->replace($t, array('col' => $col, 'id' => $id, 'data' => $json, 'updated' => $upd, 'deleted' => $deleted), array('%s', '%s', '%s', '%d', '%d'));
}
function arsp_fio_row($col, $id) {
    global $wpdb; $t = arsp_table();
    $r = $wpdb->get_row($wpdb->prepare("SELECT data,deleted FROM $t WHERE col=%s AND id=%s", $col, $id), ARRAY_A);
    if (!$r || $r['deleted']) return null;
    $d = json_decode($r['data'], true); return is_array($d) ? $d : null;
}

/** Môže byť platba $x z denníka tým istým pohybom $m? 'day' ten istý deň · 'sure' do 3 dní · 'maybe' do 20 dní alebo plánovaná · '' nie */
function arsp_fio_like($m, $x) {
    if (!empty($x['fioId']) || (!empty($x['account']) && $x['account'] !== 'banka') || (isset($x['state']) && $x['state'] === 'barter')) return '';
    if ((!empty($x['type']) ? $x['type'] : 'vydavok') !== $m['type'] || !isset($x['amount']) || abs((float) $x['amount'] - $m['amount']) > 0.004) return '';
    if (empty($x['date']) || (isset($x['paid']) && $x['paid'] === false)) return 'maybe';
    $n = arsp_fio_days($x['date'], $m['date']);
    return $n === 0 ? 'day' : ($n <= ARSP_FIO_SURE_DAYS ? 'sure' : ($n <= ARSP_FIO_MAYBE_DAYS ? 'maybe' : ''));
}

/** Kontakt s rovnakým číslom účtu (len ak je práve jeden). */
function arsp_fio_contact($acc, $contacts) {
    $norm = function ($v) {   /* IBAN aj „predčíslie-číslo/banka“ → banka + 16 číslic */
        $v = strtoupper(preg_replace('/\s+/', '', (string) $v));
        if (preg_match('/^(?:SK|CZ)\d\d(\d{4})(\d{16})$/', $v, $m)) return $m[1] . $m[2];
        if (preg_match('~^(?:(\d{1,6})-)?(\d{1,10})/(\d{4})$~', $v, $m)) return $m[3] . str_pad($m[1], 6, '0', STR_PAD_LEFT) . str_pad($m[2], 10, '0', STR_PAD_LEFT);
        return $v;
    };
    $a = $norm($acc); if (strlen($a) < 10) return '';
    $hit = array();
    foreach ($contacts as $id => $c) if (!empty($c['iban']) && $norm($c['iban']) === $a) $hit[] = (string) $id;
    return count($hit) === 1 ? $hit[0] : '';
}

/** Nová platba v denníku z pohybu banky. */
function arsp_fio_tx($m, $contacts, $n = 0) {
    $b = $m['bank']; $ct = isset($b['acc']) ? arsp_fio_contact($b['acc'], $contacts) : '';
    $name = isset($b['name']) ? $b['name'] : ''; $msg = isset($b['msg']) ? $b['msg'] : '';
    $desc = $msg !== '' && $name !== '' && !$ct && $msg !== $name ? $name . ' – ' . $msg : ($msg !== '' ? $msg : ($name !== '' ? $name : (isset($b['kind']) ? $b['kind'] : 'Pohyb na účte')));
    $t = arsp_now_ms() + $n;
    $d = array('type' => $m['type'], 'amount' => $m['amount'], 'date' => $m['date'], 'account' => 'banka', 'state' => 'kryte', 'paid' => true,
        'desc' => $desc, 'fioId' => $m['id'], 'bank' => $b, 'createdAt' => $t, 'updatedAt' => $t);
    if ($ct) $d['contactId'] = $ct;
    if ($m['type'] === 'vydavok' && isset($b['kind']) && preg_match('/poplat/iu', $b['kind'])) $d['category'] = 'Bankové poplatky';
    return $d;
}

/** Spracuje pohyby z banky (pozri úvod súboru). */
function arsp_fio_process($moves, $from) {
    global $wpdb; $t = arsp_table();
    $rows = $wpdb->get_results("SELECT col,id,data,deleted FROM $t WHERE col IN ('transactions','bankMoves','contacts')", ARRAY_A);
    if (!is_array($rows) || $wpdb->last_error) return new WP_Error('fio_db', 'Databáza neodpovedala, platby sa nezapísali. Skúsi sa to znova samo.', array('status' => 500));
    $done = array(); $L = array(); $wait = array(); $contacts = array();
    foreach ($rows as $r) {
        $d = $r['deleted'] ? array() : json_decode($r['data'], true); if (!is_array($d)) $d = array();
        if ($r['col'] === 'contacts') { if (!$r['deleted']) $contacts[$r['id']] = $d; continue; }
        if (strpos($r['id'], 'fio_') === 0) $done[substr($r['id'], 4)] = true;
        if ($r['deleted']) continue;
        if ($r['col'] === 'bankMoves') { $wait[] = $d; continue; }
        if (!empty($d['fioId'])) $done[$d['fioId']] = true; else $L[$r['id']] = $d;
    }
    $new = array();
    foreach ($moves as $m) if (!isset($done[$m['id']]) && $m['date'] >= $from) $new[$m['id']] = $m;
    $link = array();
    foreach (array(array('day'), array('day', 'sure')) as $lv) {   /* najprv ten istý deň, potom do 3 dní – vždy len jednoznačná dvojica */
        $byM = array(); $byX = array();
        foreach ($new as $mid => $m) { if (isset($link[$mid])) continue;
            foreach ($L as $xid => $x) if (in_array(arsp_fio_like($m, $x), $lv, true)) { $byM[$mid][] = $xid; $byX[$xid][] = $mid; } }
        foreach ($byM as $mid => $xs) {
            if (count($xs) !== 1 || count($byX[$xs[0]]) !== 1) continue;
            $x = $L[$xs[0]]; $ok = true;
            foreach ($wait as $w) if (arsp_fio_like($w, $x) !== '') $ok = false;   /* na tú istú platbu už čaká iný pohyb */
            if (count($lv) > 1) foreach ($L as $yid => $y) if ($yid !== $xs[0] && arsp_fio_like($new[$mid], $y) !== '') $ok = false;   /* iný deň a k tomu ďalšia možnosť → rozhodne človek */
            if ($ok) $link[$mid] = $xs[0];
        }
        foreach ($link as $xid) unset($L[$xid]);
    }
    $out = array('added' => 0, 'matched' => 0, 'pending' => 0); $n = 0;
    foreach ($new as $mid => $m) {
        if (isset($link[$mid])) { if (arsp_fio_link($m, $link[$mid], 0)) { $out['matched']++; continue; } }
        $maybe = isset($link[$mid]);
        foreach ($L as $x) if (arsp_fio_like($m, $x) !== '') { $maybe = true; break; }
        if ($maybe) { $w = $m; unset($w['id']); $w['fioId'] = $m['id']; $w['createdAt'] = $w['updatedAt'] = arsp_now_ms(); $ok = arsp_fio_put('bankMoves', 'fio_' . $mid, $w); if ($ok) $out['pending']++; }
        else { $ok = arsp_fio_put('transactions', 'fio_' . $mid, arsp_fio_tx($m, $contacts, $n++)); if ($ok) $out['added']++; }
        if (!$ok && $wpdb->last_error) return new WP_Error('fio_db', 'Niektoré platby sa nepodarilo zapísať. Skúsi sa to znova samo.', array('status' => 500));
    }
    return $out;
}

/** Spáruje pohyb s platbou v denníku: údaje platby ostanú, pribudne len väzba na banku (pri plánovanej aj dátum zaplatenia). */
function arsp_fio_link($m, $xid, $uid) {
    $x = arsp_fio_row('transactions', $xid);
    if ($x === null || arsp_fio_like($m, $x) === '') return false;
    $x['fioId'] = $m['id']; $x['bank'] = $m['bank'];
    if (empty($x['date']) || (isset($x['paid']) && $x['paid'] === false)) {
        $x['date'] = $m['date']; $x['paid'] = true;
        if (isset($x['state']) && $x['state'] === 'nevybavene') $x['state'] = 'kryte';
    }
    if ($uid) { $x['updatedAt'] = arsp_now_ms(); $x['updatedBy'] = arsp_user_id_str($uid); }
    if (!arsp_fio_put('transactions', $xid, $x, false)) return false;
    arsp_fio_put('bankMoves', 'fio_' . $m['id'], null, false, 1);   /* značka „spracované“ – platí aj po zmazaní platby */
    return true;
}

/** Rozhodnutie človeka o čakajúcom pohybe: link (je to platba $xid) · new (nová platba) · skip (nezapisovať). */
function arsp_fio_resolve($id, $act, $xid) {
    global $wpdb;
    $gone = new WP_Error('fio_gone', 'Tento pohyb už niekto vybavil.', array('status' => 409));
    if (!(int) $wpdb->get_var("SELECT GET_LOCK('arsp_fio', 10)")) return new WP_Error('fio_busy', 'Práve sa sťahuje z banky. Skúste to o chvíľu.', array('status' => 409));
    try {
        $w = arsp_fio_row('bankMoves', $id);
        if ($w === null || empty($w['fioId'])) return $gone;
        $m = array('id' => $w['fioId'], 'date' => $w['date'], 'amount' => (float) $w['amount'], 'type' => $w['type'], 'bank' => (array) $w['bank']);
        if ($act === 'link') {
            if (!arsp_fio_link($m, $xid, get_current_user_id())) return new WP_Error('fio_nolink', 'Platba sa medzitým zmenila a s týmto pohybom už nesedí.', array('status' => 409));
            return true;
        }
        if ($act === 'new') {
            $by = arsp_acc_all_docs();
            $d = arsp_fio_tx($m, isset($by['contacts']) ? $by['contacts'] : array());
            $d['createdBy'] = $d['updatedBy'] = arsp_user_id_str(get_current_user_id());
            if (!arsp_fio_put('transactions', 'fio_' . $m['id'], $d)) return new WP_Error('fio_db', 'Platbu sa nepodarilo zapísať. Skúste to znova.', array('status' => 500));
        }
        arsp_fio_put('bankMoves', $id, null, false, 1);
        return true;
    } finally {
        $wpdb->query("SELECT RELEASE_LOCK('arsp_fio')");
    }
}

/* ------------------------------------------------------- aplikácia */
/** Pre aplikáciu: null = nie je nastavené alebo človek nemá Financie; token sa neposiela. */
function arsp_fio_app() {
    if (arsp_fio_token() === '' || !arsp_acc_can('financie', 1) || arsp_acc_scope() !== null) return null;
    $s = arsp_fio_state();
    return array('at' => !empty($s['last_ok']) ? (int) $s['last_ok'] * 1000 : 0, 'err' => (string) (isset($s['err']) ? $s['err'] : ''));
}
add_action('rest_api_init', function () {
    $perm = function () { return current_user_can(ARSP_CAP) && arsp_acc_can('financie', 2) && arsp_acc_scope() === null; };
    register_rest_route('arsp/v1', '/fio/sync', array('methods' => 'POST', 'permission_callback' => $perm, 'callback' => function () {
        $r = arsp_fio_sync();
        return is_wp_error($r) ? $r : array_merge($r, array('state' => arsp_fio_app()));
    }));
    register_rest_route('arsp/v1', '/fio/resolve', array('methods' => 'POST', 'permission_callback' => $perm, 'callback' => function (WP_REST_Request $q) {
        $id = (string) $q->get_param('id'); $act = (string) $q->get_param('act'); $xid = (string) $q->get_param('tx');
        if (!arsp_valid_id($id) || !in_array($act, array('link', 'new', 'skip'), true) || ($act === 'link' && !arsp_valid_id($xid))) return new WP_Error('invalid_argument', 'Neplatná požiadavka', array('status' => 400));
        $r = arsp_fio_resolve($id, $act, $xid);
        return is_wp_error($r) ? $r : array('ok' => true);
    }));
});

/* ------------------------------------------------------- administrácia (Ars Preuge → Banka) */
function arsp_admin_page_banka() {
    if (!current_user_can('manage_options')) return;
    arsp_admin_top('Banka', 'Pohyby na účte vo Fio banke sa raz za hodinu stiahnu do peňažného denníka.');
    $on = arsp_fio_token() !== ''; $s = arsp_fio_state(); $tz = new DateTimeZone('Europe/Bratislava');
    if (isset($_GET['arsp_fio'])) {
        $m = sanitize_key($_GET['arsp_fio']);
        $txt = array('saved' => array('success', 'Uložené.'), 'removed' => array('success', 'Token je odstránený, sťahovanie je vypnuté. Už stiahnuté platby ostali.'), 'bad' => array('error', 'Toto nevyzerá ako token z Fio banky (má 64 písmen a číslic). Nič sa neuložilo.'), 'date' => array('error', 'Vyberte dátum, od ktorého sťahovať. Nič sa neuložilo.'));
        if (isset($txt[$m])) echo '<div class="notice notice-' . $txt[$m][0] . '"><p>' . esc_html($txt[$m][1]) . '</p></div>';
        elseif ($m === 'done') { $msg = get_transient('arsp_fio_msg_' . get_current_user_id()); if (is_array($msg)) echo '<div class="notice notice-' . ($msg[0] ? 'success' : 'error') . '"><p>' . esc_html($msg[1]) . '</p></div>'; }
    }
    echo '<div class="arsp-card"><h2>Stav</h2><p><span class="arsp-status"><span class="arsp-dot' . ($on && empty($s['err']) && !empty($s['last_ok']) ? ' ok' : '') . '"></span>'
        . (!$on ? 'Token nie je nastavený' : (!empty($s['err']) ? 'Sťahovanie zlyhalo' : (!empty($s['last_ok']) ? 'Sťahovanie funguje' : 'Zatiaľ sa nesťahovalo'))) . '</span></p>';
    if ($on && !empty($s['err'])) echo '<p>' . esc_html($s['err']) . '</p>';
    if ($on && !empty($s['last_ok'])) echo '<table class="arsp-facts"><tr><th>Naposledy</th><td>' . esc_html(wp_date('j. n. Y H:i', (int) $s['last_ok'], $tz)) . '</td></tr>'
        . (!empty($s['iban']) ? '<tr><th>Účet</th><td>' . esc_html(trim(chunk_split($s['iban'], 4, ' '))) . '</td></tr>' : '')
        . (isset($s['balance']) ? '<tr><th>Zostatok v banke</th><td>' . esc_html(number_format((float) $s['balance'], 2, ',', ' ')) . ' €</td></tr>' : '') . '</table>';
    echo '</div>';
    $act = esc_url(admin_url('admin-post.php'));
    echo '<div class="arsp-card"><h2>Nastavenie</h2><ol><li>V internetbankingu Fio otvorte <b>Nastavenia → API</b> a pridajte nový token k účtu združenia.</li>'
        . '<li>Ako právo zvoľte <b>len sledovanie účtu</b>, nie zadávanie platobných príkazov.</li><li>Zapnite automatické predlžovanie platnosti. Token platí najviac 180 dní a predĺži sa vždy, keď sa do banky prihlásite.</li>'
        . '<li>Token potvrďte, vložte ho sem a uložte. Funguje asi po 5 minútach.</li></ol>';
    echo '<form method="post" action="' . $act . '">'; wp_nonce_field('arsp_fio');
    echo '<input type="hidden" name="action" value="arsp_fio"><table class="form-table" role="presentation"><tbody>'
        . '<tr><th><label for="arsp-fio-t">Token</label></th><td><input type="password" id="arsp-fio-t" name="token" autocomplete="off" class="regular-text" placeholder="' . ($on ? 'uložený – vyplňte len pri výmene' : '') . '"><p class="description">Uloží sa len na tomto serveri. V aplikácii ani v zálohe nie je.</p></td></tr>'
        . '<tr><th><label for="arsp-fio-d">Sťahovať od</label></th><td><input type="date" id="arsp-fio-d" name="from" required value="' . esc_attr(!empty($s['from']) ? $s['from'] : '') . '"><p class="description">Najlepšie deň, od ktorého platby ešte nemáte zapísané ručne. Pohyby staršie ako 90 dní banka vydá len po odomknutí v internetbankingu.</p></td></tr></tbody></table>';
    echo '<div class="arsp-row"><button class="button button-primary" name="arsp_do" value="save">Uložiť</button>';
    if ($on) echo '<button class="button" name="arsp_do" value="sync" formnovalidate>Stiahnuť teraz</button><button class="button" name="arsp_do" value="remove" formnovalidate onclick="return confirm(\'Odstrániť token a vypnúť sťahovanie?\')">Odstrániť token</button>';
    echo '</div></form></div></div>';
}
add_action('admin_post_arsp_fio', function () {
    if (!current_user_can('manage_options')) wp_die('Forbidden');
    check_admin_referer('arsp_fio');
    $do = sanitize_key(isset($_POST['arsp_do']) ? $_POST['arsp_do'] : 'save'); $back = admin_url('admin.php?page=arsp-banka');
    $go = function ($m) use ($back) { wp_safe_redirect(add_query_arg('arsp_fio', $m, $back)); exit; };
    if ($do === 'remove') { delete_option('arsp_fio_token'); wp_clear_scheduled_hook('arsp_fio_cron'); arsp_fio_state_set(array('err' => '')); $go('removed'); }
    if ($do === 'sync') {
        $r = arsp_fio_sync();
        set_transient('arsp_fio_msg_' . get_current_user_id(), is_wp_error($r) ? array(0, $r->get_error_message())
            : array(1, !empty($r['later']) ? 'Sťahovať sa začne od zvoleného dátumu.' : sprintf('Stiahnuté. Nové platby: %d, spárované so zapísanými: %d, čakajú na potvrdenie: %d.', $r['added'], $r['matched'], $r['pending'])), 300);
        $go('done');
    }
    $tok = trim((string) wp_unslash(isset($_POST['token']) ? $_POST['token'] : '')); $from = (string) wp_unslash(isset($_POST['from']) ? $_POST['from'] : '');
    if ($tok !== '' && !preg_match('/^[A-Za-z0-9]{40,100}$/', $tok)) $go('bad');
    if (!arsp_fio_valid_date($from)) $go('date');
    if ($tok !== '') update_option('arsp_fio_token', $tok, false);
    arsp_fio_state_set(array('from' => $from, 'err' => ''));
    $go('saved');
});
