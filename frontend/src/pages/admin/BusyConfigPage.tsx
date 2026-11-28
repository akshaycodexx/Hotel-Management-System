import { useState, useEffect } from "react";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Input from "../../components/common/Input";
import Dropdown from "../../components/common/Dropdown";
import ChefLoader from "../../components/ChefLoader";
import { useNotification } from "../../hooks/useNotification";
import { apiGet, apiPost } from "../../api/axios";
import FolderPathInput from "../../components/common/FolderPathInput";
import { Lock } from "lucide-react";
import {
  Database, Server, FileText, CheckCircle2, AlertCircle,
  RefreshCw, Save, TestTube, Info, FolderOpen, HardDrive,
  Shield, Zap, Activity,
} from "lucide-react";
import { clsx } from "clsx";

type DbType = "sqlserver" | "xml_files" | "msaccess";

interface BusyConfig {
  busy_db_type: DbType;
  busy_db_server: string;
  busy_db_port: string;
  busy_db_instance: string;
  busy_db_name: string;
  busy_db_user: string;
  busy_db_trust_cert: string;
  busy_xml_output_dir: string;
  busy_xml_processed_dir: string;
  busy_xml_watch_enabled: string;
  busy_xml_watch_interval_ms: string;
  busy_access_path: string;
  busy_company_code: string;
  busy_password_configured?: boolean;
}

interface TestResult {
  status: "not_tested" | "pending" | "processing" | "completed" | "failed";
  success?: boolean;
  details?: any;
  error?: string;
  message?: string;
}

const DEFAULT_CONFIG: BusyConfig = {
  busy_db_type: "msaccess",
  busy_db_server: "localhost",
  busy_db_port: "",
  busy_db_instance: "",
  busy_db_name: "",
  busy_db_user: "sa",
  busy_db_trust_cert: "true",
  busy_xml_output_dir: "C:\\BUSY_Imports",
  busy_xml_processed_dir: "C:\\BUSY_Processed",
  busy_xml_watch_enabled: "true",
  busy_xml_watch_interval_ms: "15000",
  busy_access_path: "C:\\BusyWin\\DATA\\COMP0001",
  busy_company_code: "COMP0001",
  busy_password_configured: false,
};

const MODE_META: Record<DbType, {
  label: string;
  short: string;
  icon: React.ReactElement;
  color: string;
  recommended?: boolean;
}> = {
  msaccess: {
    label: "BDS Direct Connection",
    short: "Direct",
    icon: <HardDrive className="w-5 h-5" />,
    color: "emerald",
    recommended: true,
  },
  xml_files: {
    label: "XML File Watcher",
    short: "XML",
    icon: <FileText className="w-5 h-5" />,
    color: "blue",
  },
  sqlserver: {
    label: "SQL Server",
    short: "SQL",
    icon: <Server className="w-5 h-5" />,
    color: "purple",
  },
};

export default function BusyConfigPage() {
  const { notifySuccess, notifyError } = useNotification();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [config, setConfig] = useState<BusyConfig>(DEFAULT_CONFIG);

  useEffect(() => { loadConfig(); }, []);

  const loadConfig = async () => {
    try {
      const response = await apiGet<BusyConfig>("/busy/config");
      setConfig({ ...DEFAULT_CONFIG, ...response.data });
    } catch (err: any) {
      notifyError("Load Failed", err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const payload: any = {
        busy_db_type: config.busy_db_type,
        busy_company_code: config.busy_company_code || "COMP0001",
      };

      if (config.busy_db_type === "sqlserver") {
        Object.assign(payload, {
          busy_db_server: config.busy_db_server,
          busy_db_name: config.busy_db_name,
          busy_db_user: config.busy_db_user,
          busy_db_port: config.busy_db_port,
          busy_db_instance: config.busy_db_instance,
          busy_db_trust_cert: config.busy_db_trust_cert,
        });
      } else if (config.busy_db_type === "msaccess") {
        payload.busy_access_path = config.busy_access_path;
        payload.busy_xml_output_dir = config.busy_xml_output_dir || "C:\\BUSY_Imports";
        payload.busy_xml_processed_dir = config.busy_xml_processed_dir || "C:\\BUSY_Processed";
      } else {
        Object.assign(payload, {
          busy_xml_output_dir: config.busy_xml_output_dir,
          busy_xml_processed_dir: config.busy_xml_processed_dir,
          busy_xml_watch_enabled: config.busy_xml_watch_enabled,
          busy_xml_watch_interval_ms: config.busy_xml_watch_interval_ms,
        });
      }

      await apiPost("/busy/config", payload);
      notifySuccess("Saved", "Configuration saved successfully");
      loadConfig();
    } catch (err: any) {
      const msg = err.errors
        ? Object.values(err.errors).flat().join(", ")
        : err.message;
      notifyError("Save Failed", msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult({ status: "pending", message: "Initiating test…" });

    try {
      await apiPost("/busy/config/test");
      let attempts = 0;
      const maxAttempts = 20;

      const pollInterval = setInterval(async () => {
        attempts++;
        try {
          const response = await apiGet<TestResult>("/busy/config/test-status");
          const result = response.data;

          if (result.status === "completed" || result.status === "failed") {
            clearInterval(pollInterval);
            setTestResult(result);
            setIsTesting(false);
            if (result.success) notifySuccess("Test Passed", "Connection successful");
            else notifyError("Test Failed", result.error || "Failed");
          } else if (attempts >= maxAttempts) {
            clearInterval(pollInterval);
            setTestResult({
              status: "failed",
              success: false,
              error: "Timeout — is middleware running?",
            });
            setIsTesting(false);
          } else {
            setTestResult(result);
          }
        } catch {
          clearInterval(pollInterval);
          setIsTesting(false);
        }
      }, 1500);
    } catch (err: any) {
      setIsTesting(false);
      setTestResult({ status: "failed", success: false, error: err.message });
      notifyError("Test Failed", err.message);
    }
  };

  if (isLoading) return <ChefLoader variant="inline" />;

  const activeMode = MODE_META[config.busy_db_type];
  const statusOk = testResult?.success === true;
  const statusBad = testResult?.success === false;

  return (
    <div className="space-y-6 pb-24">
      {/* ═══ HEADER ═══ */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500/20 to-amber-500/10 border border-orange-500/20 flex items-center justify-center">
              <Database className="w-5 h-5 text-orange-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-100">BUSY Integration</h1>
              <p className="text-xs text-slate-500">
                Configure how the system syncs with BUSY Accounting Software
              </p>
            </div>
          </div>
        </div>

        {/* Live status badge */}
        <div className="flex items-center gap-2">
          <div
            className={clsx(
              "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium",
              statusOk && "bg-emerald-500/10 border-emerald-500/25 text-emerald-400",
              statusBad && "bg-red-500/10 border-red-500/25 text-red-400",
              !testResult && "bg-slate-500/10 border-slate-500/25 text-slate-400"
            )}
          >
            <span className={clsx(
              "w-2 h-2 rounded-full",
              statusOk && "bg-emerald-400 animate-pulse",
              statusBad && "bg-red-400",
              !testResult && "bg-slate-500"
            )} />
            {statusOk ? "Connected" : statusBad ? "Disconnected" : "Not Tested"}
          </div>
        </div>
      </div>

      {/* ═══ MODE SELECTOR TABS ═══ */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(Object.keys(MODE_META) as DbType[]).map((mode) => {
          const meta = MODE_META[mode];
          const active = config.busy_db_type === mode;
          return (
            <button
              key={mode}
              onClick={() => setConfig({ ...config, busy_db_type: mode })}
              className={clsx(
                "relative p-4 rounded-2xl border text-left transition-all group",
                active
                  ? "bg-orange-500/10 border-orange-500/40 shadow-lg shadow-orange-500/5"
                  : "bg-slate-900/40 border-slate-700/40 hover:border-slate-600/60 hover:bg-slate-900/60"
              )}
            >
              {meta.recommended && (
                <span className="absolute top-2 right-2 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-semibold">
                  RECOMMENDED
                </span>
              )}
              <div className={clsx(
                "w-9 h-9 rounded-lg flex items-center justify-center mb-2 transition-colors",
                active
                  ? "bg-orange-500/20 text-orange-400"
                  : "bg-slate-800/60 text-slate-400 group-hover:text-slate-300"
              )}>
                {meta.icon}
              </div>
              <p className={clsx(
                "text-sm font-semibold mb-0.5",
                active ? "text-orange-300" : "text-slate-200"
              )}>
                {meta.label}
              </p>
              <p className="text-[11px] text-slate-500 leading-snug">
                {mode === "msaccess" && "Direct read from BUSY .bds file"}
                {mode === "xml_files" && "Watch folder for exported XML"}
                {mode === "sqlserver" && "Connect to SQL Server database"}
              </p>
            </button>
          );
        })}
      </div>

      {/* ═══ QUICK INFO STRIP ═══ */}
      <div className="flex items-start gap-3 p-3 rounded-xl bg-blue-500/5 border border-blue-500/15">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-400 leading-relaxed">
          <span className="text-blue-400 font-medium">Active mode: </span>
          <span className="text-slate-300 font-semibold">{activeMode.label}</span>
          {" — "}
          {config.busy_db_type === "msaccess" &&
            "Uses Microsoft.Jet.OLEDB.4.0 to read BUSY's db.bds directly. Middleware must run on the same machine as BUSY."}
          {config.busy_db_type === "xml_files" &&
            "Polls a folder for BUSY-exported .DAT/.XML files. Requires manual or scheduled export from BUSY."}
          {config.busy_db_type === "sqlserver" &&
            "Direct TCP connection to SQL Server. Only use if BUSY was migrated to SQL Server."}
        </p>
      </div>

      {/* ═══ CONFIGURATION CARDS ═══ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* LEFT: Mode-specific config (spans 2 cols) */}
        <div className="lg:col-span-2 space-y-6">
          {/* BDS DIRECT */}
          {config.busy_db_type === "msaccess" && (
            <Card padding="md">
              <Card.Header icon={<HardDrive className="w-4 h-4" />}>
                BUSY .bds Database Settings
              </Card.Header>
              <Card.Body className="space-y-4">
                <FolderPathInput
                  label="BUSY Data Folder Path"
                  placeholder="C:\BusyWin\DATA\COMP0001"
                  helperText="Folder containing db.bds and db1<YEAR>.bds files"
                  value={config.busy_access_path}
                  onChange={(path) => setConfig({ ...config, busy_access_path: path })}
                  isRequired
                  expectedFiles={["db.bds"]}
                />
                {/* <Input
                  label="Database Password"
                  type="password"
                  placeholder="Enter BUSY internal password"
                  value={config.busy_access_password}
                  onChange={(e) => setConfig({ ...config, busy_access_password: e.target.value })}
                  helperText="Default BUSY internal password (leave blank to keep current)"
                  leftIcon={<Shield className="w-4 h-4" />}
                /> */}

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="p-3 rounded-lg bg-slate-800/40 border border-slate-700/40">
                    <p className="text-[11px] text-slate-500 mb-1">Driver</p>
                    <p className="text-xs text-slate-300 font-mono">Jet OLEDB 4.0</p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-800/40 border border-slate-700/40">
                    <p className="text-[11px] text-slate-500 mb-1">Connection Type</p>
                    <p className="text-xs text-slate-300 font-mono">Local File</p>
                  </div>
                </div>
              </Card.Body>
            </Card>
          )}

          {/* SQL SERVER */}
          {config.busy_db_type === "sqlserver" && (
            <Card padding="md">
              <Card.Header icon={<Server className="w-4 h-4" />}>
                SQL Server Connection
              </Card.Header>
              <Card.Body className="space-y-4">
                <Input
                  label="Server Address"
                  placeholder="localhost or 192.168.1.100"
                  value={config.busy_db_server}
                  onChange={(e) => setConfig({ ...config, busy_db_server: e.target.value })}
                  leftIcon={<Server className="w-4 h-4" />}
                  isRequired
                />
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Port"
                    placeholder="1433"
                    value={config.busy_db_port}
                    onChange={(e) => setConfig({ ...config, busy_db_port: e.target.value })}
                  />
                  <Input
                    label="Instance"
                    placeholder="MSSQLSERVER01"
                    value={config.busy_db_instance}
                    onChange={(e) => setConfig({ ...config, busy_db_instance: e.target.value })}
                  />
                </div>
                <Input
                  label="Database Name"
                  placeholder="BusyMain_COMP0001"
                  value={config.busy_db_name}
                  onChange={(e) => setConfig({ ...config, busy_db_name: e.target.value })}
                  isRequired
                />
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Username"
                    value={config.busy_db_user}
                    onChange={(e) => setConfig({ ...config, busy_db_user: e.target.value })}
                    isRequired
                  />
                  {/* <Input
                    label="Password"
                    type="password"
                    value={config.busy_db_password}
                    onChange={(e) => setConfig({ ...config, busy_db_password: e.target.value })}
                  /> */}
                </div>
              </Card.Body>
            </Card>
          )}

          {/* XML FILES */}
          {config.busy_db_type === "xml_files" && (
            <Card padding="md">
              <Card.Header icon={<FileText className="w-4 h-4" />}>
                XML File Watcher Settings
              </Card.Header>
              <Card.Body className="space-y-4">
                <FolderPathInput
                  label="Watch Folder"
                  placeholder="C:\BUSY_Imports"
                  value={config.busy_xml_output_dir}
                  onChange={(path) => setConfig({ ...config, busy_xml_output_dir: path })}
                  isRequired
                  helperText="Folder where BUSY exports XML/DAT files"
                />
                <FolderPathInput
                  label="Processed Folder"
                  placeholder="C:\BUSY_Processed"
                  value={config.busy_xml_processed_dir}
                  onChange={(path) => setConfig({ ...config, busy_xml_processed_dir: path })}
                  helperText="Files are moved here after processing"
                />
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Check Interval (ms)"
                    type="number"
                    value={config.busy_xml_watch_interval_ms}
                    onChange={(e) => setConfig({ ...config, busy_xml_watch_interval_ms: e.target.value })}
                    helperText="Default: 15000 (15s)"
                    leftIcon={<Activity className="w-4 h-4" />}
                  />
                  <Dropdown
                    label="Auto-Watch"
                    options={[
                      { value: "true", label: "Enabled" },
                      { value: "false", label: "Disabled" },
                    ]}
                    value={config.busy_xml_watch_enabled}
                    onChange={(val) => setConfig({ ...config, busy_xml_watch_enabled: val })}
                  />
                </div>
              </Card.Body>
            </Card>
          )}

          {/* COMPANY */}
          {/* <Card padding="md">
            <Card.Header icon={<Database className="w-4 h-4" />}>
              Company Identifier
            </Card.Header>
            <Card.Body>
              <Input
                label="Company Code"
                placeholder="COMP0001"
                value={config.busy_company_code}
                onChange={(e) => setConfig({ ...config, busy_company_code: e.target.value })}
                isRequired
                helperText="BUSY company code (e.g., COMP0001)"
              />
            </Card.Body>
          </Card> */}
        </div>

        {/* RIGHT: Helpful sidebar */}
        {/* RIGHT: Helpful sidebar */}
        <div className="space-y-4">
          {/* Setup Guide — only for msaccess mode */}
          {config.busy_db_type === "msaccess" && (
            <Card padding="md">
              <Card.Header icon={<Zap className="w-4 h-4" />}>Setup Guide</Card.Header>
              <Card.Body>
                <ol className="text-xs text-slate-400 space-y-2 list-decimal ml-4">
                  <li>Open BUSY 21 and note your company name</li>
                  <li>Browse to <code className="text-slate-300 px-1 rounded bg-slate-800">C:\BusyWin\DATA\</code></li>
                  <li>Find the folder matching your company (e.g., <code className="text-slate-300 px-1 rounded bg-slate-800">COMP0001</code>)</li>
                  <li>Paste the full folder path in the field on the left</li>
                  <li>Close BUSY or configure it for multi-user mode</li>
                  <li>Click <strong className="text-orange-400">Test Connection</strong></li>
                </ol>
              </Card.Body>
            </Card>
          )}

          {/* Setup Guide — only for xml_files mode */}
          {config.busy_db_type === "xml_files" && (
            <Card padding="md">
              <Card.Header icon={<Zap className="w-4 h-4" />}>BUSY Export Setup</Card.Header>
              <Card.Body>
                <ol className="text-xs text-slate-400 space-y-2 list-decimal ml-4">
                  <li>In BUSY: <strong>Administration → Data Export/Import → Setup Export</strong></li>
                  <li>Set export folder to your watch folder</li>
                  <li>Enable auto-export or run it manually</li>
                  <li>Middleware will auto-detect new files</li>
                </ol>
              </Card.Body>
            </Card>
          )}

          {/* Setup Guide — only for sqlserver mode */}
          {config.busy_db_type === "sqlserver" && (
            <Card padding="md">
              <Card.Header icon={<Zap className="w-4 h-4" />}>Requirements</Card.Header>
              <Card.Body>
                <ul className="text-xs text-slate-400 space-y-2 list-disc ml-4">
                  <li>BUSY must be migrated to SQL Server</li>
                  <li>SQL Server must allow remote connections</li>
                  <li>User needs SELECT permission on all BUSY tables</li>
                  <li>ODBC Driver 17+ installed on middleware host</li>
                </ul>
              </Card.Body>
            </Card>
          )}

          {/* ✅ Password Security Status — ALWAYS visible (all modes) */}
          <Card padding="md">
            <Card.Header icon={<Lock className="w-4 h-4" />}>
              Password Security
            </Card.Header>
            <Card.Body>
              <div className="space-y-3">
                <div className="flex items-start gap-3 p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
                  <div className={clsx(
                    "w-2 h-2 rounded-full mt-1.5 shrink-0",
                    config.busy_password_configured
                      ? "bg-emerald-400 animate-pulse"
                      : "bg-red-400"
                  )} />
                  <div className="flex-1">
                    <p className={clsx(
                      "text-xs font-semibold mb-1",
                      config.busy_password_configured
                        ? "text-emerald-400"
                        : "text-red-400"
                    )}>
                      {config.busy_password_configured
                        ? "✓ Encrypted & Loaded"
                        : "✗ Not Configured"}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {config.busy_password_configured ? (
                        <>Password is AES-256-GCM encrypted in the server's{" "}
                          <code className="text-slate-300 px-1 rounded bg-slate-800">.env</code>{" "}
                          file. It's decrypted only in memory when connecting to BUSY.
                        </>
                      ) : (
                        <>Server administrator must configure{" "}
                          <code className="text-slate-300 px-1 rounded bg-slate-800">BUSY_INTEGRATION_PASS</code>{" "}
                          in the .env file using the encryption helper script.
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-slate-800/40 border border-slate-700/40">
                  <p className="text-[10px] text-slate-500 mb-1">Encryption</p>
                  <p className="text-xs text-emerald-400 font-mono">AES-256-GCM</p>
                </div>
              </div>
            </Card.Body>
          </Card>

          {/* Test Result Panel — only if test has been run */}
          {testResult && testResult.status !== "not_tested" && (
            <Card padding="md">
              <Card.Header icon={<Activity className="w-4 h-4" />}>Last Test Result</Card.Header>
              <Card.Body>
                <div
                  className={clsx(
                    "p-3 rounded-lg border mb-3",
                    testResult.success
                      ? "bg-emerald-500/5 border-emerald-500/20"
                      : testResult.success === false
                        ? "bg-red-500/5 border-red-500/20"
                        : "bg-blue-500/5 border-blue-500/20"
                  )}
                >
                  <div className="flex items-center gap-2">
                    {testResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : testResult.success === false ? (
                      <AlertCircle className="w-4 h-4 text-red-400" />
                    ) : (
                      <RefreshCw className="w-4 h-4 text-blue-400 animate-spin" />
                    )}
                    <p
                      className={clsx(
                        "text-xs font-semibold",
                        testResult.success
                          ? "text-emerald-400"
                          : testResult.success === false
                            ? "text-red-400"
                            : "text-blue-400"
                      )}
                    >
                      {testResult.success
                        ? "Connection Successful"
                        : testResult.success === false
                          ? "Connection Failed"
                          : testResult.message || "Testing…"}
                    </p>
                  </div>
                </div>

                {testResult.error && (
                  <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/20 mb-2">
                    <p className="text-[11px] text-red-300 leading-relaxed">
                      {testResult.error}
                    </p>
                  </div>
                )}

                {testResult.details && (
                  <details className="group">
                    <summary className="text-[11px] text-slate-400 cursor-pointer hover:text-slate-200 select-none">
                      View diagnostic details
                    </summary>
                    <pre className="text-[10px] text-slate-400 mt-2 p-2 bg-slate-900/60 rounded-lg overflow-auto max-h-64 border border-slate-700/30 font-mono">
                      {JSON.stringify(testResult.details, null, 2)}
                    </pre>
                  </details>
                )}
              </Card.Body>
            </Card>
          )}
        </div>
      </div>

      {/* ═══ STICKY ACTION BAR ═══ */}
      <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800/60 bg-slate-950/85 backdrop-blur-xl">
        <div className="max-w-[1600px] mx-auto px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <div className={clsx(
              "w-2 h-2 rounded-full",
              statusOk ? "bg-emerald-400" : statusBad ? "bg-red-400" : "bg-slate-500"
            )} />
            <span>Mode: <span className="text-slate-300 font-medium">{activeMode.label}</span></span>
            <span className="text-slate-700">•</span>
            <span>Company: <span className="text-slate-300 font-medium">{config.busy_company_code || "—"}</span></span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="md"
              onClick={handleTest}
              isLoading={isTesting}
              leftIcon={<TestTube className="w-4 h-4" />}
            >
              Test Connection
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={handleSave}
              isLoading={isSaving}
              leftIcon={<Save className="w-4 h-4" />}
            >
              Save Configuration
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}