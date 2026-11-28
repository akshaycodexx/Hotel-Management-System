// src/pages/superadmin/TenantsListPage.tsx
import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Store,
  Search,
  PlusCircle,
  LogIn,
  ExternalLink,
  Power,
  RefreshCw,
  Copy,
  Check,
  AlertCircle,
  KeyRound,
  Trash2,
  User,
  Eye,
  Pencil,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  fetchTenants,
  toggleTenantStatus,
  deleteTenant,
} from "../../api/superAdminApi";
import type { Tenant, TenantStatus } from "../../types/tenant";
import { ROUTES } from "../../utils/constants";
import { useAppDispatch } from "../../store/hooks";
import { startRestaurantImpersonation } from "../../utils/impersonation";
import ChefLoader from "../../components/ChefLoader";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import TenantUsersModal from "../../components/superadmin/TenantUsersModal";
import TenantDetailEditModal, {
  type TenantModalMode,
} from "../../components/superadmin/TenantDetailEditModal";

const DEFAULT_TENANT_ID = "11111111-1111-1111-1111-111111111111";

export default function TenantsListPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modals state
  const [detailModalTenant, setDetailModalTenant] = useState<Tenant | null>(null);
  const [detailModalMode, setDetailModalMode] = useState<TenantModalMode>("view");
  const [usersModalTenant, setUsersModalTenant] = useState<Tenant | null>(null);
  const [tenantToDelete, setTenantToDelete] = useState<Tenant | null>(null);
  const [deletingTenant, setDeletingTenant] = useState<boolean>(false);

  const openTenantDetail = (tenant: Tenant, mode: TenantModalMode) => {
    setDetailModalTenant(tenant);
    setDetailModalMode(mode);
  };

  const loadTenants = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetchTenants({
        search: search.trim() || undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
      });
      setTenants(res.data || []);
    } catch (err: unknown) {
      console.error("Failed to load tenants", err);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadTenants();
    }, 250);
    return () => clearTimeout(timer);
  }, [loadTenants]);

  const handleToggle = async (tenant: Tenant, currentStatus: TenantStatus) => {
    try {
      setActionLoading(tenant.id);
      const target = currentStatus === "active" ? "suspended" : "active";
      await toggleTenantStatus(tenant.id, target);
      toast.success(
        target === "active"
          ? `${tenant.name} is now Active`
          : `${tenant.name} has been Deactivated (Suspended)`
      );
      await loadTenants();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error("Status toggle failed: " + (e?.message || "Error"));
    } finally {
      setActionLoading(null);
    }
  };

  const handleImpersonate = async (id: string) => {
    try {
      setActionLoading(`imp-${id}`);
      await startRestaurantImpersonation(id, dispatch, navigate);
    } catch (err: unknown) {
      const msg = typeof err === "string" ? err : ((err as { message?: string })?.message || "Error");
      toast.error("Impersonation failed: " + msg);
      setActionLoading(null);
    }
  };

  const handleImpersonateNewTab = (id: string) => {
    window.open(`/superadmin/launch-tenant/${id}`, "_blank", "noopener,noreferrer");
  };

  const handleConfirmDeleteTenant = async () => {
    if (!tenantToDelete) return;
    try {
      setDeletingTenant(true);
      const res = await deleteTenant(tenantToDelete.id);
      toast.success(res.message || `${tenantToDelete.name} deleted permanently`);
      setTenantToDelete(null);
      await loadTenants();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e?.message || "Failed to delete restaurant");
    } finally {
      setDeletingTenant(false);
    }
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
            Client Restaurants (Tenants)
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Manage all restaurants, login usernames &amp; passwords, active/deactive status, and access control.
          </p>
        </div>
        <Link
          to={ROUTES.SUPERADMIN_NEW_TENANT}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 shadow-md shadow-indigo-600/30 transition-all self-start sm:self-auto"
        >
          <PlusCircle className="w-4 h-4" />
          Onboard New Restaurant
        </Link>
      </div>

      {/* Filter / Search Bar */}
      <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-4 shadow-sm space-y-3 sm:space-y-0 sm:flex sm:items-center sm:gap-4">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by restaurant name, slug, owner, phone or username..."
            className="w-full pl-10 pr-4 py-2 text-xs bg-slate-800 border border-slate-700 text-slate-100 placeholder-slate-500 rounded-xl focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Status Filter */}
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="py-2 px-3 text-xs bg-slate-800 border border-slate-700 text-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="suspended">Deactivated / Suspended</option>
          </select>

          <button
            onClick={loadTenants}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-700"
            title="Reload List"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Tenants Table */}
      <div className="bg-slate-900 rounded-2xl border border-slate-700/60 shadow-sm overflow-hidden">
        {loading && tenants.length === 0 ? (
          <div className="py-8">
            <ChefLoader variant="inline" />
          </div>
        ) : tenants.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <Store className="w-10 h-10 text-slate-600 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-200">
              No restaurants found
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              No restaurant matching your filter criteria. Try clearing search or add a new restaurant.
            </p>
            <Link
              to={ROUTES.SUPERADMIN_NEW_TENANT}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white"
            >
              + Add First Client
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-700/20 text-slate-400 uppercase tracking-wider border-b border-slate-700/60 whitespace-nowrap">
                  <th className="py-3 px-3.5 font-semibold">Restaurant &amp; Slug</th>
                  <th className="py-3 px-3 font-semibold">Owner &amp; Login</th>
                  <th className="py-3 px-3 font-semibold">Plan &amp; Pricing</th>
                  <th className="py-3 px-3 font-semibold">Scale</th>
                  <th className="py-3 px-3 font-semibold">Expiry &amp; Validity</th>
                  <th className="py-3 px-3 font-semibold">Status</th>
                  <th className="py-3 px-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {tenants.map((t) => {
                  const isActive = t.status === "active";
                  const days = t.days_remaining ?? 0;
                  const isExpiringSoon = isActive && days <= 30;
                  const isActing = actionLoading === t.id || actionLoading === `imp-${t.id}`;
                  const isDefaultTenant =
                    t.id.toLowerCase() === DEFAULT_TENANT_ID.toLowerCase();

                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-800/40 transition-colors"
                    >
                      {/* Name & Slug */}
                      <td className="py-3 px-3.5 font-medium text-slate-100 min-w-[185px]">
                        <button
                          type="button"
                          onClick={() => openTenantDetail(t, "view")}
                          title="Click to view full details"
                          className="font-semibold text-sm leading-snug whitespace-nowrap text-left hover:text-indigo-400 transition-colors cursor-pointer"
                        >
                          {t.name}
                        </button>
                        {t.tagline && (
                          <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                            {t.tagline}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 mt-1 whitespace-nowrap">
                          <code className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 font-mono text-indigo-400 border border-slate-700 whitespace-nowrap">
                            /{t.slug}
                          </code>
                          <button
                            onClick={() => copyToClipboard(t.slug, `slug-${t.id}`)}
                            title="Copy Slug"
                            className="text-slate-400 hover:text-slate-200 shrink-0"
                          >
                            {copiedKey === `slug-${t.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>

                      {/* Owner & Primary Username */}
                      <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                        <div className="font-medium text-slate-100">
                          {t.owner_name}
                        </div>
                        <div className="text-[11px] text-slate-400">{t.owner_phone}</div>
                        {t.admin_username && (
                          <div className="flex items-center gap-1 mt-1">
                            <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-slate-800 font-mono text-slate-200 border border-slate-700 whitespace-nowrap">
                              <User className="w-2.5 h-2.5 text-indigo-400 shrink-0" />
                              {t.admin_username}
                            </span>
                            <button
                              onClick={() =>
                                copyToClipboard(t.admin_username!, `user-${t.id}`)
                              }
                              title="Copy Username"
                              className="text-slate-400 hover:text-slate-200 shrink-0"
                            >
                              {copiedKey === `user-${t.id}` ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        )}
                      </td>

                      {/* Plan */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-100">
                          Full Suite
                        </div>
                        <div className="text-[11px] text-slate-400 font-medium">
                          ₹{Number(t.subscription_price || 0).toLocaleString("en-IN")}/yr
                        </div>
                      </td>

                      {/* Scale */}
                      <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-100">{t.table_count ?? 0}</span>
                          <span className="text-slate-400 text-[11px]">Tables</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                          <button
                            type="button"
                            onClick={() => setUsersModalTenant(t)}
                            className="hover:text-indigo-400 underline-offset-2 hover:underline transition-colors"
                            title="Click to manage users & credentials"
                          >
                            {t.total_user_count ?? t.user_count ?? 0} Staff
                          </button>
                          <span>•</span>
                          <span>{t.total_orders ?? 0} Orders</span>
                        </div>
                      </td>

                      {/* Validity */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="text-slate-200 font-mono text-[11px]">
                          {t.subscription_end_date}
                        </div>
                        {isExpiringSoon ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400">
                            <AlertCircle className="w-3 h-3" />
                            {days} days left
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-500">
                            {days > 0 ? `${days} days left` : "Expired"}
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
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
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {/* View Details */}
                          <button
                            type="button"
                            onClick={() => openTenantDetail(t, "view")}
                            disabled={isActing}
                            title="View Restaurant Details"
                            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-indigo-400 hover:border-indigo-500/40 hover:bg-indigo-500/10 transition-colors disabled:opacity-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {/* Edit Details */}
                          <button
                            type="button"
                            onClick={() => openTenantDetail(t, "edit")}
                            disabled={isActing}
                            title="Edit Restaurant Details"
                            className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:text-emerald-400 hover:border-emerald-500/40 hover:bg-emerald-500/10 transition-colors disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {/* 1-Click Impersonate */}
                          <button
                            onClick={() => handleImpersonate(t.id)}
                            disabled={isActing}
                            title="1-Click Login to Restaurant Admin"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-indigo-300 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 transition-colors disabled:opacity-50"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            <span>Login</span>
                          </button>

                          {/* Open in New Tab (keeps SuperAdmin Dashboard active in current tab) */}
                          <button
                            type="button"
                            onClick={() => handleImpersonateNewTab(t.id)}
                            disabled={isActing}
                            title="Inspect Restaurant in New Tab (keeps SuperAdmin open)"
                            className="p-1.5 rounded-lg border border-sky-500/30 text-sky-400 bg-sky-500/10 hover:bg-sky-500/20 transition-colors disabled:opacity-50"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>

                          {/* Manage Users & Change Username / Password */}
                          <button
                            onClick={() => setUsersModalTenant(t)}
                            disabled={isActing}
                            title="Change Username / Password & Manage Users"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-amber-400 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 transition-colors disabled:opacity-50"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Users</span>
                          </button>

                          {/* Active / Deactive Toggle */}
                          <button
                            onClick={() => handleToggle(t, t.status)}
                            disabled={isActing}
                            title={
                              isActive
                                ? "Deactivate (Suspend) this restaurant"
                                : "Activate (Restore) this restaurant"
                            }
                            className={`p-1.5 rounded-lg border transition-colors disabled:opacity-50 ${
                              isActive
                                ? "border-rose-500/30 text-rose-400 hover:bg-rose-500/15"
                                : "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/15"
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete Restaurant */}
                          <button
                            onClick={() => setTenantToDelete(t)}
                            disabled={isActing || isDefaultTenant}
                            title={
                              isDefaultTenant
                                ? "Primary default restaurant cannot be deleted"
                                : "Delete restaurant permanently"
                            }
                            className="p-1.5 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/15 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* View / Edit Restaurant Details Modal */}
      <TenantDetailEditModal
        tenant={detailModalTenant}
        isOpen={Boolean(detailModalTenant)}
        initialMode={detailModalMode}
        onClose={() => setDetailModalTenant(null)}
        onUpdated={loadTenants}
        onOpenUsers={(t) => setUsersModalTenant(t)}
      />

      {/* Manage Users & Credentials Modal */}
      <TenantUsersModal
        tenant={usersModalTenant}
        isOpen={Boolean(usersModalTenant)}
        onClose={() => setUsersModalTenant(null)}
        onChanged={loadTenants}
      />

      {/* Delete Restaurant Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(tenantToDelete)}
        onClose={() => setTenantToDelete(null)}
        onConfirm={handleConfirmDeleteTenant}
        variant="danger"
        isLoading={deletingTenant}
        title="Delete Restaurant Permanently?"
        description="This will permanently delete this restaurant along with all of its users, tables, menu items, orders, and payment records. This action cannot be undone."
        confirmLabel="Yes, Delete Permanently"
        details={
          tenantToDelete && (
            <div className="text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Restaurant:</span>
                <span className="font-bold text-slate-100">{tenantToDelete.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Slug:</span>
                <code className="font-mono text-indigo-400">/{tenantToDelete.slug}</code>
              </div>
              {tenantToDelete.admin_username && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Admin User:</span>
                  <span className="font-mono text-slate-200">
                    {tenantToDelete.admin_username}
                  </span>
                </div>
              )}
            </div>
          )
        }
      />
    </div>
  );
}
