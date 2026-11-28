import React, { useState, useEffect, useCallback } from "react";
import { getTables, updateTable } from "../../api/sessionApi";
import type { TableInfo } from "../../types/session";
import Card from "../common/Card";
import Badge from "../common/Badge";
import Button from "../common/Button";
import Input from "../common/Input";
import Modal from "../common/Modal";
import SearchBar from "../common/SearchBar";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import { TABLE_STATUS_COLORS } from "../../utils/constants";
import { useNotification } from "../../hooks/useNotification";
import { MapPin, Users, QrCode, Grid3X3 } from "lucide-react";
import { clsx } from "clsx";

export default function TableManager() {
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editingTable, setEditingTable] = useState<TableInfo | null>(null);
  const { notifySuccess, notifyError } = useNotification();

  const fetchTables = useCallback(async () => {
    try {
      const data = await getTables();
      setTables(data);
    } catch (err) {
      console.warn("Failed to fetch tables:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchTables(); }, [fetchTables]);

  const filteredTables = search.trim()
    ? tables.filter(
      (t) =>
        (t.table_code || "").toLowerCase().includes(search.toLowerCase()) ||
        (t.table_name || "").toLowerCase().includes(search.toLowerCase()) ||
        (t.location || "").toLowerCase().includes(search.toLowerCase())
    )
    : tables;

  const handleSaveTable = async (data: Partial<TableInfo>) => {
    if (!editingTable) return;
    try {
      await updateTable(editingTable.id, data);
      notifySuccess("Table Updated", `${editingTable.table_name} updated successfully`);
      setEditingTable(null);
      fetchTables();
    } catch {
      notifyError("Update Failed", "Failed to update table details");
    }
  };

  const statusCounts = {
    Available: tables.filter((t) => t.status === "Available").length,
    Occupied: tables.filter((t) => t.status === "Occupied").length,
    Reserved: tables.filter((t) => t.status === "Reserved").length,
    Inactive: tables.filter((t) => t.status === "Inactive").length,
  };

  if (isLoading) {
    return <ChefLoader variant="inline" />;
  }

  return (
    <div className="space-y-6">
      {/* Status Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Object.entries(statusCounts).map(([status, count]) => (
          <div
            key={status}
            className={clsx(
              "p-3 rounded-xl border text-center",
              TABLE_STATUS_COLORS[status as keyof typeof TABLE_STATUS_COLORS]
            )}
          >
            <p className="text-2xl font-bold">{count}</p>
            <p className="text-[10px] font-medium uppercase tracking-wider mt-0.5">
              {status}
            </p>
          </div>
        ))}
      </div>

      {/* Search */}
      <SearchBar
        value={search}
        onChange={setSearch}
        placeholder="Search by name, code, or location..."
        variant="filled"
      />

      {/* Grid */}
      {filteredTables.length === 0 ? (
        <EmptyState
          icon={<Grid3X3 className="w-8 h-8 text-slate-400" />}
          title="No Tables Found"
          description={search ? `No tables matching "${search}"` : "No tables configured"}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredTables.map((table) => (
            <Card
              key={table.id}
              padding="none"
              hoverable
              onClick={() => setEditingTable(table)}
            >
              <div className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div
                      className={clsx(
                        "w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold",
                        table.status === "Available"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : table.status === "Occupied"
                            ? "bg-red-500/15 text-red-400"
                            : "bg-slate-700/40 text-slate-400"
                      )}
                    >
                      {table.table_code}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-100">
                        {table.table_name}
                      </p>
                      {table.location && (
                        <p className="text-[10px] text-slate-500 flex items-center gap-1">
                          <MapPin className="w-2.5 h-2.5" />
                          {table.location}
                        </p>
                      )}
                    </div>
                  </div>
                  <Badge
                    variant={
                      table.status === "Available" ? "success"
                        : table.status === "Occupied" ? "danger"
                          : table.status === "Reserved" ? "warning"
                            : "default"
                    }
                    size="xs"
                    dot
                  >
                    {table.status}
                  </Badge>
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span className="flex items-center gap-1">
                    <Users className="w-3 h-3" />
                    {table.capacity} seats
                  </span>
                  <span className="flex items-center gap-1">
                    <QrCode className="w-3 h-3" />
                    QR Ready
                  </span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Edit Modal */}
      <Modal
        isOpen={!!editingTable}
        onClose={() => setEditingTable(null)}
        title={`Edit ${editingTable?.table_code ?? ""} — ${editingTable?.table_name ?? ""}`}
        size="sm"
      >
        {editingTable && (
          <TableEditForm
            table={editingTable}
            onSave={handleSaveTable}
            onCancel={() => setEditingTable(null)}
          />
        )}
      </Modal>
    </div>
  );
}

// ─── Edit form — table_code is display-only ───────────────────────────────────

function TableEditForm({
  table,
  onSave,
  onCancel,
}: {
  table: TableInfo;
  onSave: (data: Partial<TableInfo>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(table.table_name);
  const [capacity, setCapacity] = useState(String(table.capacity));
  const [location, setLocation] = useState(table.location || "");

  return (
    <div className="space-y-4">
      {/* Read-only code display */}
      <div>
        <label className="block text-xs font-medium text-slate-400 mb-1">
          Table Code
        </label>
        <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-800/60 border border-slate-700/40">
          <span className="text-sm font-mono text-slate-300">{table.table_code}</span>
          <span className="text-[10px] text-slate-500 italic">immutable</span>
        </div>
      </div>

      <Input
        label="Table Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Input
        label="Capacity"
        type="number"
        value={capacity}
        onChange={(e) => setCapacity(e.target.value)}
      />
      <Input
        label="Location"
        value={location}
        onChange={(e) => setLocation(e.target.value)}
        placeholder="e.g. Indoor, Outdoor, Rooftop"
      />

      <div className="flex items-center gap-3 pt-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          className="flex-1"
          onClick={() =>
            onSave({
              table_name: name.trim(),
              capacity: parseInt(capacity) || table.capacity,
              location,
            })
          }
        >
          Save Changes
        </Button>
      </div>
    </div>
  );
}