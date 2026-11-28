import React from "react";
import { clsx } from "clsx";
import Button from "./Button";

interface EmptyStateProps {
  icon?: React.ReactNode;
  emoji?: string;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    variant?: "primary" | "secondary" | "outline";
    icon?: React.ReactNode;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASSES = {
  sm: {
    container: "py-8 px-6",
    iconBox: "w-12 h-12 text-2xl",
    title: "text-sm",
    description: "text-xs",
  },
  md: {
    container: "py-12 px-8",
    iconBox: "w-16 h-16 text-3xl",
    title: "text-base",
    description: "text-sm",
  },
  lg: {
    container: "py-16 px-10",
    iconBox: "w-20 h-20 text-4xl",
    title: "text-lg",
    description: "text-base",
  },
};

export default function EmptyState({
  icon,
  emoji,
  title,
  description,
  action,
  secondaryAction,
  className,
  size = "md",
}: EmptyStateProps) {
  const s = SIZE_CLASSES[size];

  return (
    <div
      className={clsx(
        "flex flex-col items-center justify-center text-center",
        s.container,
        className
      )}
    >
      {/* Icon or Emoji */}
      {(icon || emoji) && (
        <div
          className={clsx(
            "rounded-2xl bg-slate-800/60 border border-slate-700/40 flex items-center justify-center mb-4 text-slate-500",
            s.iconBox
          )}
        >
          {emoji ? (
            <span className={s.iconBox.split(" ")[2]}>{emoji}</span>
          ) : (
            icon
          )}
        </div>
      )}

      {/* Title */}
      <h3
        className={clsx(
          "font-bold text-slate-300 mb-2",
          s.title
        )}
      >
        {title}
      </h3>

      {/* Description */}
      {description && (
        <p
          className={clsx(
            "text-slate-500 leading-relaxed max-w-sm mb-6",
            s.description
          )}
        >
          {description}
        </p>
      )}

      {/* Actions */}
      {(action || secondaryAction) && (
        <div className="flex flex-col sm:flex-row items-center gap-3">
          {action && (
            <Button
              variant={action.variant || "primary"}
              size="sm"
              onClick={action.onClick}
              leftIcon={action.icon}
            >
              {action.label}
            </Button>
          )}
          {secondaryAction && (
            <Button
              variant="ghost"
              size="sm"
              onClick={secondaryAction.onClick}
            >
              {secondaryAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}