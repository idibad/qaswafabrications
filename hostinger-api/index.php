<?php
declare(strict_types=1);

// ============================================================================
// QASWA FABRICATIONS — HOSTINGER PHP 8.3 API ROUTER (/api/*)
// ============================================================================

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');

// CORS for local testing & same-origin production
$origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
if ($origin !== '') {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Headers: Authorization, Content-Type, X-Bridge-Token');
    header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
}
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/lib/core.php';
require_once __DIR__ . '/routes/public.php';
require_once __DIR__ . '/routes/auth_users.php';
require_once __DIR__ . '/routes/finance.php';
require_once __DIR__ . '/routes/operations.php';

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$uriPath = (string)(parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
$path = rtrim($uriPath, '/');
if ($path === '') $path = '/';

try {
    if (handle_public_routes($method, $path)) exit;
    if (handle_auth_users_routes($method, $path)) exit;
    if (handle_finance_routes($method, $path)) exit;
    if (handle_operations_routes($method, $path)) exit;
    json_response(['error' => "Route not found: $method $path"], 404);
} catch (Throwable $e) {
    json_response(['error' => 'Server error: ' . $e->getMessage()], 500);
}
