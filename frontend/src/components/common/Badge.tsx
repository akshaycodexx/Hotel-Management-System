import React from "react";
import { clsx } from "clsx";

type BadgeVariant =
  | "default"
  | "primary"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "purple"
  | "teal"
  | "cyan"
  | "lime"
  | "outline";

type BadgeSize = "xs" | "sm" | "md";

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  dotPulse?: boolean;
  pill?: boolean;
  className?: string;
  icon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default:
    "bg-slate-700/60 text-slate-300 border border-slate-600/40",
  primary:
    "bg-orange-500/20 text-orange-400 border border-orange-500/30",
  success:
    "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30",
  warning:
    "bg-amber-500/20 text-amber-400 border border-amber-500/30",
  danger:
    "bg-red-500/20 text-red-400 border border-red-500/30",
  info:
    "bg-blue-500/20 text-blue-400 border border-blue-500/30",
  purple:
    "bg-purple-500/20 text-purple-400 border border-purple-500/30",
  teal:
    "bg-teal-500/20 text-teal-400 border border-teal-500/30",
  cyan:
    "bg-cyan-500/20 text-cyan-400 border border-cyan-500/30",
  lime:
    "bg-lime-500/20 text-lime-400 border border-lime-500/30",
  outline:
    "bg-transparent text-slate-400 border border-slate-600/60",
};

const DOT_COLORS: Record<BadgeVariant, string> = {
  default: "bg-slate-400",
  primary: "bg-orange-400",
  success: "bg-emerald-400",
  warning: "bg-amber-400",
  danger: "bg-red-400",
  info: "bg-blue-400",
  purple: "bg-purple-400",
  teal: "bg-teal-400",
  cyan: "bg-cyan-400",
  lime: "bg-lime-400",
  outline: "bg-slate-400",
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  xs: "px-1.5 py-0.5 text-[10px] gap-1",
  sm: "px-2 py-0.5 text-xs gap-1.5",
  md: "px-2.5 py-1 text-xs gap-1.5",
};

export default function Badge({
  children,
  variant = "default",
  size = "sm",
  dot = false,
  dotPulse = false,
  pill = true,
  className,
  icon,
}: BadgeProps) {
  return (
    <span
      className={clsx(
        "inline-flex items-center font-semibold tracking-wide",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        pill ? "rounded-full" : "rounded-md",
        className
      )}
    >
      {dot && (
        <span className="relative flex items-center">
          <span
            className={clsx(
              "w-1.5 h-1.5 rounded-full shrink-0",
              DOT_COLORS[variant],
              dotPulse && "animate-pulse"
            )}
          />
          {dotPulse && (
            <span
              className={clsx(
                "absolute inset-0 rounded-full animate-ping opacity-60",
                DOT_COLORS[variant]
              )}
            />
          )}
        </span>
      )}
      {icon && (
        <span className="shrink-0 flex items-center">{icon}</span>
      )}
      {children}
    </span>
  );
}