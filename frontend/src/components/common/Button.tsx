import React from "react";
import { clsx } from "clsx";
import Spinner from "./Spinner";

type ButtonVariant =
  | "primary"
  | "secondary"
  | "danger"
  | "ghost"
  | "outline"
  | "success"
  | "warning";

type ButtonSize = "xs" | "sm" | "md" | "lg" | "xl";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  loadingText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
  rounded?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: `bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700
             text-white shadow-lg shadow-orange-500/20 hover:shadow-orange-500/30
             border border-orange-600/50 active:scale-[0.98]`,

  secondary: `bg-slate-700/70 hover:bg-slate-700 text-slate-200
               border border-slate-600/50 hover:border-slate-500/60
               active:scale-[0.98]`,

  danger: `bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800
            text-white shadow-lg shadow-red-500/20 hover:shadow-red-500/30
            border border-red-700/50 active:scale-[0.98]`,

  ghost: `bg-transparent hover:bg-slate-800/60 text-slate-400
           hover:text-slate-200 border border-transparent
           hover:border-slate-700/50 active:scale-[0.98]`,

  outline: `bg-transparent hover:bg-orange-500/10 text-orange-400
             border border-orange-500/40 hover:border-orange-500/60
             active:scale-[0.98]`,

  success: `bg-gradient-to-r from-emerald-600 to-emerald-700
             hover:from-emerald-700 hover:to-emerald-800
             text-white shadow-lg shadow-emerald-500/20
             border border-emerald-700/50 active:scale-[0.98]`,

  warning: `bg-gradient-to-r from-amber-500 to-amber-600
             hover:from-amber-600 hover:to-amber-700
             text-white shadow-lg shadow-amber-500/20
             border border-amber-600/50 active:scale-[0.98]`,
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "px-2.5 py-1 text-xs gap-1 rounded-lg",
  sm: "px-3.5 py-1.5 text-sm gap-1.5 rounded-xl",
  md: "px-4 py-2 text-sm gap-2 rounded-xl",
  lg: "px-5 py-2.5 text-base gap-2 rounded-xl",
  xl: "px-6 py-3 text-base gap-2.5 rounded-2xl",
};

const SPINNER_SIZE: Record<ButtonSize, "sm" | "md"> = {
  xs: "sm",
  sm: "sm",
  md: "sm",
  lg: "md",
  xl: "md",
};

export default function Button({
  variant = "primary",
  size = "md",
  isLoading = false,
  loadingText,
  leftIcon,
  rightIcon,
  fullWidth = false,
  rounded = false,
  children,
  disabled,
  className,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || isLoading;

  return (
    <button
      disabled={isDisabled}
      className={clsx(
        "btn-base font-semibold transition-all duration-200",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && "w-full",
        rounded && "!rounded-full",
        isDisabled && "opacity-50 cursor-not-allowed !transform-none",
        className
      )}
      {...props}
    >
      {isLoading ? (
        <>
          <Spinner size={SPINNER_SIZE[size]} color="current" />
          {loadingText || children}
        </>
      ) : (
        <>
          {leftIcon && (
            <span className="shrink-0 flex items-center">{leftIcon}</span>
          )}
          {children}
          {rightIcon && (
            <span className="shrink-0 flex items-center">{rightIcon}</span>
          )}
        </>
      )}
    </button>
  );
}