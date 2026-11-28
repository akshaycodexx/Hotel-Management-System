import { clsx } from "clsx";
import ChefLoader from "../ChefLoader";

type SpinnerSize = "xs" | "sm" | "md" | "lg" | "xl";
type SpinnerColor = "primary" | "white" | "current" | "slate";

interface SpinnerProps {
  size?: SpinnerSize;
  color?: SpinnerColor;
  className?: string;
  label?: string;
  fullscreen?: boolean;
}

const SIZE_CLASSES: Record<SpinnerSize, string> = {
  xs: "w-3 h-3 border",
  sm: "w-4 h-4 border-2",
  md: "w-6 h-6 border-2",
  lg: "w-8 h-8 border-2",
  xl: "w-12 h-12 border-[3px]",
};

const COLOR_CLASSES: Record<SpinnerColor, string> = {
  primary: "border-orange-500/30 border-t-orange-500",
  white: "border-white/30 border-t-white",
  current: "border-current/30 border-t-current",
  slate: "border-slate-600 border-t-slate-300",
};

export default function Spinner({
  size = "md",
  color = "primary",
  className,
  label,
  fullscreen = false,
}: SpinnerProps) {
  const spinner = (
    <div className={clsx("flex flex-col items-center gap-3", className)}>
      <div
        className={clsx(
          "rounded-full animate-spin",
          SIZE_CLASSES[size],
          COLOR_CLASSES[color]
        )}
        role="status"
        aria-label={label || "Loading"}
      />
      {label && (
        <p className="text-sm text-slate-400 font-medium animate-pulse">
          {label}
        </p>
      )}
    </div>
  );

  if (fullscreen) {
    return <ChefLoader />;
  }

  return spinner;
}

/**
 * Skeleton loader for content placeholders
 */
interface SkeletonProps {
  className?: string;
  lines?: number;
  animated?: boolean;
}

export function Skeleton({
  className,
  lines = 1,
  animated = true,
}: SkeletonProps) {
  return (
    <div className="space-y-2">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className={clsx(
            "rounded-lg bg-slate-700/40",
            animated &&
              "animate-pulse",
            i === lines - 1 && lines > 1 ? "w-3/4" : "w-full",
            className || "h-4"
          )}
        />
      ))}
    </div>
  );
}

/**
 * Full page loading overlay
 */
export function PageLoader({ message: _message }: { message?: string } = {}) {
  return <ChefLoader variant="inline" />;
}