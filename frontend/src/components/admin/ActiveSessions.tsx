// src/components/admin/ActiveSessions.tsx
import React, {
  useState,
  useEffect,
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
import Card from "../common/Card";
import Badge from "../common/Badge";
import SearchBar from "../common/SearchBar";
import Tabs from "../common/Tabs";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import ConfirmDialog from "../common/ConfirmDialog";
import {
  formatCurrency,
  formatTime,
  formatElapsedTime,
  getMinutesElapsed,
} from "../../utils/formatters";
import { useNow } from "../../context/TimezoneContext";
import { useNotification } from "../../hooks/useNotification";
import { Clock, User, MapPin, UtensilsCrossed } from "lucide-react";
import SessionActionsMenu from "./SessionActionsMenu";
import SessionDetailModal from "./SessionDetailModal";
import CancelReasonDialog from "./CancelReasonDialog";
import { useLiveSync } from "../../utils/liveSync";

type SessionFilter = "all" | "Active" | "Billed" | "Closed" | "Cancelled";
const POLL_INTERVAL_MS = 3000;

// ─── Enrichment helpers (shared logic) ──────────────────────────────────────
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

// ─── Main Component ─────────────────────────────────────────────────────────

export default function ActiveSessions() {
  const dispatch = useAppDispatch();
  const { sessions = [], isLoading } = useAppSelector((s) => s.session ?? {});
  const menuItems = useAppSelector((s) => s.menu.items);
  const [filter, setFilter] = useState<SessionFilter>("all");
  const [search, setSearch] = useState("");
  const [sessionTotals, setSessionTotals] = useState<Record<string, number>>({});

  const loadSessions = useCallback(async () => {
    await dispatch(fetchAllSessions(undefined));
  }, [dispatch]);

  // Real-time live sync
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

  useEffect(() => {
    if (menuItems.length === 0) {
      dispatch(fetchMenuItems({ available_only: false }));
    }
  }, [dispatch, menuItems.length]);

  const menuByBusyId = useMemo(() => {
    const map = new Map<string, MenuItem>();
    for (const m of menuItems) {
      if (m.busy_item_id) map.set(m.busy_item_id, m);
    }
    return map;
  }, [menuItems]);

  const filteredSessions = useMemo(() => {
    const list = sessions ?? [];
    return list
      .filter((s) => filter === "all" || s.status === filter)
      .filter(
        (s) =>
          !search.trim() ||
          s.session_code?.toLowerCase().includes(search.toLowerCase()) ||
          s.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
          s.table_name?.toLowerCase().includes(search.toLowerCase())
      );
  }, [sessions, filter, search]);

  // Compute enriched totals for all visible sessions
  useEffect(() => {
    if (filteredSessions.length === 0 || menuByBusyId.size === 0) return;

    let mounted = true;
    (async () => {
      const totals: Record<string, number> = {};
      await Promise.all(
        filteredSessions.map(async (session) => {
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
                  menu?.tax_rate ??
                  (menu as any)?.gst_rate ??
                  (it as any).tax_rate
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

            totals[session.id] = round2(subtotal - discountTotal + taxTotal);
          } catch {
            totals[session.id] = toNum(session.grand_total);
          }
        })
      );
      if (mounted) setSessionTotals(totals);
    })();

    return () => {
      mounted = false;
    };
  }, [filteredSessions, menuByBusyId]);

  const statusCounts: Record<SessionFilter, number> = useMemo(
    () => ({
      all: sessions.length,
      Active: sessions.filter((s) => s.status === "Active").length,
      Billed: sessions.filter((s) => s.status === "Billed").length,
      Closed: sessions.filter((s) => s.status === "Closed").length,
      Cancelled: sessions.filter((s) => s.status === "Cancelled").length,
    }),
    [sessions]
  );

  if (isLoading && sessions.length === 0) {
    return <ChefLoader variant="inline" />;
  }

  return (
    <div className="space-y-4">
      <Tabs
        tabs={[
          { id: "all", label: "All", badge: statusCounts.all },
          { id: "Active", label: "Active", badge: statusCounts.Active },
          { id: "Billed", label: "Billed", badge: statusCounts.Billed },
          { id: "Closed", label: "Closed", badge: statusCounts.Closed },
          {
            id: "Cancelled",
            label: "Cancelled",
            badge: statusCounts.Cancelled,
            disabled: statusCounts.Cancelled === 0,
          },
        ]}
        activeTab={filter}
        onChange={(id) => setFilter(id as SessionFilter)}
        variant="pills"
        size="sm"
      />

      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder="Search by session, customer, or table..."
        variant="filled"
        size="sm"
      />

      {filteredSessions.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed className="w-8 h-8 text-slate-400" />}
          title="No Sessions Found"
          description={
            search ? `No sessions matching "${search}"` : "No sessions yet"
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredSessions.map((session) => (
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
        `Session ${session.session_code} has been cancelled`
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
        `Session ${session.session_code} has been closed`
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
      <Card padding="none" hoverable>
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-orange-500/15 border border-orange-500/25 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4 text-orange-400" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-slate-100">
                    {session.table_name}
                  </p>
                  <span className="text-[10px] text-slate-600 truncate">
                    {session.session_code}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-0.5">
                  <span className="flex items-center gap-1">
                    <User className="w-3 h-3" />
                    {session.customer_name}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatElapsedTime(
                      getMinutesElapsed(session.opened_at, now)
                    )}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Badge
                variant={
                  session.payment_status === "Completed"
                    ? "success"
                    : session.payment_status === "Pending"
                      ? "warning"
                      : "default"
                }
                size="xs"
              >
                {session.payment_status}
              </Badge>
              <Badge
                variant={
                  session.status === "Active"
                    ? "success"
                    : session.status === "Billed"
                      ? "warning"
                      : session.status === "Closed"
                        ? "default"
                        : "danger"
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
            <div className="flex items-center gap-4 text-slate-500">
              <span>Started: {formatTime(session.opened_at)}</span>
              {session.order_rounds_count !== undefined && (
                <span>{session.order_rounds_count} rounds</span>
              )}
            </div>
            <span className="text-base font-bold text-orange-400">
              {formatCurrency(displayTotal)}
            </span>
          </div>
        </div>
      </Card>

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
        description={`Close session ${session.session_code}? This marks the dining session as complete.`}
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