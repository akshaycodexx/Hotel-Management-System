import Modal from "../common/Modal";
import { CheckCircle2, Printer, PlusCircle } from "lucide-react";
import { formatCurrency } from "../../utils/formatters";
import type { PosSessionResponse } from "../../api/posApi";

interface PosOrderCompleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionData: PosSessionResponse | null;
  onPrintReceipt: (data: PosSessionResponse) => void;
  onStartNewOrder: () => void;
}

export default function PosOrderCompleteModal({
  isOpen,
  onClose,
  sessionData,
  onPrintReceipt,
  onStartNewOrder,
}: PosOrderCompleteModalProps) {
  if (!sessionData) return null;

  const orderNo = sessionData.session.token_number || sessionData.session.id.slice(0, 8);
  const totalPaid = Number(sessionData.session.grand_total || sessionData.bill?.grand_total || 0);
  const payMethod = sessionData.session.payment_method || "Cash";
  const customerName = sessionData.session.customer_name || "Guest";
  const tableName = sessionData.session.table_name || (sessionData.session.order_type === "Counter" ? "Counter" : "Takeaway");

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Order Completed"
      size="md"
    >
      <div className="pos-terminal-root flex flex-col items-center text-center py-4 px-2" data-pos-root>
        {/* Celebration Green Badge */}
        <div className="w-20 h-20 rounded-full bg-emerald-50 border-4 border-emerald-100 flex items-center justify-center mb-4 text-[#16A34A] animate-in zoom-in-75 duration-200">
          <CheckCircle2 className="w-12 h-12 stroke-[2.5]" />
        </div>

        <h3 className="text-2xl font-black text-[#172033] tracking-tight mb-1">
          Order #{orderNo} Completed!
        </h3>
        <p className="text-xs font-semibold text-[#64748B] mb-5">
          Payment received and settled successfully
        </p>

        {/* Big Total Paid Box */}
        <div className="w-full bg-[#F3F6FB] border border-[#E2E8F0] rounded-2xl p-5 mb-6 text-center">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block mb-1">
            Total Paid
          </span>
          <span className="text-3xl font-black text-[#2563EB] tracking-tight block mb-3">
            {formatCurrency(totalPaid)}
          </span>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#E2E8F0] text-xs font-bold text-[#172033] shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
            <span>Paid via {payMethod}</span>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-[#E2E8F0] text-left">
            <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0]">
              <span className="text-[10px] font-bold text-[#64748B] uppercase block">
                Customer
              </span>
              <span className="text-xs font-black text-[#172033] truncate block">
                {customerName}
              </span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0]">
              <span className="text-[10px] font-bold text-[#64748B] uppercase block">
                Table / Order Type
              </span>
              <span className="text-xs font-black text-[#172033] truncate block">
                {tableName}
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="w-full grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onPrintReceipt(sessionData)}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl border border-[#E2E8F0] bg-white text-[#172033] text-xs font-bold hover:bg-[#F3F6FB] transition-colors cursor-pointer shadow-xs"
          >
            <Printer className="w-4 h-4 text-[#2563EB]" />
            <span>Print Receipt</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onStartNewOrder();
            }}
            className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] text-white text-xs font-bold hover:bg-blue-700 transition-colors cursor-pointer shadow-sm shadow-blue-500/25"
          >
            <PlusCircle className="w-4 h-4" />
            <span>New Order</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
