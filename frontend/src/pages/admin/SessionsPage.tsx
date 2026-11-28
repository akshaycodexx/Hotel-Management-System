import { useState } from "react";
import toast from "react-hot-toast";
import ActiveSessions from "../../components/admin/ActiveSessions";
import { fetchBillingExportData } from "../../api/reportApi";
import { exportBillingWorkbook } from "../../utils/excelExport";
import { FileSpreadsheet } from "lucide-react";

export default function SessionsPage() {
  const [exporting, setExporting] = useState(false);

  const handleExportToday = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const todayISO = new Date().toLocaleDateString("sv-SE");
      const data = await fetchBillingExportData({ date: todayISO, source: "ALL" });
      if (!data.bills || data.bills.length === 0) {
        toast.error("No dining sessions found for today.");
        return;
      }
      await exportBillingWorkbook(data, `Sessions_${todayISO}`);
      toast.success(`Downloaded Today's Sessions Excel (${data.bills.length} sessions)`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to export sessions");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-100">Dining Sessions</h1>
          <p className="text-sm text-slate-500 mt-1">
            View and manage all dining sessions for today
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportToday}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>{exporting ? "Exporting..." : "Export Today's Excel"}</span>
        </button>
      </div>
      <ActiveSessions />
    </div>
  );
}
