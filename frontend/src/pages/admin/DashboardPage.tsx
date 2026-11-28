import React from "react";
import Dashboard from "../../components/admin/Dashboard";

export default function DashboardPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-100">Dashboard</h1>
        <p className="text-sm text-slate-500 mt-1">
          Real-time overview of restaurant operations
        </p>
      </div>
      <Dashboard />
    </div>
  );
}