import React from "react";
import ReportViewer from "../../components/admin/ReportViewer";

export default function ReportsPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-100">Reports & Analytics</h1>
        <p className="text-sm text-slate-500 mt-1">
          Generate and view business performance reports
        </p>
      </div>
      <ReportViewer />
    </div>
  );
}