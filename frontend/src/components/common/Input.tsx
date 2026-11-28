import React, { forwardRef, useState } from "react";
import { clsx } from "clsx";
import { Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react";

type InputVariant = "default" | "filled" | "ghost";
type InputSize = "sm" | "md" | "lg";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  errorText?: string;
  successText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  rightElement?: React.ReactNode;
  variant?: InputVariant;
  inputSize?: InputSize;
  isRequired?: boolean;
  isLoading?: boolean;
  containerClassName?: string;
  labelClassName?: string;
}

const SIZE_CLASSES: Record<InputSize, string> = {
  sm: "h-8 px-3 text-xs rounded-lg",
  md: "h-10 px-3.5 text-sm rounded-xl",
  lg: "h-12 px-4 text-base rounded-xl",
};

const VARIANT_BASE =
  "w-full bg-slate-800/60 border text-slate-100 placeholder-slate-500 transition-all duration-200 outline-none";

const VARIANT_CLASSES: Record<InputVariant, string> = {
  default:
    "border-slate-700/60 hover:border-slate-600/80 focus:border-orange-500/70 focus:bg-slate-800/80 focus:ring-2 focus:ring-orange-500/15",
  filled:
    "border-transparent bg-slate-700/60 hover:bg-slate-700/80 focus:border-orange-500/60 focus:bg-slate-700 focus:ring-2 focus:ring-orange-500/10",
  ghost:
    "border-transparent bg-transparent hover:bg-slate-800/30 focus:border-slate-600/50 focus:bg-slate-800/40",
};

const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      helperText,
      errorText,
      successText,
      leftIcon,
      rightIcon,
      rightElement,
      variant = "default",
      inputSize = "md",
      isRequired = false,
      isLoading = false,
      containerClassName,
      labelClassName,
      type = "text",
      className,
      disabled,
      ...props
    },
    ref
  ) => {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === "password";
    const inputType = isPassword && showPassword ? "text" : type;

    const hasError = !!errorText;
    const hasSuccess = !!successText && !hasError;

    return (
      <div className={clsx("flex flex-col gap-1.5", containerClassName)}>
        {/* Label */}
        {label && (
          <label
            className={clsx(
              "text-xs font-semibold text-slate-400 uppercase tracking-wider",
              labelClassName
            )}
          >
            {label}
            {isRequired && (
              <span className="text-orange-500 ml-1">*</span>
            )}
          </label>
        )}

        {/* Input Wrapper */}
        <div className="relative flex items-center">
          {/* Left Icon */}
          {leftIcon && (
            <span className="absolute left-3 text-slate-500 flex items-center pointer-events-none z-10">
              {leftIcon}
            </span>
          )}

          {/* Input Element */}
          <input
            ref={ref}
            type={inputType}
            disabled={disabled || isLoading}
            className={clsx(
              VARIANT_BASE,
              VARIANT_CLASSES[variant],
              SIZE_CLASSES[inputSize],
              leftIcon && "pl-9",
              (rightIcon || isPassword || rightElement) && "pr-10",
              hasError &&
                "!border-red-500/60 focus:!border-red-500/80 focus:!ring-red-500/15",
              hasSuccess &&
                "!border-emerald-500/60 focus:!border-emerald-500/80 focus:!ring-emerald-500/15",
              (disabled || isLoading) &&
                "opacity-50 cursor-not-allowed",
              className
            )}
            {...props}
          />

          {/* Right Side — Icon / Toggle */}
          <div className="absolute right-3 flex items-center gap-1.5">
            {hasError && !isPassword && (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            {hasSuccess && !isPassword && (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            {rightIcon && !hasError && !hasSuccess && !isPassword && (
              <span className="text-slate-500">{rightIcon}</span>
            )}
            {isPassword && (
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="text-slate-500 hover:text-slate-300 transition-colors"
                tabIndex={-1}
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            )}
            {rightElement}
          </div>
        </div>

        {/* Helper / Error / Success Text */}
        {(helperText || errorText || successText) && (
          <p
            className={clsx(
              "text-xs leading-relaxed",
              hasError
                ? "text-red-400"
                : hasSuccess
                ? "text-emerald-400"
                : "text-slate-500"
            )}
          >
            {errorText || successText || helperText}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
export default Input;