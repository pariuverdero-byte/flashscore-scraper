/**
 * PariuVerde – live signal totals for the monthly results video.
 * Installed through Code Snippets by .github/workflows/deploy-live-month-summary.yml;
 * intentionally contains no opening PHP tag. Reads the history kept by the
 * "PariuVerde Live Calibration" plugin and reuses its helpers.
 */
add_action('rest_api_init', function () {
    register_rest_route('pv-live-calibration/v1', '/month-summary', [
        'methods' => 'GET',
        'permission_callback' => function () { return current_user_can('manage_options'); },
        'args' => [
            'month' => ['required' => true, 'validate_callback' => function ($value) {
                return is_string($value) && preg_match('/^\d{4}-(?:0[1-9]|1[0-2])$/D', $value);
            }],
            'site' => ['required' => true, 'validate_callback' => function ($value) {
                return in_array($value, ['pariuverde.ro', 'greenbettips.com'], true);
            }],
        ],
        'callback' => 'pv_month_summary_response',
    ]);
});

function pv_month_summary_response($request) {
    if (!function_exists('pv_cal_read') || !function_exists('pv_cal_summary') || !function_exists('pv_cal_local')) {
        return new WP_Error('pv_plugin_missing', 'Pluginul de calibrare live nu este activ.', ['status' => 503]);
    }
    $history = pv_cal_read('history.json');
    if (!is_array($history) || !is_array($history['records'] ?? null)) {
        return new WP_Error('pv_history_missing', 'Jurnal indisponibil.', ['status' => 503]);
    }
    $month = $request->get_param('month');
    $site = $request->get_param('site');
    $rows = array_values(array_filter($history['records'], function ($row) use ($month, $site) {
        return ($row['site'] ?? '') === $site && pv_cal_local($row['firstSeenAt'] ?? '', 'Y-m') === $month;
    }));
    // A signal that disappears and reappears is logged as several visibility
    // intervals. Count each match + market + line once, by its first interval.
    usort($rows, function ($a, $b) { return strcmp($a['firstSeenAt'] ?? '', $b['firstSeenAt'] ?? ''); });
    $unique = [];
    foreach ($rows as $row) {
        $key = implode('|', [$row['matchId'] ?? '', $row['market'] ?? '', (string) ($row['line'] ?? '')]);
        if (!isset($unique[$key])) $unique[$key] = $row;
    }
    $matches = array_unique(array_map(function ($row) { return $row['matchId'] ?? ''; }, $rows));
    return rest_ensure_response([
        'month' => $month,
        'site' => $site,
        'intervals' => count($rows),
        'match_count' => count($matches),
        'summary' => pv_cal_summary(array_values($unique)),
    ]);
}
