import React, { useState, useEffect, useCallback } from "react";
import Card from "../common/Card";
import Button from "../common/Button";
import Input from "../common/Input";
import Tabs from "../common/Tabs";
import ChefLoader from "../ChefLoader";
import { useNotification } from "../../hooks/useNotification";
import { apiGet, apiPost, apiPatch } from "../../api/axios";
import { checkApiHealth } from "../../api/axios";
import {
  Settings as SettingsIcon, Database, Bell, Server,
  CheckCircle2, XCircle, Wifi, RefreshCw, Save,
} from "lucide-react";
import { clsx } from "clsx";
import { useRestaurantSettings } from "../../hooks/useRestaurantSettings";

type SettingsTab = "general" | "integration" | "notifications" | "system";

export default function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const { notifySuccess, notifyError } = useNotification();
  const { refreshSettings } = useRestaurantSettings();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(false);

  // General settings state
  const [generalSettings, setGeneralSettings] = useState({
    restaurant_name: "",
    restaurant_address: "",
    restaurant_phone: "",
    restaurant_gst: "",
    tax_rate: "0.05",
    frontend_url: "http://localhost:5173",
  });

  // BUSY integration settings state
  const [busySettings, setBusySettings] = useState({
    busy_enabled: "false",
    busy_server_url: "",
    busy_company_code: "",
  });

  // Kitchen settings
  const [kitchenSettings, setKitchenSettings] = useState({
    kitchen_warn_min: "15",
    kitchen_danger_min: "25",
    approval_alert_min: "5",
    session_idle_min: "15",
    session_timeout_min: "20",
  });

  // Load settings on mount
  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const response = await apiGet<Record<string, Record<string, any>>>("/settings");
      const data = response.data;

      // General
      if (data.general) {
        setGeneralSettings(prev => ({
          ...prev,
          restaurant_name: data.general.restaurant_name?.value || "",
          restaurant_address: data.general.restaurant_address?.value || "",
          restaurant_phone: data.general.restaurant_phone?.value || "",
          restaurant_gst: data.general.restaurant_gst?.value || "",
          frontend_url: data.general.frontend_url?.value || "http://localhost:5173",
        }));
      }
      if (data.billing) {
        setGeneralSettings(prev => ({
          ...prev,
          tax_rate: data.billing.tax_rate?.value || "0.05",
        }));
      }

      // BUSY
      if (data.busy) {
        setBusySettings(prev => ({
          ...prev,
          busy_enabled: data.busy.busy_enabled?.value || "false",
          busy_server_url: data.busy.busy_server_url?.value || "",
          busy_company_code: data.busy_db?.busy_company_code?.value || "",
        }));
      }

      // Kitchen/Ops
      if (data.kitchen) {
        setKitchenSettings(prev => ({
          ...prev,
          kitchen_warn_min: data.kitchen.kitchen_warn_min?.value || "15",
          kitchen_danger_min: data.kitchen.kitchen_danger_min?.value || "25",
        }));
      }
      if (data.ops) {
        setKitchenSettings(prev => ({
          ...prev,
          approval_alert_min: data.ops.approval_alert_min?.value || "5",
          session_idle_min: data.ops.session_idle_min?.value || "15",
          session_timeout_min: data.ops.session_timeout_min?.value || "20",
        }));
      }
    } catch (err: any) {
      notifyError("Load Failed", err.message || "Could not load settings");
    } finally {
      setIsLoading(false);
    }
  };

  const saveGeneralSettings = async () => {
    setIsSaving(true);
    try {
      await apiPost("/settings/bulk", {
        settings: {
          restaurant_name: generalSettings.restaurant_name,
          restaurant_address: generalSettings.restaurant_address,
          restaurant_phone: generalSettings.restaurant_phone,
          restaurant_gst: generalSettings.restaurant_gst,
          tax_rate: generalSettings.tax_rate,
          frontend_url: generalSettings.frontend_url,
        },
      });
      await refreshSettings();
      notifySuccess("Saved", "General settings updated");
    } catch (err: any) {
      notifyError("Save Failed", err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const saveBusySettings = async () => {
    setIsSaving(true);
    try {
      await apiPost("/settings/bulk", {
        settings: {
          busy_enabled: busySettings.busy_enabled,
          busy_server_url: busySettings.busy_server_url,
          busy_company_code: busySettings.busy_company_code,
        },
      });
      notifySuccess("Saved", "Integration settings updated");
    } catch (err: any) {
      notifyError("Save Failed", err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const saveKitchenSettings = async () => {
    setIsSaving(true);
    try {
      await apiPost("/settings/bulk", {
        settings: kitchenSettings,
      });
      notifySuccess("Saved", "Operation settings updated");
    } catch (err: any) {
      notifyError("Save Failed", err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleHealthCheck = async () => {
    setChecking(true);
    try {
      const result = await checkApiHealth();
      setApiHealthy(result);
      result
        ? notifySuccess("Connected", "API is reachable")
        : notifyError("Failed", "API unreachable");
    } catch {
      setApiHealthy(false);
      notifyError("Failed", "Cannot reach the server");
    } finally {
      setChecking(false);
    }
  };

  if (isLoading) return <ChefLoader variant="inline" />;

  return (
    <div className="space-y-6">
      <Tabs
        tabs={[
          { id: "general", label: "General", icon: <SettingsIcon className="w-3 h-3" /> },
          { id: "integration", label: "Integration", icon: <Database className="w-3 h-3" /> },
          { id: "notifications", label: "Operations", icon: <Bell className="w-3 h-3" /> },
          { id: "system", label: "System", icon: <Server className="w-3 h-3" /> },
        ]}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as SettingsTab)}
        variant="pills"
        size="sm"
      />

      {/* General Settings */}
      {activeTab === "general" && (
        <Card padding="md">
          <Card.Header
            icon={<SettingsIcon className="w-4 h-4" />}
            description="Restaurant information and billing defaults"
          >
            General Settings
          </Card.Header>
          <Card.Body>
            <div className="space-y-4 max-w-lg">
              <Input
                label="Restaurant Name"
                placeholder="Enter your restaurant name"
                value={generalSettings.restaurant_name}
                onChange={(e) =>
                  setGeneralSettings(prev => ({ ...prev, restaurant_name: e.target.value }))
                }
              />
              <Input
                label="Address"
                placeholder="Enter address"
                value={generalSettings.restaurant_address}
                onChange={(e) =>
                  setGeneralSettings(prev => ({ ...prev, restaurant_address: e.target.value }))
                }
              />
              <Input
                label="Phone"
                placeholder="Enter phone number"
                value={generalSettings.restaurant_phone}
                onChange={(e) =>
                  setGeneralSettings(prev => ({ ...prev, restaurant_phone: e.target.value }))
                }
              />
              <Input
                label="GST Number"
                placeholder="Enter GSTIN"
                value={generalSettings.restaurant_gst}
                onChange={(e) =>
                  setGeneralSettings(prev => ({ ...prev, restaurant_gst: e.target.value }))
                }
              />
              <Input
                label="Tax Rate (%)"
                type="number"
                placeholder="5"
                value={String(parseFloat(generalSettings.tax_rate) * 100)}
                onChange={(e) =>
                  setGeneralSettings(prev => ({
                    ...prev,
                    tax_rate: String(parseFloat(e.target.value || "0") / 100),
                  }))
                }
                helperText="Default GST rate as percentage"
              />
              <Input
                label="Frontend URL (for QR Codes)"
                placeholder="http://localhost:5173"
                value={generalSettings.frontend_url}
                onChange={(e) =>
                  setGeneralSettings(prev => ({ ...prev, frontend_url: e.target.value }))
                }
                helperText="URL customers see when scanning table QR codes"
              />
              <Button
                variant="primary"
                size="sm"
                onClick={saveGeneralSettings}
                isLoading={isSaving}
                leftIcon={<Save className="w-4 h-4" />}
              >
                Save Settings
              </Button>
            </div>
          </Card.Body>
        </Card>
      )}

      {/* Integration Settings */}
      {activeTab === "integration" && (
        <Card padding="md">
          <Card.Header
            icon={<Database className="w-4 h-4" />}
            description="BUSY Accounting integration settings"
          >
            BUSY Integration
          </Card.Header>
          <Card.Body>
            <div className="space-y-4 max-w-lg">
              <div className="flex items-center gap-3">
                <label className="text-sm text-slate-300">Enable BUSY Integration</label>
                <button
                  onClick={() =>
                    setBusySettings(prev => ({
                      ...prev,
                      busy_enabled: prev.busy_enabled === "true" ? "false" : "true",
                    }))
                  }
                  className={clsx(
                    "w-12 h-6 rounded-full transition-colors",
                    busySettings.busy_enabled === "true"
                      ? "bg-emerald-500"
                      : "bg-slate-600"
                  )}
                >
                  <div
                    className={clsx(
                      "w-5 h-5 bg-white rounded-full transition-transform",
                      busySettings.busy_enabled === "true"
                        ? "translate-x-6"
                        : "translate-x-0.5"
                    )}
                  />
                </button>
              </div>

              <Input
                label="BUSY Server URL"
                placeholder="http://localhost:981"
                value={busySettings.busy_server_url}
                onChange={(e) =>
                  setBusySettings(prev => ({ ...prev, busy_server_url: e.target.value }))
                }
                helperText="BUSY software listening port (check BUSY status bar)"
              />

              <Input
                label="Company Code"
                placeholder="COMP0001"
                value={busySettings.busy_company_code}
                onChange={(e) =>
                  setBusySettings(prev => ({ ...prev, busy_company_code: e.target.value }))
                }
              />

              <Button
                variant="primary"
                size="sm"
                onClick={saveBusySettings}
                isLoading={isSaving}
                leftIcon={<Save className="w-4 h-4" />}
              >
                Save Integration
              </Button>
            </div>
          </Card.Body>
        </Card>
      )}

      {/* Operations Settings */}
      {activeTab === "notifications" && (
        <Card padding="md">
          <Card.Header
            icon={<Bell className="w-4 h-4" />}
            description="Kitchen and operational thresholds"
          >
            Operation Settings
          </Card.Header>
          <Card.Body>
            <div className="space-y-4 max-w-lg">
              <Input
                label="Kitchen Warning (minutes)"
                type="number"
                value={kitchenSettings.kitchen_warn_min}
                onChange={(e) =>
                  setKitchenSettings(prev => ({ ...prev, kitchen_warn_min: e.target.value }))
                }
                helperText="Show warning after this many minutes in kitchen"
              />
              <Input
                label="Kitchen Danger (minutes)"
                type="number"
                value={kitchenSettings.kitchen_danger_min}
                onChange={(e) =>
                  setKitchenSettings(prev => ({ ...prev, kitchen_danger_min: e.target.value }))
                }
                helperText="Show danger alert after this many minutes"
              />
              <Input
                label="Approval Alert (minutes)"
                type="number"
                value={kitchenSettings.approval_alert_min}
                onChange={(e) =>
                  setKitchenSettings(prev => ({ ...prev, approval_alert_min: e.target.value }))
                }
                helperText="Alert when order pending approval for this long"
              />
              <Input
                label="Late Session Warning (minutes)"
                type="number"
                value={kitchenSettings.session_idle_min}
                onChange={(e) =>
                  setKitchenSettings(prev => ({ ...prev, session_idle_min: e.target.value }))
                }
                helperText="Alert Admin & mark table 'Late - No Order' if no order placed (Default: 15 min)"
              />
              <Input
                label="Auto-Release & Logout Timeout (minutes)"
                type="number"
                value={kitchenSettings.session_timeout_min}
                onChange={(e) =>
                  setKitchenSettings(prev => ({ ...prev, session_timeout_min: e.target.value }))
                }
                helperText="Auto-revert table to Available and force-logout customer mobile if no order placed (Default: 20 min)"
              />
              <Button
                variant="primary"
                size="sm"
                onClick={saveKitchenSettings}
                isLoading={isSaving}
                leftIcon={<Save className="w-4 h-4" />}
              >
                Save Operation Settings
              </Button>
            </div>
          </Card.Body>
        </Card>
      )}

      {/* System Status */}
      {activeTab === "system" && (
        <Card padding="md">
          <Card.Header
            icon={<Server className="w-4 h-4" />}
            description="System health and diagnostics"
          >
            System Status
          </Card.Header>
          <Card.Body>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-700/20">
                <div className="flex items-center gap-3">
                  <Wifi className="w-4 h-4 text-slate-400" />
                  <div>
                    <p className="text-sm font-medium text-slate-200">API Connection</p>
                    <p className="text-xs text-slate-500">Backend server health check</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {apiHealthy !== null && (
                    <span className={clsx(
                      "flex items-center gap-1 text-xs font-medium",
                      apiHealthy ? "text-emerald-400" : "text-red-400"
                    )}>
                      {apiHealthy ? (
                        <><CheckCircle2 className="w-3 h-3" /> Connected</>
                      ) : (
                        <><XCircle className="w-3 h-3" /> Disconnected</>
                      )}
                    </span>
                  )}
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={handleHealthCheck}
                    isLoading={checking}
                    leftIcon={<RefreshCw className="w-3 h-3" />}
                  >
                    Test
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2 rounded-lg bg-slate-700/20">
                  <p className="text-[10px] text-slate-500 font-medium">App Version</p>
                  <p className="text-xs text-slate-300 font-semibold">2.0.0</p>
                </div>
                <div className="p-2 rounded-lg bg-slate-700/20">
                  <p className="text-[10px] text-slate-500 font-medium">Platform</p>
                  <p className="text-xs text-slate-300 font-semibold">Electron / Browser</p>
                </div>
                <div className="p-2 rounded-lg bg-slate-700/20">
                  <p className="text-[10px] text-slate-500 font-medium">Network</p>
                  <p className="text-xs text-slate-300 font-semibold">LAN</p>
                </div>
                <div className="p-2 rounded-lg bg-slate-700/20">
                  <p className="text-[10px] text-slate-500 font-medium">Database</p>
                  <p className="text-xs text-slate-300 font-semibold">MS SQL Server</p>
                </div>
              </div>
            </div>
          </Card.Body>
        </Card>
      )}
    </div>
  );
}