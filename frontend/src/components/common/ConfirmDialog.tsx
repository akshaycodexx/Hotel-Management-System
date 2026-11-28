import React from "react";
import { clsx } from "clsx";
import {
  AlertTriangle, Trash2, LogOut, CheckCircle2,
  AlertCircle, Info, HelpCircle,
} from "lucide-react";
import Modal from "./Modal";
import Button from "./Button";

type ConfirmVariant = "danger" | "warning" | "success" | "info";

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
  isLoading?: boolean;
  details?: React.ReactNode;
}

const VARIANT_CONFIG: Record<
  ConfirmVariant,
  {
    icon: React.ReactNode;
    iconBg: string;
    confirmVariant: "primary" | "danger" | "success" | "warning";
  }
> = {
  danger: {
    icon: <AlertTriangle className="w-6 h-6" />,
    iconBg: "bg-red-500/15 text-red-400 border-red-500/25",
    confirmVariant: "danger",
  },
  warning: {
    icon: <AlertCircle className="w-6 h-6" />,
    iconBg: "bg-amber-500/15 text-amber-400 border-amber-500/25",
    confirmVariant: "warning",
  },
  success: {
    icon: <CheckCircle2 className="w-6 h-6" />,
    iconBg: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
    confirmVariant: "success",
  },
  info: {
    icon: <Info className="w-6 h-6" />,
    iconBg: "bg-blue-500/15 text-blue-400 border-blue-500/25",
    confirmVariant: "primary",
  },
};

export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "warning",
  isLoading = false,
  details,
}: ConfirmDialogProps) {
  const config = VARIANT_CONFIG[variant];

  const handleConfirm = async () => {
    await onConfirm();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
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
            {cancelLabel}
          </Button>
          <Button
            variant={config.confirmVariant}
            size="sm"
            onClick={handleConfirm}
            isLoading={isLoading}
            loadingText="Processing..."
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col items-center text-center gap-4">
        {/* Icon */}
        <div
          className={clsx(
            "w-14 h-14 rounded-2xl border flex items-center justify-center",
            config.iconBg
          )}
        >
          {config.icon}
        </div>

        {/* Text */}
        <div>
          <h3 className="text-base font-bold text-slate-100 mb-1.5">
            {title}
          </h3>
          {description && (
            <p className="text-sm text-slate-400 leading-relaxed">
              {description}
            </p>
          )}
        </div>

        {/* Additional Details */}
        {details && (
          <div className="w-full p-3 rounded-xl bg-slate-800/60 border border-slate-700/40 text-left">
            {details}
          </div>
        )}
      </div>
    </Modal>
  );
}