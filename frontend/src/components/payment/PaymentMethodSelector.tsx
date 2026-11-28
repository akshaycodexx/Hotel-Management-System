import React from "react";
import { clsx } from "clsx";
import type { PaymentMethod } from "../../types/session";
import { PAYMENT_METHOD_OPTIONS } from "../../types/payment";
import {
  Banknote, CreditCard, Smartphone, Globe, Layers,
} from "lucide-react";

interface PaymentMethodSelectorProps {
  selected: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
  className?: string;
}

const ICON_MAP: Record<string, React.ReactNode> = {
  Banknote: <Banknote className="w-5 h-5" />,
  CreditCard: <CreditCard className="w-5 h-5" />,
  Smartphone: <Smartphone className="w-5 h-5" />,
  Globe: <Globe className="w-5 h-5" />,
  Layers: <Layers className="w-5 h-5" />,
};

export default function PaymentMethodSelector({
  selected,
  onChange,
  className,
}: PaymentMethodSelectorProps) {
  return (
    <div className={clsx("space-y-2", className)}>
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
        Payment Method
      </label>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {PAYMENT_METHOD_OPTIONS.map((option) => {
          const isSelected = selected === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange(option.value)}
              className={clsx(
                "flex flex-col items-center gap-2 p-3 rounded-xl border transition-all duration-200",
                isSelected
                  ? "bg-orange-500/15 border-orange-500/40 text-orange-400"
                  : "bg-slate-800/40 border-slate-700/40 text-slate-400 hover:border-slate-600/60 hover:text-slate-300"
              )}
            >
              <span
                className={clsx(
                  isSelected ? "text-orange-400" : "text-slate-500"
                )}
              >
                {ICON_MAP[option.icon]}
              </span>
              <span className="text-xs font-semibold">
                {option.label}
              </span>
              <span className="text-[10px] text-slate-600 text-center leading-tight">
                {option.description}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}