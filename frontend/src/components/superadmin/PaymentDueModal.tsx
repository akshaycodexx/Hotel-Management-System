// src/components/superadmin/PaymentDueModal.tsx
import { useState, useMemo, useEffect } from "react";
import {
  AlertTriangle,
  Clock,
  CheckCircle2,
  Search,
  Copy,
  Check,
  CalendarPlus,
  Ban,
  IndianRupee,
  Phone,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import Modal from "../common/Modal";
import Spinner from "../common/Spinner";
import { updateTenant, toggleTenantStatus } from "../../api/superAdminApi";
import type {
  DueTenantItem,
  PaymentDueStatus,
  PaymentSummary,
} from "../../types/tenant";

export type PaymentDueFilter = "all" | PaymentDueStatus;

interface PaymentDueModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFilter?: PaymentDueFilter;
  summary: PaymentSummary;
  tenants: DueTenantItem[];
  onUpdated: () => Promise<void> | void;
}

function addMonthsToDate(baseDateStr: string, months: number): string {
  const today = new Date();
  const parsed = baseDateStr ? new Date(baseDateStr) : today;
  const start =
    Number.isNaN(parsed.getTime()) || parsed < today ? today : parsed;
  const target = new Date(start);
  target.setMonth(target.getMonth() + months);
  return target.toISOString().slice(0, 10);
}

export default function PaymentDueModal({
  isOpen,
  onClose,
  initialFilter = "all",
  summary,
  tenants,
  onUpdated,
}: PaymentDueModalProps) {
  const [filter, setFilter] = useState<PaymentDueFilter>(initialFilter);
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  // Inline renew / mark paid editor state
  const [renewTenantId, setRenewTenantId] = useState<string | null>(null);
  const [renewMonths, setRenewMonths] = useState<number>(12);
  const [renewEndDate, setRenewEndDate] = useState<string>("");
  const [renewPrice, setRenewPrice] = useState<number>(0);

  useEffect(() => {
    if (isOpen) {
      setFilter(initialFilter);
      setSearch("");
      setRenewTenantId(null);
    }
  }, [isOpen, initialFilter]);

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((t) => {
      if (filter !== "all" && t.payment_status !== filter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.owner_name.toLowerCase().includes(q) ||
        t.owner_phone.toLowerCase().includes(q)
      );
    });
  }, [tenants, filter, search]);

  const openRenewEditor = (t: DueTenantItem) => {
    setRenewTenantId(t.id);
    setRenewMonths(12);
    setRenewEndDate(addMonthsToDate(t.subscription_end_date, 12));
    setRenewPrice(Number(t.subscription_price || 0));
  };

  const handleMonthsChange = (t: DueTenantItem, months: number) => {
    setRenewMonths(months);
    setRenewEndDate(addMonthsToDate(t.subscription_end_date, months));
  };

  const handleConfirmPayment = async (t: DueTenantItem) => {
    if (!renewEndDate) {
      toast.error("Please choose a valid renewal expiry date.");
      return;
    }
    try {
      setActingId(t.id);
      await updateTenant(t.id, {
        status: "active",
        is_active: true,
        subscription_price: renewPrice,
        subscription_end_date: renewEndDate,
      });
      toast.success(
        `Payment recorded! '${t.name}' active till ${renewEndDate}`
      );
      setRenewTenantId(null);
      await onUpdated();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e?.message || "Failed to record payment");
    } finally {
      setActingId(null);
    }
  };

  const handleMarkDue = async (t: DueTenantItem) => {
    try {
      setActingId(t.id);
      await toggleTenantStatus(t.id, "suspended");
      toast.success(`'${t.name}' marked as Payment Due (Suspended)`);
      await onUpdated();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e?.message || "Failed to update status");
    } finally {
      setActingId(null);
    }
  };

  const handleCopyReminder = (t: DueTenantItem) => {
    const amountStr = `₹${Number(t.subscription_price || 0).toLocaleString("en-IN")}`;
    const statusLine =
      t.payment_status === "overdue"
        ? `Your RMS software subscription payment (${amountStr}) is currently overdue.`
        : `Your RMS software subscription (${amountStr}) is due for renewal on ${t.subscription_end_date} (${t.days_remaining} days left).`;
    const msg = `Namaste ${t.owner_name},\n\n${statusLine}\n\nRestaurant: ${t.name}\nPlease complete the payment to continue uninterrupted service.\n\nThank you!`;
    navigator.clipboard.writeText(msg);
    setCopiedId(t.id);
    toast.success("Payment reminder copied!");
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      title="Payment Due & Renewals"
      description="Review pending payments, renew licenses, or send payment reminders."
    >
      <div className="space-y-4">
        {/* Top Summary Cards (clickable filters) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setFilter(filter === "overdue" ? "all" : "overdue")}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              filter === "overdue"
                ? "bg-rose-500/15 border-rose-500/50 ring-2 ring-rose-500/20"
                : "bg-slate-800/40 border-slate-700/60 hover:bg-slate-800/70"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-rose-400">
              <span>Payment Due / Overdue</span>
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-extrabold text-slate-100">
                ₹{summary.overdue_amount.toLocaleString("en-IN")}
              </span>
              <span className="text-xs font-semibold text-rose-400">
                {summary.overdue_count} {summary.overdue_count === 1 ? "Client" : "Clients"}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilter(filter === "due_soon" ? "all" : "due_soon")}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              filter === "due_soon"
                ? "bg-amber-500/15 border-amber-500/50 ring-2 ring-amber-500/20"
                : "bg-slate-800/40 border-slate-700/60 hover:bg-slate-800/70"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-amber-400">
              <span>Due Soon (Within 30 Days)</span>
              <Clock className="w-4 h-4" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-extrabold text-slate-100">
                ₹{summary.due_soon_amount.toLocaleString("en-IN")}
              </span>
              <span className="text-xs font-semibold text-amber-400">
                {summary.due_soon_count} {summary.due_soon_count === 1 ? "Client" : "Clients"}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilter(filter === "paid" ? "all" : "paid")}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              filter === "paid"
                ? "bg-emerald-500/15 border-emerald-500/50 ring-2 ring-emerald-500/20"
                : "bg-slate-800/40 border-slate-700/60 hover:bg-slate-800/70"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-400">
              <span>Paid &amp; Up-to-Date</span>
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-extrabold text-slate-100">
                ₹{summary.paid_amount.toLocaleString("en-IN")}
              </span>
              <span className="text-xs font-semibold text-emerald-400">
                {summary.paid_count} {summary.paid_count === 1 ? "Client" : "Clients"}
              </span>
            </div>
          </button>
        </div>

        {/* Filter Pills + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${tenants.length})` },
                { id: "overdue", label: `Payment Due (${summary.overdue_count})` },
                { id: "due_soon", label: `Due Soon (${summary.due_soon_count})` },
                { id: "paid", label: `Paid (${summary.paid_count})` },
              ] as Array<{ id: PaymentDueFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  filter === tab.id
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-800/60 text-slate-400 hover:text-slate-200 border border-slate-700/60"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search restaurant or owner..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Clients Payment List */}
        {filteredTenants.length === 0 ? (
          <div className="py-12 text-center rounded-xl border border-slate-700/60 bg-slate-800/30 space-y-2">
            <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-200">
              {filter === "overdue"
                ? "No overdue payments!"
                : filter === "due_soon"
                ? "No renewals due in the next 30 days!"
                : "No restaurants match your filter"}
            </p>
            <p className="text-xs text-slate-400">
              All client accounts in this view are clear.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[52vh] overflow-y-auto pr-1">
            {filteredTenants.map((t) => {
              const isOverdue = t.payment_status === "overdue";
              const isDueSoon = t.payment_status === "due_soon";
              const isRenewing = renewTenantId === t.id;
              const isActing = actingId === t.id;

              return (
                <div
                  key={t.id}
                  className={`rounded-xl border p-3.5 transition-all ${
                    isOverdue
                      ? "bg-rose-500/5 border-rose-500/30"
                      : isDueSoon
                      ? "bg-amber-500/5 border-amber-500/30"
                      : "bg-slate-800/40 border-slate-700/60"
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    {/* Left Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-100">
                          {t.name}
                        </span>
                        <code className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 font-mono text-indigo-400 border border-slate-700">
                          /{t.slug}
                        </code>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isOverdue
                              ? "bg-rose-500/15 text-rose-400 border-rose-500/30"
                              : isDueSoon
                              ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                              : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                          }`}
                        >
                          {isOverdue
                            ? "Payment Due"
                            : isDueSoon
                            ? "Due Soon"
                            : "Paid"}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                        <span className="font-medium text-slate-300">
                          {t.owner_name}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {t.owner_phone}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-semibold text-slate-200">
                          <IndianRupee className="w-3 h-3 text-indigo-400" />
                          {Number(t.subscription_price || 0).toLocaleString("en-IN")}/yr
                        </span>
                        <span className="font-mono">
                          Expiry: {t.subscription_end_date} (
                          {t.days_remaining < 0 ? (
                            <span className="text-rose-400 font-semibold">
                              {Math.abs(t.days_remaining)}d overdue
                            </span>
                          ) : (
                            <span
                              className={
                                isDueSoon
                                  ? "text-amber-400 font-semibold"
                                  : "text-emerald-400"
                              }
                            >
                              {t.days_remaining}d left
                            </span>
                          )}
                          )
                        </span>
                      </div>
                    </div>

                    {/* Right Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isActing}
                        onClick={() =>
                          isRenewing ? setRenewTenantId(null) : openRenewEditor(t)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors disabled:opacity-50"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        <span>{isOverdue ? "Mark Paid / Renew" : "Renew"}</span>
                      </button>

                      {!isOverdue && (
                        <button
                          type="button"
                          disabled={isActing}
                          onClick={() => handleMarkDue(t)}
                          title="Mark as Payment Due & Suspend Access"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-rose-500/30 text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 transition-colors disabled:opacity-50"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Mark Due</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopyReminder(t)}
                        title="Copy WhatsApp Payment Reminder"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
                      >
                        {copiedId === t.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === t.id ? "Copied" : "Reminder"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Inline Renew / Record Payment Drawer */}
                  {isRenewing && (
                    <div className="mt-3 pt-3 border-t border-slate-700/60 flex flex-wrap items-end gap-3">
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                          Quick Extend
                        </label>
                        <div className="flex items-center gap-1">
                          {[
                            { m: 1, label: "+1M" },
                            { m: 3, label: "+3M" },
                            { m: 6, label: "+6M" },
                            { m: 12, label: "+1Y" },
                          ].map((opt) => (
                            <button
                              key={opt.m}
                              type="button"
                              onClick={() => handleMonthsChange(t, opt.m)}
                              className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                renewMonths === opt.m
                                  ? "bg-indigo-600 text-white border-indigo-500"
                                  : "bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                          New Valid Till
                        </label>
                        <input
                          type="date"
                          value={renewEndDate}
                          onChange={(e) => setRenewEndDate(e.target.value)}
                          className="px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-slate-400 mb-1">
                          License Fee (₹)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={renewPrice}
                          onChange={(e) => setRenewPrice(Number(e.target.value))}
                          className="w-28 px-2.5 py-1.5 text-xs font-mono bg-slate-950 border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => setRenewTenantId(null)}
                          className="p-1.5 rounded-lg border border-slate-700 text-slate-400 hover:bg-slate-800"
                          title="Cancel"
                        >
                          <X className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isActing}
                          onClick={() => handleConfirmPayment(t)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors disabled:opacity-50"
                        >
                          {isActing && <Spinner size="sm" />}
                          <span>Confirm Payment</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
