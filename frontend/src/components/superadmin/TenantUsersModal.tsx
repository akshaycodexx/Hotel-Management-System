// src/components/superadmin/TenantUsersModal.tsx
import { useEffect, useState, useCallback } from "react";
import {
  KeyRound,
  UserPlus,
  UserCheck,
  UserX,
  Trash2,
  Eye,
  EyeOff,
  Sparkles,
  Save,
  Copy,
  Check,
  Shield,
  Users,
  AlertCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import Modal from "../common/Modal";
import ConfirmDialog from "../common/ConfirmDialog";
import Spinner from "../common/Spinner";
import ChefLoader from "../ChefLoader";
import {
  fetchTenantDetail,
  createTenantUser,
  updateTenantUser,
  toggleTenantUserStatus,
  deleteTenantUser,
} from "../../api/superAdminApi";
import type { Tenant, TenantStaffUser } from "../../types/tenant";

type StaffRole = "Admin" | "Accountant" | "Kitchen Staff" | "Waiter";

interface TenantUsersModalProps {
  tenant: Tenant | null;
  isOpen: boolean;
  onClose: () => void;
  onChanged: () => void;
}

function generatePassword(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$";
  let pass = "";
  for (let i = 0; i < length; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pass;
}

function isUserActive(val: unknown): boolean {
  return val === true || val === 1 || val === "1";
}

export default function TenantUsersModal({
  tenant,
  isOpen,
  onClose,
  onChanged,
}: TenantUsersModalProps) {
  const [users, setUsers] = useState<TenantStaffUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [mode, setMode] = useState<"edit" | "create">("edit");

  // Edit form state
  const [editUsername, setEditUsername] = useState("");
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<StaffRole>("Admin");
  const [editPassword, setEditPassword] = useState("");
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Create form state
  const [newUsername, setNewUsername] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<StaffRole>("Admin");
  const [newPassword, setNewPassword] = useState("Admin@1234");
  const [showNewPassword, setShowNewPassword] = useState(true);

  // Row action states
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [userToDelete, setUserToDelete] = useState<TenantStaffUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const populateEditForm = useCallback((u: TenantStaffUser | null) => {
    setFormError(null);
    if (!u) {
      setEditUsername("");
      setEditName("");
      setEditEmail("");
      setEditRole("Admin");
      setEditPassword("");
      return;
    }
    setEditUsername(u.username || "");
    setEditName(u.name || "");
    setEditEmail(u.email || "");
    const validRoles: StaffRole[] = ["Admin", "Accountant", "Kitchen Staff", "Waiter"];
    setEditRole(validRoles.includes(u.role as StaffRole) ? (u.role as StaffRole) : "Admin");
    setEditPassword("");
    setShowEditPassword(false);
  }, []);

  const loadUsers = useCallback(
    async (keepSelectionId?: string | null) => {
      if (!tenant) return;
      try {
        setLoading(true);
        const detail = await fetchTenantDetail(tenant.id);
        const list = detail.users || [];
        setUsers(list);

        if (list.length === 0) {
          setSelectedUserId(null);
          setMode("create");
          populateEditForm(null);
        } else {
          const preferred =
            (keepSelectionId && list.find((u) => u.id === keepSelectionId)) ||
            list.find((u) => u.role === "Admin") ||
            list[0];
          setSelectedUserId(preferred.id);
          setMode("edit");
          populateEditForm(preferred);
        }
      } catch (err: unknown) {
        const e = err as { message?: string };
        toast.error(e?.message || "Failed to load restaurant users");
      } finally {
        setLoading(false);
      }
    },
    [tenant, populateEditForm]
  );

  useEffect(() => {
    if (isOpen && tenant) {
      setNewUsername("");
      setNewName("");
      setNewRole("Admin");
      setNewPassword("Admin@1234");
      loadUsers();
    }
  }, [isOpen, tenant, loadUsers]);

  const selectedUser = users.find((u) => u.id === selectedUserId) || null;

  const handleSelectUser = (u: TenantStaffUser) => {
    setSelectedUserId(u.id);
    setMode("edit");
    populateEditForm(u);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !selectedUser) return;
    setFormError(null);

    const trimmedUsername = editUsername.trim();
    if (trimmedUsername.length < 3) {
      setFormError("Username must be at least 3 characters.");
      return;
    }
    if (/\s/.test(trimmedUsername)) {
      setFormError("Username cannot contain spaces.");
      return;
    }
    if (editPassword && editPassword.length < 6) {
      const msg = "New password must be at least 6 characters.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    try {
      setSaving(true);
      await updateTenantUser(tenant.id, selectedUser.id, {
        username: trimmedUsername,
        name: editName.trim() || trimmedUsername,
        email: editEmail.trim() || undefined,
        role: editRole,
        ...(editPassword ? { password: editPassword } : {}),
      });
      toast.success(
        editPassword
          ? `Password & username updated for '${trimmedUsername}'`
          : `User '${trimmedUsername}' updated successfully`
      );
      setEditPassword("");
      onChanged();
      onClose();
    } catch (err: unknown) {
      const e = err as { message?: string };
      const msg = e?.message || "Failed to update user credentials.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    setFormError(null);

    const trimmedUsername = newUsername.trim();
    if (trimmedUsername.length < 3) {
      setFormError("Username must be at least 3 characters.");
      return;
    }
    if (/\s/.test(trimmedUsername)) {
      setFormError("Username cannot contain spaces.");
      return;
    }
    if (newPassword.length < 6) {
      const msg = "Password must be at least 6 characters.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    try {
      setSaving(true);
      const res = await createTenantUser(tenant.id, {
        username: trimmedUsername,
        name: newName.trim() || trimmedUsername,
        role: newRole,
        password: newPassword,
      });
      toast.success(res.message || `User '${trimmedUsername}' created successfully`);
      setNewUsername("");
      setNewName("");
      setNewPassword("Admin@1234");
      onChanged();
      onClose();
    } catch (err: unknown) {
      const e = err as { message?: string };
      const msg = e?.message || "Failed to create user.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUserStatus = async (u: TenantStaffUser) => {
    if (!tenant) return;
    const currentlyActive = isUserActive(u.is_active);
    try {
      setTogglingId(u.id);
      const res = await toggleTenantUserStatus(tenant.id, u.id, !currentlyActive);
      toast.success(
        res.message ||
          `User '${u.username}' ${res.is_active ? "activated" : "deactivated"}`
      );
      await loadUsers(selectedUserId);
      onChanged();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e?.message || "Failed to update user status");
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!tenant || !userToDelete) return;
    try {
      setDeleting(true);
      const res = await deleteTenantUser(tenant.id, userToDelete.id);
      toast.success(res.message || `User '${userToDelete.username}' deleted`);
      const wasSelected = selectedUserId === userToDelete.id;
      setUserToDelete(null);
      await loadUsers(wasSelected ? null : selectedUserId);
      onChanged();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e?.message || "Failed to delete user");
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyCredentials = () => {
    if (!tenant) return;
    const uname = mode === "edit" ? editUsername : newUsername;
    const pwd = mode === "edit" ? editPassword : newPassword;
    const lines = [
      `Restaurant: ${tenant.name} (/${tenant.slug})`,
      `Username: ${uname}`,
      ...(pwd ? [`Password: ${pwd}`] : []),
    ];
    navigator.clipboard.writeText(lines.join("\n"));
    setCopiedCreds(true);
    toast.success("Credentials copied to clipboard");
    setTimeout(() => setCopiedCreds(false), 2000);
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="xl"
        title={tenant ? `Manage Users (${tenant.name})` : "Manage Users"}
        description={
          tenant
            ? `Update credentials, toggle status, or manage accounts for /${tenant.slug}.`
            : undefined
        }
      >
        {loading && users.length === 0 ? (
          <div className="py-6">
            <ChefLoader variant="inline" className="!min-h-52 [&>svg]:w-52" />
          </div>
        ) : (
          <div className="space-y-5">
            {/* Top Bar: User Count + Add New User */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-700/60">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Users className="w-4 h-4 text-indigo-400" />
                <span className="font-semibold text-slate-200">
                  {users.length} {users.length === 1 ? "User Account" : "User Accounts"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "create" && users.length > 0 ? "edit" : "create");
                  setFormError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{mode === "create" && users.length > 0 ? "Back to Edit User" : "Add User"}</span>
              </button>
            </div>

            {/* Users List */}
            {users.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Select User Account
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {users.map((u) => {
                    const isSelected = mode === "edit" && selectedUserId === u.id;
                    const isActive = isUserActive(u.is_active);
                    const isToggling = togglingId === u.id;

                    return (
                      <div
                        key={u.id}
                        onClick={() => handleSelectUser(u)}
                        className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                          isSelected
                            ? "bg-indigo-500/10 border-indigo-500/50 ring-1 ring-indigo-500/30"
                            : "bg-slate-800/40 border-slate-700/60 hover:bg-slate-800/80"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-xs text-slate-100">
                              {u.username}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                              <Shield className="w-2.5 h-2.5" />
                              {u.role}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                isActive
                                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                  : "bg-rose-500/15 text-rose-400 border-rose-500/30"
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isActive ? "bg-emerald-400" : "bg-rose-400"
                                }`}
                              />
                              {isActive ? "Active" : "Deactivated"}
                            </span>
                          </div>
                          {u.name && u.name !== u.username && (
                            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                              {u.name}
                            </div>
                          )}
                        </div>

                        {/* Quick User Actions: Active/Deactive + Delete */}
                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => handleToggleUserStatus(u)}
                            title={isActive ? "Deactivate User" : "Activate User"}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors disabled:opacity-50 ${
                              isActive
                                ? "border-amber-500/30 text-amber-400 bg-amber-500/10 hover:bg-amber-500/20"
                                : "border-emerald-500/30 text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20"
                            }`}
                          >
                            {isActive ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                <span>Deactivate</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Activate</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setUserToDelete(u)}
                            title="Delete User Permanently"
                            className="p-1.5 rounded-lg border border-rose-500/30 text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Error Banner */}
            {formError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Edit Credentials Form */}
            {mode === "edit" && selectedUser && (
              <form
                onSubmit={handleSaveEdit}
                className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/60 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-700/60">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-indigo-400" />
                    <h3 className="text-xs font-bold text-slate-100">
                      Edit Username & Password ({selectedUser.username})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCredentials}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
                  >
                    {copiedCreds ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCreds ? "Copied!" : "Copy"}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Username *
                    </label>
                    <input
                      type="text"
                      required
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value)}
                      placeholder="e.g. royal-admin"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-300">
                        New Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setEditPassword(generatePassword());
                          setShowEditPassword(true);
                        }}
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" /> Generate
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showEditPassword ? "text" : "password"}
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        placeholder="Leave blank to keep current"
                        className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowEditPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                        title={showEditPassword ? "Hide password" : "Show password"}
                      >
                        {showEditPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Enter min 6 characters to reset password, or leave blank.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Full name"
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Role
                    </label>
                    <select
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value as StaffRole)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Admin">Admin</option>
                      <option value="Accountant">Accountant</option>
                      <option value="Kitchen Staff">Kitchen Staff</option>
                      <option value="Waiter">Waiter</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/25 transition-all disabled:opacity-50"
                  >
                    {saving ? <Spinner size="sm" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Save Username / Password</span>
                  </button>
                </div>
              </form>
            )}

            {/* Create New User Form */}
            {mode === "create" && (
              <form
                onSubmit={handleCreateUser}
                className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/60 space-y-4"
              >
                <div className="flex items-center gap-2 pb-2 border-b border-slate-700/60">
                  <UserPlus className="w-4 h-4 text-indigo-400" />
                  <h3 className="text-xs font-bold text-slate-100">
                    Create New User for {tenant?.name}
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Username *
                    </label>
                    <input
                      type="text"
                      required
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder="e.g. manager-01"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-300">
                        Password *
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setNewPassword(generatePassword());
                          setShowNewPassword(true);
                        }}
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" /> Generate
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showNewPassword ? "text" : "password"}
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Store Manager"
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Role
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as StaffRole)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="Admin">Admin</option>
                      <option value="Accountant">Accountant</option>
                      <option value="Kitchen Staff">Kitchen Staff</option>
                      <option value="Waiter">Waiter</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  {users.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMode("edit")}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/25 transition-all disabled:opacity-50"
                  >
                    {saving ? <Spinner size="sm" /> : <UserPlus className="w-3.5 h-3.5" />}
                    <span>Create User</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </Modal>

      {/* Delete User Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(userToDelete)}
        onClose={() => setUserToDelete(null)}
        onConfirm={handleConfirmDeleteUser}
        variant="danger"
        isLoading={deleting}
        title="Delete User Account?"
        description="This user will be permanently deleted and will no longer be able to log in."
        confirmLabel="Yes, Delete User"
        details={
          userToDelete && (
            <div className="text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Username:</span>
                <span className="font-mono font-bold text-slate-100">
                  {userToDelete.username}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Role:</span>
                <span className="font-semibold text-slate-200">{userToDelete.role}</span>
              </div>
            </div>
          )
        }
      />
    </>
  );
}
