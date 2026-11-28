import { useState } from "react";
import Modal from "../common/Modal";
import type { PosOrderType } from "../../api/posApi";
import { ShoppingBag, Utensils, Package, Check, ArrowRight } from "lucide-react";
import { clsx } from "clsx";

interface PosOrderTypeModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentType: PosOrderType;
  onSelectType: (type: PosOrderType) => void;
}

export default function PosOrderTypeModal({
  isOpen,
  onClose,
  currentType,
  onSelectType,
}: PosOrderTypeModalProps) {
  const [selected, setSelected] = useState<PosOrderType>(currentType);

  const handleContinue = () => {
    onSelectType(selected);
    onClose();
  };

  const OPTIONS: Array<{
    id: PosOrderType;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "Counter",
      label: "Counter",
      subtitle: "Walk-in Order",
      icon: <ShoppingBag className="w-8 h-8" />,
    },
    {
      id: "Dine-In",
      label: "Dine-In",
      subtitle: "Select Table",
      icon: <Utensils className="w-8 h-8" />,
    },
    {
      id: "Takeaway",
      label: "Parcel",
      subtitle: "Takeaway Order",
      icon: <Package className="w-8 h-8" />,
    },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Select Order Type"
      description="Choose service method to proceed with billing"
      size="lg"
    >
      <div className="pos-terminal-root space-y-6 py-2" data-pos-root>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {OPTIONS.map((opt) => {
            const isActive = selected === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelected(opt.id)}
                className={clsx(
                  "relative flex flex-col items-center justify-center p-6 rounded-2xl border-2 transition-all cursor-pointer text-center group",
                  isActive
                    ? "bg-[#EFF6FF] border-[#2563EB] shadow-md shadow-blue-500/10"
                    : "bg-[#FFFFFF] border-[#E2E8F0] hover:border-[#2563EB]/40 hover:bg-[#F3F6FB] shadow-xs"
                )}
              >
                {isActive && (
                  <span className="absolute top-3 right-3 w-6 h-6 rounded-full bg-[#2563EB] text-white flex items-center justify-center shadow-xs">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                )}

                <div
                  className={clsx(
                    "w-16 h-16 rounded-2xl flex items-center justify-center mb-4 transition-colors",
                    isActive
                      ? "bg-[#2563EB] text-white shadow-sm shadow-blue-500/25"
                      : "bg-[#F3F6FB] text-[#2563EB] group-hover:bg-[#EFF6FF]"
                  )}
                >
                  {opt.icon}
                </div>

                <h4 className="text-base font-extrabold text-[#172033] mb-1">
                  {opt.label}
                </h4>
                <p className="text-xs font-medium text-[#64748B]">
                  {opt.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-bold text-[#64748B] hover:text-[#172033] hover:bg-[#F3F6FB] cursor-pointer transition-colors"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleContinue}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm shadow-blue-600/25 transition-all cursor-pointer"
          >
            <span>Continue</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </Modal>
  );
}
