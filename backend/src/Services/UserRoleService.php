<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;
use RuntimeException;

/**
 * Manages role assignments for non-SuperUser Busy accounts only.
 * SuperUsers are handled 100% live by AuthService — never touched here.
 */
class UserRoleService
{
    private Database $db;
    private AuditService $audit;

    private const ASSIGNABLE_ROLES = [
        'Accountant', 'Kitchen Staff', 'Waiter',
    ];

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->audit = new AuditService();
    }

    public function getAssignedRole(string $username): ?array
    {
        $tenantId = Auth::activeTenantId();
        if ($tenantId) {
            return $this->db->fetchOne(
                "SELECT COALESCE(username, name) AS username, role, is_active, busy_waiter_name,
                        password_hash, password_set_at,
                        assigned_by, assigned_at, last_login_at
                 FROM dbo.users
                 WHERE LOWER(COALESCE(username, name)) = LOWER(:username)
                   AND (tenant_id = :tid OR tenant_id IS NULL)",
                ['username' => $username, 'tid' => $tenantId]
            );
        }
        return $this->db->fetchOne(
            "SELECT COALESCE(username, name) AS username, role, is_active, busy_waiter_name,
                    password_hash, password_set_at,
                    assigned_by, assigned_at, last_login_at
             FROM dbo.users
             WHERE LOWER(COALESCE(username, name)) = LOWER(:username)",
            ['username' => $username]
        );
    }

    public function getAllAssignments(): array
    {
        $tenantId = \App\Core\Auth::activeTenantId();
        return $this->db->fetchAll(
            "SELECT COALESCE(username, name) AS username, role, is_active,
                    busy_waiter_name, busy_waiter_code,
                    assigned_by, assigned_at, last_login_at
             FROM dbo.users
             WHERE (" . ($tenantId ? "tenant_id = :tid OR tenant_id IS NULL" : "1=1") . ")
             ORDER BY assigned_at DESC",
            $tenantId ? ['tid' => $tenantId] : []
        );
    }

    public function markLoggedIn(string $username): void
    {
        try {
            $this->db->execute(
                "UPDATE dbo.users
                 SET last_login_at = GETUTCDATE(), updated_at = GETUTCDATE()
                 WHERE LOWER(COALESCE(username, name)) = LOWER(:username)",
                ['username' => $username]
            );
        } catch (\Throwable $e) {
            Logger::warning('markLoggedIn failed: ' . $e->getMessage());
        }
    }

    /**
     * Assign a role to a non-SuperUser Busy user.
     */
    public function assignRole(
        string $username,
        string $role,
        string $password,
        ?string $busyWaiterName = null,
        ?string $busyWaiterCode = null      // ← NEW
    ): array {
        $username = trim($username);

        if (!in_array($role, self::ASSIGNABLE_ROLES, true)) {
            throw new RuntimeException(
                'Invalid role. SuperUsers are auto-Admin.',
                HTTP_UNPROCESSABLE
            );
        }

        if (strlen($password) < 6) {
            throw new RuntimeException(
                'Password must be at least 6 characters.',
                HTTP_UNPROCESSABLE
            );
        }

        // Verify user exists in Busy and is NOT a SuperUser
        $busy = new BusyAuthService();
        $busyUser = $busy->findBusyUser($username);
        if (!$busyUser) {
            throw new RuntimeException("User '{$username}' not found in Busy.", HTTP_NOT_FOUND);
        }
        if ($busyUser['is_super_user']) {
            throw new RuntimeException("'{$username}' is a SuperUser (auto-Admin).", HTTP_CONFLICT);
        }

        $tenantId = Auth::activeTenantId();

        // Kitchen Staff uniqueness
        if ($role === 'Kitchen Staff') {
            $count = (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.users
                 WHERE role = 'Kitchen Staff' AND is_active = 1
                   AND (tenant_id = :tid OR tenant_id IS NULL)
                   AND LOWER(username) != LOWER(:username)",
                ['username' => $username, 'tid' => $tenantId]
            );
            if ($count > 0) {
                throw new RuntimeException('Kitchen Staff already exists.', HTTP_CONFLICT);
            }
        }

        // ─── Waiter uniqueness (name AND code) ───
        if ($role === 'Waiter') {
            if (empty($busyWaiterName)) {
                $busyWaiterName = $username;
            }
            if (empty($busyWaiterCode)) {
                $busyWaiterCode = 'W-' . strtoupper(substr(md5($username), 0, 4));
            }

            $taken = $this->db->fetchOne(
                "SELECT username FROM dbo.users
                 WHERE role = 'Waiter'
                   AND (tenant_id = :tid OR tenant_id IS NULL)
                   AND (LOWER(busy_waiter_name) = LOWER(:bwn)
                        OR LOWER(busy_waiter_code) = LOWER(:bwc))
                   AND LOWER(username) != LOWER(:username)",
                [
                    'bwn'      => $busyWaiterName,
                    'bwc'      => $busyWaiterCode,
                    'username' => $username,
                    'tid'      => $tenantId,
                ]
            );
            if ($taken) {
                throw new RuntimeException(
                    "This BUSY waiter is already linked to '{$taken['username']}'.",
                    HTTP_CONFLICT
                );
            }
        }

        $existing   = $this->getAssignedRole($username);
        $assignedBy = Auth::user()['name'] ?? 'system';
        $hash       = Auth::hashPassword($password);
        $email      = strtolower(preg_replace('/[^a-zA-Z0-9_\-\.]/', '', $username)) . '@rms.local';

        if ($existing) {
            $this->db->execute(
                "UPDATE dbo.users
                 SET name              = :name,
                     email             = COALESCE(email, :email),
                     role              = :role,
                     busy_waiter_name  = :bwn,
                     busy_waiter_code  = :bwc,
                     is_active         = 1,
                     password_hash     = :hash,
                     password_set_at   = GETUTCDATE(),
                     assigned_by       = :by,
                     assigned_at       = GETUTCDATE(),
                     updated_at        = GETUTCDATE(),
                     tenant_id         = COALESCE(tenant_id, :tid)
                 WHERE LOWER(COALESCE(username, name)) = LOWER(:username)",
                [
                    'name'     => $username,
                    'email'    => $email,
                    'role'     => $role,
                    'bwn'      => $busyWaiterName,
                    'bwc'      => $busyWaiterCode,
                    'hash'     => $hash,
                    'by'       => $assignedBy,
                    'username' => $username,
                    'tid'      => $tenantId,
                ]
            );
        } else {
            $this->db->execute(
                "INSERT INTO dbo.users (
                    username, name, email, role, is_active,
                    busy_waiter_name, busy_waiter_code,
                    password_hash, password_set_at,
                    assigned_by, assigned_at, tenant_id
                 ) VALUES (
                    :username, :name, :email, :role, 1,
                    :bwn, :bwc,
                    :hash, GETUTCDATE(),
                    :by, GETUTCDATE(), :tid
                 )",
                [
                    'username' => $username,
                    'name'     => $username,
                    'email'    => $email,
                    'role'     => $role,
                    'bwn'      => $busyWaiterName,
                    'bwc'      => $busyWaiterCode,
                    'hash'     => $hash,
                    'by'       => $assignedBy,
                    'tid'      => $tenantId,
                ]
            );
        }

        $this->audit->log(
            'ROLE_ASSIGNED',
            "{$username} → {$role}" .
            ($busyWaiterCode ? " (waiter #{$busyWaiterCode})" : '')
        );
        return $this->getAssignedRole($username);
    }

    public function revokeRole(string $username): void
    {
        $me = Auth::user();
        if ($me && strcasecmp($me['name'], $username) === 0) {
            throw new RuntimeException('Cannot revoke your own role.', HTTP_FORBIDDEN);
        }

        $this->db->execute(
            "DELETE FROM dbo.users WHERE LOWER(COALESCE(username, name)) = LOWER(:username)",
            ['username' => $username]
        );

        $this->audit->log('ROLE_REVOKED', "Revoked from {$username}");
    }

    public function setActive(string $username, bool $active): void
    {
        $me = Auth::user();
        if ($me && !$active && strcasecmp($me['name'], $username) === 0) {
            throw new RuntimeException('Cannot deactivate yourself.', HTTP_FORBIDDEN);
        }

        $this->db->execute(
            "UPDATE dbo.users
             SET is_active = :active, updated_at = GETUTCDATE()
             WHERE LOWER(COALESCE(username, name)) = LOWER(:username)",
            ['active' => $active ? 1 : 0, 'username' => $username]
        );

        $this->audit->log(
            $active ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
            "User {$username} " . ($active ? 'activated' : 'deactivated')
        );
    }

    // ═══════════════════════════════════════════════════════════════════
    // PASSWORD MANAGEMENT
    // ═══════════════════════════════════════════════════════════════════

    public function createWithPassword(
        string $username,
        string $role,
        string $plainPassword,
        string $assignedBy = 'system'
    ): void {
        $hash  = Auth::hashPassword($plainPassword);
        $email = strtolower(preg_replace('/[^a-zA-Z0-9_\-\.]/', '', $username)) . '@rms.local';

        $this->db->execute(
            "INSERT INTO dbo.users (
                username, name, email, role, is_active,
                password_hash, password_set_at,
                assigned_by, assigned_at
             ) VALUES (
                :username, :name, :email, :role, 1,
                :hash, GETUTCDATE(),
                :by, GETUTCDATE()
             )",
            [
                'username' => $username,
                'name'     => $username,
                'email'    => $email,
                'role'     => $role,
                'hash'     => $hash,
                'by'       => $assignedBy,
            ]
        );
    }

    public function verifyPassword(string $username, string $plainPassword): bool
    {
        $hash = $this->db->fetchColumn(
            "SELECT password_hash FROM dbo.users
             WHERE LOWER(COALESCE(username, name)) = LOWER(:username)",
            ['username' => $username]
        );

        if (empty($hash)) return false;
        return Auth::verifyPassword($plainPassword, $hash);
    }

    public function setPassword(string $username, string $plainPassword): void
    {
        if (strlen($plainPassword) < 4) {
            throw new RuntimeException('Password must be at least 4 characters.', HTTP_UNPROCESSABLE);
        }

        $this->db->execute(
            "UPDATE dbo.users
             SET password_hash = :hash,
                 password_set_at = GETUTCDATE(),
                 updated_at = GETUTCDATE()
             WHERE LOWER(COALESCE(username, name)) = LOWER(:username)",
            ['hash' => Auth::hashPassword($plainPassword), 'username' => $username]
        );
    }
}