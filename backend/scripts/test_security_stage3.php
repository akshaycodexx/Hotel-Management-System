<?php
/**
 * Advanced Security Test — Stage 3:
 * Verifies FileSystem Path Traversal / Sensitive Dir / Dotfile Blocking,
 * Webhook Secret Auth, CORS X-Session-Token Support, Security Headers, and Password Policy.
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

use App\Core\Auth;
use App\Core\Database;

$port = 18103;
$baseUrl = "http://127.0.0.1:{$port}/api";
$publicDir = BASE_PATH . DIRECTORY_SEPARATOR . 'public';
$nul = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';

$proc = proc_open(
    sprintf('php -S 127.0.0.1:%d -t %s', $port, escapeshellarg($publicDir)),
    [0 => ['file', $nul, 'r'], 1 => ['file', $nul, 'w'], 2 => ['file', $nul, 'w']],
    $pipes
);
if (!is_resource($proc)) { echo "[FATAL] Could not start server.\n"; exit(1); }

$ready = false;
for ($i = 0; $i < 30; $i++) {
    $fp = @fsockopen('127.0.0.1', $port, $e1, $e2, 0.2);
    if ($fp) { fclose($fp); $ready = true; break; }
    usleep(150000);
}
if (!$ready) { proc_terminate($proc); echo "[FATAL] Server timeout.\n"; exit(1); }

function req3(string $method, string $url, ?string $bearer = null, ?array $body = null, array $extraHeaders = []): array
{
    $headers = array_merge(['Accept: application/json', 'Content-Type: application/json'], $extraHeaders);
    if ($bearer) $headers[] = "Authorization: Bearer {$bearer}";
    $opts = ['http' => ['method' => $method, 'header' => implode("\r\n", $headers) . "\r\n", 'ignore_errors' => true, 'timeout' => 10]];
    if ($body !== null) $opts['http']['content'] = json_encode($body);
    $raw = @file_get_contents($url, false, stream_context_create($opts));
    $status = 0;
    $respHeaders = [];
    foreach ($http_response_header ?? [] as $h) {
        if (preg_match('/^HTTP\/\S+\s+(\d{3})/', $h, $m)) $status = (int) $m[1];
        elseif (str_contains($h, ':')) {
            [$k, $v] = explode(':', $h, 2);
            $respHeaders[strtolower(trim($k))] = trim($v);
        }
    }
    return ['status' => $status, 'headers' => $respHeaders, 'json' => $raw ? json_decode($raw, true) : null];
}

$passed = 0; $failed = 0;
function ok3(bool $cond, string $msg, ?array $dbg = null): void
{
    global $passed, $failed;
    if ($cond) { $passed++; echo "  [PASS] {$msg}\n"; }
    else { $failed++; echo "  [FAIL] {$msg} " . ($dbg ? json_encode($dbg) : '') . "\n"; }
}

echo "=================================================================\n";
echo "  Stage 3 Security Verification (FS, Webhooks, CORS, Headers, PW)\n";
echo "=================================================================\n\n";

$db = Database::getInstance();

try {
    $sa = $db->fetchOne("SELECT TOP 1 id, username, token_version FROM dbo.users WHERE role = 'SuperAdmin' AND is_active = 1");
    $saJwt = Auth::generateToken(['id' => $sa['id'], 'name' => $sa['username'], 'role' => 'SuperAdmin', 'is_super_user' => true, 'tenant_id' => null, 'token_version' => (int) ($sa['token_version'] ?? 1)])['token'];

    $admin = $db->fetchOne("SELECT TOP 1 id, username, tenant_id, token_version FROM dbo.users WHERE role = 'Admin' AND is_active = 1");
    $adminJwt = Auth::generateToken(['id' => $admin['id'], 'name' => $admin['username'], 'role' => 'Admin', 'is_super_user' => true, 'tenant_id' => $admin['tenant_id'], 'token_version' => (int) ($admin['token_version'] ?? 1)])['token'];

    // 1. FileSystem Security
    echo "[1] FileSystemController Path Traversal & Sensitive Dir Blocking\n";
    ok3(req3('GET', "{$baseUrl}/superadmin/fs/browse")['status'] === 401, 'Anon /fs/browse -> 401');
    ok3(req3('GET', "{$baseUrl}/superadmin/fs/browse", $adminJwt)['status'] === 403, 'Restaurant Admin /fs/browse -> 403');
    ok3(req3('GET', "{$baseUrl}/superadmin/fs/browse?path=" . urlencode('C:\\Windows'), $saJwt)['status'] === 403, 'SuperAdmin C:\\Windows -> 403 Blocked');
    ok3(req3('GET', "{$baseUrl}/superadmin/fs/browse?path=" . urlencode('C:\\Windows\\System32'), $saJwt)['status'] === 403, 'SuperAdmin C:\\Windows\\System32 -> 403 Blocked');
    ok3(req3('GET', "{$baseUrl}/superadmin/fs/browse?path=" . urlencode('C:\\Users\\..\\Windows'), $saJwt)['status'] === 422, 'Traversal (..) path -> 422 Blocked');
    ok3(req3('GET', "{$baseUrl}/superadmin/fs/browse?path=" . urlencode('\\\\127.0.0.1\\c$'), $saJwt)['status'] === 422, 'UNC network share path -> 422 Blocked');

    $rBackend = req3('GET', "{$baseUrl}/superadmin/fs/browse?path=" . urlencode(BASE_PATH), $saJwt);
    $fileNames = array_column($rBackend['json']['data']['files'] ?? [], 'name');
    $folderNames = array_column($rBackend['json']['data']['folders'] ?? [], 'name');
    ok3($rBackend['status'] === 200, 'SuperAdmin browsing valid dir -> 200 OK');
    ok3(!in_array('.env', $fileNames, true), 'Dotfiles (.env) hidden from filesystem listings');
    ok3(!in_array('.git', $folderNames, true), 'Sensitive folders (.git) hidden from filesystem listings');

    // 2. Webhook Auth
    echo "\n[2] BUSY Webhook Authentication\n";
    ok3(req3('POST', "{$baseUrl}/busy/webhook", null, ['message_type' => 'price_change', 'payload' => []])['status'] === 401, 'Webhook without secret -> 401');
    ok3(req3('POST', "{$baseUrl}/busy/webhook", null, ['message_type' => 'price_change', 'payload' => []], ['X-Webhook-Secret: wrong-secret'])['status'] === 401, 'Webhook with wrong secret -> 401');

    // 3. CORS & Security Headers
    echo "\n[3] CORS Preflight & Security Response Headers\n";
    $rOpt = req3('OPTIONS', "{$baseUrl}/sessions", null, null, ['Origin: http://localhost:5173']);
    ok3(str_contains(strtolower($rOpt['headers']['access-control-allow-headers'] ?? ''), 'x-session-token'), 'CORS allows X-Session-Token header', $rOpt['headers']);
    ok3(($rOpt['headers']['x-content-type-options'] ?? '') === 'nosniff', 'X-Content-Type-Options: nosniff present');
    ok3(($rOpt['headers']['x-frame-options'] ?? '') === 'DENY', 'X-Frame-Options: DENY present');

    // 4. Password Policy (>= 6 chars)
    echo "\n[4] Staff Password Policy Enforcement\n";
    $rShortPw = req3('PUT', "{$baseUrl}/superadmin/tenants/{$admin['tenant_id']}/users/{$admin['id']}", $saJwt, ['password' => '1234']);
    ok3($rShortPw['status'] === 422, 'Updating tenant user with 4-char password -> 422 Rejected', $rShortPw);
} finally {
    proc_terminate($proc);
    foreach ($pipes as $p) { if (is_resource($p)) fclose($p); }
    proc_close($proc);
}

echo "\n=================================================================\n";
echo "  STAGE 3 RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "=================================================================\n";
exit($failed > 0 ? 1 : 0);
