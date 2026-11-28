<?php
/**
 * Comprehensive Automated Security & LLD Test Suite:
 * SuperAdmin Impersonation, RFC 8693 `act` JWT, Revocation, Multi-Tenant Isolation & Audit Trail
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

use App\Core\Auth;
use App\Core\Database;
use App\Services\AuditService;
use App\Services\AuthService;
use App\Services\TenantService;

$db = Database::getInstance();
$tenantService = new TenantService();
$authService = new AuthService();
$auditService = new AuditService();

$passed = 0;
$failed = 0;
$cleanupJtis = [];
$cleanupLogDetails = [];

function assertTrue(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}\n";
    }
}

echo "=================================================================\n";
echo "  Impersonation, Auth/JWT & Security Test Suite\n";
echo "=================================================================\n\n";

try {
    // ── Fetch SuperAdmin & 1 Active Tenant from DB ──
    $saRow = $db->fetchOne("SELECT TOP 1 id, username, role, is_active, token_version FROM dbo.users WHERE role = 'SuperAdmin' AND is_active = 1");
    if (!$saRow) {
        throw new RuntimeException("No active SuperAdmin user found in dbo.users.");
    }

    $tenant = $db->fetchOne("SELECT TOP 1 id, name, slug, status FROM dbo.tenants ORDER BY created_at ASC");
    if (!$tenant) {
        throw new RuntimeException("No tenant found in dbo.tenants.");
    }

    $tenantAdmin = $db->fetchOne(
        "SELECT TOP 1 id, username, role, is_active, tenant_id, token_version
         FROM dbo.users WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1",
        ['tid' => $tenant['id']]
    );

    echo "Using SuperAdmin: {$saRow['username']} ({$saRow['id']})\n";
    echo "Using Tenant:     {$tenant['name']} ({$tenant['id']}, status={$tenant['status']})\n\n";

    // ── TEST 1: Standard SuperAdmin Token Structure ──
    echo "[Test 1] Standard SuperAdmin JWT claims (jti, tv, token_type)\n";
    $saUser = [
        'id'            => $saRow['id'],
        'name'          => $saRow['username'],
        'role'          => 'SuperAdmin',
        'is_super_user' => true,
        'tenant_id'     => null,
        'tenant_slug'   => null,
        'tenant_name'   => null,
        'token_version' => (int) ($saRow['token_version'] ?? 1),
    ];
    $saTokenData = Auth::generateToken($saUser);
    $saPayload = Auth::verifyToken($saTokenData['token']);
    assertTrue(is_valid_uuid($saPayload['jti'] ?? null), 'SuperAdmin JWT contains valid UUID jti');
    assertTrue(($saPayload['token_type'] ?? '') === 'access', 'SuperAdmin JWT has token_type=access');
    assertTrue(isset($saPayload['tv']), 'SuperAdmin JWT contains token_version (tv)');

    Auth::reset();
    $resolvedSa = Auth::attempt($saTokenData['token']);
    assertTrue($resolvedSa !== null && $resolvedSa['role'] === 'SuperAdmin', 'Auth::attempt() resolves SuperAdmin cleanly');
    assertTrue(Auth::isSuperAdmin() && !Auth::isImpersonating(), 'Auth::isSuperAdmin() true and isImpersonating() false');

    // Generate a real restaurant Admin token (simulating live restaurant staff working on another PC)
    $restroAdminToken = null;
    if ($tenantAdmin) {
        $restroAdminToken = Auth::generateToken([
            'id'            => $tenantAdmin['id'],
            'name'          => $tenantAdmin['username'],
            'role'          => 'Admin',
            'is_super_user' => true,
            'tenant_id'     => $tenant['id'],
            'tenant_slug'   => $tenant['slug'],
            'tenant_name'   => $tenant['name'],
            'token_version' => (int) ($tenantAdmin['token_version'] ?? 1),
        ])['token'];
    }

    // ── TEST 2: Impersonate Restaurant ──
    echo "\n[Test 2] SuperAdmin Impersonates Restaurant (RFC 8693 act claim + short TTL)\n";
    Auth::reset();
    Auth::attempt($saTokenData['token']);
    $impRes = $tenantService->impersonate($tenant['id']);
    $impToken = $impRes['token'];
    $impPayload = Auth::verifyToken($impToken);
    $cleanupJtis[] = $impPayload['jti'] ?? '';

    assertTrue(!empty($impToken), 'Impersonation token issued');
    assertTrue(($impPayload['token_type'] ?? '') === 'impersonation', 'Impersonation JWT has token_type=impersonation');
    assertTrue(($impPayload['exp'] - $impPayload['iat']) <= 3600, 'Impersonation JWT has short TTL (<= 60 min)');
    assertTrue(($impPayload['act']['sub'] ?? '') === $saRow['id'], 'JWT act.sub matches SuperAdmin UUID');
    assertTrue(($impPayload['act']['role'] ?? '') === 'SuperAdmin', 'JWT act.role === SuperAdmin');
    assertTrue(($impPayload['act']['parent_jti'] ?? '') === $saPayload['jti'], 'JWT act.parent_jti linked to SuperAdmin session');

    // Authenticate with impersonation token
    Auth::reset();
    $impUser = Auth::attempt($impToken);
    assertTrue($impUser !== null, 'Auth::attempt() accepts impersonation JWT');
    assertTrue(Auth::isImpersonating() === true, 'Auth::isImpersonating() returns true');
    assertTrue(Auth::isSuperAdmin() === false, 'Auth::isSuperAdmin() returns false while impersonating');
    assertTrue(Auth::tenantId() === $tenant['id'], 'Auth::tenantId() strictly scoped to target restaurant');
    assertTrue((Auth::actor()['id'] ?? '') === $saRow['id'], 'Auth::actor() identifies acting SuperAdmin');

    // ── TEST 3: Nested Impersonation Blocked ──
    echo "\n[Test 3] Security Guards While Impersonating\n";
    $nestedBlocked = false;
    try {
        $tenantService->impersonate($tenant['id']);
    } catch (RuntimeException $e) {
        $nestedBlocked = ($e->getCode() === HTTP_FORBIDDEN);
    }
    assertTrue($nestedBlocked, 'Nested impersonation blocked with 403 Forbidden');

    // Password change blocked during impersonation
    $pwChangeBlocked = false;
    try {
        $authService->changePassword($impUser['id'], 'oldpass', 'newpass123');
    } catch (RuntimeException $e) {
        $pwChangeBlocked = ($e->getCode() === HTTP_FORBIDDEN);
    }
    assertTrue($pwChangeBlocked, 'Password change blocked during impersonation with 403 Forbidden');

    // ── TEST 4: Dual-Actor Audit Logging ──
    echo "\n[Test 4] Dual-Actor Audit Log Verification\n";
    $markerDetail = 'TEST_IMP_AUDIT_' . substr(generate_uuid(), 0, 8);
    $cleanupLogDetails[] = $markerDetail;
    $auditService->log('TEST_IMP_EVENT', $markerDetail);
    $logRow = $db->fetchOne(
        "SELECT TOP 1 performed_by, performed_by_name, tenant_id, metadata FROM dbo.audit_logs WHERE details = :d ORDER BY created_at DESC",
        ['d' => $markerDetail]
    );
    assertTrue($logRow !== null, 'Audit log row written during impersonation');
    assertTrue(($logRow['performed_by'] ?? '') === $saRow['id'], 'Audit performed_by records acting SuperAdmin UUID');
    assertTrue(str_contains((string) ($logRow['performed_by_name'] ?? ''), 'via SuperAdmin:'), 'Audit performed_by_name includes "(via SuperAdmin: ...)"');
    assertTrue(($logRow['tenant_id'] ?? '') === $tenant['id'], 'Audit tenant_id scoped to inspected restaurant');

    // ── TEST 5: Exit Impersonation + Immediate Revocation ──
    echo "\n[Test 5] Exit Impersonation -> Fresh SuperAdmin Token + Impersonation JTI Revoked\n";
    $exitRes = $tenantService->exitImpersonation();
    assertTrue(($exitRes['user']['role'] ?? '') === 'SuperAdmin', 'exitImpersonation() returns SuperAdmin user');
    assertTrue(!empty($exitRes['token']), 'exitImpersonation() issues fresh SuperAdmin token');

    // Reusing old impersonation token MUST fail!
    Auth::reset();
    $reusedImp = Auth::attempt($impToken);
    assertTrue($reusedImp === null, 'Revoked impersonation JWT immediately rejected by Auth::attempt()');

    // Fresh SuperAdmin token MUST succeed!
    Auth::reset();
    $restoredSa = Auth::attempt($exitRes['token']);
    assertTrue($restoredSa !== null && $restoredSa['role'] === 'SuperAdmin' && !Auth::isImpersonating(), 'Fresh SuperAdmin token works immediately');

    // Verify impersonation_sessions ledger marked ended
    $sessRow = $db->fetchOne("SELECT ended_at, end_reason FROM dbo.impersonation_sessions WHERE jti = :jti", ['jti' => $impPayload['jti']]);
    assertTrue(!empty($sessRow['ended_at']) && ($sessRow['end_reason'] ?? '') === 'manual_exit', 'impersonation_sessions ledger recorded manual_exit');

    // ── TEST 6: Privilege Escalation Attack — Normal Restaurant Admin Cannot Call exitImpersonation() ──
    echo "\n[Test 6] Privilege Escalation Guard & Live Restaurant Staff Uninterrupted\n";
    if ($restroAdminToken) {
        Auth::reset();
        $resolvedRestroAdmin = Auth::attempt($restroAdminToken);
        assertTrue($resolvedRestroAdmin !== null && $resolvedRestroAdmin['tenant_id'] === $tenant['id'], 'Restaurant Admin own token STILL 100% valid after SuperAdmin exit!');

        $escalationBlocked = false;
        try {
            $tenantService->exitImpersonation();
        } catch (RuntimeException $e) {
            $escalationBlocked = ($e->getCode() === HTTP_FORBIDDEN);
        }
        assertTrue($escalationBlocked, 'Normal Restaurant Admin calling exitImpersonation() blocked with 403 Forbidden');
    } else {
        echo "  [SKIP] No tenant Admin user found for Test 6\n";
    }

    // ── TEST 7: Full Logout While Impersonating Revokes BOTH Tokens Without Touching Restaurant Staff ──
    echo "\n[Test 7] Full Sign Out While Impersonating (Revokes Impersonation + SuperAdmin, Keeps Restaurant Staff Safe)\n";
    Auth::reset();
    $saToken2Data = Auth::generateToken($saUser);
    $saPayload2 = Auth::verifyToken($saToken2Data['token']);
    $cleanupJtis[] = $saPayload2['jti'] ?? '';
    Auth::attempt($saToken2Data['token']);

    $impRes2 = $tenantService->impersonate($tenant['id']);
    $impToken2 = $impRes2['token'];
    $impPayload2 = Auth::verifyToken($impToken2);
    $cleanupJtis[] = $impPayload2['jti'] ?? '';

    Auth::reset();
    Auth::attempt($impToken2);
    $authService->logout();

    Auth::reset();
    assertTrue(Auth::attempt($impToken2) === null, 'Impersonation token revoked on full logout');
    Auth::reset();
    assertTrue(Auth::attempt($saToken2Data['token']) === null, 'Parent SuperAdmin token also revoked on full logout');

    if ($restroAdminToken) {
        Auth::reset();
        $stillAlive = Auth::attempt($restroAdminToken);
        assertTrue($stillAlive !== null, 'Restaurant Admin own session remains 100% ALIVE after SuperAdmin logout!');
    }

} finally {
    // Clean up test rows from DB so database stays spotless
    foreach (array_filter($cleanupJtis) as $jti) {
        try {
            $db->execute("DELETE FROM dbo.revoked_tokens WHERE jti = :jti", ['jti' => $jti]);
            $db->execute("DELETE FROM dbo.impersonation_sessions WHERE jti = :jti", ['jti' => $jti]);
        } catch (Throwable) {}
    }
    foreach ($cleanupLogDetails as $d) {
        try {
            $db->execute("DELETE FROM dbo.audit_logs WHERE details = :d", ['d' => $d]);
        } catch (Throwable) {}
    }
}

echo "\n=================================================================\n";
echo "  RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "=================================================================\n";
exit($failed > 0 ? 1 : 0);
