// src/components/accountant/PendingReviewList.tsx
import { useState, useEffect, useCallback } from "react";
import { useAppSelector } from "../../store/hooks";
import { getPendingApprovalRounds, getSessionRounds } from "../../api/roundApi";
import type { OrderRound, RejectionCode } from "../../types/round";
import ReviewCard from "./ReviewCard";
import ChefLoader from "../ChefLoader";
import { useNotificationPolling } from "../../hooks/usePolling";
import { useLiveSync, emitLiveEvent } from "../../utils/liveSync";
import { CheckCircle2 } from "lucide-react";

interface PendingReviewListProps {
  onApprove: (roundId: string) => Promise<void> | void;
  onReject: (roundId: string, reason: string, code: RejectionCode) => Promise<void> | void;
  onPendingCountChange?: (count: number) => void;
  externalSearch?: string;
  refreshNonce?: number;
}

const PENDING_STATUSES: string[] = ["Locked", "Pending Approval"];

export default function PendingReviewList({
  onApprove,
  onReject,
  onPendingCountChange,
  externalSearch = "",
  refreshNonce = 0,
}: PendingReviewListProps) {
  const sessions = useAppSelector((s) => s.session?.sessions ?? []);

  const [rounds, setRounds] = useState<OrderRound[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchPending = useCallback(async () => {
    try {
      let data: OrderRound[] = [];
      try {
        data = await getPendingApprovalRounds();
      } catch {
        data = [];
      }

      if ((!data || data.length === 0) && sessions.length > 0) {
        const relevantSessions = sessions.filter(
          (s) => s.status === "Active" || s.status === "Billed"
        );

        const roundArrays = await Promise.all(
          relevantSessions.map((s) => getSessionRounds(s.id).catch(() => []))
        );

        data = roundArrays
          .flat()
          .filter((r) => PENDING_STATUSES.includes(r.status));
      }

      const finalData = Array.isArray(data) ? data : [];
      setRounds(finalData);
      onPendingCountChange?.(finalData.length);
    } catch (err) {
      console.warn("Failed to fetch pending rounds:", err);
      setRounds([]);
      onPendingCountChange?.(0);
    } finally {
      setIsLoading(false);
    }
  }, [sessions, onPendingCountChange]);

  useEffect(() => {
    fetchPending();
  }, [fetchPending, refreshNonce]);

  useNotificationPolling(fetchPending, true);

  useLiveSync(
    ["ORDER_APPROVED", "ORDER_REJECTED", "ORDER_SUBMITTED", "SESSION_UPDATED"],
    () => {
      fetchPending();
    }
  );

  useEffect(() => {
    const onFocus = () => fetchPending();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchPending]);

  const handleApproveClick = async (roundId: string) => {
    const roundToRemove = rounds.find((r) => r.id === roundId);
    setRounds((prev) => prev.filter((r) => r.id !== roundId));
    onPendingCountChange?.(Math.max(0, rounds.length - 1));

    try {
      await onApprove(roundId);
      emitLiveEvent("ORDER_APPROVED", { roundId });
      setTimeout(fetchPending, 500);
    } catch {
      if (roundToRemove) {
        setRounds((prev) => [roundToRemove, ...prev]);
        onPendingCountChange?.(rounds.length);
      }
    }
  };

  const handleRejectClick = async (
    roundId: string,
    reason: string,
    code: RejectionCode
  ) => {
    const roundToRemove = rounds.find((r) => r.id === roundId);
    setRounds((prev) => prev.filter((r) => r.id !== roundId));
    onPendingCountChange?.(Math.max(0, rounds.length - 1));

    try {
      await onReject(roundId, reason, code);
      emitLiveEvent("ORDER_REJECTED", { roundId, reason });
      setTimeout(fetchPending, 500);
    } catch {
      if (roundToRemove) {
        setRounds((prev) => [roundToRemove, ...prev]);
        onPendingCountChange?.(rounds.length);
      }
    }
  };

  const query = externalSearch.trim().toLowerCase();
  const filteredRounds = query
    ? rounds.filter(
        (r) =>
          r.round_code?.toLowerCase().includes(query) ||
          (r.items ?? []).some((item) =>
            item.item_name.toLowerCase().includes(query)
          )
      )
    : rounds;

  if (isLoading && rounds.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-60">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  if (filteredRounds.length === 0) {
    return (
      <div className="py-14 px-4 flex flex-col items-center justify-center text-center">
        <div className="w-12 h-12 rounded-2xl bg-slate-900/50 border border-slate-700/50 flex items-center justify-center mb-3.5">
          <CheckCircle2 className="w-5 h-5 text-slate-400" />
        </div>
        <h3 className="text-sm font-bold text-slate-100">
          {query ? "No matching orders" : "You're all caught up"}
        </h3>
        <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
          {query
            ? "No pending order rounds match your current search filter."
            : "New order rounds will appear here as soon as a customer submits an order."}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {filteredRounds
        .slice()
        .sort(
          (a, b) =>
            new Date(a.locked_at || a.created_at).getTime() -
            new Date(b.locked_at || b.created_at).getTime()
        )
        .map((round) => (
          <ReviewCard
            key={round.id}
            round={round}
            onApprove={() => handleApproveClick(round.id)}
            onReject={(reason, code) =>
              handleRejectClick(round.id, reason, code)
            }
          />
        ))}
    </div>
  );
}
