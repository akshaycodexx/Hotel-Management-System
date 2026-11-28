import React from "react";
import { useTableDetection } from "../../hooks/useTableDetection";
import ChefLoader from "../ChefLoader";
import Button from "../common/Button";
import { QrCode, WifiOff, AlertTriangle, Ban } from "lucide-react";

interface TableDetectorProps {
  onTableDetected: (tableId: string) => void;
}

export default function TableDetector({ onTableDetected }: TableDetectorProps) {
  const { tableId, tableInfo, status, error, isLoading, retry } =
    useTableDetection();

  React.useEffect(() => {
    if (status === "found" && tableId) {
      onTableDetected(tableId);
    }
  }, [status, tableId, onTableDetected]);

  if (isLoading || status === "detecting") {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[60vh]">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  if (status === "not_found") {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] gap-6">
        <div className="w-20 h-20 rounded-3xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
          <AlertTriangle className="w-10 h-10 text-amber-400" />
        </div>
        <div className="text-center max-w-sm">
          <h2 className="text-lg font-bold text-slate-100 mb-2">
            Table Not Found
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed mb-6">
            {error ||
              "We could not identify your table. Please scan the QR code on your table."}
          </p>
          <Button variant="primary" onClick={retry} leftIcon={<QrCode className="w-4 h-4" />}>
            Try Again
          </Button>
        </div>
      </div>
    );
  }

  if (status === "inactive") {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] gap-6">
        <div className="w-20 h-20 rounded-3xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
          <Ban className="w-10 h-10 text-red-400" />
        </div>
        <div className="text-center max-w-sm">
          <h2 className="text-lg font-bold text-slate-100 mb-2">
            Table Unavailable
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed mb-2">
            This table is currently not accepting orders.
          </p>
          <p className="text-xs text-slate-500">
            Please contact restaurant staff for assistance.
          </p>
          {tableInfo && (
            <div className="mt-4 p-3 rounded-xl bg-slate-800/60 border border-slate-700/40">
              <p className="text-xs text-slate-500">
                Table: <span className="text-slate-300 font-medium">{tableInfo.table_name}</span>
              </p>
              <p className="text-xs text-slate-500">
                Status: <span className="text-red-400 font-medium">{tableInfo.status}</span>
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] gap-6">
        <div className="w-20 h-20 rounded-3xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
          <WifiOff className="w-10 h-10 text-red-400" />
        </div>
        <div className="text-center max-w-sm">
          <h2 className="text-lg font-bold text-slate-100 mb-2">
            Connection Error
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed mb-6">
            {error || "Unable to connect to the restaurant system. Please check your WiFi connection."}
          </p>
          <div className="flex items-center justify-center gap-3">
            <Button variant="primary" onClick={retry}>
              Retry Connection
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}