// src/components/admin/UserManager.tsx
import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  getUsers,
  assignUserRole,
  revokeUserRole,
  deactivateUser,
  getBusyWaiters,
  type BusyWaiter,
  type UserListItem,
} from "../../api/userApi";
import type { UserRole } from "../../types/auth";
import Card from "../common/Card";
import Badge from "../common/Badge";
import Button from "../common/Button";
import Input from "../common/Input";
import SearchBar from "../common/SearchBar";
import Tabs from "../common/Tabs";
import Modal from "../common/Modal";
import Avatar from "../common/Avatar";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import ConfirmDialog from "../common/ConfirmDialog";
import { useNotification } from "../../hooks/useNotification";
import { dataCache } from "../../utils/dataCache";
import {
  Users,
  RefreshCw,
  Shield,
  UserX,
  Ban,
  Crown,
  AlertCircle,
  Database,
  ChefHat,
  Wallet,
  UtensilsCrossed,
  Lock,
} from "lucide-react";
import { clsx } from "clsx";

type UserFilter = "all" | "pending" | "active" | "inactive";

const ROLE_ICONS: Record<string, React.ReactNode> = {
  Admin: <Crown className="w-3 h-3" />,
  Accountant: <Wallet className="w-3 h-3" />,
  "Kitchen Staff": <ChefHat className="w-3 h-3" />,
  Waiter: <UtensilsCrossed className="w-3 h-3" />,
  Pending: <AlertCircle className="w-3 h-3" />,
};

const ROLE_COLORS: Record<string, string> = {
  Admin: "danger",
  Accountant: "info",
  "Kitchen Staff": "warning",
  Waiter: "success",
  Pending: "default",
};

export default function UserManager() {
  const [users, setUsers] = useState<UserListItem[]>(() => dataCache.get("admin_users") || []);
  const [isLoading, setIsLoading] = useState(() => !dataCache.has("admin_users"));
  const [filter, setFilter] = useState<UserFilter>("all");
  const [search, setSearch] = useState("");
  const [assignUser, setAssignUser] = useState<UserListItem | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<UserListItem | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<UserListItem | null>(null);
  const { notifySuccess, notifyError } = useNotification();

  const fetchUsers = useCallback(async () => {
    if (!dataCache.has("admin_users")) {
      setIsLoading(true);
    }
    try {
      const data = await getUsers();
      setUsers(data);
      dataCache.set("admin_users", data);
    } catch (err: unknown) {
      const e = err as { message?: string };
      console.warn("Failed to fetch users:", e.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filteredUsers = useMemo(() => {
    let list = users;

    if (filter === "pending") {
      list = list.filter((u) => !u.is_role_assigned || u.role === "Pending");
    } else if (filter === "active") {
      list = list.filter((u) => u.is_active && u.is_role_assigned && u.role !== "Pending");
    } else if (filter === "inactive") {
      list = list.filter((u) => !u.is_active);
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((u) => u.name.toLowerCase().includes(q));
    }

    return list;
  }, [users, filter, search]);

  const counts = useMemo(
    () => ({
      all: users.length,
      pending: users.filter((u) => !u.is_role_assigned || u.role === "Pending").length,
      active: users.filter((u) => u.is_active && u.is_role_assigned && u.role !== "Pending").length,
      inactive: users.filter((u) => !u.is_active).length,
    }),
    [users]
  );

  const handleAssignRole = async (
    role: UserRole,
    password: string,
    busyWaiter?: BusyWaiter | null
  ) => {
    if (!assignUser) return;
    try {
      await assignUserRole(
        assignUser.name,
        role,
        password,
        busyWaiter?.WaiterName || (role === "Waiter" ? assignUser.name : undefined),
        busyWaiter?.Code || (role === "Waiter" ? (`W-${assignUser.name.slice(0, 4).toUpperCase()}`) : undefined)
      );
      notifySuccess("Role Assigned", `${assignUser.name} is now ${role}`);
      setAssignUser(null);
      fetchUsers();
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Assignment Failed", e.message || "Could not assign role");
    }
  };

  const handleRevoke = async () => {
    if (!confirmRevoke) return;
    try {
      await revokeUserRole(confirmRevoke.name);
      notifySuccess("Role Revoked", `${confirmRevoke.name} is now pending`);
      setConfirmRevoke(null);
      fetchUsers();
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Revoke Failed", e.message || "Could not revoke role");
    }
  };

  const handleDeactivate = async () => {
    if (!confirmDeactivate) return;
    try {
      await deactivateUser(confirmDeactivate.name);
      notifySuccess("User Deactivated", `${confirmDeactivate.name} can no longer login`);
      setConfirmDeactivate(null);
      fetchUsers();
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Deactivation Failed", e.message || "Could not deactivate");
    }
  };

  if (isLoading && users.length === 0) {
    return <ChefLoader variant="inline" />;
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-orange-400" />
          <h2 className="text-lg font-bold text-slate-100">User Management</h2>
          <Badge variant="default" size="sm">
            {users.length} total
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={fetchUsers}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {/* Info */}
      <div className="p-3 rounded-xl bg-blue-500/5 border border-blue-500/15 flex items-start gap-2">
        <Database className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-400 leading-relaxed">
          Users are fetched <strong className="text-blue-300">live from Busy Software</strong>.
          SuperUsers are automatically Admin. Assign roles to other users so they can log in.
        </p>
      </div>

      {/* Tabs */}
      <Tabs
        tabs={[
          { id: "all", label: "All", badge: counts.all },
          {
            id: "pending",
            label: "Pending Role",
            badge: counts.pending > 0 ? counts.pending : undefined,
          },
          { id: "active", label: "Active", badge: counts.active },
          { id: "inactive", label: "Inactive", badge: counts.inactive },
        ]}
        activeTab={filter}
        onChange={(id) => setFilter(id as UserFilter)}
        variant="pills"
        size="sm"
      />

      {/* Search */}
      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder="Search by name..."
        variant="filled"
        size="sm"
      />

      {/* User List */}
      {filteredUsers.length === 0 ? (
        <EmptyState
          icon={<Users className="w-8 h-8 text-slate-400" />}
          title={filter === "pending" ? "No pending users" : "No users found"}
          description={
            filter === "pending"
              ? "All users have been assigned roles"
              : "No users match your filter"
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredUsers.map((user) => (
            <UserCard
              key={user.name}
              user={user}
              onAssign={() => setAssignUser(user)}
              onRevoke={() => setConfirmRevoke(user)}
              onDeactivate={() => setConfirmDeactivate(user)}
            />
          ))}
        </div>
      )}

      {/* Assign Role Modal */}
      <AssignRoleModal
        user={assignUser}
        onAssign={handleAssignRole}
        onClose={() => setAssignUser(null)}
      />

      {/* Confirm Revoke */}
      <ConfirmDialog
        isOpen={!!confirmRevoke}
        onClose={() => setConfirmRevoke(null)}
        onConfirm={handleRevoke}
        title="Revoke Role"
        description={`Revoke ${confirmRevoke?.name}'s role? They won't be able to login until reassigned.`}
        confirmLabel="Revoke Role"
        variant="warning"
      />

      {/* Confirm Deactivate */}
      <ConfirmDialog
        isOpen={!!confirmDeactivate}
        onClose={() => setConfirmDeactivate(null)}
        onConfirm={handleDeactivate}
        title="Deactivate User"
        description={`Deactivate ${confirmDeactivate?.name}? They won't be able to login.`}
        confirmLabel="Deactivate"
        variant="danger"
      />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// USER CARD
// ═══════════════════════════════════════════════════════════════════════════

function UserCard({
  user,
  onAssign,
  onRevoke,
  onDeactivate,
}: {
  user: UserListItem;
  onAssign: () => void;
  onRevoke: () => void;
  onDeactivate: () => void;
}) {
  const isPending = !user.is_role_assigned || user.role === "Pending";
  const isSuperUser = user.is_super_user;

  return (
    <Card padding="none" hoverable>
      <div className="p-4">
        <div className="flex items-start gap-3">
          <Avatar
            name={user.name}
            size="md"
            showStatus
            status={user.is_active ? "online" : "offline"}
          />

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-bold text-slate-100 truncate">
                {user.name}
              </p>
              {isSuperUser && (
                <Badge variant="danger" size="xs">
                  <Crown className="w-2.5 h-2.5" /> SuperUser
                </Badge>
              )}
            </div>
            {user.assigned_by && (
              <p className="text-[10px] text-slate-600 mt-0.5">
                Assigned by: {user.assigned_by}
              </p>
            )}
          </div>

          <Badge
            variant={(ROLE_COLORS[user.role] || "default") as any}
            size="xs"
            dot={isPending}
            dotPulse={isPending}
          >
            {ROLE_ICONS[user.role]} {user.role === "Accountant" ? "Billing Desk" : user.role}
          </Badge>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-700/30">
          {isPending && !isSuperUser ? (
            <Button
              variant="primary"
              size="xs"
              onClick={onAssign}
              className="flex-1"
              leftIcon={<Shield className="w-3 h-3" />}
            >
              Assign Role
            </Button>
          ) : (
            <>
              {!isSuperUser && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={onRevoke}
                  leftIcon={<UserX className="w-3 h-3" />}
                >
                  Revoke
                </Button>
              )}
              {!isSuperUser && user.is_active && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={onDeactivate}
                  leftIcon={<Ban className="w-3 h-3" />}
                >
                  Deactivate
                </Button>
              )}
              {isSuperUser && (
                <p className="text-[10px] text-slate-500 italic">
                  SuperUser — role managed by Busy
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// ASSIGN ROLE MODAL (with password field)
// ═══════════════════════════════════════════════════════════════════════════

function AssignRoleModal({
  user,
  onAssign,
  onClose,
}: {
  user: UserListItem | null;
  onAssign: (
    role: UserRole,
    password: string,
    busyWaiter?: BusyWaiter | null
  ) => void;
  onClose: () => void;
}) {
  const [selectedRole, setSelectedRole] = useState<UserRole>("Waiter");
  const [password, setPassword] = useState("");
  const [selectedWaiter, setSelectedWaiter] = useState<BusyWaiter | null>(null);
  const [waiters, setWaiters] = useState<BusyWaiter[]>([]);
  const [isLoadingWaiters, setIsLoadingWaiters] = useState(false);

  // Reset on open
  useEffect(() => {
    if (user) {
      setSelectedRole("Waiter");
      setPassword("");
      setSelectedWaiter(null);      // ← FIX: null, not ""
    }
  }, [user]);

  // Fetch waiters when Waiter role is selected
  useEffect(() => {
    if (selectedRole !== "Waiter" || !user) return;

    setIsLoadingWaiters(true);
    getBusyWaiters()
      .then((data) => setWaiters(data))
      .catch(() => setWaiters([]))
      .finally(() => setIsLoadingWaiters(false));
  }, [selectedRole, user]);

  const roleOptions: {
    value: UserRole;
    label: string;
    description: string;
    icon: React.ReactNode;
  }[] = [
      {
        value: "Accountant",
        label: "Billing Desk",
        description: "Order approvals, payments, billing desk operations",
        icon: <Wallet className="w-4 h-4" />,
      },
      {
        value: "Kitchen Staff",
        label: "Kitchen Staff",
        description: "View & prepare orders (only 1 allowed)",
        icon: <ChefHat className="w-4 h-4" />,
      },
      {
        value: "Waiter",
        label: "Waiter",
        description: "Serve orders, table service",
        icon: <UtensilsCrossed className="w-4 h-4" />,
      },
    ];

  const availableWaiters = waiters.filter((w) => !w.is_assigned);

  const canSubmit =
    !!selectedRole &&
    password.length >= 6;

  return (
    <Modal isOpen={!!user} onClose={onClose} title="Assign Role" size="md">
      {user && (
        <div className="space-y-4">
          {/* User Info */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/60 border border-slate-700/40">
            <Avatar name={user.name} size="md" />
            <div>
              <p className="text-sm font-bold text-slate-100">{user.name}</p>
              <p className="text-xs text-slate-500">Busy user</p>
            </div>
          </div>

          {/* Role Selection */}
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block">
              Select Role
            </label>
            <div className="space-y-2">
              {roleOptions.map((opt) => (
                <label
                  key={opt.value}
                  className={clsx(
                    "flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors",
                    selectedRole === opt.value
                      ? "bg-orange-500/10 border-orange-500/40"
                      : "border-slate-700 hover:border-slate-600"
                  )}
                >
                  <input
                    type="radio"
                    name="role"
                    value={opt.value}
                    checked={selectedRole === opt.value}
                    onChange={() => {
                      setSelectedRole(opt.value);
                      setSelectedWaiter(null);   // ← FIX
                    }}
                    className="mt-1"
                  />
                  <div className="text-orange-400">{opt.icon}</div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-slate-200">{opt.label}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{opt.description}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Waiter Selection */}
          {selectedRole === "Waiter" && (
            <div>
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block">
                Link to Busy Waiter
              </label>
              {isLoadingWaiters ? (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-800/40 border border-slate-700/30">
                  <RefreshCw className="w-4 h-4 text-slate-500 animate-spin" />
                  <span className="text-xs text-slate-500">
                    Loading waiters from Busy...
                  </span>
                </div>
              ) : availableWaiters.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/40">
                  <p className="text-xs text-slate-200 font-medium">Independent Waiter ({user.name})</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    No Master Waiter records found in BUSY. This user will operate as a direct floor waiter.
                  </p>
                </div>
              ) : (
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {availableWaiters.map((w) => {
                    const isSelected = selectedWaiter?.Code === w.Code;
                    return (
                      <label
                        key={w.Code}
                        className={clsx(
                          "flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors",
                          isSelected
                            ? "bg-orange-500/10 border-orange-500/40"
                            : "border-slate-700 hover:border-slate-600"
                        )}
                      >
                        <input
                          type="radio"
                          name="waiter"
                          value={w.Code}
                          checked={isSelected}
                          onChange={() => setSelectedWaiter(w)}   // ← store full object
                        />
                        <UtensilsCrossed className="w-3.5 h-3.5 text-slate-500" />
                        <div className="flex-1 flex items-center justify-between gap-2">
                          <span className="text-sm text-slate-200">
                            {w.WaiterName}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 px-1.5 py-0.5 rounded bg-slate-800/60 border border-slate-700/40">
                            #{w.Code}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Password */}
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block">
              Set Login Password
            </label>
            <Input
              type="password"
              placeholder="Min 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              leftIcon={<Lock className="w-4 h-4" />}
              autoComplete="new-password"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Share this password with the user (minimum 6 characters).
            </p>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 justify-end pt-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                onAssign(
                  selectedRole,
                  password,
                  selectedRole === "Waiter" ? selectedWaiter : null
                )
              }
              disabled={!canSubmit}
            >
              Assign {selectedRole}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}