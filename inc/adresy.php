<?php
/**
 * Ars Preuge – vlastné adresy grantov, podujatí a projektov (od 2.2.6, želanie majiteľa): /workspace/granty/nove-sidlisko
 * V adrese je len názov; keď ho už niekto má, pridá sa číslo (nove-sidlisko-2). Adresa patrí svojmu záznamu natrvalo:
 *  - po premenovaní dostane záznam novú adresu a stará naň vedie ďalej,
 *  - adresa zmazaného alebo premenovaného záznamu sa už nikomu inému nedá, takže uložený odkaz nikdy nezačne viesť inam.
 * Option arsp_adresy = {kolekcia: {s: {adresa: [id, základ bez čísla]}, c: {id: adresa, ktorá sa ukazuje}}}. Nič sa z neho nemaže.
 */
if (!defined('ABSPATH')) exit;

/** sekcia v adrese => [kolekcia, obrazovka v aplikácii] (rovnaké ako ACT v app/js/30-kostra.js) */
function arsp_adr_secs() { return array('granty' => array('grants', 'grant'), 'podujatia' => array('events', 'podujatie'), 'projekty' => array('projects', 'projekt')); }
function arsp_adr_has($col) { return in_array($col, array('grants', 'events', 'projects'), true); }

/** názov → časť adresy: bez diakritiky, malé písmená, pomlčky, najviac 60 znakov (dlhší sa skráti na celé slovo) */
function arsp_adr_base($name) {
    $s = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower(remove_accents((string) $name, 'sk_SK'))), '-');
    if (strlen($s) > 60) { $s = substr($s, 0, 61); $s = trim(strpos($s, '-') !== false ? substr($s, 0, strrpos($s, '-')) : substr($s, 0, 60), '-'); }
    return $s;
}

/** Doplní adresy záznamom v $want ({kolekcia: {id: názov}}) – v poradí, v akom sú. Záznam bez názvu adresu ešte nemá. */
function arsp_adr_assign($want) {
    global $wpdb; $A = get_option('arsp_adresy', array()); $A = is_array($A) ? $A : array();
    $need = function ($A) use ($want) {
        $o = array(); foreach ($want as $col => $L) foreach ($L as $id => $name) {
            $b = arsp_adr_base($name); if ($b === '') continue;
            $cur = isset($A[$col]['c'][$id]) ? $A[$col]['c'][$id] : '';
            if ($cur === '' || $A[$col]['s'][$cur][1] !== $b) $o[] = array($col, (string) $id, $b);
        }
        return $o;
    };
    if (!$need($A)) return $A;
    $wpdb->get_var("SELECT GET_LOCK('arsp_adresy', 10)");   /* dvaja naraz nesmú dostať to isté číslo */
    wp_cache_delete('arsp_adresy', 'options'); $A = get_option('arsp_adresy', array()); $A = is_array($A) ? $A : array();
    foreach ($need($A) as $x) {
        list($col, $id, $b) = $x; $s = '';
        foreach (isset($A[$col]['s']) ? $A[$col]['s'] : array() as $k => $v) if ((string) $v[0] === $id && $v[1] === $b) { $s = (string) $k; break; }   /* vrátil sa k pôvodnému názvu */
        for ($n = 1; $s === ''; $n++) { $t = $n > 1 ? $b . '-' . $n : $b; if (!isset($A[$col]['s'][$t])) { $s = $t; $A[$col]['s'][$s] = array($id, $b); } }
        $A[$col]['c'][$id] = $s;
    }
    update_option('arsp_adresy', $A, false);
    $wpdb->query("SELECT RELEASE_LOCK('arsp_adresy')");
    return $A;
}

/** Všetky záznamy naraz: po aktualizácii pluginu, po obnove zo zálohy a pre istotu pri otvorení aplikácie. Najstarší s rovnakým názvom je bez čísla. */
function arsp_adr_all() {
    global $wpdb; $R = array();
    foreach ($wpdb->get_results('SELECT col,id,data FROM ' . arsp_table() . " WHERE deleted=0 AND col IN ('grants','events','projects')", ARRAY_A) as $r) {
        $d = json_decode($r['data'], true);
        $R[] = array($r['col'], (string) $r['id'], isset($d['name']) && is_scalar($d['name']) ? (string) $d['name'] : '', (float) (isset($d['createdAt']) && is_numeric($d['createdAt']) ? $d['createdAt'] : 0));
    }
    usort($R, function ($a, $b) { return $a[3] <=> $b[3] ?: strcmp($a[1], $b[1]); });
    $want = array(); foreach ($R as $r) $want[$r[0]][$r[1]] = $r[2];
    return arsp_adr_assign($want);
}
add_action('arsp_imported', 'arsp_adr_all');
add_action('arsp_doc_saved', function ($col, $id = '') {
    if (!arsp_adr_has($col)) return;
    $d = arsp_live_doc($col, $id); if ($d) arsp_adr_assign(array($col => array($id => isset($d['name']) && is_scalar($d['name']) ? $d['name'] : '')));
}, 10, 2);

/** Adresa, ktorá sa pri zázname ukazuje, alebo ''. */
function arsp_adr_get($col, $id) {
    if (!arsp_adr_has($col)) return '';
    $A = get_option('arsp_adresy', array());
    return isset($A[$col]['c'][$id]) ? (string) $A[$col]['c'][$id] : '';
}

/** Odkaz, s ktorým sa aplikácia otvára: {view, id}; id je null, keď taký záznam nie je alebo ho človek nesmie vidieť (nerozlišuje sa to). Inak null. */
function arsp_adr_link($uri) {
    $path = rawurldecode((string) wp_parse_url((string) $uri, PHP_URL_PATH));
    if (!preg_match('~/' . ARSP_SLUG . '/(granty|podujatia|projekty)/([A-Za-z0-9-]+)/?$~', $path, $m)) return null;
    $secs = arsp_adr_secs(); list($col, $view) = $secs[$m[1]]; $A = arsp_adr_all(); $k = strtolower($m[2]);
    $id = isset($A[$col]['s'][$k]) ? (string) $A[$col]['s'][$k][0] : ''; $d = $id !== '' ? arsp_live_doc($col, $id) : null; $ok = false;
    if ($d) foreach (arsp_acc_sync(array(array('c' => $col, 'i' => $id, 'u' => 1, 'x' => 0, 'd' => json_decode(wp_json_encode($d)))), false) as $r) if ($r['c'] === $col && (string) $r['i'] === $id && !$r['x'] && is_object($r['d']) && empty($r['d']->_stub)) $ok = true;
    return array('view' => $view, 'id' => $ok ? $id : null);
}
