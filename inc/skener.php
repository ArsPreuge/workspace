<?php
/* Skener dokumentov (od 2.3.84) na adrese /workspace/skener – stránka z app/skener/. Od 2.3.85 ju otvára aj Workspace
   v ráme cez ikonku „+“ pri dokumentoch (app/js/64-pridat-dokument.js). Fotky sa spracúvajú len v telefóne; na server ide až hotový súbor, keď ho človek uloží do Workspacu. */
if (!defined('ABSPATH')) exit;

function arsp_skener_is($uri) {
    return (bool) preg_match('~/' . ARSP_SLUG . '/skener/?(?:\?.*)?$~', (string) $uri);
}

/** Stránka skenera. $url = cesta k priečinku app/skener/, $spat = kam vedie krížik. */
function arsp_skener_html($url, $spat) {
    $html = file_get_contents(ARSP_DIR . 'app/skener/index.html');
    $v = '?v=' . ARSP_VER;
    $cfg = '<script>window.SKENER=' . json_encode(array('url' => $url, 'v' => ARSP_VER, 'spat' => $spat), JSON_HEX_TAG | JSON_HEX_AMP) . ';</script>' . "\n";
    return strtr($html, array(
        'href="skener.css"' => 'href="' . htmlspecialchars($url . 'skener.css' . $v, ENT_QUOTES) . '"',
        '<script src="skener.js">' => $cfg . '<script src="' . htmlspecialchars($url . 'skener.js' . $v, ENT_QUOTES) . '">',
        '</title>' => '</title>' . "\n" . '<link rel="apple-touch-icon" href="' . htmlspecialchars($url . 'ikona-180.png', ENT_QUOTES) . '">',
    ));
}
