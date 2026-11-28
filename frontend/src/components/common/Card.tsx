import React from "react";
import { clsx } from "clsx";

interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  hoverable?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
  variant?: "default" | "glass" | "elevated" | "bordered" | "flat";
  as?: React.ElementType;
}

interface CardHeaderProps {
  children: React.ReactNode;
  className?: string;
  action?: React.ReactNode;
  description?: string;
  icon?: React.ReactNode;
  iconColor?: string;
}

interface CardBodyProps {
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}

interface CardFooterProps {
  children: React.ReactNode;
  className?: string;
  divided?: boolean;
}

const VARIANT_CLASSES = {
  default:
    "bg-slate-800/60 border border-slate-700/50",
  glass:
    "bg-white/5 backdrop-blur-md border border-white/10",
  elevated:
    "bg-slate-800/80 border border-slate-700/40 shadow-xl shadow-black/20",
  bordered:
    "bg-slate-900/40 border-2 border-slate-700/60",
  flat:
    "bg-slate-800/30 border border-transparent",
};

const PADDING_CLASSES = {
  none: "",
  sm: "p-3",
  md: "p-5",
  lg: "p-6",
};

function Card({
  children,
  className,
  onClick,
  hoverable = false,
  padding = "md",
  variant = "default",
  as: Tag = "div",
}: CardProps) {
  return (
    <Tag
      onClick={onClick}
      className={clsx(
        "rounded-2xl",
        VARIANT_CLASSES[variant],
        PADDING_CLASSES[padding],
        (hoverable || onClick) &&
        "cursor-pointer hover:bg-slate-700/60 hover:border-slate-600/60 transition-all duration-200 active:scale-[0.99]",
        className
      )}
    >
      {children}
    </Tag>
  );
}

function CardHeader({
  children,
  className,
  action,
  description,
  icon,
  iconColor = "orange",
}: CardHeaderProps) {
  return (
    <div className={clsx("flex items-start justify-between gap-4", className)}>
      <div className="flex items-start gap-3 min-w-0">
        {icon && (
          <div
            className={clsx(
              "w-9 h-9 rounded-xl flex items-center justify-center shrink-0",
              `bg-${iconColor}-500/15 text-${iconColor}-400`
            )}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <div className="font-bold text-slate-100 text-sm leading-snug">
            {children}
          </div>
          {description && (
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              {description}
            </p>
          )}
        </div>
      </div>
      {action && (
        <div className="shrink-0 flex items-center gap-2">{action}</div>
      )}
    </div>
  );
}

function CardBody({ children, className, noPadding = false }: CardBodyProps) {
  return (
    <div className={clsx(!noPadding && "mt-4", className)}>{children}</div>
  );
}

function CardFooter({
  children,
  className,
  divided = true,
}: CardFooterProps) {
  return (
    <div
      className={clsx(
        "mt-4 pt-4 flex items-center gap-3",
        divided && "border-t border-slate-700/40",
        className
      )}
    >
      {children}
    </div>
  );
}

Card.Header = CardHeader;
Card.Body = CardBody;
Card.Footer = CardFooter;

export default Card;