import { useCallback, useState } from "react";
import { useOutletContext } from "react-router-dom";
import PendingReviewList from "../../components/accountant/PendingReviewList";
import ApprovalActions from "../../components/accountant/ApprovalActions";
import SessionOverview from "../../components/accountant/SessionOverview";
import { approveRound, rejectRound, getPendingApprovalRounds } from "../../api/roundApi";
import { useNotification } from "../../hooks/useNotification";
import { useCurrentUser, useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchAllSessions } from "../../store/slices/sessionSlice";
import { emitLiveEvent, useLiveSync } from "../../utils/liveSync";
import type { AccountantLayoutOutletContext } from "../../layouts/AccountantLayout";
import type { RejectionCode } from "../../types/round";
import { RefreshCw } from "lucide-react";
import { clsx } from "clsx";

type ReviewTab = "pending" | "sessions";

export default function ReviewPage() {
  const outletCtx = useOutletContext<AccountantLayoutOutletContext | undefined>();
  const globalSearch = outletCtx?.searchQuery ?? "";

  const user = useCurrentUser();
  const dispatch = useAppDispatch();
  const sessions = useAppSelector((s) => s.session?.sessions ?? []);
  const activeSessionCount = sessions.filter(
    (s) => s.status === "Active" || s.status === "Billed"
  ).length;

  const { notifySuccess, notifyError, notifyWarning } = useNotification();
  const [activeTab, setActiveTab] = useState<ReviewTab>("pending");
  const [pendingCount, setPendingCount] = useState(0);
  const [isApprovingAll, setIsApprovingAll] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);

  // Live refresh active sessions whenever an order is submitted or approved
  useLiveSync(["ORDER_APPROVED", "ORDER_SUBMITTED", "SESSION_UPDATED"], () => {
    dispatch(fetchAllSessions(undefined));
  });

  const handleManualRefresh = () => {
    setRefreshNonce((n) => n + 1);
    dispatch(fetchAllSessions(undefined));
  };

  const handleApprove = useCallback(
    async (roundId: string) => {
      if (!user?.id) return;
      try {
        await approveRound({ round_id: roundId, approved_by: user.id });
        notifySuccess("Round Approved", "Order has been sent to the kitchen");
        dispatch(fetchAllSessions(undefined));
        emitLiveEvent("ORDER_APPROVED", { roundId });
      } catch (err: unknown) {
        const e = err as { message?: string };
        notifyError("Approval Failed", e.message || "Could not approve round");
        throw err;
      }
    },
    [user?.id, notifySuccess, notifyError, dispatch]
  );

  const handleReject = useCallback(
    async (roundId: string, reason: string, code: RejectionCode) => {
      if (!user?.id) return;
      try {
        await rejectRound({
          round_id: roundId,
          rejection_reason: reason,
          rejection_code: code,
          rejected_by: user.id,
        });
        notifyWarning("Round Rejected", "Customer has been notified");
        dispatch(fetchAllSessions(undefined));
        emitLiveEvent("ORDER_REJECTED", { roundId, reason });
      } catch (err: unknown) {
        const e = err as { message?: string };
        notifyError("Rejection Failed", e.message || "Could not reject round");
        throw err;
      }
    },
    [user?.id, notifyWarning, notifyError, dispatch]
  );

  const handleApproveAll = useCallback(async () => {
    if (!user?.id) return;
    setIsApprovingAll(true);
    try {
      const pending = await getPendingApprovalRounds();
      let successCount = 0;
      for (const round of pending) {
        try {
          await approveRound({ round_id: round.id, approved_by: user.id });
          successCount++;
        } catch {
          // Continue with others
        }
      }
      notifySuccess(
        "Bulk Approval Complete",
        `${successCount} of ${pending.length} rounds approved`
      );
      dispatch(fetchAllSessions(undefined));
      emitLiveEvent("ORDER_APPROVED");
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Bulk Approval Failed", e.message || "Could not approve all rounds");
    } finally {
      setIsApprovingAll(false);
    }
  }, [user?.id, notifySuccess, notifyError, dispatch]);

  return (
    <div className="space-y-6 pb-8">
      {/* ─── Page Header ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Order Approvals
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Verify incoming customer order rounds before sending them to the kitchen.
          </p>
        </div>

        <button
          type="button"
          onClick={handleManualRefresh}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-700/60 text-xs font-semibold text-slate-400 hover:text-slate-100 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* ─── Main Card with Royal Blue Underline Tabs ─── */}
      <div className="rounded-2xl bg-slate-800 border border-slate-700/60 shadow-xs overflow-hidden">
        <div className="px-5 pt-3.5 border-b border-slate-700/50 flex items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveTab("pending")}
            className={clsx(
              "relative pb-3 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer",
              activeTab === "pending"
                ? "text-[#2563eb] dark:text-blue-400"
                : "text-slate-500 hover:text-slate-200"
            )}
          >
            <span>Pending review</span>
            <span
              className={clsx(
                "px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums",
                activeTab === "pending"
                  ? "bg-blue-500/15 text-[#2563eb] dark:text-blue-400"
                  : "bg-slate-700/50 text-slate-400"
              )}
            >
              {pendingCount}
            </span>
            {activeTab === "pending" && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#2563eb] dark:bg-blue-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("sessions")}
            className={clsx(
              "relative pb-3 text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer",
              activeTab === "sessions"
                ? "text-[#2563eb] dark:text-blue-400"
                : "text-slate-500 hover:text-slate-200"
            )}
          >
            <span>Active sessions</span>
            <span
              className={clsx(
                "px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums",
                activeTab === "sessions"
                  ? "bg-blue-500/15 text-[#2563eb] dark:text-blue-400"
                  : "bg-slate-700/50 text-slate-400"
              )}
            >
              {activeSessionCount}
            </span>
            {activeTab === "sessions" && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#2563eb] dark:bg-blue-400" />
            )}
          </button>
        </div>

        <div className="p-5 space-y-5">
          {activeTab === "pending" && (
            <>
              <ApprovalActions
                onApproveAll={handleApproveAll}
                pendingCount={pendingCount}
                isApproving={isApprovingAll}
              />

              <PendingReviewList
                onApprove={handleApprove}
                onReject={handleReject}
                onPendingCountChange={setPendingCount}
                externalSearch={globalSearch}
                refreshNonce={refreshNonce}
              />
            </>
          )}

          {activeTab === "sessions" && (
            <SessionOverview externalSearch={globalSearch} />
          )}
        </div>
      </div>
    </div>
  );
}
