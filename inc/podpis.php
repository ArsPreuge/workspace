<?php
/**
 * Vlastný podpis do zmluvy (od 2.3.80, želanie majiteľa) – obrázok podpisu patrí jednému účtu vo WordPresse a server ho vydá len jemu.
 * Uložený je pri účte (user meta `arsp_podpis`), nie v dátach Workspacu: nie je v zálohe, na Google Disku ani v uloženom znení zmluvy.
 * Zmluvu za združenie podpisuje štatutár, preto ho môže mať len administrátor.
 */
if (!defined('ABSPATH')) exit;

/* '' = v poriadku, inak čo je zle */
function arsp_podpis_bad($img) {
    if (!is_string($img) || strpos($img, 'data:image/png;base64,') !== 0) return 'Podpis musí byť obrázok.';
    if (strlen($img) > 600000) return 'Obrázok podpisu je príliš veľký.';
    $b = base64_decode(substr($img, 22), true); $s = $b ? @getimagesizefromstring($b) : false;
    return !$s || $s[2] !== IMAGETYPE_PNG || $s[0] > 2000 || $s[1] > 2000 ? 'Obrázok podpisu sa nedá prečítať.' : '';
}
add_action('rest_api_init', function () {
    register_rest_route('arsp/v1', '/podpis', array(
        array('methods' => 'GET', 'permission_callback' => function () { return current_user_can(ARSP_CAP); },
            'callback' => function () {
                $can = current_user_can('manage_options');
                $r = new WP_REST_Response(array('can' => $can, 'img' => $can ? (string) get_user_meta(get_current_user_id(), 'arsp_podpis', true) : ''));
                $r->header('Cache-Control', 'no-store, private'); return $r;
            }),
        array('methods' => 'POST', 'permission_callback' => function () { return current_user_can(ARSP_CAP) && current_user_can('manage_options'); },
            'callback' => function (WP_REST_Request $r) {
                $img = $r->get_param('img'); $bad = arsp_podpis_bad($img); if ($bad) return new WP_Error('bad_image', $bad, array('status' => 400));
                update_user_meta(get_current_user_id(), 'arsp_podpis', $img);
                return array('ok' => (string) get_user_meta(get_current_user_id(), 'arsp_podpis', true) === $img);
            }),
    ));
});
