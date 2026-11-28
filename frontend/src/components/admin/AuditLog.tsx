// src/components/admin/AuditLog.tsx
import React, { useState, useEffect, useCallback } from "react";
import { getAuditLogs } from "../../api/reportApi";
import type { AuditLogEntry } from "../../types";
import Card from "../common/Card";
import SearchBar from "../common/SearchBar";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import { dataCache } from "../../utils/dataCache";
import Badge from "../common/Badge";
import Button from "../common/Button";
import { formatDateTime } from "../../utils/formatters";
import { exportTableToExcel } from "../../utils/excelExport";
import { useGlobalTimezone } from "../../hooks/useGlobalTimezone";
import { ChevronLeft, ChevronRight, RefreshCw, FileText, AlertTriangle, FileSpreadsheet } from "lucide-react";
import toast from "react-hot-toast";

const PER_PAGE = 20;

const EVENT_TYPE_COLORS: Record<string, string> = {
  ROUND_LOCKED: "info",
  ROUND_APPROVED: "success",
  ROUND_REJECTED: "danger",
  SESSION_CREATED: "purple",
  SESSION_CLOSED: "default",
  PAYMENT_CONFIRMED: "success",
  BUSY_SYNC_SUCCESS: "teal",
  BUSY_SYNC_FAILURE: "danger",
};

export default function AuditLog() {
  useGlobalTimezone(); // ✅ Re-renders on TZ change so timestamps update

  const [logs, setLogs] = useState<AuditLogEntry[]>(() => dataCache.get("admin_audit_logs") || []);
  const [total, setTotal] = useState(() => dataCache.get<number>("admin_audit_total") || 0);
  const [isLoading, setIsLoading] = useState(() => !dataCache.has("admin_audit_logs"));
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const handleExportAuditExcel = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await getAuditLogs(
        search ? { event_type: search } : undefined,
        { page: 1, per_page: 500 }
      );
      const exportLogs = Array.isArray(res?.logs) ? res.logs : [];
      if (exportLogs.length === 0) {
        toast.error("No audit logs to export.");
        return;
      }
      await exportTableToExcel({
        filename: "Security_Audit_Logs",
        sheetName: "Audit Logs",
        title: "Security & Activity Audit Log",
        subtitle: search
          ? `Filter: ${search} (${exportLogs.length} entries)`
          : `Latest ${exportLogs.length} audit entries`,
        columns: [
          { header: "Timestamp", type: "center" },
          { header: "Event Type", type: "center" },
          { header: "Performed By", type: "text" },
          { header: "Details", type: "text" },
          { header: "IP Address", type: "center" },
        ],
        rows: exportLogs.map((l) => [
          formatDateTime(l.timestamp ?? (l as unknown as { created_at?: string }).created_at ?? ""),
          l.event_type,
          l.performed_by_name || l.performed_by || "system",
          l.details || "—",
          l.ip_address || "—",
        ]),
      });
      toast.success(`Downloaded Audit Log Excel (${exportLogs.length} entries)`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Audit export failed");
    } finally {
      setExporting(false);
    }
  };

  const fetchLogs = useCallback(async () => {
    if (!dataCache.has("admin_audit_logs")) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const data = await getAuditLogs(
        search ? { event_type: search } : undefined,
        { page, per_page: PER_PAGE }
      );

      // ✅ Defensive: guard against missing/malformed response shape
      const safeLogs = Array.isArray(data?.logs) ? data.logs : [];
      const safeTotal = typeof data?.total === "number" ? data.total : safeLogs.length;

      setLogs(safeLogs);
      setTotal(safeTotal);
      if (page === 1 && !search) {
        dataCache.set("admin_audit_logs", safeLogs);
        dataCache.set("admin_audit_total", safeTotal);
      }
    } catch (err: unknown) {
      const e = err as { message?: string };
      console.warn("Failed to fetch audit logs:", e.message);
      setLogs([]);          // ✅ ALWAYS reset to empty array on error
      setTotal(0);
      setError(e.message || "Failed to load audit logs");
    } finally {
      setIsLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="flex items-center gap-2">
        <SearchBar
          value={search}
          onChange={setSearch}
          onSearch={() => {
            setPage(1);
            fetchLogs();
          }}
          placeholder="Filter by event type (e.g. ROUND_APPROVED)..."
          variant="filled"
          size="sm"
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setPage(1);
            fetchLogs();
          }}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh
        </Button>
        <button
          type="button"
          onClick={handleExportAuditExcel}
          disabled={exporting || logs.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-45 shrink-0"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>{exporting ? "Exporting..." : "Export Excel"}</span>
        </button>
      </div>

      {/* Loading / Error / Empty / Data */}
      {isLoading && logs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center min-h-48">
          <ChefLoader variant="inline" />
        </div>
      ) : error ? (
        <EmptyState
          icon={<AlertTriangle className="w-8 h-8 text-amber-500" />}
          title="Failed to Load Audit Logs"
          description={error}
          action={{
            label: "Retry",
            onClick: fetchLogs,
            icon: <RefreshCw className="w-4 h-4" />,
          }}
        />
      ) : (logs?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<FileText className="w-8 h-8 text-slate-400" />}
          title="No Audit Logs"
          description={
            search
              ? `No audit entries matching "${search}"`
              : "Audit trail entries will appear here as actions are performed"
          }
        />
      ) : (
        <>
          <Card padding="none">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="table-header">
                    <th className="text-left p-3">Timestamp</th>
                    <th className="text-left p-3">Event</th>
                    <th className="text-left p-3">Details</th>
                    <th className="text-left p-3">Performed By</th>
                    <th className="text-left p-3">Session</th>
                  </tr>
                </thead>
                <tbody>
                  {(logs ?? []).map((log) => (
                    <tr key={log.id} className="table-row">
                      <td className="p-3 text-slate-400 text-xs whitespace-nowrap">
                        {formatDateTime(log.timestamp ?? (log as any).created_at)}
                      </td>
                      <td className="p-3">
                        <Badge
                          variant={
                            (EVENT_TYPE_COLORS[log.event_type] as any) ||
                            "default"
                          }
                          size="xs"
                        >
                          {log.event_type || "UNKNOWN"}
                        </Badge>
                      </td>
                      <td className="p-3 text-slate-300 text-xs max-w-xs truncate">
                        {log.details || "—"}
                      </td>
                      <td className="p-3 text-slate-400 text-xs">
                        {log.performed_by_name || "System"}
                      </td>
                      <td className="p-3 text-slate-500 text-xs font-mono">
                        {log.session_id
                          ? log.session_id.slice(0, 8)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-500">
                Showing {(page - 1) * PER_PAGE + 1}–
                {Math.min(page * PER_PAGE, total)} of {total}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1 || isLoading}
                  leftIcon={<ChevronLeft className="w-3 h-3" />}
                >
                  Prev
                </Button>
                <span className="text-xs text-slate-400 tabular-nums">
                  {page} / {totalPages}
                </span>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    setPage((p) => Math.min(totalPages, p + 1))
                  }
                  disabled={page === totalPages || isLoading}
                  rightIcon={<ChevronRight className="w-3 h-3" />}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}