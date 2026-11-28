import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { apiGet, apiPost, apiPatch, apiDelete } from "../../api/axios";
import Card from "../../components/common/Card";
import Badge from "../../components/common/Badge";
import Button from "../../components/common/Button";
import Input from "../../components/common/Input";
import Modal from "../../components/common/Modal";
import ChefLoader from "../../components/ChefLoader";
import EmptyState from "../../components/common/EmptyState";
import { dataCache } from "../../utils/dataCache";
import { useNotification } from "../../hooks/useNotification";
import { useLiveSync, emitLiveEvent } from "../../utils/liveSync";
import { getReservationOverdueMinutes } from "../../utils/formatters";
import QRCode from "qrcode";
import { QRCodeSVG } from "qrcode.react";
import {
  MapPin, Users, QrCode, Edit, Trash2, Download, Copy, EyeOff, Eye, ExternalLink, AlertTriangle, Clock, User,
  Bookmark, BookmarkCheck, FileText, CheckCircle, XCircle, CreditCard, Grid3X3, Receipt, Phone, Smartphone,
} from "lucide-react";
import { clsx } from "clsx";
import type { TableInfo, ConsolidatedTableBill } from "../../types/session";

interface TableFormData {
  table_name: string;
  capacity: string;
  location: string;
}

interface BusyTableRow {
  busy_code: string;
  name: string;
  group: string;
  capacity: number;
  location: string | null;
  is_imported: boolean;
  local_active: boolean | null;
}

const INITIAL_FORM: TableFormData = {
  table_name: "",
  capacity: "4",
  location: "",
};

export default function TablesPage() {
  const navigate = useNavigate();
  const { notifySuccess, notifyError } = useNotification();
  const [tables, setTables] = useState<TableInfo[]>(() => dataCache.get("admin_tables") || []);
  const [isLoading, setIsLoading] = useState(() => !dataCache.has("admin_tables"));

  // Import from BUSY
  const [showImportModal, setShowImportModal] = useState(false);
  const [busyTables, setBusyTables] = useState<BusyTableRow[]>([]);
  const [busyLoading, setBusyLoading] = useState(false);
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [isImporting, setIsImporting] = useState(false);

  // Edit
  const [editingTable, setEditingTable] = useState<TableInfo | null>(null);
  const [formData, setFormData] = useState<TableFormData>(INITIAL_FORM);

  // QR
  const [showQrModal, setShowQrModal] = useState(false);
  const [selectedQrTable, setSelectedQrTable] = useState<any>(null);
  const [serverIp, setServerIp] = useState<string>(() => {
    const host = typeof window !== "undefined" ? window.location.hostname : "";
    if (host && host !== "localhost" && host !== "127.0.0.1" && host !== "0.0.0.0") {
      return host;
    }
    return localStorage.getItem("rms_server_ip") || "192.168.1.176";
  });

  const getResolvedQrUrl = useCallback((rawUrl: string, ip: string, tableId?: string) => {
    if (tableId) {
      return `http://${ip}:5173/table/${tableId}`;
    }
    const url = rawUrl || "";
    if (!url) return "";
    return url.replace(/localhost|127\.0\.0\.1|192\.168\.\d+\.\d+/, ip);
  }, []);

  // ─── Data fetching ────────────────────────────────────────────────
  const loadTables = useCallback(async () => {
    try {
      const response = await apiGet<TableInfo[]>("/tables");
      setTables(response.data);
      dataCache.set("admin_tables", response.data);
    } catch (err: any) {
      notifyError("Load Failed", err.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Real-time live sync
  useLiveSync(["ORDER_APPROVED", "SESSION_UPDATED", "TABLES_UPDATED"], () => {
    loadTables();
  });

  useEffect(() => {
    loadTables();
    // Auto-detect current active Wi-Fi IP from server
    apiGet<{ local_ip: string }>("/system/network-info")
      .then((res) => {
        if (res.data?.local_ip) {
          setServerIp(res.data.local_ip);
          localStorage.setItem("rms_server_ip", res.data.local_ip);
        }
      })
      .catch(() => {});
    // Fallback 15s polling for status updates (liveSync handles real-time updates)
    const interval = setInterval(loadTables, 15000);
    const onFocus = () => loadTables();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadTables]);

  // ─── Edit ────────────────────────────────────────────────────────
  const openEdit = (table: TableInfo) => {
    setFormData({
      table_name: table.table_name,
      capacity: String(table.capacity),
      location: table.location || "",
    });
    setEditingTable(table);
  };

  const closeEdit = () => {
    setEditingTable(null);
    setFormData(INITIAL_FORM);
  };

  const updateField = (field: keyof TableFormData) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setFormData((prev) => ({ ...prev, [field]: e.target.value }));

  const handleUpdate = async () => {
    if (!editingTable) return;
    try {
      await apiPatch(`/tables/${editingTable.id}`, {
        table_name: formData.table_name.trim(),
        capacity: parseInt(formData.capacity) || 4,
        location: formData.location || null,
      });
      // ✅ Message hints at BUSY sync
      notifySuccess("Updated", `${formData.table_name} updated & synced to BUSY`);
      closeEdit();
      loadTables();
    } catch (err: any) {
      notifyError("Failed", err.message);
    }
  };

  // ─── Activation / Delete ────────────────────────────────────────
  const handleDeactivate = async (id: string, name: string) => {
    if (!confirm(`Deactivate "${name}"? It will stop accepting new orders in both the app AND BUSY software. History stays intact.`)) return;
    try {
      await apiPost(`/tables/${id}/deactivate`, {});
      notifySuccess("Deactivated", `${name} deactivated in app & BUSY`);
      loadTables();
    } catch (err: any) {
      notifyError("Failed", err.message);
    }
  };

  const handleReactivate = async (id: string, name: string) => {
    try {
      await apiPost(`/tables/${id}/reactivate`, {});
      notifySuccess("Reactivated", `${name} available again in app & BUSY`);
      loadTables();
    } catch (err: any) {
      notifyError("Failed", err.message);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Permanently delete "${name}"? This cannot be undone.`)) return;
    try {
      await apiDelete(`/tables/${id}`);
      notifySuccess("Deleted", `${name} permanently deleted`);
      loadTables();
    } catch (err: any) {
      notifyError("Failed", err.message);
    }
  };

  // ─── QR ─────────────────────────────────────────────────────────
  const handleShowQr = async (table: TableInfo) => {
    try {
      const response = await apiGet<any>(`/tables/${table.id}/qr`);
      const data = response.data || {};
      // Merge table ID so QrPreview always has it
      data.id = data.table_id || table.id;
      setSelectedQrTable(data);
      setShowQrModal(true);
    } catch (err: any) {
      notifyError("Failed", err.message);
    }
  };

  const handleDownloadQr = async () => {
    if (!selectedQrTable) return;
    const finalUrl = getResolvedQrUrl(selectedQrTable.qr_url || selectedQrTable.qr_code_url, serverIp, selectedQrTable.id || selectedQrTable.table_id);
    try {
      const pngUrl = await QRCode.toDataURL(finalUrl, {
        width: 800,
        margin: 2,
        errorCorrectionLevel: "H",
        color: { dark: "#0f172a", light: "#ffffff" },
      });
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = `QR_${selectedQrTable.busy_table_code || selectedQrTable.table_name}.png`;
      a.click();
      notifySuccess("Downloaded", "High-res QR image downloaded (PNG)");
    } catch {
      notifyError("Download failed", "Failed to generate QR image");
    }
  };

  const handleDownloadSvg = async () => {
    if (!selectedQrTable) return;
    const finalUrl = getResolvedQrUrl(selectedQrTable.qr_url || selectedQrTable.qr_code_url, serverIp, selectedQrTable.id || selectedQrTable.table_id);
    try {
      const svgStr = await QRCode.toString(finalUrl, {
        type: "svg",
        margin: 2,
        width: 400,
        errorCorrectionLevel: "H",
      });
      const blob = new Blob([svgStr], { type: "image/svg+xml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `QR_${selectedQrTable.busy_table_code || selectedQrTable.table_name}.svg`;
      a.click();
      URL.revokeObjectURL(url);
      notifySuccess("Downloaded", "QR vector downloaded (SVG)");
    } catch {
      notifyError("Download failed", "Failed to generate SVG");
    }
  };

  const handleCopyUrl = () => {
    if (!selectedQrTable) return;
    const finalUrl = getResolvedQrUrl(selectedQrTable.qr_url || selectedQrTable.qr_code_url, serverIp, selectedQrTable.id || selectedQrTable.table_id);
    navigator.clipboard.writeText(finalUrl);
    notifySuccess("Copied", "QR URL copied");
  };

  // ─── Import from BUSY ──────────────────────────────────────────
  const openImport = async () => {
    setShowImportModal(true);
    setSelectedCodes(new Set());
    setBusyLoading(true);
    try {
      const res = await apiGet<BusyTableRow[]>("/tables/busy/list");
      setBusyTables(res.data);
    } catch (err: any) {
      notifyError("Failed to load", err.message);
      setBusyTables([]);
    } finally {
      setBusyLoading(false);
    }
  };

  const toggleSelect = (code: string) => {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      next.has(code) ? next.delete(code) : next.add(code);
      return next;
    });
  };

  const selectAllNotImported = () =>
    setSelectedCodes(
      new Set(busyTables.filter((b) => !b.is_imported).map((b) => b.busy_code))
    );

  const clearSelection = () => setSelectedCodes(new Set());

  const handleImport = async () => {
    if (selectedCodes.size === 0) {
      notifyError("Nothing selected", "Pick at least one table.");
      return;
    }
    setIsImporting(true);
    try {
      const res = await apiPost<{ imported: number; updated: number; skipped: number }>(
        "/tables/busy/import",
        { busy_codes: Array.from(selectedCodes) }
      );
      notifySuccess(
        "Import Complete",
        `Imported ${res.data.imported}, updated ${res.data.updated}`
      );
      setShowImportModal(false);
      loadTables();
    } catch (err: any) {
      notifyError("Import Failed", err.message);
    } finally {
      setIsImporting(false);
    }
  };

  // ─── Reservations ────────────────────────────────────────────────
  const [reservingTable, setReservingTable] = useState<TableInfo | null>(null);
  const [reservationForm, setReservationForm] = useState({
    name: "",
    phone: "",
    time: "",
    pax: 2,
    notes: "",
  });
  const [isSubmittingReservation, setIsSubmittingReservation] = useState(false);

  const openReserveModal = (table: TableInfo) => {
    setReservingTable(table);
    setReservationForm({
      name: "",
      phone: "",
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      pax: Math.max(1, table.capacity || 2),
      notes: "",
    });
  };

  const handleConfirmReservation = async () => {
    if (!reservingTable) return;
    if (!reservationForm.name.trim()) {
      notifyError("Validation Error", "Guest name is required.");
      return;
    }
    setIsSubmittingReservation(true);
    const targetTableId = reservingTable.id;
    try {
      await apiPost(`/tables/${targetTableId}/reserve`, {
        reservation_name: reservationForm.name.trim(),
        reservation_phone: reservationForm.phone.trim(),
        reservation_time: reservationForm.time.trim(),
        reservation_pax: reservationForm.pax > 0 ? reservationForm.pax : (reservingTable.capacity || 2),
        reservation_notes: reservationForm.notes.trim(),
      });
      notifySuccess("Table Reserved", `${reservingTable.table_name} reserved for ${reservationForm.name}`);
      setReservingTable(null);
      loadTables();
      emitLiveEvent("TABLES_UPDATED", { tableId: targetTableId });
    } catch (err: any) {
      notifyError("Reservation Failed", err.message);
    } finally {
      setIsSubmittingReservation(false);
    }
  };

  const handleCancelReservation = async (table: TableInfo) => {
    if (!confirm(`Cancel reservation for ${table.table_name}?`)) return;
    try {
      await apiPost(`/tables/${table.id}/cancel-reserve`, {});
      notifySuccess("Reservation Cancelled", `${table.table_name} is now available.`);
      loadTables();
      emitLiveEvent("TABLES_UPDATED", { tableId: table.id });
    } catch (err: any) {
      notifyError("Cancellation Failed", err.message);
    }
  };

  const handleCheckInReservation = async (table: TableInfo, openPos = false) => {
    try {
      await apiPost(`/tables/${table.id}/check-in`, {});
      notifySuccess("Guest Checked In", `${table.table_name} reservation cleared & ready for ordering.`);
      loadTables();
      emitLiveEvent("TABLES_UPDATED", { tableId: table.id });
      if (openPos) {
        navigate("/admin/pos");
      }
    } catch (err: any) {
      notifyError("Check-In Failed", err.message);
    }
  };

  // ─── Consolidated Table Bill ─────────────────────────────────────
  const [viewingBillTable, setViewingBillTable] = useState<TableInfo | null>(null);
  const [tableBillData, setTableBillData] = useState<ConsolidatedTableBill | null>(null);
  const [isTableBillLoading, setIsTableBillLoading] = useState(false);
  const [settlePaymentMethod, setSettlePaymentMethod] = useState<string>("Cash");
  const [isSettlingBill, setIsSettlingBill] = useState(false);

  const handleOpenTableBill = async (table: TableInfo) => {
    setViewingBillTable(table);
    setIsTableBillLoading(true);
    try {
      const res = await apiGet<ConsolidatedTableBill>(`/tables/${table.id}/bill`);
      setTableBillData(res.data);
    } catch (err: any) {
      notifyError("Failed to load table bill", err.message);
      setTableBillData(null);
    } finally {
      setIsTableBillLoading(false);
    }
  };

  const handleSettleFullTable = async () => {
    if (!viewingBillTable) return;
    if (!confirm(`Confirm settling full table bill for ${viewingBillTable.table_name} via ${settlePaymentMethod}? This will close all active diner sessions.`)) return;
    setIsSettlingBill(true);
    try {
      await apiPost(`/tables/${viewingBillTable.id}/settle-bill`, {
        payment_method: settlePaymentMethod,
        payment_notes: `Full table bill settled at desk via ${settlePaymentMethod}`,
      });
      notifySuccess("Table Settled", `All diner sessions closed for ${viewingBillTable.table_name}. Table is now available.`);
      emitLiveEvent("TABLES_UPDATED", { tableId: viewingBillTable.id });
      emitLiveEvent("PAYMENT_COMPLETED", { tableId: viewingBillTable.id });
      setViewingBillTable(null);
      setTableBillData(null);
      loadTables();
    } catch (err: any) {
      notifyError("Settlement Failed", err.message);
    } finally {
      setIsSettlingBill(false);
    }
  };

  // ─── Derived state ─────────────────────────────────────────────
  const statusCounts = {
    Available: tables.filter((t) => t.status === "Available").length,
    Ordering: tables.filter((t) => t.status === "Ordering").length,
    Occupied: tables.filter((t) => t.status === "Occupied").length,
    LateNoOrder: tables.filter((t) => t.status === "Late - No Order" || t.is_late_no_order).length,
    Serving: tables.filter((t) => t.status === "Serving").length,
    Billing: tables.filter((t) => t.status === "Billing").length,
    Reserved: tables.filter((t) => t.status === "Reserved").length,
    total: tables.length,
  };
  const activeCount = statusCounts.Ordering + statusCounts.Occupied + statusCounts.LateNoOrder + statusCounts.Serving + statusCounts.Billing;

  if (isLoading && tables.length === 0) return <ChefLoader variant="inline" />;

  // ─── Render ────────────────────────────────────────────────────
  return (
    <div>
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-100">Table Management</h1>
          <p className="text-sm text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
            <span>
              {statusCounts.total} tables · {statusCounts.Available} available · {activeCount} in use
              {statusCounts.Reserved > 0 && ` · ${statusCounts.Reserved} reserved`}
            </span>
            {statusCounts.LateNoOrder > 0 && (
              <span className="text-red-400 font-bold inline-flex items-center gap-1 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full text-xs">
                <AlertTriangle className="w-3.5 h-3.5 animate-pulse text-red-400" />
                {statusCounts.LateNoOrder} Late (No Order)
              </span>
            )}
          </p>
        </div>

        <Button
          variant="primary"
          onClick={openImport}
          leftIcon={<Download className="w-4 h-4" />}
        >
          Import Tables
        </Button>
      </div>

      {/* ⚠️ 15-Minute Late Warning Alert Banner */}
      {statusCounts.LateNoOrder > 0 && (
        <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-red-950/40 via-red-900/20 to-amber-950/40 border border-red-500/30 flex items-center justify-between gap-3 text-red-200 shadow-xl shadow-red-950/20">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-red-400 animate-bounce" />
            </div>
            <div>
              <p className="font-extrabold text-sm text-red-200 flex items-center gap-2">
                <span>{statusCounts.LateNoOrder} Table(s) Seated 15+ Min with No Order Placed</span>
              </p>
              <p className="text-xs text-red-300/80 mt-0.5">
                Guests have been seated for over 15 minutes without ordering. Please dispatch a server to check on the table. Tables without orders will automatically be released after 20 minutes.
              </p>
            </div>
          </div>
          <Badge variant="danger" size="sm" dot dotPulse>
            Order Pending
          </Badge>
        </div>
      )}

      {/* Grid */}
      {tables.length === 0 ? (
        <EmptyState
          icon={<Grid3X3 className="w-8 h-8 text-slate-400" />}
          title="No Tables Yet"
          description="Import tables to start accepting orders."
          action={{
            label: "Import Tables",
            onClick: openImport,
            icon: <Download className="w-4 h-4" />,
          }}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {tables.map((table) => (
            <TableCard
              key={table.id}
              table={table}
              onEdit={openEdit}
              onDeactivate={handleDeactivate}
              onReactivate={handleReactivate}
              onDelete={handleDelete}
              onShowQr={handleShowQr}
              onOpenReserve={openReserveModal}
              onCancelReserve={handleCancelReservation}
              onCheckIn={handleCheckInReservation}
              onOpenTableBill={handleOpenTableBill}
            />
          ))}
        </div>
      )}

      {/* IMPORT MODAL */}
      <Modal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="Import Tables from BUSY Software"
        size="lg"
        footer={
          <div className="flex items-center justify-between w-full">
            <p className="text-xs text-slate-500">
              {selectedCodes.size} selected · {busyTables.filter((b) => !b.is_imported).length} available
            </p>
            <div className="flex gap-3">
              <Button variant="ghost" size="sm" onClick={() => setShowImportModal(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleImport}
                isLoading={isImporting}
                disabled={selectedCodes.size === 0}
                leftIcon={<Download className="w-3 h-3" />}
              >
                Import {selectedCodes.size} {selectedCodes.size === 1 ? "Table" : "Tables"}
              </Button>
            </div>
          </div>
        }
      >
        {busyLoading ? (
          <div className="py-4">
            <ChefLoader variant="inline" className="!min-h-48 [&>svg]:w-48" />
          </div>
        ) : busyTables.length === 0 ? (
          <EmptyState
            icon={<Grid3X3 className="w-8 h-8 text-slate-400" />}
            title="No tables found in BUSY"
            description="Ensure ParentGrp 1326 (Tables) exists in your BUSY MASTER1."
          />
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex gap-2">
                <Button size="xs" variant="ghost" onClick={selectAllNotImported}>
                  Select all new
                </Button>
                <Button size="xs" variant="ghost" onClick={clearSelection}>
                  Clear
                </Button>
              </div>
              <p className="text-[10px] text-slate-500">
                {busyTables.length} table(s) in BUSY
              </p>
            </div>

            <div className="max-h-[420px] overflow-y-auto rounded-xl border border-slate-700/40 divide-y divide-slate-700/30">
              {busyTables.map((b) => {
                const isChecked = selectedCodes.has(b.busy_code);
                return (
                  <label
                    key={b.busy_code}
                    className={clsx(
                      "flex items-center gap-3 px-4 py-3 cursor-pointer transition-colors",
                      isChecked && "bg-orange-500/5",
                      b.is_imported && "opacity-70"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelect(b.busy_code)}
                      className="w-4 h-4 accent-orange-500"
                    />

                    <div className="w-12 h-12 rounded-lg bg-slate-800/60 border border-slate-700/40 flex items-center justify-center text-[10px] font-mono text-slate-400">
                      #{b.busy_code}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-200 truncate">
                          {b.name}
                        </p>
                        {b.is_imported && (
                          <Badge variant="success" size="xs">Imported</Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-0.5">
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3" /> {b.capacity} seats
                        </span>
                        {b.location && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" /> {b.location}
                          </span>
                        )}
                        {b.group && <span className="text-slate-600">· {b.group}</span>}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="p-3 rounded-xl bg-blue-500/5 border border-blue-500/15">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                <strong className="text-blue-400">Note:</strong> Already-imported tables will be
                <strong className="text-slate-300"> updated</strong> (name, capacity, location refreshed).
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* EDIT MODAL */}
      <Modal
        isOpen={!!editingTable}
        onClose={closeEdit}
        title={editingTable ? `Edit #${editingTable.busy_table_code}` : ""}
        size="sm"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="sm" onClick={closeEdit}>Cancel</Button>
            <Button variant="primary" size="sm" onClick={handleUpdate}>Update</Button>
          </div>
        }
      >
        <TableForm formData={formData} updateField={updateField} />
      </Modal>

      {/* QR MODAL */}
      <Modal
        isOpen={showQrModal}
        onClose={() => { setShowQrModal(false); setSelectedQrTable(null); }}
        title={`QR Code — ${selectedQrTable?.table_name ?? ""}`}
        size="sm"
        footer={
          <div className="flex items-center gap-2 justify-end w-full">
            <Button variant="ghost" size="sm" onClick={handleCopyUrl} leftIcon={<Copy className="w-3.5 h-3.5" />}>
              Copy Link
            </Button>
            <Button variant="outline" size="sm" onClick={handleDownloadSvg} leftIcon={<Download className="w-3.5 h-3.5" />}>
              Download SVG
            </Button>
            <Button variant="primary" size="sm" onClick={handleDownloadQr} leftIcon={<Download className="w-3.5 h-3.5" />}>
              Download PNG
            </Button>
          </div>
        }
      >
        {selectedQrTable && <QrPreview table={selectedQrTable} serverIp={serverIp} setServerIp={setServerIp} />}
      </Modal>

      {/* RESERVE TABLE MODAL */}
      <Modal
        isOpen={!!reservingTable}
        onClose={() => setReservingTable(null)}
        title={reservingTable ? `Reserve ${reservingTable.table_name}` : "Reserve Table"}
        size="sm"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="ghost" size="sm" onClick={() => setReservingTable(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleConfirmReservation}
              isLoading={isSubmittingReservation}
              leftIcon={<BookmarkCheck className="w-3.5 h-3.5" />}
            >
              Confirm Reservation
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-300">
            Reserving this table locks it from unauthorized QR scans until the guest verifies their phone or staff checks them in.
          </div>
          <Input
            label="Guest Name"
            placeholder="e.g. John Doe"
            value={reservationForm.name}
            onChange={(e) => setReservationForm((prev) => ({ ...prev, name: e.target.value }))}
            isRequired
            autoFocus
          />
          <Input
            label="Guest Mobile Number"
            placeholder="10-digit mobile number"
            value={reservationForm.phone}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, "").slice(0, 10);
              setReservationForm((prev) => ({ ...prev, phone: val }));
            }}
            type="tel"
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Reservation Time"
              placeholder="e.g. 07:30 PM"
              value={reservationForm.time}
              onChange={(e) => setReservationForm((prev) => ({ ...prev, time: e.target.value }))}
            />
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                Guest Count (Pax)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReservationForm((prev) => ({ ...prev, pax: Math.max(1, prev.pax - 1) }))}
                  className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 hover:bg-slate-700 flex items-center justify-center text-slate-300 font-bold active:scale-95 transition-all cursor-pointer"
                >
                  -
                </button>
                <div className="flex-1 text-center font-bold text-white bg-slate-800/80 border border-slate-700 rounded-xl h-10 flex items-center justify-center font-mono">
                  {reservationForm.pax}
                </div>
                <button
                  type="button"
                  onClick={() => setReservationForm((prev) => ({ ...prev, pax: Math.min(50, prev.pax + 1) }))}
                  className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 hover:bg-slate-700 flex items-center justify-center text-slate-300 font-bold active:scale-95 transition-all cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1">
              Notes / Special Requests
            </label>
            <textarea
              className="w-full p-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:border-orange-500 placeholder:text-slate-500"
              rows={2}
              placeholder="e.g. Anniversary dinner, window seat"
              value={reservationForm.notes}
              onChange={(e) => setReservationForm((prev) => ({ ...prev, notes: e.target.value }))}
            />
          </div>
        </div>
      </Modal>

      {/* CONSOLIDATED TABLE BILL MODAL */}
      <Modal
        isOpen={!!viewingBillTable}
        onClose={() => { setViewingBillTable(null); setTableBillData(null); }}
        title={`Consolidated Table Bill — ${viewingBillTable?.table_name ?? ""}`}
        size="lg"
        footer={
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-400 font-medium">Payment:</label>
              <select
                value={settlePaymentMethod}
                onChange={(e) => setSettlePaymentMethod(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-white text-xs focus:outline-none focus:border-orange-500"
              >
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setViewingBillTable(null); setTableBillData(null); }}
              >
                Close
              </Button>
              {tableBillData && tableBillData.grand_total > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSettleFullTable}
                  isLoading={isSettlingBill}
                  leftIcon={<CreditCard className="w-3.5 h-3.5" />}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  Settle Full Table (₹{tableBillData.grand_total.toFixed(2)})
                </Button>
              )}
            </div>
          </div>
        }
      >
        {isTableBillLoading ? (
          <div className="py-4">
            <ChefLoader variant="inline" className="!min-h-48 [&>svg]:w-48" />
          </div>
        ) : !tableBillData ? (
          <EmptyState
            icon={<Receipt className="w-8 h-8 text-slate-400" />}
            title="No Active Orders"
            description="There are currently no active dining sessions or orders on this table."
          />
        ) : (
          <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
            {/* Diners list */}
            <div>
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2 flex items-center justify-between">
                <span>Active Diners ({tableBillData.diner_count})</span>
                <span className="text-[11px] text-slate-400 font-normal">All ordering independently</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {tableBillData.diners.map((diner) => (
                  <div
                    key={diner.id}
                    className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                        <User className="w-3 h-3 text-orange-400" />
                        {diner.customer_name}
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                        {diner.customer_phone || "No phone"} · {diner.session_code}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-bold font-mono text-emerald-400">
                        ₹{(diner.grand_total ?? 0).toFixed(2)}
                      </span>
                      <p className="text-[9px] text-slate-500 uppercase">{diner.payment_status}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Combined Ordered Items */}
            <div>
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                Ordered Items ({tableBillData.items.length})
              </h4>
              {tableBillData.items.length === 0 ? (
                <p className="text-xs text-slate-500 italic">No items ordered yet.</p>
              ) : (
                <div className="rounded-xl border border-slate-700/50 overflow-hidden divide-y divide-slate-700/30">
                  {tableBillData.items.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className="px-3.5 py-2.5 bg-slate-800/40 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-orange-400 font-mono w-5 text-center">
                          {item.quantity}×
                        </span>
                        <div>
                          <p className="text-slate-200 font-medium">{item.item_name}</p>
                          <p className="text-[10px] text-slate-400">
                            Ordered by: <span className="text-slate-300 font-semibold">{item.customer_name}</span>
                            {item.item_notes ? ` (${item.item_notes})` : ""}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-slate-200">
                        ₹{(item.line_total ?? (item.quantity * item.unit_price)).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Financial summary breakdown */}
            <div className="p-4 rounded-2xl bg-slate-800/90 border border-slate-700/60 space-y-2">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Subtotal:</span>
                <span className="font-mono text-slate-200">₹{tableBillData.subtotal.toFixed(2)}</span>
              </div>
              {tableBillData.tax_amount > 0 && (
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Taxes (GST):</span>
                  <span className="font-mono text-slate-200">+₹{tableBillData.tax_amount.toFixed(2)}</span>
                </div>
              )}
              {tableBillData.discount_amount > 0 && (
                <div className="flex justify-between text-xs text-emerald-400">
                  <span>Discount:</span>
                  <span className="font-mono">-₹{tableBillData.discount_amount.toFixed(2)}</span>
                </div>
              )}
              <div className="pt-2 border-t border-slate-700/60 flex justify-between items-center text-sm font-bold">
                <span className="text-slate-100">Consolidated Grand Total:</span>
                <span className="font-mono text-base text-emerald-400">
                  ₹{tableBillData.grand_total.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────

function LiveSessionTimer({ openedAt }: { openedAt?: string }) {
  const [elapsed, setElapsed] = useState<string>("00m 00s");

  useEffect(() => {
    if (!openedAt) return;

    const calculateElapsed = () => {
      try {
        const start = new Date(openedAt).getTime();
        if (isNaN(start)) return;
        const now = Date.now();
        const totalSec = Math.max(0, Math.floor((now - start) / 1000));

        const hrs = Math.floor(totalSec / 3600);
        const mins = Math.floor((totalSec % 3600) / 60);
        const secs = totalSec % 60;

        const pad = (val: number) => val.toString().padStart(2, "0");

        if (hrs > 0) {
          setElapsed(`${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`);
        } else {
          setElapsed(`${pad(mins)}m ${pad(secs)}s`);
        }
      } catch {
        setElapsed("00m 00s");
      }
    };

    calculateElapsed();
    const timerId = setInterval(calculateElapsed, 1000);
    return () => clearInterval(timerId);
  }, [openedAt]);

  return (
    <div className="mb-3 px-3 py-2 rounded-xl bg-orange-500/10 border border-orange-500/25 flex items-center justify-between text-xs shadow-sm">
      <div className="flex items-center gap-1.5 text-orange-300">
        <Clock className="w-3.5 h-3.5 text-orange-400 animate-pulse shrink-0" />
        <span className="text-[11px] font-semibold text-slate-300">Seated Duration:</span>
      </div>
      <span className="font-mono font-bold text-orange-400 text-xs tracking-wider">
        ⏱️ {elapsed}
      </span>
    </div>
  );
}

function TableCard({
  table, onEdit, onDelete, onDeactivate, onReactivate, onShowQr,
  onOpenReserve, onCancelReserve, onCheckIn, onOpenTableBill,
}: {
  table: TableInfo;
  onEdit: (t: TableInfo) => void;
  onDelete: (id: string, name: string) => void;
  onDeactivate: (id: string, name: string) => void;
  onReactivate: (id: string, name: string) => void;
  onShowQr: (t: TableInfo) => void;
  onOpenReserve: (t: TableInfo) => void;
  onCancelReserve: (t: TableInfo) => void;
  onCheckIn: (t: TableInfo, openPos?: boolean) => void;
  onOpenTableBill: (t: TableInfo) => void;
}) {
  const isInactive = table.status === "Inactive";

  // ✅ Centralized status style config
  const statusConfig = getStatusConfig(table.status);

  return (
    <Card padding="none" hoverable>
      <div className="p-4">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2">
            <div
              className={clsx(
                "w-12 h-12 rounded-xl flex items-center justify-center text-xs font-bold",
                statusConfig.codeBox
              )}
            >
              #{table.busy_table_code}
            </div>
            <div>
              <p className="text-sm font-bold text-slate-100">{table.table_name}</p>
              {table.location && (
                <p className="text-[10px] text-slate-500 flex items-center gap-1">
                  <MapPin className="w-2.5 h-2.5" />
                  {table.location}
                </p>
              )}
            </div>
          </div>
          <Badge
            variant={statusConfig.badgeVariant}
            size="xs"
            dot
            dotPulse={statusConfig.pulse}
          >
            {table.status}
          </Badge>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 mb-2">
          <span className="flex items-center gap-1">
            <Users className="w-3 h-3" />
            {table.capacity} seats
          </span>
          {table.active_diner_count && table.active_diner_count > 1 ? (
            <span
              className="text-[11px] font-bold text-orange-400 bg-orange-500/10 border border-orange-500/25 px-2 py-0.5 rounded-full truncate max-w-[170px] inline-flex items-center gap-1"
              title={table.seated_customer_name}
            >
              <Users className="w-3 h-3 shrink-0" />
              <span>{table.seated_customer_name} ({table.active_diner_count} diners)</span>
            </span>
          ) : table.seated_customer_name ? (
            <span className="text-[11px] text-slate-300 font-medium truncate max-w-[140px] inline-flex items-center gap-1">
              <User className="w-3 h-3 text-slate-400 shrink-0" />
              <span>{table.seated_customer_name}</span>
            </span>
          ) : null}
        </div>

        {/* Reservation Card Info if table is Reserved */}
        {table.status === "Reserved" && (() => {
          const overdueMins = getReservationOverdueMinutes(table.reservation_time);
          return (
            <div className="mb-3 px-3 py-2 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-xs shadow-sm">
              <div className="flex items-center justify-between font-bold text-indigo-300">
                <span className="flex items-center gap-1.5 truncate">
                  <Bookmark className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  Reserved: {table.reservation_name}
                </span>
                <span className="shrink-0 text-[11px] font-mono ml-2">
                  {table.reservation_pax ? `${table.reservation_pax} Pax` : `${table.capacity} Pax`}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-indigo-300/80 mt-1 font-mono">
                <span>{table.reservation_time || "Today"}</span>
                {table.reservation_phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3 text-indigo-400 shrink-0" />
                    {table.reservation_phone}
                  </span>
                )}
              </div>
              {overdueMins > 15 && (
                <div className="flex items-center gap-1 text-[10px] font-bold text-rose-300 bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 rounded-md mt-1.5">
                  <Clock className="w-3 h-3 shrink-0 text-rose-400" />
                  <span>Overdue ({overdueMins}m late)</span>
                </div>
              )}
              {table.reservation_notes && (
                <p className="text-[10px] text-slate-400 mt-1 truncate">
                  {table.reservation_notes}
                </p>
              )}
            </div>
          );
        })()}

        {/* 💵 Consolidated Table Total if orders exist */}
        {table.table_total_amount && table.table_total_amount > 0 ? (
          <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700/50 flex items-center justify-between text-xs">
            <span className="text-slate-400 text-[11px]">Table Total:</span>
            <span className="font-bold font-mono text-emerald-400">
              ₹{table.table_total_amount.toFixed(2)}
            </span>
          </div>
        ) : null}

        {/* ⏱️ Live Seated Duration Timer (Runs when table is occupied by customer) */}
        {table.status !== "Available" && table.status !== "Inactive" && table.status !== "Reserved" && (
          <LiveSessionTimer openedAt={table.active_session_opened_at || table.updated_at} />
        )}

        {/* ⚠️ Late Warning Banner on Table Card */}
        {(table.status === "Late - No Order" || table.is_late_no_order) && (
          <div className="mb-3 px-3 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs flex items-center justify-between shadow-sm">
            <span className="flex items-center gap-1.5 font-bold text-red-400">
              <AlertTriangle className="w-4 h-4 text-red-400 animate-pulse shrink-0" />
              Late: No Order ({table.idle_minutes ?? 15}m)
            </span>
            <span className="text-[10px] font-bold bg-red-500/25 text-red-200 px-2 py-0.5 rounded-md uppercase tracking-wider">
              Needs Attention
            </span>
          </div>
        )}

        <div className={clsx("pt-3 border-t border-slate-700/30", isInactive && "opacity-70")}>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" size="xs" onClick={() => onShowQr(table)} leftIcon={<QrCode className="w-3 h-3" />}>
              QR Code
            </Button>
            <Button variant="ghost" size="xs" onClick={() => onEdit(table)} leftIcon={<Edit className="w-3 h-3" />}>
              Edit
            </Button>

            {/* Table Bill action button for active tables with sessions */}
            {table.status !== "Available" && table.status !== "Inactive" && table.status !== "Reserved" && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => onOpenTableBill(table)}
                leftIcon={<FileText className="w-3 h-3 text-orange-400" />}
                className="text-orange-400 border-orange-500/30 hover:bg-orange-500/10"
              >
                Table Bill
              </Button>
            )}

            {/* Reservation actions */}
            {table.status === "Available" && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => onOpenReserve(table)}
                leftIcon={<Bookmark className="w-3 h-3 text-indigo-400" />}
                className="text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10"
              >
                Reserve
              </Button>
            )}

            {table.status === "Reserved" && (
              <>
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => onCheckIn(table, true)}
                  leftIcon={<CheckCircle className="w-3 h-3" />}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white"
                  title="Check in guest and open POS terminal"
                >
                  Check In & POS
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onCancelReserve(table)}
                  leftIcon={<XCircle className="w-3 h-3 text-red-400" />}
                  className="text-red-400 hover:text-red-300"
                >
                  Cancel Reserve
                </Button>
              </>
            )}

            {isInactive ? (
              <Button
                variant="ghost" size="xs"
                onClick={() => onReactivate(table.id, table.table_name)}
                leftIcon={<Eye className="w-3 h-3" />}
                className="text-emerald-400 hover:text-emerald-300"
              >
                Reactivate
              </Button>
            ) : (
              <Button
                variant="ghost" size="xs"
                onClick={() => onDeactivate(table.id, table.table_name)}
                leftIcon={<EyeOff className="w-3 h-3" />}
                className="text-amber-400 hover:text-amber-300"
              >
                Deactivate
              </Button>
            )}
            <Button
              variant="ghost" size="xs"
              onClick={() => onDelete(table.id, table.table_name)}
              leftIcon={<Trash2 className="w-3 h-3" />}
              className="text-red-400 hover:text-red-300"
            >
              Delete
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

// ✅ NEW — Centralized status style configuration
function getStatusConfig(status: string) {
  switch (status) {
    case "Available":
      return {
        codeBox: "bg-emerald-500/15 text-emerald-400",
        badgeVariant: "success" as const,
        pulse: false,
      };
    case "Ordering":
      return {
        codeBox: "bg-blue-500/15 text-blue-400",
        badgeVariant: "info" as const,
        pulse: true, // customer actively browsing
      };
    case "Occupied":
      return {
        codeBox: "bg-orange-500/15 text-orange-400",
        badgeVariant: "warning" as const,
        pulse: false,
      };
    case "Late - No Order":
      return {
        codeBox: "bg-red-500/20 text-red-400 border border-red-500/40",
        badgeVariant: "danger" as const,
        pulse: true,
      };
    case "Serving":
      return {
        codeBox: "bg-purple-500/15 text-purple-400",
        badgeVariant: "primary" as const,
        pulse: true, // food being delivered
      };
    case "Billing":
      return {
        codeBox: "bg-amber-500/15 text-amber-400",
        badgeVariant: "warning" as const,
        pulse: true, // awaiting payment
      };
    case "Reserved":
      return {
        codeBox: "bg-indigo-500/15 text-indigo-400",
        badgeVariant: "info" as const,
        pulse: false,
      };
    case "Inactive":
      return {
        codeBox: "bg-slate-700/40 text-slate-500",
        badgeVariant: "default" as const,
        pulse: false,
      };
    default:
      return {
        codeBox: "bg-slate-700/40 text-slate-400",
        badgeVariant: "default" as const,
        pulse: false,
      };
  }
}

function TableForm({
  formData, updateField,
}: {
  formData: TableFormData;
  updateField: (f: keyof TableFormData) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
}) {
  return (
    <div className="space-y-4">
      <Input
        label="Table Name"
        placeholder="e.g. Table 1"
        value={formData.table_name}
        onChange={updateField("table_name")}
        isRequired
      />
      <Input
        label="Capacity (seats)"
        type="number"
        placeholder="4"
        value={formData.capacity}
        onChange={updateField("capacity")}
        isRequired
      />
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-1">
          Location
        </label>
        <select
          value={formData.location}
          onChange={updateField("location")}
          className="w-full p-2 bg-slate-800 border border-slate-700 rounded-md text-white text-sm"
        >
          <option value="" disabled>Select a location</option>
          <option value="Indoor">Indoor</option>
          <option value="Outdoor">Outdoor</option>
          <option value="VIP Room">VIP Room</option>
        </select>
      </div>
    </div>
  );
}

function QrPreview({
  table,
  serverIp,
  setServerIp,
}: {
  table: any;
  serverIp: string;
  setServerIp: (ip: string) => void;
}) {
  const tableId = table.id || table.table_id || "";
  const qrUrl = tableId
    ? `http://${serverIp}:5173/table/${tableId}`
    : (table.qr_url || table.qr_code_url || "").replace(/localhost|127\.0\.0\.1|192\.168\.\d+\.\d+/, serverIp);

  return (
    <div className="text-center space-y-4">
      {/* IP configuration bar */}
      <div className="flex items-center justify-between gap-2 bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/60 text-left">
        <div>
          <p className="text-[11px] font-semibold text-slate-200">Computer Wi-Fi IP</p>
          <p className="text-[9px] text-slate-400">For mobile devices scanning the QR</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-mono bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live IP
          </span>
          <input
            type="text"
            value={serverIp}
            onChange={(e) => {
              const val = e.target.value.trim();
              setServerIp(val);
              localStorage.setItem("rms_server_ip", val);
            }}
            className="bg-slate-900 text-orange-400 font-mono text-xs px-2.5 py-1 rounded-lg border border-slate-600 focus:outline-none focus:border-orange-500 w-36 text-center font-bold"
            placeholder="192.168.1.xxx"
          />
        </div>
      </div>

      <div className="bg-white p-5 rounded-2xl shadow-xl inline-block mx-auto border border-slate-200">
        <div className="flex items-center justify-center p-2">
          <QRCodeSVG
            value={qrUrl}
            size={200}
            level="H"
            includeMargin={true}
          />
        </div>
        <p className="text-base text-slate-900 font-bold mt-2">{table.table_name}</p>
        <p className="text-xs text-slate-600 font-medium">
          BUSY Code: <span className="font-mono font-bold text-slate-800">{table.busy_table_code}</span> · {table.capacity} seats
        </p>
      </div>

      <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/40 text-left">
        <div className="flex items-center justify-between mb-1">
          <p className="text-[10px] text-slate-400 font-medium">QR Link (Customer URL):</p>
          <a
            href={qrUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] text-orange-400 hover:text-orange-300 flex items-center gap-1 underline"
          >
            Open in browser <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
        <p className="text-xs text-orange-400 font-mono break-all bg-slate-900/50 p-2 rounded-lg border border-slate-800">
          {qrUrl}
        </p>
      </div>

      <div className="text-xs text-slate-400 bg-slate-800/30 p-2.5 rounded-lg border border-slate-700/30 text-left space-y-1">
        <p className="font-semibold text-slate-300 flex items-center gap-1.5">
          <Smartphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>Mobile Device Scanning Instructions:</span>
        </p>
        <p className="text-[11px] leading-relaxed">
          1. Connect your mobile phone or tablet to the <span className="text-amber-400 font-medium">same local Wi-Fi / LAN network</span> as this server.<br/>
          2. If the page does not open on your mobile device, verify that ports 5173 and 8000 are allowed through Windows Defender Firewall, or switch the network profile to <b>Private Network</b>.
        </p>
      </div>
    </div>
  );
}