import React, { useEffect, useCallback, useMemo } from "react";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import type { KitchenFilters as KitchenFiltersType } from "../../types/kitchen";
import {
  fetchKitchenQueue,
  fetchKitchenStats,
  acceptKitchenRound,
  markRoundPreparing,
  markRoundReady,
} from "../../store/slices/kitchenSlice";
import { useKitchenPolling } from "../../hooks/usePolling";
import { useLiveSync, emitLiveEvent } from "../../utils/liveSync";
import { KITCHEN_COLUMNS } from "../../types/kitchen";
import KitchenOrderCard from "./KitchenOrderCard";
import EmptyState from "../common/EmptyState";
import ChefLoader from "../ChefLoader";
import { clsx } from "clsx";
import { useNotification } from "../../hooks/useNotification";
import {
  ClipboardList, ChefHat, Bell, CheckCircle,
} from "lucide-react";

const COLUMN_ICONS: Record<string, React.ReactNode> = {
  ClipboardList: <ClipboardList className="w-4 h-4" />,
  ChefHat: <ChefHat className="w-4 h-4" />,
  Bell: <Bell className="w-4 h-4" />,
  CheckCircle: <CheckCircle className="w-4 h-4" />,
};

const COLUMN_VISIBILITY_KEY: Record<string, keyof KitchenFiltersType> = {
  queue: "show_queue",
  preparing: "show_preparing",
  ready: "show_ready",
  served: "show_served",
};

export default function KitchenBoard() {
  const dispatch = useAppDispatch();
  const { orders, isLoading, error, filters } = useAppSelector(
    (state) => state.kitchen
  );

  useEffect(() => {
    dispatch(fetchKitchenQueue());
    dispatch(fetchKitchenStats());
  }, [dispatch]);

  const pollCallback = useCallback(async () => {
    await dispatch(fetchKitchenQueue()).unwrap();
    await dispatch(fetchKitchenStats()).unwrap();
  }, [dispatch]);

  // Real-time live synchronization
  useLiveSync(["ORDER_APPROVED", "ORDER_READY", "ORDER_SERVED", "ALL"], () => {
    pollCallback();
  });

  useKitchenPolling(pollCallback, true);

  const columnOrders = useMemo(() => {
    const grouped: Record<string, typeof orders> = {};
    KITCHEN_COLUMNS.forEach((col) => {
      const colItems = orders.filter((order) =>
        col.status_filter.includes(order.round.status)
      );

      // ONLY for the "served" column: show latest served order at the very top (descending)
      if (col.id === "served") {
        colItems.sort((a, b) => {
          const getServedTime = (card: typeof a) => {
            const r = (card.round || {}) as any;
            for (const key of [
              "served_at",
              "updated_at",
              "ready_at",
              "prepared_at",
              "approved_at",
              "created_at",
              "locked_at",
            ]) {
              if (r[key]) {
                const ms = new Date(r[key]).getTime();
                if (!Number.isNaN(ms) && ms > 0) return ms;
              }
            }
            return 0;
          };

          const timeA = getServedTime(a);
          const timeB = getServedTime(b);
          if (timeB !== timeA) {
            return timeB - timeA; // Latest served first (descending)
          }

          // Secondary tiebreaker: round_number descending (Round 3 before Round 2 before Round 1)
          const roundDiff =
            (Number(b.round?.round_number) || 0) -
            (Number(a.round?.round_number) || 0);
          if (roundDiff !== 0) return roundDiff;

          // Tertiary tiebreaker: id string comparison
          return String(b.round?.id || "").localeCompare(
            String(a.round?.id || "")
          );
        });
      }

      grouped[col.id] = colItems;
    });
    return grouped;
  }, [orders]);

  const visibleColumns = useMemo(
    () =>
      KITCHEN_COLUMNS.filter(
        (col) => filters[COLUMN_VISIBILITY_KEY[col.id]] !== false
      ),
    [filters]
  );

  const { notifySuccess, notifyError } = useNotification();

  const handleAccept = useCallback(
    async (roundId: string) => {
      try {
        await dispatch(acceptKitchenRound(roundId)).unwrap();
        notifySuccess("Order Accepted", "Order moved to preparing");
      } catch (err: any) {
        notifyError("Failed to Accept", err?.message || err || "Could not accept order");
      }
    },
    [dispatch, notifySuccess, notifyError]
  );

  const handlePreparing = useCallback(
    async (roundId: string) => {
      try {
        await dispatch(markRoundPreparing(roundId)).unwrap();
        notifySuccess("Preparing Started", "Order is now being cooked");
      } catch (err: any) {
        notifyError("Failed", err?.message || err || "Could not update status");
      }
    },
    [dispatch, notifySuccess, notifyError]
  );

  const handleReady = useCallback(
    async (roundId: string) => {
      try {
        await dispatch(markRoundReady(roundId)).unwrap();
        notifySuccess("Order Ready", "Dishes on pickup pass — waiting for waiter pickup");
        emitLiveEvent("ORDER_READY", { roundId });
      } catch (err: any) {
        notifyError("Failed", err?.message || err || "Could not mark ready");
      }
    },
    [dispatch, notifySuccess, notifyError]
  );

  if (isLoading && orders.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  // Dynamic responsive grid based on visible column count
  const columnCount = visibleColumns.length;
  const gridClass = clsx(
    "grid gap-3 sm:gap-4 p-2 sm:p-4 h-full min-h-0",
    // Mobile: 1 column (vertical scroll on mobile if stacked)
    "grid-cols-1",
    // Tablet: 2 columns
    columnCount >= 2 && "sm:grid-cols-2",
    // Laptop: 3 columns
    columnCount >= 3 && "lg:grid-cols-3",
    // Desktop: 4 columns
    columnCount >= 4 && "xl:grid-cols-4"
  );

  return (
    <div className="h-full w-full min-h-0 overflow-y-auto sm:overflow-hidden flex flex-col">
      <div className={gridClass}>
        {visibleColumns.map((column) => {
          const colOrders = columnOrders[column.id] || [];

          return (
            <div
              key={column.id}
              className={clsx(
                "flex flex-col rounded-2xl border shadow-xl w-full min-w-0 h-full min-h-0 overflow-hidden backdrop-blur-sm transition-all",
                column.color,
                column.accentBorder
              )}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/80 bg-slate-900/90 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className={clsx("p-1.5 rounded-lg border", column.headerColor)}>
                    {COLUMN_ICONS[column.icon]}
                  </div>
                  <h3 className="text-sm font-bold text-slate-100 tracking-wide">
                    {column.title}
                  </h3>
                </div>
                <span className={clsx("px-2.5 py-0.5 rounded-full text-xs font-bold font-mono", column.badgeColor)}>
                  {colOrders.length}
                </span>
              </div>

              {/* Column Content — Independent Internal Scroll */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 overscroll-contain">
                {colOrders.length === 0 ? (
                  <div className="h-full min-h-[160px] flex items-center justify-center p-4">
                    <EmptyState
                      icon={COLUMN_ICONS[column.icon]}
                      title={`No orders ${column.title.toLowerCase()}`}
                      size="sm"
                    />
                  </div>
                ) : (
                  colOrders.map((order) => (
                    <KitchenOrderCard
                      key={order.round.id}
                      order={order}
                      onAccept={handleAccept}
                      onMarkPreparing={handlePreparing}
                      onMarkReady={handleReady}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}