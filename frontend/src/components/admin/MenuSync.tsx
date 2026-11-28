import React, { useState, useEffect, useCallback } from "react";
import { getSyncStatus, triggerBusyMenuSync } from "../../api/menuApi";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import { fetchMenuItems, fetchMenuCategories } from "../../store/slices/menuSlice";
import Card from "../common/Card";
import Button from "../common/Button";
import Badge from "../common/Badge";
import ChefLoader from "../ChefLoader";
import { useNotification } from "../../hooks/useNotification";
import { formatDateTime, formatRelativeTime } from "../../utils/formatters";
import {
  RefreshCw, Database, CheckCircle2,
  AlertCircle, Clock, ArrowDownCircle,
} from "lucide-react";
import { clsx } from "clsx";

export default function MenuSync() {
  const dispatch = useAppDispatch();
  const { items, categories, isSyncing, lastSyncedAt } = useAppSelector(
    (state) => state.menu
  );
  const { notifySuccess, notifyError } = useNotification();
  const [syncStatus, setSyncStatus] = useState<{
    last_synced_at: string | null;
    sync_status: string;
    error_message?: string;
    item_count: number;
  } | null>(null);
  const [isFetching, setIsFetching] = useState(true);

  const fetchStatus = useCallback(async () => {
    try {
      const data = await getSyncStatus();
      setSyncStatus(data);
    } catch {
      console.warn("Failed to fetch sync status");
    } finally {
      setIsFetching(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    dispatch(fetchMenuItems());
    dispatch(fetchMenuCategories());
  }, [fetchStatus, dispatch]);

  const handleSync = async () => {
    try {
      const result = await triggerBusyMenuSync();
      notifySuccess(
        "Menu Synced",
        `${result.synced_count} items synced, ${result.updated_count} updated, ${result.removed_count} removed`
      );
      fetchStatus();
      dispatch(fetchMenuItems());
      dispatch(fetchMenuCategories());
    } catch (err: unknown) {
      const e = err as { message?: string };
      notifyError("Sync Failed", e.message || "Failed to sync with BUSY");
    }
  };

  if (isFetching) {
    return <ChefLoader variant="inline" />;
  }

  return (
    <div className="space-y-6">
      {/* Sync Status Card */}
      <Card padding="md">
        <Card.Header
          icon={<Database className="w-4 h-4" />}
          description="Sync menu items with BUSY Accounting Software"
          action={
            <Button
              variant="primary"
              size="sm"
              onClick={handleSync}
              isLoading={isSyncing}
              loadingText="Syncing..."
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Sync Now
            </Button>
          }
        >
          BUSY Menu Sync
        </Card.Header>
        <Card.Body>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <InfoBlock
              label="Sync Status"
              value={
                <Badge
                  variant={
                    syncStatus?.sync_status === "success"
                      ? "success"
                      : syncStatus?.sync_status === "failed"
                      ? "danger"
                      : syncStatus?.sync_status === "syncing"
                      ? "warning"
                      : "default"
                  }
                  size="sm"
                  dot
                >
                  {syncStatus?.sync_status || "Unknown"}
                </Badge>
              }
            />
            <InfoBlock
              label="Last Synced"
              value={
                syncStatus?.last_synced_at
                  ? formatRelativeTime(syncStatus.last_synced_at)
                  : "Never"
              }
            />
            <InfoBlock
              label="Total Items"
              value={syncStatus?.item_count || items.length}
            />
            <InfoBlock label="Categories" value={categories.length} />
          </div>

          {syncStatus?.error_message && (
            <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <p className="text-xs text-red-400">{syncStatus.error_message}</p>
            </div>
          )}
        </Card.Body>
      </Card>

      {/* Menu Stats */}
      <Card padding="md">
        <Card.Header icon={<ArrowDownCircle className="w-4 h-4" />}>
          Menu Overview
        </Card.Header>
        <Card.Body>
          <div className="space-y-2">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between p-2.5 rounded-lg bg-slate-700/20"
              >
                <span className="text-sm text-slate-300 font-medium">
                  {cat.display_name}
                </span>
                <Badge variant="default" size="xs">
                  {cat.item_count} items
                </Badge>
              </div>
            ))}
          </div>
        </Card.Body>
      </Card>
    </div>
  );
}

function InfoBlock({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider mb-1">
        {label}
      </p>
      <div className="text-sm font-semibold text-slate-200">{value}</div>
    </div>
  );
}