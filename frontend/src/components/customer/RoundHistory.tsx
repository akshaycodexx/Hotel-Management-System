import { useState, useEffect, useCallback } from "react";
import { useAppSelector } from "../../store/hooks";
import { getSessionRounds } from "../../api/roundApi";
import type { OrderRound } from "../../types/round";
import RoundSummary from "./RoundSummary";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import Tabs from "../common/Tabs";
import { formatCurrency } from "../../utils/formatters";
import { useSessionPolling } from "../../hooks/usePolling";
import { History, CheckCircle2, Clock, XCircle, ClipboardList } from "lucide-react";

type HistoryFilter = "all" | "active" | "served" | "rejected";

export default function RoundHistory() {
  const session = useAppSelector((state) => state.session.currentSession);
  const [rounds, setRounds] = useState<OrderRound[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<HistoryFilter>("all");

  const fetchRounds = useCallback(async () => {
    if (!session?.id) return;
    try {
      const data = await getSessionRounds(session.id);
      setRounds(data);
    } catch (err) {
      console.warn("Failed to fetch round history:", err);
    } finally {
      setIsLoading(false);
    }
  }, [session?.id]);

  useEffect(() => {
    fetchRounds();
  }, [fetchRounds]);

  useSessionPolling(fetchRounds, !!session);

  const filteredRounds = rounds.filter((r) => {
    switch (filter) {
      case "active":
        return !["Served", "Rejected"].includes(r.status);
      case "served":
        return r.status === "Served";
      case "rejected":
        return r.status === "Rejected";
      default:
        return true;
    }
  });

  const activeCount = rounds.filter(
    (r) => !["Served", "Rejected"].includes(r.status)
  ).length;
  const servedCount = rounds.filter((r) => r.status === "Served").length;
  const rejectedCount = rounds.filter(
    (r) => r.status === "Rejected"
  ).length;

  const totalAmount = rounds
    .filter((r) => r.status !== "Rejected")
    .reduce((sum, r) => sum + r.round_subtotal, 0);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-48">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-orange-400" />
          <h2 className="text-base font-bold text-slate-100">
            Order History
          </h2>
        </div>
        {rounds.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Total:</span>
            <span className="text-sm font-bold text-orange-400">
              {formatCurrency(totalAmount)}
            </span>
          </div>
        )}
      </div>

      {/* Filter Tabs */}
      {rounds.length > 0 && (
        <Tabs
          tabs={[
            { id: "all", label: "All", badge: rounds.length },
            {
              id: "active",
              label: "Active",
              badge: activeCount,
              icon: <Clock className="w-3 h-3" />,
            },
            {
              id: "served",
              label: "Served",
              badge: servedCount,
              icon: <CheckCircle2 className="w-3 h-3" />,
            },
            {
              id: "rejected",
              label: "Rejected",
              badge: rejectedCount,
              icon: <XCircle className="w-3 h-3" />,
              disabled: rejectedCount === 0,
            },
          ]}
          activeTab={filter}
          onChange={(id) => setFilter(id as HistoryFilter)}
          variant="pills"
          size="sm"
        />
      )}

      {/* Rounds List */}
      {filteredRounds.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="w-8 h-8 text-slate-400" />}
          title={
            filter === "all"
              ? "No Orders Yet"
              : `No ${filter} orders`
          }
          description={
            filter === "all"
              ? "Your order history will appear here"
              : `No orders with "${filter}" status`
          }
          size="sm"
        />
      ) : (
        <div className="space-y-3">
          {filteredRounds
            .sort((a, b) => b.round_number - a.round_number)
            .map((round) => (
              <RoundSummary
                key={round.id}
                round={round}
                showItems
              />
            ))}
        </div>
      )}
    </div>
  );
}