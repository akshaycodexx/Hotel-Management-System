import React from "react";
import toast, { type Toast as ToastType } from "react-hot-toast";
import { clsx } from "clsx";
import {
  CheckCircle2, AlertCircle, AlertTriangle,
  Info, X,
} from "lucide-react";

type ToastVariant = "success" | "error" | "warning" | "info";

interface CustomToastProps {
  t: ToastType;
  title: string;
  message?: string;
  variant?: ToastVariant;
  action?: {
    label: string;
    onClick: () => void;
  };
}

const VARIANT_CONFIG: Record<
  ToastVariant,
  { icon: React.ReactNode; border: string; iconColor: string }
> = {
  success: {
    icon: <CheckCircle2 className="w-5 h-5" />,
    border: "border-emerald-500/30",
    iconColor: "text-emerald-400",
  },
  error: {
    icon: <AlertCircle className="w-5 h-5" />,
    border: "border-red-500/30",
    iconColor: "text-red-400",
  },
  warning: {
    icon: <AlertTriangle className="w-5 h-5" />,
    border: "border-amber-500/30",
    iconColor: "text-amber-400",
  },
  info: {
    icon: <Info className="w-5 h-5" />,
    border: "border-blue-500/30",
    iconColor: "text-blue-400",
  },
};

function CustomToast({
  t,
  title,
  message,
  variant = "info",
  action,
}: CustomToastProps) {
  const config = VARIANT_CONFIG[variant];

  return (
    <div
      className={clsx(
        "flex items-start gap-3 w-full max-w-sm p-4 bg-slate-900 border rounded-2xl shadow-2xl shadow-black/40 transition-all",
        config.border,
        t.visible ? "animate-slide-down" : "opacity-0"
      )}
    >
      <span className={clsx("shrink-0 mt-0.5", config.iconColor)}>
        {config.icon}
      </span>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-100">{title}</p>
        {message && (
          <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
            {message}
          </p>
        )}
        {action && (
          <button
            onClick={() => {
              action.onClick();
              toast.dismiss(t.id);
            }}
            className="mt-2 text-xs font-semibold text-orange-400 hover:text-orange-300 transition-colors"
          >
            {action.label}
          </button>
        )}
      </div>

      <button
        onClick={() => toast.dismiss(t.id)}
        className="shrink-0 p-1 rounded-lg hover:bg-slate-800 text-slate-600 hover:text-slate-400 transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

// ─── Toast Helpers ────────────────────────────────────────────────────────────

export function showToast(
  variant: ToastVariant,
  title: string,
  message?: string,
  action?: { label: string; onClick: () => void }
) {
  return toast.custom(
    (t) => (
      <CustomToast
        t={t}
        title={title}
        message={message}
        variant={variant}
        action={action}
      />
    ),
    {
      duration: variant === "error" ? 6000 : 4000,
      position: "top-right",
    }
  );
}

export const toastSuccess = (title: string, message?: string) =>
  showToast("success", title, message);

export const toastError = (title: string, message?: string) =>
  showToast("error", title, message);

export const toastWarning = (title: string, message?: string) =>
  showToast("warning", title, message);

export const toastInfo = (title: string, message?: string) =>
  showToast("info", title, message);

export default CustomToast;