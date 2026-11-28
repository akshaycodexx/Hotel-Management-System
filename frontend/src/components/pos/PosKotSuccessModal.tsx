import Modal from "../common/Modal";
import { CheckCircle2, Printer, ArrowRight, ChefHat, Clock, Plus } from "lucide-react";

export interface KotSuccessData {
  kotNumber: string | number;
  tableName?: string;
  orderType: string;
  itemCount: number;
  time?: string;
  customerName?: string;
  sessionToken?: string;
  rawKotData?: any;
}

interface PosKotSuccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: KotSuccessData | null;
  onPrintKot?: (kotData: any) => void;
  onStartNewOrder?: () => void;
}

export default function PosKotSuccessModal({
  isOpen,
  onClose,
  data,
  onPrintKot,
  onStartNewOrder,
}: PosKotSuccessModalProps) {
  if (!data) return null;

  const currentTime = data.time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const tableName = data.tableName || (data.orderType === "Counter" ? "Counter / Walk-in" : data.orderType);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Kitchen Order Ticket (KOT)"
      size="md"
    >
      <div className="pos-terminal-root flex flex-col items-center text-center py-4 px-2" data-pos-root>
        {/* Celebration Green Badge */}
        <div className="w-20 h-20 rounded-full bg-emerald-50 border-4 border-emerald-100 flex items-center justify-center mb-4 text-[#16A34A] animate-in zoom-in-75 duration-200">
          <CheckCircle2 className="w-12 h-12 stroke-[2.5]" />
        </div>

        <h3 className="text-2xl font-black text-[#172033] tracking-tight mb-1">
          KOT Sent Successfully!
        </h3>
        <p className="text-xs font-semibold text-[#64748B] mb-5">
          Sent to Kitchen Display System for preparation
        </p>

        {/* Highlight Card */}
        <div className="w-full bg-[#F3F6FB] border border-[#E2E8F0] rounded-2xl p-4 mb-6">
          <div className="text-center pb-3 border-b border-[#E2E8F0]">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
              Ticket Number
            </span>
            <span className="text-2xl font-black text-[#2563EB]">
              KOT #{data.kotNumber}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 text-left">
            <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0]">
              <span className="text-[10px] font-bold text-[#64748B] uppercase block">
                Destination
              </span>
              <span className="text-xs font-black text-[#172033] truncate block">
                {tableName}
              </span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0]">
              <span className="text-[10px] font-bold text-[#64748B] uppercase block">
                Total Items
              </span>
              <span className="text-xs font-black text-[#172033] block">
                {data.itemCount} {data.itemCount === 1 ? "Item" : "Items"}
              </span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0]">
              <span className="text-[10px] font-bold text-[#64748B] uppercase block">
                Sent At
              </span>
              <span className="text-xs font-black text-[#172033] flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#64748B]" />
                {currentTime}
              </span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0]">
              <span className="text-[10px] font-bold text-[#64748B] uppercase block">
                Order Type
              </span>
              <span className="text-xs font-black text-[#2563EB] block">
                {data.orderType}
              </span>
            </div>
          </div>
        </div>

        {/* Kitchen Status Pipeline Indicator (pending -> preparing -> ready -> served) */}
        <div className="w-full mb-6 px-4">
          <div className="flex items-center justify-between text-xs font-bold text-[#64748B] mb-2">
            <span className="text-[#16A34A] flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#16A34A] inline-block animate-pulse" />
              Pending
            </span>
            <span>Preparing</span>
            <span>Ready</span>
            <span>Served</span>
          </div>
          <div className="w-full bg-[#E2E8F0] h-2 rounded-full overflow-hidden">
            <div className="bg-[#16A34A] h-full w-1/4 rounded-full" />
          </div>
          <p className="text-[11px] font-medium text-[#64748B] mt-2 flex items-center justify-center gap-1">
            <ChefHat className="w-3.5 h-3.5 text-[#2563EB]" />
            Kitchen has received this order round.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="w-full flex flex-col sm:flex-row items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (onPrintKot) onPrintKot(data.rawKotData);
            }}
            className="w-full sm:flex-1 flex items-center justify-center gap-2 py-3 px-3 rounded-xl border border-[#E2E8F0] bg-white text-[#172033] text-xs font-bold hover:bg-[#F3F6FB] transition-colors cursor-pointer shadow-xs"
          >
            <Printer className="w-4 h-4 text-[#2563EB]" />
            <span>Print KOT</span>
          </button>

          {onStartNewOrder && (
            <button
              type="button"
              onClick={onStartNewOrder}
              className="w-full sm:flex-1 flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-[#087A24] text-white text-xs font-bold hover:bg-[#075C1B] transition-colors cursor-pointer shadow-sm shadow-emerald-500/25"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Next Customer</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:flex-1 flex items-center justify-center gap-2 py-3 px-3 rounded-xl bg-[#2563EB] text-white text-xs font-bold hover:bg-blue-700 transition-colors cursor-pointer shadow-sm shadow-blue-500/25"
          >
            <span>Stay on Table</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </Modal>
  );
}
