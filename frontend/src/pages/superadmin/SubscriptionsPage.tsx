// src/pages/superadmin/SubscriptionsPage.tsx
import { useEffect, useState, useCallback } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
} from "lucide-react";
import { fetchTenants } from "../../api/superAdminApi";
import type { Tenant } from "../../types/tenant";
import ChefLoader from "../../components/ChefLoader";

export default function SubscriptionsPage() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filterType, setFilterType] = useState<"all" | "expiring" | "expired">("all");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetchTenants();
      setTenants(res.data || []);
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const expiringSoonList = tenants.filter(
    (t) => t.status === "active" && (t.days_remaining ?? 0) <= 30 && (t.days_remaining ?? 0) >= 0
  );

  const expiredList = tenants.filter(
    (t) => t.status === "suspended" || (t.days_remaining ?? 0) < 0
  );

  const displayedList =
    filterType === "expiring"
      ? expiringSoonList
      : filterType === "expired"
      ? expiredList
      : tenants;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
            Subscriptions & Billing Engine
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Track license renewals, upcoming payment expiries, and recurring software revenue.
          </p>
        </div>
        <button
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 border border-slate-700/60 text-slate-300 hover:bg-slate-800 shadow-sm self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          onClick={() => setFilterType("all")}
          className={`p-5 rounded-2xl border text-left transition-all ${
            filterType === "all"
              ? "bg-indigo-500/10 border-indigo-500/40 ring-2 ring-indigo-500/20"
              : "bg-slate-900 border-slate-700/60 hover:bg-slate-700/20"
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            All Active Subscriptions
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-100">
            {tenants.filter((t) => t.status === "active").length}
          </div>
          <div className="text-xs text-slate-400 mt-1">Generating recurring annual fees</div>
        </button>

        <button
          onClick={() => setFilterType("expiring")}
          className={`p-5 rounded-2xl border text-left transition-all ${
            filterType === "expiring"
              ? "bg-amber-500/10 border-amber-500/40 ring-2 ring-amber-500/20"
              : "bg-slate-900 border-slate-700/60 hover:bg-slate-700/20"
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-400 flex items-center justify-between">
            <span>Expiring Soon (30 Days)</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-amber-400">
            {expiringSoonList.length}
          </div>
          <div className="text-xs text-slate-400 mt-1">Require renewal outreach & invoice</div>
        </button>

        <button
          onClick={() => setFilterType("expired")}
          className={`p-5 rounded-2xl border text-left transition-all ${
            filterType === "expired"
              ? "bg-rose-500/10 border-rose-500/40 ring-2 ring-rose-500/20"
              : "bg-slate-900 border-slate-700/60 hover:bg-slate-700/20"
          }`}
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-rose-400 flex items-center justify-between">
            <span>Expired / Suspended</span>
            <Clock className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-rose-400">
            {expiredList.length}
          </div>
          <div className="text-xs text-slate-400 mt-1">Software access currently locked</div>
        </button>
      </div>

      {/* Subscriptions Table */}
      <div className="bg-slate-900 rounded-2xl border border-slate-700/60 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-700/60 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-100">
            {filterType === "expiring"
              ? "Expiring Soon Licenses"
              : filterType === "expired"
              ? "Expired & Suspended Accounts"
              : "All Subscriptions"}
          </h2>
          <span className="text-xs text-slate-400">
            Showing {displayedList.length} of {tenants.length} restaurants
          </span>
        </div>

        {loading ? (
          <div className="py-6">
            <ChefLoader variant="inline" />
          </div>
        ) : displayedList.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
            <p className="text-xs font-semibold text-slate-300">
              No restaurants in this category
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-400 uppercase tracking-wider border-b border-slate-700/60 pb-2">
                  <th className="py-3 px-4 font-semibold">Restaurant</th>
                  <th className="py-3 px-4 font-semibold">Owner & Phone</th>
                  <th className="py-3 px-4 font-semibold">Plan</th>
                  <th className="py-3 px-4 font-semibold">Fee (₹)</th>
                  <th className="py-3 px-4 font-semibold">Valid Till</th>
                  <th className="py-3 px-4 font-semibold">Days Left</th>
                  <th className="py-3 px-4 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40">
                {displayedList.map((t) => {
                  const days = t.days_remaining ?? 0;
                  const isActive = t.status === "active";
                  return (
                    <tr key={t.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-100">
                        <div>{t.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">/{t.slug}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        <div>{t.owner_name}</div>
                        <div className="text-[11px] text-slate-400">{t.owner_phone}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-800 text-slate-200 border border-slate-700">
                          Full Suite
                        </span>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-100">
                        ₹{Number(t.subscription_price || 0).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-300">
                        {t.subscription_end_date}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            days <= 10
                              ? "text-rose-400"
                              : days <= 30
                              ? "text-amber-400"
                              : "text-slate-400"
                          }`}
                        >
                          {days > 0 ? `${days} days` : "0 (Expired)"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            isActive
                              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                          }`}
                        >
                          {isActive ? "Active" : "Suspended"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
