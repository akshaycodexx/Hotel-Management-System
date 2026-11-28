import React from "react";
import UserManager from "../../components/admin/UserManager";

export default function UsersPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-100">User Management</h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage staff accounts and role assignments
        </p>
      </div>
      <UserManager />
    </div>
  );
}