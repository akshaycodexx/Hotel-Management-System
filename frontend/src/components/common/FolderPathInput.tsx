import { useEffect, useState, useCallback } from "react";
import Input from "./Input";
import Button from "./Button";
import ChefLoader from "../ChefLoader";
import { apiGet } from "../../api/axios";
import {
    FolderOpen, FolderSearch, ArrowLeft, HardDrive,
    Folder, FileText, CheckCircle2, AlertCircle, X, RefreshCw,
} from "lucide-react";
import { clsx } from "clsx";

interface FSEntry {
    name: string;
    path: string;
    size?: number;
}

interface BrowseResponse {
    path: string;
    parent: string | null;
    is_root: boolean;
    folders: FSEntry[];
    files: FSEntry[];
}

interface Props {
    label: string;
    value: string;
    onChange: (path: string) => void;
    placeholder?: string;
    helperText?: string;
    isRequired?: boolean;
    disabled?: boolean;
    /** Show a green ✓ if these files exist inside the picked folder */
    expectedFiles?: string[];
}

export default function FolderPathInput({
    label,
    value,
    onChange,
    placeholder,
    helperText,
    isRequired,
    disabled,
    expectedFiles = [],
}: Props) {
    const [modalOpen, setModalOpen] = useState(false);
    const [currentPath, setCurrentPath] = useState("");
    const [data, setData] = useState<BrowseResponse | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedFolder, setSelectedFolder] = useState<string | null>(null);

    const loadPath = useCallback(async (path: string) => {
        setLoading(true);
        setError(null);
        try {
            const res = await apiGet<BrowseResponse>(
                `/fs/browse${path ? `?path=${encodeURIComponent(path)}` : ""}`
            );
            setData(res.data);
            setCurrentPath(res.data.path);
        } catch (err: any) {
            setError(err.message || "Cannot browse this folder");
            setData(null);
        } finally {
            setLoading(false);
        }
    }, []);

    const openBrowser = () => {
        setModalOpen(true);
        // Start at current value's parent, or at drive roots
        const start = value
            ? value.replace(/[\\/][^\\/]*$/, "") // parent of current
            : "";
        loadPath(start);
        setSelectedFolder(value || null);
    };

    const enterFolder = (folder: FSEntry) => {
        setSelectedFolder(folder.path);
        loadPath(folder.path);
    };

    const goUp = () => {
        if (data?.parent !== undefined && data.parent !== null) {
            loadPath(data.parent);
        }
    };

    const confirm = () => {
        const finalPath = selectedFolder ?? currentPath;
        if (finalPath) {
            onChange(finalPath);
            setModalOpen(false);
        }
    };

    // Validate expected files in the currently-viewed folder
    const foundExpected = expectedFiles.filter((f) =>
        data?.files.some((df) => df.name.toLowerCase() === f.toLowerCase())
    );
    const missingExpected = expectedFiles.filter(
        (f) => !foundExpected.includes(f)
    );

    return (
        <>
            <div className="space-y-1">
                <div className="flex items-end gap-2">
                    <div className="flex-1">
                        <Input
                            label={label}
                            placeholder={placeholder}
                            value={value}
                            onChange={(e) => onChange(e.target.value)}
                            helperText={helperText}
                            isRequired={isRequired}
                            disabled={disabled}
                            leftIcon={<FolderOpen className="w-4 h-4" />}
                        />
                    </div>
                    <div className="pb-[2px]">
                        <Button
                            type="button"
                            variant="outline"
                            size="md"
                            onClick={openBrowser}
                            disabled={disabled}
                            leftIcon={<FolderSearch className="w-4 h-4" />}
                        >
                            Browse
                        </Button>
                    </div>
                </div>
            </div>

            {/* ═══ MODAL ═══ */}
            {modalOpen && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                    onClick={() => setModalOpen(false)}
                >
                    <div
                        className="w-full max-w-2xl max-h-[85vh] rounded-2xl bg-slate-900 border border-slate-700/60 shadow-2xl flex flex-col overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <FolderSearch className="w-5 h-5 text-orange-400" />
                                <h3 className="text-sm font-semibold text-slate-100">
                                    Select Folder
                                </h3>
                            </div>
                            <button
                                onClick={() => setModalOpen(false)}
                                className="text-slate-500 hover:text-slate-200 transition-colors"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Address bar */}
                        <div className="px-5 py-3 border-b border-slate-800 bg-slate-950/40">
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={goUp}
                                    disabled={!data?.parent && data?.parent !== ""}
                                    leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
                                >
                                    Up
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => loadPath(currentPath)}
                                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                                >
                                    Refresh
                                </Button>
                                <div className="flex-1 px-3 py-1.5 rounded-lg bg-slate-800/60 border border-slate-700/40 text-xs text-slate-300 font-mono truncate">
                                    {currentPath || "This PC"}
                                </div>
                            </div>
                        </div>

                        {/* Body — folder list */}
                        <div className="flex-1 overflow-auto p-2 min-h-[280px]">
                            {loading && (
                                <ChefLoader variant="inline" className="!min-h-48 [&>svg]:w-48" />
                            )}

                            {error && !loading && (
                                <div className="flex items-start gap-2 p-3 m-2 rounded-lg bg-red-500/10 border border-red-500/25">
                                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                                    <p className="text-xs text-red-300">{error}</p>
                                </div>
                            )}

                            {!loading && !error && data && (
                                <>
                                    {/* Drive roots view */}
                                    {data.is_root && (
                                        <div className="p-2 space-y-1">
                                            <p className="text-[10px] uppercase text-slate-500 px-2 mb-2">
                                                This PC
                                            </p>
                                            {data.folders.map((drive) => (
                                                <button
                                                    key={drive.path}
                                                    onClick={() => enterFolder(drive)}
                                                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left hover:bg-slate-800/60 transition-colors group"
                                                >
                                                    <HardDrive className="w-4 h-4 text-blue-400" />
                                                    <span className="text-sm text-slate-200 group-hover:text-slate-100">
                                                        Local Disk ({drive.name})
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    )}

                                    {/* Folder listing */}
                                    {!data.is_root && (
                                        <div className="space-y-0.5">
                                            {data.folders.length === 0 && data.files.length === 0 && (
                                                <p className="text-center text-xs text-slate-500 py-12">
                                                    This folder is empty
                                                </p>
                                            )}

                                            {data.folders.map((f) => {
                                                const isSelected = selectedFolder === f.path;
                                                return (
                                                    <div
                                                        key={f.path}
                                                        onDoubleClick={() => enterFolder(f)}
                                                        onClick={() => setSelectedFolder(f.path)}
                                                        className={clsx(
                                                            "flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer transition-colors",
                                                            isSelected
                                                                ? "bg-orange-500/15 border border-orange-500/40"
                                                                : "hover:bg-slate-800/60 border border-transparent"
                                                        )}
                                                    >
                                                        <Folder
                                                            className={clsx(
                                                                "w-4 h-4",
                                                                isSelected ? "text-orange-400" : "text-blue-400"
                                                            )}
                                                        />
                                                        <span
                                                            className={clsx(
                                                                "text-sm flex-1 truncate",
                                                                isSelected ? "text-orange-200" : "text-slate-200"
                                                            )}
                                                        >
                                                            {f.name}
                                                        </span>
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                enterFolder(f);
                                                            }}
                                                            className="text-[10px] px-2 py-0.5 rounded bg-slate-700/60 text-slate-300 hover:bg-slate-600/60 opacity-0 group-hover:opacity-100"
                                                        >
                                                            Open
                                                        </button>
                                                    </div>
                                                );
                                            })}

                                            {data.files.map((f) => (
                                                <div
                                                    key={f.path}
                                                    className="flex items-center gap-3 px-3 py-2 rounded-lg opacity-60"
                                                >
                                                    <FileText className="w-4 h-4 text-slate-500" />
                                                    <span className="text-sm text-slate-400 flex-1 truncate">
                                                        {f.name}
                                                    </span>
                                                    <span className="text-[10px] text-slate-600">
                                                        {formatBytes(f.size ?? 0)}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>

                        {/* Validation strip */}
                        {expectedFiles.length > 0 && data && !data.is_root && (
                            <div className="px-5 py-2 border-t border-slate-800 bg-slate-950/40">
                                <div className="flex flex-wrap gap-1.5">
                                    {foundExpected.map((f) => (
                                        <span
                                            key={f}
                                            className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 font-mono flex items-center gap-1"
                                        >
                                            <CheckCircle2 className="w-3 h-3" />
                                            {f}
                                        </span>
                                    ))}
                                    {missingExpected.map((f) => (
                                        <span
                                            key={f}
                                            className="text-[10px] px-2 py-0.5 rounded bg-slate-700/40 text-slate-500 border border-slate-700/40 font-mono"
                                        >
                                            {f} not here
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Footer */}
                        <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-between gap-3 bg-slate-950/40">
                            <div className="text-xs text-slate-400 truncate flex-1">
                                {selectedFolder ? (
                                    <>
                                        <span className="text-slate-500">Selected: </span>
                                        <span className="text-orange-300 font-mono">
                                            {selectedFolder}
                                        </span>
                                    </>
                                ) : (
                                    <span className="text-slate-500">
                                        Click a folder to select, double-click to open
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setModalOpen(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    onClick={confirm}
                                    disabled={!selectedFolder && !currentPath}
                                >
                                    Select This Folder
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}