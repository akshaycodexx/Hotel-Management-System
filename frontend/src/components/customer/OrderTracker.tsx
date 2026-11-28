import { useEffect, useCallback, useState, useMemo, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAppSelector, useAppDispatch } from "../../store/hooks";
import { getSessionRounds } from "../../api/roundApi";
import { fetchMenuItems } from "../../store/slices/menuSlice";
import type { OrderRound, RoundStatus } from "../../types/round";
import type { MenuItem } from "../../types/menu";
import { StepProgress } from "../common/ProgressBar";
import Badge from "../common/Badge";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import Button from "../common/Button";
import { formatTime, formatCurrency } from "../../utils/formatters";
import { useOrderPolling } from "../../hooks/usePolling";
import { useLiveSync } from "../../utils/liveSync";
import { useGlobalTimezone } from "../../hooks/useGlobalTimezone";
import toast from "react-hot-toast";
import {
  Clock, CheckCircle2, ChefHat, UtensilsCrossed,
  PackageCheck, XCircle, RefreshCw, Receipt, ClipboardList,
} from "lucide-react";
import { clsx } from "clsx";

// ─── Helpers (same as BillView) ─────────────────────────────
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

const STATUS_STEPS = [
  { label: "Submitted", icon: <PackageCheck className="w-3 h-3" /> },
  { label: "Approved", icon: <CheckCircle2 className="w-3 h-3" /> },
  { label: "Preparing", icon: <ChefHat className="w-3 h-3" /> },
  { label: "Ready", icon: <UtensilsCrossed className="w-3 h-3" /> },
  { label: "Served", icon: <CheckCircle2 className="w-3 h-3" /> },
];

const STATUS_STEP_MAP: Record<string, number> = {
  Draft: 0,
  Locked: 0,
  "Pending Approval": 0,
  Approved: 1,
  "In Kitchen Queue": 1,
  "Kitchen Accepted": 2,
  Preparing: 2,
  Prepared: 3,
  Ready: 3,
  Served: 4,
  Rejected: 0,
  Cancelled: 0,
};

const ACTIVE_STATUSES: string[] = [
  "Draft", "Locked", "Pending Approval", "Approved",
  "In Kitchen Queue", "Kitchen Accepted", "Preparing", "Prepared", "Ready",
];

const TERMINAL_STATUSES: string[] = ["Served", "Rejected", "Cancelled"];

export default function OrderTracker() {
  useGlobalTimezone();
  const dispatch = useAppDispatch();
  const session = useAppSelector((state) => state.session.currentSession);
  const navigate = useNavigate();
  const { tableId } = useParams<{ tableId: string }>();
  const menuItems = useAppSelector((s) => s.menu.items);
  const [rounds, setRounds] = useState<OrderRound[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const prevStatusesRef = useRef<Map<string, RoundStatus>>(new Map());
  const isFirstLoadRef = useRef(true);

  // Load menu items for GST/Discount enrichment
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

  const fetchRounds = useCallback(async (isManual = false) => {
    if (!session?.id) return;
    if (isManual) setIsRefreshing(true);
    try {
      const data = await getSessionRounds(session.id);

      // Notify customer if kitchen/staff updated status without reloading the page
      if (!isFirstLoadRef.current) {
        data.forEach((r) => {
          const oldStatus = prevStatusesRef.current.get(r.id);
          if (oldStatus && oldStatus !== r.status) {
            if (r.status === "Kitchen Accepted") {
              toast.success(`Kitchen accepted Round #${r.round_number}.`);
            } else if (r.status === "Preparing") {
              toast.success(`Round #${r.round_number} is being prepared in the kitchen.`);
            } else if (r.status === "Ready" || r.status === "Prepared") {
              toast.success(`Round #${r.round_number} is ready for table delivery!`, { duration: 5000 });
            } else if (r.status === "Served") {
              toast.success(`Round #${r.round_number} has been served.`);
            } else if (r.status === "Approved") {
              toast.success(`Round #${r.round_number} approved! Sent to kitchen.`);
            } else if (r.status === "Rejected") {
              toast.error(`Round #${r.round_number} rejected: ${r.rejection_reason || "Check with staff"}`);
            }
          }
        });
      }
      isFirstLoadRef.current = false;

      // Keep current statuses in ref
      const nextMap = new Map<string, RoundStatus>();
      data.forEach((r) => nextMap.set(r.id, r.status));
      prevStatusesRef.current = nextMap;

      setRounds(data);
    } catch (err) {
      console.warn("Failed to fetch rounds:", err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [session?.id]);

  useEffect(() => {
    fetchRounds();
  }, [fetchRounds]);

  // If any round is being processed by the kitchen, auto-refresh fast (every 3 seconds)
  const hasActiveOrders = useMemo(() => {
    if (rounds.length === 0) return true;
    return rounds.some((r) => ACTIVE_STATUSES.includes(r.status));
  }, [rounds]);

  // Seamless component-level polling (no full page reload)
  useOrderPolling(fetchRounds, !!session, hasActiveOrders ? 2500 : 6000);

  // Real-time live synchronization
  useLiveSync(["ORDER_APPROVED", "ALL"], () => {
    fetchRounds();
  });

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-48">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  if (rounds.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
            <Clock className="w-4 h-4 text-orange-400" />
            Order Tracking
          </h2>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800/80 border border-slate-700/50 text-[10px] text-slate-300">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="font-medium text-emerald-400">Live Auto-Sync</span>
            </div>
            <button
              onClick={() => fetchRounds(true)}
              disabled={isRefreshing}
              className="p-1.5 rounded-lg bg-slate-800/80 border border-slate-700/50 text-slate-400 hover:text-slate-200 hover:bg-slate-700/50 active:scale-95 transition-all"
              title="Refresh status now"
              aria-label="Refresh orders"
            >
              <RefreshCw
                className={clsx(
                  "w-3.5 h-3.5 transition-transform",
                  isRefreshing && "animate-spin text-orange-400"
                )}
              />
            </button>
          </div>
        </div>
        <EmptyState
          icon={<ClipboardList className="w-8 h-8 text-slate-400" />}
          title="No Orders Yet"
          description="Your orders will appear here automatically once placed."
          size="sm"
        />
      </div>
    );
  }

  const sortedRounds = [...rounds].sort((a, b) => {
    const aActive = ACTIVE_STATUSES.includes(a.status);
    const bActive = ACTIVE_STATUSES.includes(b.status);
    if (aActive && !bActive) return -1;
    if (!aActive && bActive) return 1;
    return b.round_number - a.round_number;
  });

  return (
    <div className="space-y-4">
      {/* Payment Confirmed Banner */}
      {(session?.payment_status === "Completed" || session?.status === "Closed") && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-emerald-500/10 to-transparent border border-emerald-500/30 flex items-center justify-between gap-3 shadow-md shadow-emerald-500/5 animate-slide-up">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-2xl bg-emerald-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-100 truncate">Payment Confirmed & Settled ✅</p>
              <p className="text-[11px] text-slate-400 truncate">Your official bill receipt is ready to view & download</p>
            </div>
          </div>
          <Button
            size="xs"
            variant="primary"
            onClick={() => tableId && navigate(`/table/${tableId}/bill?showReceipt=true`)}
            leftIcon={<Receipt className="w-3.5 h-3.5" />}
            className="shrink-0 !bg-emerald-600 hover:!bg-emerald-500 text-white font-semibold shadow-sm"
          >
            View Bill
          </Button>
        </div>
      )}

      {/* Header with Live Sync badge & Manual Refresh button */}
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
          <Clock className="w-4 h-4 text-orange-400" />
          Order Tracking
          <Badge variant="primary" size="xs">
            {rounds.length} {rounds.length === 1 ? "round" : "rounds"}
          </Badge>
        </h2>

        <div className="flex items-center gap-2">
          {/* Live Auto-Sync indicator */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800/80 border border-slate-700/50 text-[10px] text-slate-300">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="font-medium text-emerald-400">
              {hasActiveOrders ? "Live (3s)" : "Live"}
            </span>
          </div>

          {/* Quick Refresh Button (Updates component only, no page reload) */}
          <button
            onClick={() => fetchRounds(true)}
            disabled={isRefreshing}
            className="p-1.5 rounded-lg bg-slate-800/80 border border-slate-700/50 text-slate-400 hover:text-slate-200 hover:bg-slate-700/50 active:scale-95 transition-all"
            title="Refresh status now (without page reload)"
            aria-label="Refresh orders"
          >
            <RefreshCw
              className={clsx(
                "w-3.5 h-3.5 transition-transform",
                isRefreshing && "animate-spin text-orange-400"
              )}
            />
          </button>
        </div>
      </div>

      {sortedRounds.map((round) => (
        <RoundTrackerCard
          key={round.id}
          round={round}
          menuByBusyId={menuByBusyId}
        />
      ))}
    </div>
  );
}

// ─── Round Card ────────────────────────────────────────────
function RoundTrackerCard({
  round,
  menuByBusyId,
}: {
  round: OrderRound;
  menuByBusyId: Map<string, MenuItem>;
}) {
  useGlobalTimezone();

  const isRejected = round.status === "Rejected";
  const isCancelled = round.status === "Cancelled";
  const isServed = round.status === "Served";
  const isFinished = TERMINAL_STATUSES.includes(round.status);

  const [expanded, setExpanded] = useState(!isFinished);

  const currentStepIndex = STATUS_STEP_MAP[round.status] ?? 0;

  const steps = STATUS_STEPS.map((step, index) => ({
    label: step.label,
    completed: isServed || index < currentStepIndex,
    active: !isServed && index === currentStepIndex,
  }));

  // ✅ NEW — Enrich items with GST/Discount
  const enrichedItems = useMemo(() => {
    return (round.items ?? []).map((it: any) => {
      const busyId = it.busy_item_id;
      const menu = busyId ? menuByBusyId.get(busyId) : undefined;

      const taxRate = normalizeRate(
        menu?.tax_rate ?? (menu as any)?.gst_rate ?? it.tax_rate
      );
      const discPct = normalizeRate(
        (menu as any)?.discount ?? it.discount_percent
      );

      const qty = toNum(it.quantity);
      const price = toNum(it.unit_price);
      const gross = qty * price;
      const discAmt = round2((gross * discPct) / 100);
      const net = gross - discAmt;
      const taxAmt = round2((net * taxRate) / 100);
      const lineTotal = round2(net + taxAmt);

      return {
        id: it.id,
        item_name: it.item_name,
        qty,
        price,
        gross: round2(gross),
        discPct,
        discAmt,
        taxRate,
        taxAmt,
        lineTotal,
      };
    });
  }, [round.items, menuByBusyId]);

  const roundTotal = useMemo(
    () => round2(enrichedItems.reduce((sum, it) => sum + it.lineTotal, 0)),
    [enrichedItems]
  );

  const badgeVariant:
    | "danger" | "teal" | "warning" | "primary" | "default" | "success" =
    isRejected || isCancelled
      ? "danger"
      : isServed
        ? "teal"
        : round.status === "Ready" || round.status === "Prepared"
          ? "success"
          : round.status === "Preparing" ||
            round.status === "Kitchen Accepted" ||
            (round.status as string) === "In Kitchen Queue"
            ? "warning"
            : "primary";

  return (
    <div
      className={clsx(
        "bg-slate-800/50 border rounded-2xl overflow-hidden transition-all",
        isRejected || isCancelled ? "border-red-500/30" :
          isServed ? "border-slate-700/30" :
            round.status === "Ready" || round.status === "Prepared" ? "border-emerald-500/30" :
              "border-orange-500/20"
      )}
    >
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-4"
      >
        <div className="flex items-center gap-3">
          <div
            className={clsx(
              "w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold",
              isRejected || isCancelled ? "bg-red-500/15 text-red-400" :
                isServed ? "bg-teal-500/15 text-teal-400" :
                  round.status === "Ready" || round.status === "Prepared" ? "bg-emerald-500/15 text-emerald-400" :
                    "bg-orange-500/15 text-orange-400"
            )}
          >
            R{round.round_number}
          </div>
          <div className="text-left">
            <p className="text-sm font-semibold text-slate-200">
              Round {round.round_number}
            </p>
            <p className="text-[10px] text-slate-500">
              {enrichedItems.length} items · {formatCurrency(roundTotal)}
            </p>
          </div>
        </div>

        <Badge variant={badgeVariant} size="xs" dot dotPulse={!isFinished}>
          {round.status}
        </Badge>
      </button>

      {/* Expanded Content */}
      {expanded && (
        <div className="px-4 pb-4 space-y-4 border-t border-slate-700/30 pt-4">
          {!isRejected && !isCancelled && (
            <StepProgress steps={steps} className="px-2" />
          )}

          {isRejected && round.rejection_reason && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20">
              <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium text-red-400">Rejected</p>
                <p className="text-xs text-red-300/70 mt-0.5">
                  {round.rejection_reason}
                </p>
              </div>
            </div>
          )}

          {/* ✅ NEW — Detailed items with GST/Discount breakdown */}
          <div className="space-y-2">
            {enrichedItems.map((it) => (
              <div
                key={it.id}
                className="border-t border-slate-700/20 pt-2 first:border-t-0 first:pt-0"
              >
                {/* Item name + gross price */}
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">
                    <span className="text-slate-500">x{it.qty}</span>{" "}
                    {it.item_name}
                  </span>
                  <span className="text-slate-400">
                    {formatCurrency(it.gross)}
                  </span>
                </div>

                {/* Discount */}
                {it.discPct > 0 && (
                  <div className="flex items-center justify-between pl-4 text-[10px] mt-0.5">
                    <span className="text-emerald-400/80">
                      Discount ({it.discPct}%)
                    </span>
                    <span className="text-emerald-400">
                      -{formatCurrency(it.discAmt)}
                    </span>
                  </div>
                )}

                {/* GST */}
                {it.taxRate > 0 && (
                  <div className="flex items-center justify-between pl-4 text-[10px] mt-0.5">
                    <span className="text-slate-500">
                      GST ({it.taxRate}%)
                    </span>
                    <span className="text-slate-400">
                      +{formatCurrency(it.taxAmt)}
                    </span>
                  </div>
                )}

                {/* Line Total */}
                <div className="flex items-center justify-between pl-4 text-[10px] mt-1 pt-1 border-t border-slate-700/20 font-semibold">
                  <span className="text-slate-400">Line Total</span>
                  <span className="text-slate-200">
                    {formatCurrency(it.lineTotal)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Round Total */}
          <div className="border-t border-slate-600/40 pt-2 flex items-center justify-between text-sm">
            <span className="text-slate-400 font-medium">Round Total</span>
            <span className="text-orange-400 font-bold">
              {formatCurrency(roundTotal)}
            </span>
          </div>

          {/* Timestamps */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-600">
            {round.locked_at && (
              <span>Submitted: {formatTime(round.locked_at)}</span>
            )}
            {round.approved_at && (
              <span>Approved: {formatTime(round.approved_at)}</span>
            )}
            {round.kitchen_accepted_at && (
              <span>Kitchen: {formatTime(round.kitchen_accepted_at)}</span>
            )}
            {round.prepared_at && (
              <span>Prepared: {formatTime(round.prepared_at)}</span>
            )}
            {round.ready_at && (
              <span>Ready: {formatTime(round.ready_at)}</span>
            )}
            {round.served_at && (
              <span>Served: {formatTime(round.served_at)}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}