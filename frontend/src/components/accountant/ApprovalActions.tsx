import Button from "../common/Button";
import { CheckCheck, ClipboardList } from "lucide-react";

interface ApprovalActionsProps {
  onApproveAll: () => void;
  pendingCount: number;
  isApproving?: boolean;
  className?: string;
}

export default function ApprovalActions({
  onApproveAll,
  pendingCount,
  isApproving = false,
  className,
}: ApprovalActionsProps) {
  if (pendingCount === 0) return null;

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-blue-500/[0.07] border border-blue-500/25 rounded-xl ${className ?? ""}`}
    >
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center shrink-0">
          <ClipboardList className="w-4 h-4 text-[#2563eb] dark:text-blue-400" />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-100">
            {pendingCount} order{pendingCount !== 1 ? "s" : ""} awaiting review
          </p>
          <p className="text-xs text-slate-500">
            Approve to send directly to kitchen display or reject with a reason
          </p>
        </div>
      </div>

      {pendingCount > 1 && (
        <Button
          variant="primary"
          size="sm"
          className="w-full sm:w-auto !bg-[#2563eb] hover:!bg-[#1d4ed8]"
          onClick={onApproveAll}
          isLoading={isApproving}
          leftIcon={<CheckCheck className="w-4 h-4" />}
        >
          Approve All ({pendingCount})
        </Button>
      )}
    </div>
  );
}