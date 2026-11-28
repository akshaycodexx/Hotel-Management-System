// src/components/admin/CancelReasonDialog.tsx
import React, { useState, useEffect } from "react";
import { XCircle } from "lucide-react";
import Modal from "../common/Modal";
import Button from "../common/Button";
import type { DiningSession } from "../../types/session";

interface Props {
    isOpen: boolean;
    session: DiningSession;
    onConfirm: (reason: string) => void | Promise<void>;
    onClose: () => void;
    isLoading?: boolean;
}

const CANCEL_REASONS = [
    "Customer left without ordering",
    "Wrong table assignment",
    "Duplicate session",
    "Test session",
    "System error",
    "Other (custom)",
];

export default function CancelReasonDialog({
    isOpen,
    session,
    onConfirm,
    onClose,
    isLoading = false,
}: Props) {
    const [selectedReason, setSelectedReason] = useState("");
    const [customReason, setCustomReason] = useState("");
    const [error, setError] = useState("");

    // Reset state when dialog opens/closes
    useEffect(() => {
        if (isOpen) {
            setSelectedReason("");
            setCustomReason("");
            setError("");
        }
    }, [isOpen]);

    const handleSubmit = async () => {
        const finalReason =
            selectedReason === "Other (custom)"
                ? customReason.trim()
                : selectedReason;

        if (!finalReason) {
            setError("Please select or enter a reason");
            return;
        }
        if (finalReason.length < 5) {
            setError("Reason must be at least 5 characters");
            return;
        }

        await onConfirm(finalReason);
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            size="md"
            showCloseButton={false}
            closeOnBackdrop={!isLoading}
            closeOnEsc={!isLoading}
            footer={
                <div className="flex items-center justify-end gap-3">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onClose}
                        disabled={isLoading}
                    >
                        Keep Session
                    </Button>
                    <Button
                        variant="danger"
                        size="sm"
                        onClick={handleSubmit}
                        isLoading={isLoading}
                        loadingText="Cancelling..."
                        disabled={
                            !selectedReason ||
                            (selectedReason === "Other (custom)" &&
                                customReason.trim().length < 5)
                        }
                    >
                        Cancel Session
                    </Button>
                </div>
            }
        >
            <div className="space-y-4">
                {/* Header */}
                <div className="flex items-start gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/25 flex items-center justify-center shrink-0">
                        <XCircle className="w-6 h-6 text-red-400" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-100">
                            Cancel Session
                        </h3>
                        <p className="text-sm text-slate-400 mt-1">
                            Cancel session{" "}
                            <span className="font-mono text-slate-300">
                                {session.session_code}
                            </span>{" "}
                            for{" "}
                            <span className="font-medium text-slate-300">
                                {session.customer_name}
                            </span>
                            ?
                        </p>
                    </div>
                </div>

                {/* Reasons */}
                <div>
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2 block">
                        Select Reason
                    </label>
                    <div className="space-y-1.5">
                        {CANCEL_REASONS.map((reason) => (
                            <label
                                key={reason}
                                className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${selectedReason === reason
                                    ? "border-red-500/40 bg-red-500/10"
                                    : "border-slate-700 hover:border-slate-600"
                                    }`}
                            >
                                <input
                                    type="radio"
                                    name="cancelReason"
                                    value={reason}
                                    checked={selectedReason === reason}
                                    onChange={(e) => {
                                        setSelectedReason(e.target.value);
                                        setError("");
                                    }}
                                    disabled={isLoading}
                                    className="w-3 h-3 accent-red-500"
                                />
                                <span className="text-xs text-slate-200">{reason}</span>
                            </label>
                        ))}
                    </div>
                </div>

                {/* Custom Reason Input */}
                {selectedReason === "Other (custom)" && (
                    <div className="animate-slide-up">
                        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2 block">
                            Custom Reason
                        </label>
                        <textarea
                            value={customReason}
                            onChange={(e) => {
                                setCustomReason(e.target.value);
                                setError("");
                            }}
                            placeholder="Enter reason (minimum 5 characters)..."
                            rows={3}
                            maxLength={500}
                            disabled={isLoading}
                            className="w-full bg-slate-700/50 border border-slate-600/40 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-red-500/50 resize-none disabled:opacity-50"
                        />
                        <p className="text-[10px] text-slate-600 text-right mt-1">
                            {customReason.length}/500
                        </p>
                    </div>
                )}

                {error && (
                    <p className="text-xs text-red-400 flex items-center gap-1">
                        <XCircle className="w-3 h-3" />
                        {error}
                    </p>
                )}
            </div>
        </Modal>
    );
}