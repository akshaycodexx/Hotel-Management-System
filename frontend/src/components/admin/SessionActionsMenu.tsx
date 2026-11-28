// src/components/admin/SessionActionsMenu.tsx
import React, { useState, useEffect, useRef } from "react";
import { MoreVertical, Eye, XCircle, Lock } from "lucide-react";
import { useAppSelector } from "../../store/hooks";
import type { DiningSession } from "../../types/session";
import { clsx } from "clsx";

interface Props {
    session: DiningSession;
    onView: () => void;
    onCancel: () => void;
    onClose: () => void;
    isProcessing: boolean;
}

const ALLOWED_ROLES = ["Admin", "Accountant"];

export default function SessionActionsMenu({
    session,
    onView,
    onCancel,
    onClose,
    isProcessing,
}: Props) {
    const user = useAppSelector((s) => s.auth?.user);
    const [isOpen, setIsOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    const isAdmin = user?.role === "Admin";
    const hasAccess = ALLOWED_ROLES.includes(user?.role ?? "");

    useEffect(() => {
        if (!isOpen) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [isOpen]);

    if (!hasAccess) return null;

    const canCancel =
        session.status === "Active" || session.status === "Billed";
    const canClose =
        session.status === "Billed" &&
        session.payment_status === "Completed";

    return (
        <div ref={menuRef} className="relative">
            <button
                onClick={(e) => {
                    e.stopPropagation();
                    setIsOpen(!isOpen);
                }}
                disabled={isProcessing}
                className={clsx(
                    "p-1.5 rounded-lg hover:bg-slate-700/60 transition-colors",
                    isProcessing && "opacity-50 cursor-not-allowed"
                )}
                title="Actions"
            >
                <MoreVertical className="w-4 h-4 text-slate-400" />
            </button>

            {isOpen && (
                <div className="absolute top-full right-0 mt-1 w-52 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden py-1 animate-slide-up">
                    <MenuItem
                        icon={<Eye className="w-3.5 h-3.5" />}
                        label="View Details"
                        onClick={() => {
                            setIsOpen(false);
                            onView();
                        }}
                    />

                    {canCancel && (
                        <MenuItem
                            icon={<XCircle className="w-3.5 h-3.5" />}
                            label="Cancel Session"
                            variant="danger"
                            onClick={() => {
                                setIsOpen(false);
                                onCancel();
                            }}
                        />
                    )}

                    {canClose && isAdmin && (
                        <MenuItem
                            icon={<Lock className="w-3.5 h-3.5" />}
                            label="Close Session"
                            variant="warning"
                            onClick={() => {
                                setIsOpen(false);
                                onClose();
                            }}
                        />
                    )}
                </div>
            )}
        </div>
    );
}

function MenuItem({
    icon,
    label,
    onClick,
    variant = "default",
}: {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    variant?: "default" | "danger" | "warning";
}) {
    const colorMap = {
        default: "text-slate-300 hover:bg-slate-700/60",
        danger: "text-red-400 hover:bg-red-500/10",
        warning: "text-amber-400 hover:bg-amber-500/10",
    };
    return (
        <button
            onClick={onClick}
            className={clsx(
                "w-full flex items-center gap-2 px-3 py-2 text-xs text-left transition-colors",
                colorMap[variant]
            )}
        >
            {icon}
            <span>{label}</span>
        </button>
    );
}