// src/components/accountant/SessionOverview.tsx
import React, {
  useEffect,
  useState,
  useCallback,
  useMemo,
} from "react";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import {
  fetchAllSessions,
  cancelSession,
  closeSession,
} from "../../store/slices/sessionSlice";
import { fetchMenuItems } from "../../store/slices/menuSlice";
import { getSessionRounds } from "../../api/roundApi";
import type { DiningSession } from "../../types/session";
import type { MenuItem } from "../../types/menu";
import Badge from "../common/Badge";
import Card from "../common/Card";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import ConfirmDialog from "../common/ConfirmDialog";
import {
  formatCurrency,
  formatElapsedTime,
  getMinutesElapsed,
} from "../../utils/formatters";
import { useNow } from "../../context/TimezoneContext";
import { useNotification } from "../../hooks/useNotification";
import { Users, MapPin, Clock, Receipt, CreditCard } from "lucide-react";
import { clsx } from "clsx";
import SessionActionsMenu from "../admin/SessionActionsMenu";
import SessionDetailModal from "../admin/SessionDetailModal";
import CancelReasonDialog from "../admin/CancelReasonDialog";
import { useCurrentUser } from "../../store/hooks";
import { useLiveSync } from "../../utils/liveSync";

const POLL_INTERVAL_MS = 3000;

// ─── Helpers for enrichment ─────────────────────────────────────────────────
const toNum = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
};

const normalizeRate = (v: unknown): number => {
  const n = toNum(v);
  if (n <= 0) return 0;
  return n < 1 ? n * 100 : n;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

// ─── Component ──────────────────────────────────────────────────────────────

export default function SessionOverview({
  externalSearch = "",
}: {
  externalSearch?: string;
} = {}) {
  const dispatch = useAppDispatch();
  const { sessions = [], isLoading } = useAppSelector((s) => s.session ?? {});
  const menuItems = useAppSelector((s) => s.menu.items);

  const [sessionTotals, setSessionTotals] = useState<Record<string, number>>({});

  const user = useCurrentUser();
  const isWaiter = user?.role === "Waiter";

  const loadSessions = useCallback(async () => {
    await dispatch(fetchAllSessions(undefined));
  }, [dispatch]);

  // Real-time live synchronization
  useLiveSync(
    ["ORDER_APPROVED", "ORDER_SUBMITTED", "SESSION_UPDATED", "PAYMENT_COMPLETED"],
    () => {
      loadSessions();
    }
  );

  useEffect(() => {
    loadSessions();
    const intervalId = setInterval(loadSessions, POLL_INTERVAL_MS);
    const onFocus = () => loadSessions();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadSessions]);

  // Load menu items for enrichment
  useEffect(() => {
    if (menuItems.length === 0) {
      dispatch(fetchMenuItems({ available_only: false }));
    }
  }, [dispatch, menuItems.length]);

  // Filter for accountant-relevant sessions (+ optional global search)
  const relevantSessions = useMemo(() => {
    const q = externalSearch.trim().toLowerCase();
    return (sessions ?? []).filter((s) => {
      if (s.status !== "Active" && s.status !== "Billed") return false;
      if (!q) return true;
      return (
        (s.session_code || "").toLowerCase().includes(q) ||
        (s.customer_name || "").toLowerCase().includes(q) ||
        (s.table_name || "").toLowerCase().includes(q)
      );
    });
  }, [sessions, externalSearch]);

  // Menu lookup
  const menuByBusyId = useMemo(() => {
    const map = new Map<string, MenuItem>();
    for (const m of menuItems) {
      if (m.busy_item_id) map.set(m.busy_item_id, m);
    }
    return map;
  }, [menuItems]);

  // ✅ Compute enriched grand total for a session (used for cards + stats)
  const computeEnrichedTotal = useCallback(
    async (session: DiningSession): Promise<number> => {
      try {
        const rounds = await getSessionRounds(session.id);
        const billable = rounds.filter(
          (r) => r.status !== "Rejected" && r.status !== "Draft"
        );

        let subtotal = 0;
        let discountTotal = 0;
        let taxTotal = 0;

        for (const round of billable) {
          for (const it of round.items ?? []) {
            const busyId = (it as any).busy_item_id;
            const menu = busyId ? menuByBusyId.get(busyId) : undefined;
            const taxRate = normalizeRate(
              menu?.tax_rate ?? (menu as any)?.gst_rate ?? (it as any).tax_rate
            );
            const discPct = normalizeRate(
              (menu as any)?.discount ?? (it as any).discount_percent
            );

            const qty = toNum(it.quantity);
            const price = toNum(it.unit_price);
            const gross = qty * price;
            const discAmt = round2((gross * discPct) / 100);
            const net = gross - discAmt;
            const taxAmt = round2((net * taxRate) / 100);

            subtotal += gross;
            discountTotal += discAmt;
            taxTotal += taxAmt;
          }
        }

        return round2(subtotal - discountTotal + taxTotal);
      } catch {
        return toNum(session.grand_total);
      }
    },
    [menuByBusyId]
  );

  // Compute totals when sessions or menu changes
  useEffect(() => {
    if (relevantSessions.length === 0 || menuByBusyId.size === 0) return;

    let mounted = true;
    (async () => {
      const totals: Record<string, number> = {};
      await Promise.all(
        relevantSessions.map(async (s) => {
          totals[s.id] = await computeEnrichedTotal(s);
        })
      );
      if (mounted) setSessionTotals(totals);
    })();

    return () => {
      mounted = false;
    };
  }, [relevantSessions, menuByBusyId, computeEnrichedTotal]);

  const activeSessions = relevantSessions.filter((s) => s.status === "Active");
  const billedSessions = relevantSessions.filter((s) => s.status === "Billed");
  const pendingPayment = billedSessions.filter(
    (s) => s.payment_status === "Pending"
  );

  const totalRevenue = relevantSessions
    .filter((s) => s.payment_status === "Completed")
    .reduce((sum, s) => sum + (sessionTotals[s.id] ?? toNum(s.grand_total)), 0);

  if (isLoading && relevantSessions.length === 0) {
    return <ChefLoader variant="inline" />;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label="Active Sessions"
          value={activeSessions.length}
          icon={<Users className="w-4 h-4" />}
          color="emerald"
        />
        {!isWaiter && (
          <>
            <StatCard
              label="Billed"
              value={billedSessions.length}
              icon={<Receipt className="w-4 h-4" />}
              color="amber"
            />
            <StatCard
              label="Payment Pending"
              value={pendingPayment.length}
              icon={<CreditCard className="w-4 h-4" />}
              color="orange"
            />
            <StatCard
              label="Total Revenue"
              value={formatCurrency(totalRevenue)}
              icon={<Receipt className="w-4 h-4" />}
              color="blue"
              isText
            />
          </>
        )}
      </div>

      {relevantSessions.length === 0 ? (
        <EmptyState
          icon={<Receipt className="w-8 h-8 text-slate-400" />}
          title="No Active Sessions"
          description="Sessions will appear here when customers start ordering"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {relevantSessions.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              enrichedTotal={sessionTotals[session.id]}
              onRefresh={loadSessions}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Session Card ───────────────────────────────────────────────────────────

function SessionCard({
  session,
  enrichedTotal,
  onRefresh,
}: {
  session: DiningSession;
  enrichedTotal?: number;
  onRefresh: () => void;
}) {
  const now = useNow();
  const dispatch = useAppDispatch();
  const { notifySuccess, notifyError } = useNotification();

  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isCloseOpen, setIsCloseOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const displayTotal =
    enrichedTotal !== undefined ? enrichedTotal : toNum(session.grand_total);

  const handleCancel = async (reason: string) => {
    setIsProcessing(true);
    try {
      await dispatch(
        cancelSession({ sessionId: session.id, reason })
      ).unwrap();
      notifySuccess(
        "Session Cancelled",
        `Session ${session.session_code} cancelled`
      );
      setIsCancelOpen(false);
      onRefresh();
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Cancel Failed", e.message || "Could not cancel session");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleClose = async () => {
    setIsProcessing(true);
    try {
      await dispatch(closeSession(session.id)).unwrap();
      notifySuccess(
        "Session Closed",
        `Session ${session.session_code} closed`
      );
      setIsCloseOpen(false);
      onRefresh();
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Close Failed", e.message || "Could not close session");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <>
      <Card padding="sm" className="hover:border-slate-600/60 transition-all">
        <div className="p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/20 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4 text-[#2563eb] dark:text-blue-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-100">
                  {session.table_name}
                </p>
                <p className="text-[10px] text-slate-500 truncate">
                  {session.customer_name}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Badge
                variant={
                  session.status === "Active"
                    ? "success"
                    : session.status === "Billed"
                      ? "warning"
                      : "default"
                }
                size="xs"
                dot
                dotPulse={session.status === "Active"}
              >
                {session.status}
              </Badge>
              <SessionActionsMenu
                session={session}
                onView={() => setIsDetailOpen(true)}
                onCancel={() => setIsCancelOpen(true)}
                onClose={() => setIsCloseOpen(true)}
                isProcessing={isProcessing}
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-3 text-slate-500">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatElapsedTime(getMinutesElapsed(session.opened_at, now))}
              </span>
              {session.order_rounds_count !== undefined && (
                <span>{session.order_rounds_count} rounds</span>
              )}
            </div>
            <span className="text-sm font-bold text-[#2563eb] dark:text-blue-400 tabular-nums">
              {formatCurrency(displayTotal)}
            </span>
          </div>
        </div>
      </Card>

      {/* Modals */}
      <SessionDetailModal
        isOpen={isDetailOpen}
        session={session}
        onClose={() => setIsDetailOpen(false)}
        onRefresh={onRefresh}
      />

      <CancelReasonDialog
        isOpen={isCancelOpen}
        session={session}
        onConfirm={handleCancel}
        onClose={() => setIsCancelOpen(false)}
        isLoading={isProcessing}
      />

      <ConfirmDialog
        isOpen={isCloseOpen}
        onClose={() => setIsCloseOpen(false)}
        onConfirm={handleClose}
        title="Close Session"
        description={`Close session ${session.session_code}?`}
        confirmLabel="Close Session"
        cancelLabel="Keep Open"
        variant="warning"
        isLoading={isProcessing}
        details={
          <div className="space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Table</span>
              <span className="text-slate-200 font-medium">
                {session.table_name}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Customer</span>
              <span className="text-slate-200 font-medium">
                {session.customer_name}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Grand Total</span>
              <span className="text-orange-400 font-bold">
                {formatCurrency(displayTotal)}
              </span>
            </div>
          </div>
        }
      />
    </>
  );
}

function StatCard({
  label,
  value,
  icon,
  color,
  isText = false,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  color: string;
  isText?: boolean;
}) {
  const colorMap: Record<string, string> = {
    emerald: "bg-emerald-500/10 border-emerald-500/20 text-emerald-500",
    amber: "bg-amber-500/10 border-amber-500/20 text-amber-500",
    orange: "bg-blue-500/10 border-blue-500/20 text-[#2563eb] dark:text-blue-400",
    blue: "bg-indigo-500/10 border-indigo-500/20 text-indigo-500",
  };
  return (
    <div
      className={clsx(
        "flex flex-col items-center gap-1.5 p-3 rounded-xl border",
        colorMap[color]
      )}
    >
      {icon}
      <span className={clsx("font-bold", isText ? "text-sm" : "text-xl")}>
        {value}
      </span>
      <span className="text-[10px] text-slate-500 font-medium text-center">
        {label}
      </span>
    </div>
  );
}