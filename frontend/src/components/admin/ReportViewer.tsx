import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  getDailySalesReport,
  getItemPopularityReport,
  getTableUtilizationReport,
  getKitchenPerformanceReport,
  type DailySalesReport,
  type ItemPopularityReport,
  type TableUtilizationReport,
  type KitchenPerformanceReport,
} from "../../api/reportApi";
import Card from "../common/Card";
import Button from "../common/Button";
import Input from "../common/Input";
import Tabs from "../common/Tabs";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import { formatCurrency, formatDate, getCurrentBusinessDate, formatElapsedTime } from "../../utils/formatters";
import { validateDateRange } from "../../utils/validators";
import { useLiveSync } from "../../utils/liveSync";
import {
  BarChart3,
  TrendingUp,
  Download,
  Star,
  DollarSign,
  Utensils,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ShoppingBag,
  FileSpreadsheet,
} from "lucide-react";
import BillingExcelExportPanel from "./BillingExcelExportPanel";
import { exportTableToExcel, type SimpleExcelColumn } from "../../utils/excelExport";

type ReportTab = "billing_export" | "sales" | "items" | "tables" | "kitchen";
type PresetKey = "today" | "yesterday" | "7d" | "30d" | "month" | "custom";

const STORAGE_KEY = "rms_admin_reports_state_v2";

interface SavedReportState {
  activeTab: ReportTab;
  startDate: string;
  endDate: string;
  activePreset: PresetKey;
}

function formatDateYMD(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getPastBusinessDate(daysAgo: number): string {
  try {
    const todayStr = getCurrentBusinessDate();
    const [y, m, d] = todayStr.split("-").map(Number);
    const dateObj = new Date(y, m - 1, d);
    dateObj.setDate(dateObj.getDate() - daysAgo);
    return formatDateYMD(dateObj);
  } catch {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return formatDateYMD(d);
  }
}

function getFirstDayOfMonth(): string {
  try {
    const todayStr = getCurrentBusinessDate();
    const [y, m] = todayStr.split("-").map(Number);
    const dateObj = new Date(y, m - 1, 1);
    return formatDateYMD(dateObj);
  } catch {
    const d = new Date();
    d.setDate(1);
    return formatDateYMD(d);
  }
}

function formatDurationDisplay(minutes: number): string {
  const m = Math.round(minutes || 0);
  if (m <= 0) return "0m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

function loadPersistedState(): SavedReportState | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function savePersistedState(state: SavedReportState) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota/private browsing errors
  }
}

// Styled Excel (.xlsx) download helper (replaces raw CSV across all report tabs)
function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const columns: SimpleExcelColumn[] = headers.map((h) => {
    const lower = h.toLowerCase();
    if (lower.includes("revenue") || lower.includes("value") || lower.includes("sales") || lower.includes("price") || lower.includes("amount")) {
      return { header: h, type: "currency", sum: !lower.includes("avg") && !lower.includes("rate") };
    }
    if (lower.includes("%") || lower.includes("rate") || lower.includes("share")) {
      return { header: h, type: "percent" };
    }
    if (lower.includes("qty") || lower.includes("count") || lower.includes("sessions") || lower.includes("rounds") || lower.includes("orders") || lower.includes("sold")) {
      return { header: h, type: "number", sum: true };
    }
    return { header: h, type: "text" };
  });

  exportTableToExcel({
    filename,
    sheetName: filename.replace(/_/g, " ").slice(0, 31),
    title: filename.replace(/_/g, " "),
    subtitle: `${rows.length} rows exported`,
    columns,
    rows,
  });
}

export default function ReportViewer() {
  const saved = useRef<SavedReportState | null>(loadPersistedState()).current;

  const [activeTab, setActiveTab] = useState<ReportTab>(saved?.activeTab || "billing_export");
  const [startDate, setStartDate] = useState(() => saved?.startDate || getCurrentBusinessDate());
  const [endDate, setEndDate] = useState(() => saved?.endDate || getCurrentBusinessDate());
  const [activePreset, setActivePreset] = useState<PresetKey>(saved?.activePreset || "today");

  const [salesData, setSalesData] = useState<DailySalesReport[]>([]);
  const [itemsData, setItemsData] = useState<ItemPopularityReport[]>([]);
  const [tablesData, setTablesData] = useState<TableUtilizationReport[]>([]);
  const [kitchenData, setKitchenData] = useState<KitchenPerformanceReport[]>([]);

  const [salesFilterKey, setSalesFilterKey] = useState<string>("");
  const [itemsFilterKey, setItemsFilterKey] = useState<string>("");
  const [tablesFilterKey, setTablesFilterKey] = useState<string>("");
  const [kitchenFilterKey, setKitchenFilterKey] = useState<string>("");

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync user view preference to sessionStorage
  useEffect(() => {
    savePersistedState({
      activeTab,
      startDate,
      endDate,
      activePreset,
    });
  }, [activeTab, startDate, endDate, activePreset]);

  const fetchReport = useCallback(
    async (overrideTab?: ReportTab, overrideStart?: string, overrideEnd?: string) => {
      const tab = overrideTab ?? activeTab;
      if (tab === "billing_export") return;
      const s = overrideStart ?? startDate;
      const e = overrideEnd ?? endDate;
      const filterKey = `${s}_${e}`;

      const validation = validateDateRange(s, e);
      if (!validation.valid) {
        setError(validation.message || "Invalid date range");
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        if (tab === "sales") {
          const data = await getDailySalesReport({ start_date: s, end_date: e });
          setSalesData(data || []);
          setSalesFilterKey(filterKey);
        } else if (tab === "items") {
          const data = await getItemPopularityReport({ start_date: s, end_date: e, limit: 50 });
          setItemsData(data || []);
          setItemsFilterKey(filterKey);
        } else if (tab === "tables") {
          const data = await getTableUtilizationReport({ start_date: s, end_date: e });
          setTablesData(data || []);
          setTablesFilterKey(filterKey);
        } else if (tab === "kitchen") {
          const data = await getKitchenPerformanceReport({ start_date: s, end_date: e });
          setKitchenData(data || []);
          setKitchenFilterKey(filterKey);
        }
      } catch (err: unknown) {
        const errObj = err as { message?: string };
        setError(errObj.message || "Failed to load report. Please try again.");
      } finally {
        setIsLoading(false);
      }
    },
    [activeTab, startDate, endDate]
  );

  // Automatically fetch on mount or when active tab changes
  useEffect(() => {
    fetchReport(activeTab, startDate, endDate);
  }, [activeTab]);

  // Live real-time sync: auto-refresh active report when a payment or session updates
  useLiveSync(["PAYMENT_COMPLETED", "SESSION_UPDATED", "TABLES_UPDATED"], () => {
    fetchReport(activeTab, startDate, endDate);
  });

  const applyPreset = (preset: PresetKey) => {
    setActivePreset(preset);
    let s = startDate;
    let e = getCurrentBusinessDate();

    if (preset === "today") {
      s = getCurrentBusinessDate();
      e = getCurrentBusinessDate();
    } else if (preset === "yesterday") {
      s = getPastBusinessDate(1);
      e = getPastBusinessDate(1);
    } else if (preset === "7d") {
      s = getPastBusinessDate(7);
      e = getCurrentBusinessDate();
    } else if (preset === "30d") {
      s = getPastBusinessDate(30);
      e = getCurrentBusinessDate();
    } else if (preset === "month") {
      s = getFirstDayOfMonth();
      e = getCurrentBusinessDate();
    }

    setStartDate(s);
    setEndDate(e);
    fetchReport(activeTab, s, e);
  };

  const handleManualDateChange = (type: "start" | "end", val: string) => {
    setActivePreset("custom");
    if (type === "start") setStartDate(val);
    else setEndDate(val);
  };

  const currentFilterKey = `${startDate}_${endDate}`;
  const hasDataForActiveTab =
    (activeTab === "sales" && salesData.length > 0 && salesFilterKey === currentFilterKey) ||
    (activeTab === "items" && itemsData.length > 0 && itemsFilterKey === currentFilterKey) ||
    (activeTab === "tables" && tablesData.length > 0 && tablesFilterKey === currentFilterKey) ||
    (activeTab === "kitchen" && kitchenData.length > 0 && kitchenFilterKey === currentFilterKey);

  return (
    <div className="space-y-6">
      {/* Tab Switcher */}
      <Tabs
        tabs={[
          { id: "billing_export", label: "Billing & Excel Export", icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
          { id: "sales", label: "Sales & Revenue", icon: <DollarSign className="w-3.5 h-3.5" /> },
          { id: "items", label: "Item Popularity", icon: <Star className="w-3.5 h-3.5" /> },
          { id: "tables", label: "Table Utilization", icon: <BarChart3 className="w-3.5 h-3.5" /> },
          { id: "kitchen", label: "Kitchen Performance", icon: <TrendingUp className="w-3.5 h-3.5" /> },
        ]}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as ReportTab)}
        variant="pills"
        size="sm"
      />

      {activeTab === "billing_export" ? (
        <BillingExcelExportPanel />
      ) : (
        <>
      {/* Date Filter & Preset Controls */}
      <Card padding="md" className="border-border">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Date Range Presets
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "today", label: "Today" },
                  { key: "yesterday", label: "Yesterday" },
                  { key: "7d", label: "Last 7 Days" },
                  { key: "30d", label: "Last 30 Days" },
                  { key: "month", label: "This Month" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => applyPreset(preset.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    activePreset === preset.key
                      ? "bg-orange-500 text-white shadow-sm shadow-orange-500/20 font-semibold"
                      : "bg-surface-elevated text-slate-300 hover:text-white hover:bg-slate-700/50"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchReport(activeTab, startDate, endDate);
            }}
            className="flex flex-wrap items-end gap-3"
          >
            <Input
              label="From"
              type="date"
              value={startDate}
              onChange={(e) => handleManualDateChange("start", e.target.value)}
              inputSize="sm"
              containerClassName="w-36"
            />
            <Input
              label="To"
              type="date"
              value={endDate}
              onChange={(e) => handleManualDateChange("end", e.target.value)}
              inputSize="sm"
              containerClassName="w-36"
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isLoading}
              leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />}
            >
              Generate Report
            </Button>
          </form>
        </div>

        {error && (
          <div className="mt-3 flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-400">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}
      </Card>

      {/* Non-destructive loading indicator bar */}
      {isLoading && hasDataForActiveTab && (
        <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
          <div className="bg-orange-500 h-full w-1/3 animate-pulse rounded-full" />
        </div>
      )}

      {/* Report Content - Keeps existing data visible while loading, never disappears */}
      {isLoading && !hasDataForActiveTab ? (
        <div className="py-8">
          <ChefLoader variant="inline" />
        </div>
      ) : activeTab === "sales" && salesData.length > 0 ? (
        <div className={isLoading ? "opacity-70 transition-opacity" : ""}>
          <SalesReport data={salesData} />
        </div>
      ) : activeTab === "items" && itemsData.length > 0 ? (
        <div className={isLoading ? "opacity-70 transition-opacity" : ""}>
          <ItemsReport data={itemsData} />
        </div>
      ) : activeTab === "tables" && tablesData.length > 0 ? (
        <div className={isLoading ? "opacity-70 transition-opacity" : ""}>
          <TablesReport data={tablesData} />
        </div>
      ) : activeTab === "kitchen" && kitchenData.length > 0 ? (
        <div className={isLoading ? "opacity-70 transition-opacity" : ""}>
          <KitchenReport data={kitchenData} />
        </div>
      ) : (
        <EmptyState
          icon={<BarChart3 className="w-8 h-8 text-slate-400" />}
          title="No Report Data Found"
          description={`No recorded activity found between ${startDate} and ${endDate}. Try choosing "Last 30 Days" or "This Month" to see past sessions.`}
          action={{
            label: "View Last 30 Days",
            onClick: () => applyPreset("30d"),
            icon: <RefreshCw className="w-3.5 h-3.5" />,
          }}
          size="md"
        />
      )}
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Sales Report Subcomponent
// ─────────────────────────────────────────────────────────────────────────────
function SalesReport({ data }: { data: DailySalesReport[] }) {
  const totalRevenue = data.reduce((sum, d) => sum + (d.total_revenue || 0), 0);
  const totalSessions = data.reduce((sum, d) => sum + (d.total_sessions || 0), 0);
  const totalRounds = data.reduce((sum, d) => sum + (d.total_rounds || 0), 0);
  const overallAvgOrder = totalSessions > 0 ? totalRevenue / totalSessions : 0;

  const handleExport = () => {
    downloadCSV(
      "daily_sales_report",
      ["Date", "Revenue", "Completed Sessions", "Total Rounds", "Avg Order Value", "Peak Hour"],
      data.map((r) => [
        r.date,
        r.total_revenue,
        r.total_sessions,
        r.total_rounds,
        r.avg_order_value,
        r.peak_hour || "—",
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Total Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{formatCurrency(totalRevenue)}</p>
          <span className="text-[11px] text-emerald-400 mt-1 block">Completed & Closed</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Total Sessions</span>
            <Utensils className="w-4 h-4 text-orange-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{totalSessions}</p>
          <span className="text-[11px] text-slate-400 mt-1 block">Tables served</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Order Rounds</span>
            <ShoppingBag className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{totalRounds}</p>
          <span className="text-[11px] text-slate-400 mt-1 block">Kitchen rounds delivered</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Avg Revenue / Session</span>
            <TrendingUp className="w-4 h-4 text-purple-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{formatCurrency(overallAvgOrder)}</p>
          <span className="text-[11px] text-slate-400 mt-1 block">Per customer session</span>
        </div>
      </div>

      {/* Main Table */}
      <Card padding="none">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-orange-400" />
            <h3 className="font-semibold text-slate-100 text-sm">Daily Sales Breakdown</h3>
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={handleExport}
            leftIcon={<Download className="w-3.5 h-3.5" />}
          >
            Export CSV
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-slate-800/40 text-xs text-slate-400">
                <th className="text-left py-3 px-4 font-medium">Date</th>
                <th className="text-right py-3 px-4 font-medium">Revenue</th>
                <th className="text-right py-3 px-4 font-medium">Sessions</th>
                <th className="text-right py-3 px-4 font-medium">Rounds</th>
                <th className="text-right py-3 px-4 font-medium">Avg Session Value</th>
                <th className="text-right py-3 px-4 font-medium">Peak Hour</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((row) => (
                <tr key={row.date} className="hover:bg-slate-700/20 transition-colors">
                  <td className="py-3 px-4 font-medium text-slate-200">{formatDate(row.date)}</td>
                  <td className="py-3 px-4 text-right font-semibold text-emerald-400">
                    {formatCurrency(row.total_revenue)}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-300">{row.total_sessions}</td>
                  <td className="py-3 px-4 text-right text-slate-300">{row.total_rounds}</td>
                  <td className="py-3 px-4 text-right text-slate-400">
                    {formatCurrency(row.avg_order_value)}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-400">{row.peak_hour || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Items Report Subcomponent
// ─────────────────────────────────────────────────────────────────────────────
function ItemsReport({ data }: { data: ItemPopularityReport[] }) {
  const totalItemsSold = data.reduce((sum, it) => sum + (it.total_ordered || 0), 0);
  const totalRevenue = data.reduce((sum, it) => sum + (it.total_revenue || 0), 0);
  const topItem = data[0];

  const handleExport = () => {
    downloadCSV(
      "item_popularity_report",
      ["Rank", "Item Name", "Category", "Quantity Sold", "Order Frequency", "Avg Qty/Order", "Total Revenue"],
      data.map((it) => [
        it.rank,
        it.item_name,
        it.category,
        it.total_ordered,
        it.order_frequency,
        it.avg_quantity_per_order,
        it.total_revenue,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Total Quantity Sold</span>
            <Utensils className="w-4 h-4 text-orange-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{totalItemsSold}</p>
          <span className="text-[11px] text-slate-400 mt-1 block">Across all orders</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Items Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{formatCurrency(totalRevenue)}</p>
          <span className="text-[11px] text-emerald-400 mt-1 block">Gross item sales</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Unique Items</span>
            <Star className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{data.length}</p>
          <span className="text-[11px] text-slate-400 mt-1 block">Ordered menu items</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">#1 Bestseller</span>
            <Star className="w-4 h-4 text-orange-500 fill-orange-500" />
          </div>
          <p className="text-sm font-bold text-slate-100 truncate">
            {topItem ? topItem.item_name : "—"}
          </p>
          <span className="text-[11px] text-orange-400 mt-1 block">
            {topItem ? `${topItem.total_ordered} sold (${formatCurrency(topItem.total_revenue)})` : "—"}
          </span>
        </div>
      </div>

      {/* Main Table */}
      <Card padding="none">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star className="w-4 h-4 text-orange-400" />
            <h3 className="font-semibold text-slate-100 text-sm">Item Popularity Ranking</h3>
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={handleExport}
            leftIcon={<Download className="w-3.5 h-3.5" />}
          >
            Export CSV
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-slate-800/40 text-xs text-slate-400">
                <th className="text-center py-3 px-3 font-medium w-12">#</th>
                <th className="text-left py-3 px-4 font-medium">Item Name</th>
                <th className="text-left py-3 px-4 font-medium">Category</th>
                <th className="text-right py-3 px-4 font-medium">Qty Sold</th>
                <th className="text-right py-3 px-4 font-medium">Order Count</th>
                <th className="text-right py-3 px-4 font-medium">Avg Qty/Order</th>
                <th className="text-right py-3 px-4 font-medium">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((item, index) => (
                <tr key={`${item.busy_item_id}-${index}`} className="hover:bg-slate-700/20 transition-colors">
                  <td className="py-3 px-3 text-center">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-bold ${
                        index === 0
                          ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                          : index === 1
                          ? "bg-slate-400/20 text-slate-300 border border-slate-400/30"
                          : index === 2
                          ? "bg-orange-500/20 text-orange-400 border border-orange-500/30"
                          : "text-slate-400"
                      }`}
                    >
                      {item.rank || index + 1}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-200">{item.item_name}</td>
                  <td className="py-3 px-4 text-slate-400">
                    <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-700/50 text-slate-300">
                      {item.category || "General"}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-slate-200">
                    {item.total_ordered}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-400">{item.order_frequency}</td>
                  <td className="py-3 px-4 text-right text-slate-400">
                    {item.avg_quantity_per_order || 1}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-orange-400">
                    {formatCurrency(item.total_revenue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Tables Report Subcomponent
// ─────────────────────────────────────────────────────────────────────────────
function TablesReport({ data }: { data: TableUtilizationReport[] }) {
  const totalSessions = data.reduce((sum, t) => sum + (t.total_sessions || 0), 0);
  const totalHours = data.reduce((sum, t) => sum + (t.total_hours_occupied || 0), 0);
  const totalRevenue = data.reduce((sum, t) => sum + (t.revenue_generated || 0), 0);
  const activeTablesCount = data.filter((t) => t.total_sessions > 0).length;

  const handleExport = () => {
    downloadCSV(
      "table_utilization_report",
      [
        "Table Code",
        "Table Name",
        "Sessions Served",
        "Traffic Share %",
        "Dining Duration",
        "Hours Occupied (Decimal)",
        "Avg Duration",
        "Utilization Rate %",
        "Revenue Generated",
      ],
      data.map((t) => {
        const share =
          t.session_share ??
          (totalSessions > 0 ? Math.round((t.total_sessions / totalSessions) * 100) : 0);
        return [
          t.table_code,
          t.table_name,
          t.total_sessions,
          `${share}%`,
          formatDurationDisplay(t.total_hours_occupied * 60),
          t.total_hours_occupied,
          formatDurationDisplay(t.avg_session_duration_minutes),
          `${t.utilization_rate}%`,
          t.revenue_generated,
        ];
      })
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Active Tables</span>
            <BarChart3 className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">
            {activeTablesCount} / {data.length}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {data.length > 0
              ? `${Math.round((activeTablesCount / data.length) * 100)}% tables in service`
              : "With customer visits"}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Total Sessions</span>
            <Utensils className="w-4 h-4 text-orange-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{totalSessions}</p>
          <span className="text-[11px] text-slate-400 mt-1 block">Served across tables</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Dining Duration</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">
            {formatDurationDisplay(totalHours * 60)}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {totalHours.toFixed(1)} hrs total occupancy
          </span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Table Revenue</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{formatCurrency(totalRevenue)}</p>
          <span className="text-[11px] text-emerald-400 mt-1 block">Generated by tables</span>
        </div>
      </div>

      {/* Main Table */}
      <Card padding="none">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-orange-400" />
            <h3 className="font-semibold text-slate-100 text-sm">Table Utilization & Performance</h3>
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={handleExport}
            leftIcon={<Download className="w-3.5 h-3.5" />}
          >
            Export CSV
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-slate-800/40 text-xs text-slate-400">
                <th className="text-left py-3 px-4 font-medium">Table Code</th>
                <th className="text-left py-3 px-4 font-medium">Table Name</th>
                <th className="text-right py-3 px-4 font-medium">Sessions & Share</th>
                <th className="text-right py-3 px-4 font-medium">Dining Time</th>
                <th className="text-right py-3 px-4 font-medium">Avg Duration</th>
                <th className="text-left py-3 px-4 font-medium w-44">Utilization Rate</th>
                <th className="text-right py-3 px-4 font-medium">Revenue Generated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((table) => {
                const sessionShare =
                  table.session_share ??
                  (totalSessions > 0 ? Math.round((table.total_sessions / totalSessions) * 100) : 0);
                const revShare =
                  totalRevenue > 0 && table.revenue_generated > 0
                    ? ((table.revenue_generated / totalRevenue) * 100).toFixed(0)
                    : "0";

                return (
                  <tr key={table.table_id} className="hover:bg-slate-700/20 transition-colors">
                    <td className="py-3 px-4 font-semibold text-orange-400">
                      {table.table_code || table.table_name}
                    </td>
                    <td className="py-3 px-4 text-slate-300 font-medium">{table.table_name}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex flex-col items-end">
                        <span className="font-semibold text-slate-100">{table.total_sessions}</span>
                        {totalSessions > 0 && table.total_sessions > 0 && (
                          <span className="text-[10px] text-orange-400 font-medium">
                            {sessionShare}% traffic
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex flex-col items-end">
                        <span className="font-medium text-slate-200">
                          {formatDurationDisplay(table.total_hours_occupied * 60)}
                        </span>
                        {table.total_hours_occupied > 0 && (
                          <span className="text-[10px] text-slate-400">
                            {table.total_hours_occupied.toFixed(1)}h
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span className="text-slate-300 font-medium">
                        {formatDurationDisplay(table.avg_session_duration_minutes)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-slate-700/60 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              table.utilization_rate >= 50
                                ? "bg-emerald-500"
                                : table.utilization_rate >= 20
                                ? "bg-orange-500"
                                : "bg-amber-400"
                            }`}
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(table.total_sessions > 0 ? 5 : 0, table.utilization_rate || 0)
                              )}%`,
                            }}
                          />
                        </div>
                        <span className="text-xs font-semibold text-slate-200 w-12 text-right">
                          {table.utilization_rate || 0}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex flex-col items-end">
                        <span className="font-bold text-emerald-400">
                          {formatCurrency(table.revenue_generated)}
                        </span>
                        {totalRevenue > 0 && table.revenue_generated > 0 && (
                          <span className="text-[10px] text-slate-400">{revShare}% rev</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Kitchen Performance Report Subcomponent
// ─────────────────────────────────────────────────────────────────────────────
function KitchenReport({ data }: { data: KitchenPerformanceReport[] }) {
  const totalRounds = data.reduce((sum, k) => sum + (k.total_rounds_prepared || 0), 0);
  const totalWithinTarget = data.reduce((sum, k) => sum + (k.rounds_within_target || 0), 0);
  const overallRate = totalRounds > 0 ? ((totalWithinTarget / totalRounds) * 100).toFixed(1) : "100";
  const overallAvgPrep =
    data.length > 0
      ? (
          data.reduce((sum, k) => sum + (k.avg_preparation_time_minutes || 0), 0) / data.length
        ).toFixed(1)
      : "0";

  const handleExport = () => {
    downloadCSV(
      "kitchen_performance_report",
      ["Date", "Rounds Prepared", "Avg Prep Time (min)", "Min Prep (min)", "Max Prep (min)", "Within Target (<=20m)", "Exceeded Target", "On-Time Rate %"],
      data.map((k) => [
        k.date,
        k.total_rounds_prepared,
        k.avg_preparation_time_minutes,
        k.min_preparation_time_minutes,
        k.max_preparation_time_minutes,
        k.rounds_within_target,
        k.rounds_exceeded_target,
        `${k.performance_rate}%`,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Rounds Prepared</span>
            <Utensils className="w-4 h-4 text-orange-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{totalRounds}</p>
          <span className="text-[11px] text-slate-400 mt-1 block">Completed orders</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Avg Prep Time</span>
            <Clock className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">{overallAvgPrep} min</p>
          <span className="text-[11px] text-slate-400 mt-1 block">Kitchen preparation speed</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">On-Time Performance</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-xl font-bold text-emerald-400">{overallRate}%</p>
          <span className="text-[11px] text-emerald-400 mt-1 block">Prepared within 20 mins</span>
        </div>

        <div className="p-4 rounded-xl bg-surface-card border border-border">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium">Delayed Orders</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-xl font-bold text-slate-100">
            {data.reduce((sum, k) => sum + (k.rounds_exceeded_target || 0), 0)}
          </p>
          <span className="text-[11px] text-amber-400 mt-1 block">Exceeded 20 mins</span>
        </div>
      </div>

      {/* Main Table */}
      <Card padding="none">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-orange-400" />
            <h3 className="font-semibold text-slate-100 text-sm">Kitchen Speed & Order Timings</h3>
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={handleExport}
            leftIcon={<Download className="w-3.5 h-3.5" />}
          >
            Export CSV
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-slate-800/40 text-xs text-slate-400">
                <th className="text-left py-3 px-4 font-medium">Date</th>
                <th className="text-right py-3 px-4 font-medium">Rounds Prepared</th>
                <th className="text-right py-3 px-4 font-medium">Avg Prep Time</th>
                <th className="text-right py-3 px-4 font-medium">Min / Max Time</th>
                <th className="text-right py-3 px-4 font-medium">On-Time (≤20m)</th>
                <th className="text-right py-3 px-4 font-medium">Delayed (&gt;20m)</th>
                <th className="text-right py-3 px-4 font-medium">Success Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((row) => (
                <tr key={row.date} className="hover:bg-slate-700/20 transition-colors">
                  <td className="py-3 px-4 font-medium text-slate-200">{formatDate(row.date)}</td>
                  <td className="py-3 px-4 text-right font-semibold text-slate-200">
                    {row.total_rounds_prepared}
                  </td>
                  <td className="py-3 px-4 text-right text-orange-400 font-medium">
                    {row.avg_preparation_time_minutes} min
                  </td>
                  <td className="py-3 px-4 text-right text-slate-400">
                    {row.min_preparation_time_minutes}m / {row.max_preparation_time_minutes}m
                  </td>
                  <td className="py-3 px-4 text-right text-emerald-400 font-medium">
                    {row.rounds_within_target}
                  </td>
                  <td className="py-3 px-4 text-right text-amber-400 font-medium">
                    {row.rounds_exceeded_target}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-emerald-400">
                    {row.performance_rate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
