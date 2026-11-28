import React from "react";
import { clsx } from "clsx";

type ProgressColor =
  | "primary"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "purple";

type ProgressSize = "xs" | "sm" | "md" | "lg";

interface ProgressBarProps {
  value: number;
  max?: number;
  color?: ProgressColor;
  size?: ProgressSize;
  showLabel?: boolean;
  labelPosition?: "inside" | "right" | "top";
  label?: string;
  animated?: boolean;
  striped?: boolean;
  className?: string;
}

interface StepProgressProps {
  steps: { label: string; completed: boolean; active?: boolean }[];
  className?: string;
}

const COLOR_CLASSES: Record<ProgressColor, string> = {
  primary: "bg-gradient-to-r from-orange-500 to-amber-500",
  success: "bg-gradient-to-r from-emerald-500 to-green-500",
  warning: "bg-gradient-to-r from-amber-500 to-yellow-500",
  danger: "bg-gradient-to-r from-red-500 to-rose-500",
  info: "bg-gradient-to-r from-blue-500 to-cyan-500",
  purple: "bg-gradient-to-r from-purple-500 to-violet-500",
};

const TRACK_SIZE: Record<ProgressSize, string> = {
  xs: "h-1",
  sm: "h-1.5",
  md: "h-2.5",
  lg: "h-4",
};

export default function ProgressBar({
  value,
  max = 100,
  color = "primary",
  size = "md",
  showLabel = false,
  labelPosition = "right",
  label,
  animated = false,
  striped = false,
  className,
}: ProgressBarProps) {
  const percentage = Math.min(Math.max((value / max) * 100, 0), 100);
  const displayLabel = label || `${Math.round(percentage)}%`;

  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      {/* Top label */}
      {showLabel && labelPosition === "top" && (
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-400 font-medium">
            Progress
          </span>
          <span className="text-xs text-slate-300 font-semibold">
            {displayLabel}
          </span>
        </div>
      )}

      <div className="flex items-center gap-2">
        {/* Track */}
        <div
          className={clsx(
            "flex-1 rounded-full bg-slate-700/50 overflow-hidden",
            TRACK_SIZE[size]
          )}
        >
          <div
            className={clsx(
              "h-full rounded-full transition-all duration-500 ease-out",
              COLOR_CLASSES[color],
              animated && "animate-pulse",
              striped &&
                "bg-[length:1rem_1rem] bg-[linear-gradient(45deg,rgba(255,255,255,.15)_25%,transparent_25%,transparent_50%,rgba(255,255,255,.15)_50%,rgba(255,255,255,.15)_75%,transparent_75%,transparent)]"
            )}
            style={{ width: `${percentage}%` }}
          >
            {/* Inside label */}
            {showLabel &&
              labelPosition === "inside" &&
              size === "lg" && (
                <span className="text-[10px] font-bold text-white pl-2 leading-4">
                  {displayLabel}
                </span>
              )}
          </div>
        </div>

        {/* Right label */}
        {showLabel && labelPosition === "right" && (
          <span className="text-xs text-slate-400 font-semibold min-w-[3rem] text-right">
            {displayLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export function StepProgress({ steps, className }: StepProgressProps) {
  return (
    <div className={clsx("flex items-center gap-0", className)}>
      {steps.map((step, index) => (
        <React.Fragment key={index}>
          {/* Step Circle */}
          <div className="flex flex-col items-center gap-1.5">
            <div
              className={clsx(
                "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all duration-300",
                step.completed
                  ? "bg-emerald-500 border-emerald-500 text-white"
                  : step.active
                  ? "bg-orange-500/20 border-orange-500 text-orange-400"
                  : "bg-slate-800 border-slate-600 text-slate-500"
              )}
            >
              {step.completed ? "✓" : index + 1}
            </div>
            <span
              className={clsx(
                "text-[10px] font-medium text-center max-w-[60px] leading-tight",
                step.completed
                  ? "text-emerald-400"
                  : step.active
                  ? "text-orange-400"
                  : "text-slate-500"
              )}
            >
              {step.label}
            </span>
          </div>

          {/* Connector Line */}
          {index < steps.length - 1 && (
            <div
              className={clsx(
                "flex-1 h-0.5 mx-1 mt-[-20px] rounded-full transition-all duration-300",
                step.completed ? "bg-emerald-500" : "bg-slate-700"
              )}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}