import { useState, useEffect, useCallback } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { getTableById } from "../api/sessionApi";
import type { TableInfo } from "../types/session";
import { extractTableIdFromUrl } from "../utils/helpers";
import { STORAGE_KEYS } from "../utils/constants";
import { getLocalStorage, setLocalStorage } from "../utils/helpers";

export type TableDetectionStatus =
  | "detecting"
  | "found"
  | "not_found"
  | "inactive"
  | "error";

export interface UseTableDetectionReturn {
  tableId: string | null;
  tableInfo: TableInfo | null;
  status: TableDetectionStatus;
  error: string | null;
  isLoading: boolean;
  retry: () => void;
}

/**
 * Detects the table ID from the URL parameters or query string,
 * then fetches the table information from the backend.
 *
 * Priority order:
 * 1. React Router URL params (:tableId)
 * 2. Query string (?table=T04)
 * 3. Last known table from localStorage
 */
export function useTableDetection(): UseTableDetectionReturn {
  const { tableId: paramTableId } = useParams<{ tableId: string }>();
  const [searchParams] = useSearchParams();

  const [tableId, setTableId] = useState<string | null>(null);
  const [tableInfo, setTableInfo] = useState<TableInfo | null>(null);
  const [status, setStatus] = useState<TableDetectionStatus>("detecting");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  const resolveTableId = useCallback((): string | null => {
    // Priority 1 — URL path param
    if (paramTableId) return paramTableId;

    // Priority 2 — Query string
    const queryTable = searchParams.get("table");
    if (queryTable) return queryTable;

    // Priority 3 — Extract from raw URL
    const urlExtracted = extractTableIdFromUrl();
    if (urlExtracted) return urlExtracted;

    // Priority 4 — Last known table from storage
    const savedTableId = getLocalStorage<string | null>(
      STORAGE_KEYS.TABLE_ID,
      null
    );
    return savedTableId;
  }, [paramTableId, searchParams]);

  const detectTable = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setStatus("detecting");

    const resolvedId = resolveTableId();

    if (!resolvedId) {
      setStatus("not_found");
      setError("No table ID found. Please scan the QR code at your table.");
      setIsLoading(false);
      return;
    }

    setTableId(resolvedId);

    try {
      const info = await getTableById(resolvedId);

      if (!info) {
        setStatus("not_found");
        setError("This table does not exist. Please contact staff.");
        setIsLoading(false);
        return;
      }

      if (info.status === "Inactive") {
        setStatus("inactive");
        setError(
          "This table is currently not accepting orders. Please contact staff."
        );
        setTableInfo(info);
        setIsLoading(false);
        return;
      }

      // Persist table ID for reconnection
      setLocalStorage(STORAGE_KEYS.TABLE_ID, resolvedId);

      setTableInfo(info);
      setStatus("found");
      setError(null);
    } catch (err: unknown) {
      const e = err as { message?: string; status?: number };

      if (e.status === 404) {
        setStatus("not_found");
        setError("Table not found. Please scan the QR code again.");
      } else {
        setStatus("error");
        setError(
          e.message ||
            "Unable to connect. Please check your network connection."
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [resolveTableId, retryCount]);

  useEffect(() => {
    detectTable();
  }, [detectTable]);

  const retry = useCallback(() => {
    setRetryCount((c) => c + 1);
  }, []);

  return {
    tableId,
    tableInfo,
    status,
    error,
    isLoading,
    retry,
  };
}