import React from "react";
import AuditLog from "../../components/admin/AuditLog";

export default function AuditPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-100">Audit Trail</h1>
        <p className="text-sm text-slate-500 mt-1">
          Complete event log of all system activities
        </p>
      </div>
      <AuditLog />
    </div>
  );
}