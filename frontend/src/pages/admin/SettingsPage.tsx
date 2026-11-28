import React from "react";
import Settings from "../../components/admin/Settings";

export default function SettingsPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-100">Settings</h1>
        <p className="text-sm text-slate-500 mt-1">
          Configure application, integration, and system preferences
        </p>
      </div>
      <Settings />
    </div>
  );
}