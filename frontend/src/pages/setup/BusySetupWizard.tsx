// src/pages/setup/BusySetupWizard.tsx
import React, { useState } from "react";
import { configureBusy } from "../../api/setupApi";
import Input from "../../components/common/Input";
import Button from "../../components/common/Button";
import FolderPathInput from "../../components/common/FolderPathInput";
import {
    Database, HardDrive, Server, CheckCircle2,
    AlertCircle, Shield, Lock,
} from "lucide-react";
import { clsx } from "clsx";

interface Props {
    onConfigured: () => void;
    error?: string | null;
}

type DbType = "msaccess" | "sqlserver";

export default function BusySetupWizard({ onConfigured, error: initialError }: Props) {
    const [dbType, setDbType] = useState<DbType>("msaccess");
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(initialError ?? null);
    const [success, setSuccess] = useState(false);

    // MS Access fields
    const [accessPath, setAccessPath] = useState("C:\\BusyWin\\DATA\\COMP0001");
    // const [accessPassword, setAccessPassword] = useState("HELLOWORLD");

    // SQL Server fields
    const [sqlServer, setSqlServer] = useState("localhost");
    const [sqlPort, setSqlPort] = useState("");
    const [sqlInstance, setSqlInstance] = useState("");
    const [sqlDatabase, setSqlDatabase] = useState("");
    const [sqlUsername, setSqlUsername] = useState("sa");
    // const [sqlPassword, setSqlPassword] = useState("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        setError(null);
        setSuccess(false);

        try {
            const config =
                dbType === "msaccess"
                    ? { type: "msaccess" as const, path: accessPath }
                    : {
                        type: "sqlserver" as const,
                        server: sqlServer,
                        port: sqlPort,
                        instance: sqlInstance,
                        database: sqlDatabase,
                        username: sqlUsername,
                    };

            await configureBusy(config);
            setSuccess(true);
            setTimeout(() => onConfigured(), 1500);
        } catch (err: any) {
            setError(
                err.response?.data?.message ||
                err.message ||
                "Configuration failed. Check your settings."
            );
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div
            className="min-h-screen flex items-center justify-center p-4"
            style={{
                background: "linear-gradient(135deg, rgb(var(--bg-primary)), rgb(var(--bg-secondary)), rgb(var(--bg-primary)))",
            }}
        >
            <div className="w-full max-w-lg">
                {/* Header */}
                <div className="text-center mb-8">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-500 flex items-center justify-center mx-auto mb-4 shadow-xl shadow-blue-500/25">
                        <Database className="w-8 h-8 text-white" />
                    </div>
                    <h1 className="text-2xl font-bold" style={{ color: "rgb(var(--text-primary))" }}>
                        System Setup
                    </h1>
                    <p className="text-sm mt-1" style={{ color: "rgb(var(--text-tertiary))" }}>
                        Connect to BUSY Accounting Software
                    </p>
                </div>

                {/* Success State */}
                {success && (
                    <div className="mb-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-3">
                        <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                        <div>
                            <p className="text-sm font-semibold text-emerald-400">Connected Successfully!</p>
                            <p className="text-xs text-emerald-300/80">Redirecting to login...</p>
                        </div>
                    </div>
                )}

                {/* Error */}
                {error && !success && (
                    <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <p className="text-xs text-red-400 leading-relaxed">{error}</p>
                    </div>
                )}

                <form
                    onSubmit={handleSubmit}
                    className="space-y-5 rounded-2xl p-6 border"
                    style={{
                        backgroundColor: "rgb(var(--bg-secondary) / 0.6)",
                        borderColor: "rgb(var(--border-subtle) / 0.6)",
                    }}
                >
                    {/* DB Type Selection */}
                    <div className="grid grid-cols-2 gap-3">
                        <button
                            type="button"
                            onClick={() => setDbType("msaccess")}
                            className={clsx(
                                "flex flex-col items-center gap-2 p-4 rounded-xl border transition-colors",
                                dbType === "msaccess"
                                    ? "bg-blue-500/10 border-blue-500/40 text-blue-400"
                                    : "border-slate-700 text-slate-400 hover:border-slate-600"
                            )}
                        >
                            <HardDrive className="w-6 h-6" />
                            <span className="text-xs font-semibold">BUSY .bds File</span>
                            <span className="text-[10px] opacity-70">Recommended</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setDbType("sqlserver")}
                            className={clsx(
                                "flex flex-col items-center gap-2 p-4 rounded-xl border transition-colors",
                                dbType === "sqlserver"
                                    ? "bg-blue-500/10 border-blue-500/40 text-blue-400"
                                    : "border-slate-700 text-slate-400 hover:border-slate-600"
                            )}
                        >
                            <Server className="w-6 h-6" />
                            <span className="text-xs font-semibold">SQL Server</span>
                            <span className="text-[10px] opacity-70">Advanced</span>
                        </button>
                    </div>

                    {/* MS Access Config */}
                    {dbType === "msaccess" && (
                        <FolderPathInput
                            label="BUSY Data Folder Path"
                            placeholder="C:\BusyWin\DATA\COMP0001"
                            value={accessPath}
                            onChange={(path) => setAccessPath(path)}
                            isRequired
                            helperText="Folder containing db.bds and db1<YEAR>.bds files"
                            expectedFiles={["db.bds"]}
                        />
                    )}

                    {/* SQL Server Config */}
                    {dbType === "sqlserver" && (
                        <div className="space-y-4">
                            <Input
                                label="Server Address"
                                placeholder="localhost"
                                value={sqlServer}
                                onChange={(e) => setSqlServer(e.target.value)}
                                leftIcon={<Server className="w-4 h-4" />}
                                isRequired
                            />
                            <div className="grid grid-cols-2 gap-3">
                                <Input
                                    label="Port"
                                    placeholder="1433"
                                    value={sqlPort}
                                    onChange={(e) => setSqlPort(e.target.value)}
                                />
                                <Input
                                    label="Instance"
                                    placeholder="MSSQLSERVER"
                                    value={sqlInstance}
                                    onChange={(e) => setSqlInstance(e.target.value)}
                                />
                            </div>
                            <Input
                                label="Database Name"
                                placeholder="BusyMain"
                                value={sqlDatabase}
                                onChange={(e) => setSqlDatabase(e.target.value)}
                                isRequired
                            />
                            <Input
                                label="Username"
                                value={sqlUsername}
                                onChange={(e) => setSqlUsername(e.target.value)}
                                isRequired
                            />
                        </div>
                    )}

                    {/* ✅ Encryption Notice */}
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20">
                        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                        <div className="flex-1">
                            <p className="text-xs font-semibold text-emerald-400 mb-0.5">
                                Encrypted Password Storage — AES-256-GCM
                            </p>
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                                The BUSY database password is loaded from the server's encrypted{" "}
                                <code className="text-emerald-300 px-1 rounded bg-emerald-500/10">.env</code> file.
                                Not even administrators can view or modify it through this interface.
                                Contact your system administrator for password changes.
                            </p>
                        </div>
                    </div>

                    <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        fullWidth
                        isLoading={isSaving}
                        loadingText="Testing connection..."
                        disabled={success}
                    >
                        Connect & Save
                    </Button>

                    <div className="flex items-start gap-2 p-3 rounded-xl" style={{
                        backgroundColor: "rgb(var(--brand-primary) / 0.05)",
                        borderColor: "rgb(var(--brand-primary) / 0.2)",
                    }}>
                        <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: "rgb(var(--brand-primary))" }} />
                        <p className="text-[10px] leading-relaxed" style={{ color: "rgb(var(--text-tertiary))" }}>
                            This setup connects your restaurant system to BUSY Accounting Software.
                            User accounts are managed through BUSY. SuperUsers automatically become Admins.
                        </p>
                    </div>
                </form>
            </div>
        </div>
    );
}