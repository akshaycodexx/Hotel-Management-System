import { useState } from "react";
import Modal from "../common/Modal";
import { recordPosReceiptReprint, type PosSessionResponse } from "../../api/posApi";
import { printPosKot, printPosReceipt } from "../../utils/posPrint";
import { downloadCustomerBillPdf } from "../../utils/customerBillPdf";
import { formatCurrency, formatDate, formatTime } from "../../utils/formatters";
import toast from "react-hot-toast";
import {
  CheckCircle2,
  Printer,
  Download,
  ChefHat,
  Armchair,
  Receipt,
  Sparkles,
} from "lucide-react";

interface PosReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: PosSessionResponse | null;
  restaurant: {
    name: string;
    address?: string;
    phone?: string;
    gst?: string;
    fssai?: string;
  };
  mode: "payment_success" | "view_bill";
}

function formatFullDateTime(raw?: string | null): string {
  const src = raw
    ? raw.endsWith("Z") || raw.includes("+") || raw.includes("-", 10)
      ? raw
      : raw + "Z"
    : null;
  const d = src ? new Date(src) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  return valid.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export default function PosReceiptModal({
  isOpen,
  onClose,
  data,
  restaurant,
  mode,
}: PosReceiptModalProps) {
  const [hasPrintedOnce, setHasPrintedOnce] = useState(false);

  if (!data) return null;

  const { session, bill, settlement, kot } = data;
  const isPaid = session.payment_status === "Completed";
  const isRealTable = Boolean(
    session.table_name &&
      !session.table_name.toLowerCase().includes("counter / takeaway") &&
      !session.is_system_pos
  );

  const items = bill.items || [];
  const totalQty = items.reduce((s, it) => s + Number(it.quantity || 0), 0);
  const subtotal = Number(bill.subtotal ?? session.subtotal ?? 0);
  const discount = Number(bill.discount_amount ?? session.discount_amount ?? 0);
  const tax = Number(bill.tax_amount ?? session.tax_amount ?? 0);
  const packaging = Number(session.packaging_charge ?? bill.packaging_charge ?? 0);
  const grandTotal = Number(session.grand_total ?? bill.grand_total ?? 0);
  const guestPhone =
    session.customer_phone && session.customer_phone !== "0000000000"
      ? session.customer_phone
      : "";
  const paymentDisplay = session.payment_notes?.startsWith("Split:")
    ? session.payment_notes
    : session.payment_method || "Cash";

  const sentToKitchen = Boolean(kot && kot.status !== "Served");
  const isTableBooked = Boolean(isRealTable && session.status === "Active");

  const handlePrintBill = async () => {
    let isDuplicate = false;
    if (isPaid) {
      try {
        const rp = await recordPosReceiptReprint(session.id);
        isDuplicate = rp.is_duplicate;
      } catch {
        isDuplicate = hasPrintedOnce;
      }
    }
    setHasPrintedOnce(true);
    printPosReceipt(data, restaurant, {
      isProforma: !isPaid,
      isDuplicate,
      includeKot: false,
    });
  };

  const handleDownloadPdf = () => {
    try {
      const cgst = tax > 0 ? Math.round((tax / 2) * 100) / 100 : 0;
      const sgst = tax > 0 ? Math.round((tax - cgst) * 100) / 100 : 0;
      const dateSource = session.payment_confirmed_at || session.closed_at || session.opened_at;

      const filename = downloadCustomerBillPdf({
        restaurantName: restaurant.name || bill.restaurant_name || "Restaurant",
        restaurantAddress: restaurant.address || "",
        restaurantPhone: restaurant.phone || "",
        restaurantGST: restaurant.gst || "",
        invoiceNo: session.session_code,
        tableName: isRealTable ? session.table_name : session.order_type || "Counter",
        orderType: session.order_type || "Counter",
        tokenNumber: session.token_number || null,
        customerName: session.customer_name || "Walk-in",
        customerPhone: guestPhone || undefined,
        dateStr: formatDate(session.business_date || dateSource),
        timeStr: formatTime(dateSource),
        items: items.map((it) => ({
          item_name: it.item_name,
          quantity: Number(it.quantity || 0),
          unit_price: Number(it.unit_price || 0),
          line_total: Number(it.line_total ?? Number(it.unit_price || 0) * Number(it.quantity || 0)),
          item_notes: it.item_notes,
        })),
        subtotal,
        discount,
        packagingCharge: packaging,
        cgst,
        sgst,
        taxTotal: tax,
        grandTotal,
        paymentMethod: paymentDisplay,
        paymentStatus: isPaid ? "Completed" : session.payment_status || "Pending",
        paymentRef: session.payment_reference || null,
        busyRef: (session as any).busy_invoice_ref || null,
      });

      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      console.error("POS Bill PDF download failed:", err);
      toast.error("Failed to generate PDF bill.");
    }
  };

  const handlePrintKot = () => {
    if (kot) {
      printPosKot(kot, restaurant.name);
      return;
    }
    if (data.rounds && data.rounds.length > 0) {
      const latest = data.rounds[data.rounds.length - 1];
      printPosKot(
        {
          round_id: latest.id,
          round_code: latest.round_code,
          round_number: latest.round_number,
          status: latest.status,
          order_type: session.order_type || "Counter",
          token_number: session.token_number,
          table_name: session.table_name || "Counter / Takeaway",
          customer_name: session.customer_name || "Walk-in",
          notes: latest.special_instructions,
          items: latest.items.map((it) => ({
            item_name: it.item_name,
            quantity: it.quantity,
            unit_price: it.unit_price,
            item_notes: it.item_notes,
          })),
          created_at: latest.created_at,
        },
        restaurant.name
      );
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        setHasPrintedOnce(false);
        onClose();
      }}
      title={mode === "payment_success" ? "Payment Successful" : "Invoice / Bill Preview"}
      description={session.session_code}
      size="lg"
    >
      <div className="pos-terminal-root space-y-4" data-pos-root>
        {/* ─── SUCCESS BANNER (Crisp in both Light & Dark themes) ─── */}
        {mode === "payment_success" && (
          <div
            className="rounded-2xl p-4 text-center space-y-2 border"
            style={{
              backgroundColor: "rgba(16, 185, 129, 0.10)",
              borderColor: "rgba(16, 185, 129, 0.35)",
            }}
          >
            <div className="w-11 h-11 rounded-full bg-[#10b981] text-[#ffffff] flex items-center justify-center mx-auto shadow-md">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#059669]">
                Payment Successful!
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Received{" "}
                <span className="font-extrabold text-slate-900 tabular-nums">
                  {formatCurrency(grandTotal)}
                </span>{" "}
                via <span className="font-bold text-slate-900">{paymentDisplay}</span>
              </p>
            </div>

            {settlement && settlement.change_due > 0 && (
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
                <span>Return Change:</span>
                <span className="tabular-nums">{formatCurrency(settlement.change_due)}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
                <ChefHat className="w-3.5 h-3.5 text-[#2563eb]" />
                {sentToKitchen ? "KOT Sent to Kitchen" : "Direct Handover (No Kitchen)"}
              </span>
              {isTableBooked && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-100 border border-blue-200 text-[11px] font-semibold text-blue-700">
                  <Armchair className="w-3.5 h-3.5" />
                  {session.table_name} Booked
                </span>
              )}
            </div>
          </div>
        )}

        {/* ─── FULL PROFESSIONAL RESTAURANT TAX INVOICE PAPER PREVIEW (Explicit Hex Ink — Immune to Light/Dark CSS overrides!) ─── */}
        <div
          className="rounded-2xl border shadow-sm p-5 sm:p-6 max-h-[54vh] overflow-y-auto"
          style={{
            backgroundColor: "#ffffff",
            color: "#0f172a",
            borderColor: "#cbd5e1",
          }}
        >
          {/* Restaurant Identity Header */}
          <div
            className="text-center pb-3.5"
            style={{ borderBottom: "1.5px dashed #cbd5e1" }}
          >
            <h4
              className="text-lg font-extrabold tracking-wide uppercase"
              style={{ color: "#0f172a" }}
            >
              {restaurant.name || bill.restaurant_name || "Restaurant"}
            </h4>
            {restaurant.address && (
              <p className="text-xs mt-1" style={{ color: "#475569" }}>
                {restaurant.address}
              </p>
            )}
            <div
              className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-xs mt-0.5"
              style={{ color: "#475569" }}
            >
              {restaurant.phone && <span>Phone: {restaurant.phone}</span>}
              {restaurant.gst && (
                <span className="font-bold" style={{ color: "#1e293b" }}>
                  GSTIN: {restaurant.gst}
                </span>
              )}
            </div>
            <span
              className="inline-block mt-2.5 px-3 py-0.5 rounded text-[11px] font-extrabold uppercase tracking-widest"
              style={{
                border: "1.5px solid #0f172a",
                color: "#0f172a",
                backgroundColor: "#f8fafc",
              }}
            >
              {isPaid ? "TAX INVOICE" : "PROFORMA BILL"}
            </span>
          </div>

          {/* Bill & Order Details Grid */}
          <div
            className="py-3 grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-6 text-xs"
            style={{ borderBottom: "1.5px dashed #cbd5e1" }}
          >
            <div className="flex justify-between sm:justify-start sm:gap-2">
              <span style={{ color: "#64748b" }}>Bill No:</span>
              <span className="font-bold font-mono" style={{ color: "#0f172a" }}>
                {session.session_code}
              </span>
            </div>
            <div className="flex justify-between sm:justify-end sm:gap-2">
              <span style={{ color: "#64748b" }}>Date &amp; Time:</span>
              <span className="font-semibold" style={{ color: "#0f172a" }}>
                {formatFullDateTime(session.payment_confirmed_at || session.opened_at)}
              </span>
            </div>
            <div className="flex justify-between sm:justify-start sm:gap-2">
              <span style={{ color: "#64748b" }}>Order Type:</span>
              <span className="font-bold" style={{ color: "#0f172a" }}>
                {session.order_type || "Counter"}
                {session.token_number ? ` · ${session.token_number}` : ""}
              </span>
            </div>
            <div className="flex justify-between sm:justify-end sm:gap-2">
              <span style={{ color: "#64748b" }}>Table:</span>
              <span className="font-semibold" style={{ color: "#0f172a" }}>
                {isRealTable ? session.table_name : "Walk-in / Counter"}
              </span>
            </div>
            <div className="flex justify-between sm:justify-start sm:gap-2">
              <span style={{ color: "#64748b" }}>Customer:</span>
              <span className="font-semibold" style={{ color: "#0f172a" }}>
                {session.customer_name || "Walk-in"}
                {guestPhone ? ` (${guestPhone})` : ""}
              </span>
            </div>
            <div className="flex justify-between sm:justify-end sm:gap-2">
              <span style={{ color: "#64748b" }}>Billed By:</span>
              <span className="font-semibold" style={{ color: "#0f172a" }}>
                {session.cashier_name || "Cashier"}
              </span>
            </div>
          </div>

          {/* Itemized Bill Table */}
          <div
            className="py-3"
            style={{ borderBottom: "1.5px dashed #cbd5e1" }}
          >
            <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
              <thead>
                <tr
                  className="text-[11px] uppercase"
                  style={{
                    borderBottom: "1.5px solid #0f172a",
                    color: "#334155",
                  }}
                >
                  <th className="text-left pb-2 pr-2 font-bold">#</th>
                  <th className="text-left pb-2 pr-2 font-bold">Item Description</th>
                  <th className="text-center pb-2 px-2 font-bold">Qty</th>
                  <th className="text-right pb-2 px-2 font-bold">Rate</th>
                  <th className="text-right pb-2 pl-2 font-bold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr
                    key={`${it.item_name}-${idx}`}
                    style={{
                      borderBottom:
                        idx < items.length - 1 ? "1px dotted #cbd5e1" : "none",
                    }}
                  >
                    <td className="py-2 pr-2 align-top" style={{ color: "#64748b" }}>
                      {idx + 1}.
                    </td>
                    <td className="py-2 pr-2 align-top">
                      <span className="font-bold block" style={{ color: "#0f172a" }}>
                        {it.item_name}
                      </span>
                      {it.item_notes && (
                        <span
                          className="block text-[11px] italic mt-0.5"
                          style={{ color: "#64748b" }}
                        >
                          Note: {it.item_notes}
                        </span>
                      )}
                    </td>
                    <td
                      className="py-2 px-2 text-center font-mono font-bold align-top"
                      style={{ color: "#0f172a" }}
                    >
                      {it.quantity}
                    </td>
                    <td
                      className="py-2 px-2 text-right font-mono align-top"
                      style={{ color: "#475569" }}
                    >
                      {formatCurrency(it.unit_price)}
                    </td>
                    <td
                      className="py-2 pl-2 text-right font-mono font-bold align-top"
                      style={{ color: "#0f172a" }}
                    >
                      {formatCurrency(it.line_total || it.unit_price * it.quantity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Subtotal, Discount, GST & Grand Total */}
          <div
            className="py-3 space-y-1.5 text-xs"
            style={{ borderBottom: "1.5px dashed #cbd5e1" }}
          >
            <div className="flex justify-between">
              <span style={{ color: "#475569" }}>
                Subtotal ({totalQty} item{totalQty !== 1 ? "s" : ""})
              </span>
              <span className="font-mono font-bold" style={{ color: "#0f172a" }}>
                {formatCurrency(subtotal)}
              </span>
            </div>

            {discount > 0 && (
              <div className="flex justify-between" style={{ color: "#047857" }}>
                <span className="font-medium">
                  Discount{session.discount_reason ? ` (${session.discount_reason})` : ""}
                </span>
                <span className="font-mono font-bold">-{formatCurrency(discount)}</span>
              </div>
            )}

            {tax > 0 && (
              <>
                <div className="flex justify-between">
                  <span style={{ color: "#475569" }}>CGST (2.5%)</span>
                  <span className="font-mono" style={{ color: "#334155" }}>
                    {formatCurrency(tax / 2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: "#475569" }}>SGST (2.5%)</span>
                  <span className="font-mono" style={{ color: "#334155" }}>
                    {formatCurrency(tax / 2)}
                  </span>
                </div>
              </>
            )}

            {packaging > 0 && (
              <div className="flex justify-between">
                <span style={{ color: "#475569" }}>Packaging Charges</span>
                <span className="font-mono" style={{ color: "#334155" }}>
                  {formatCurrency(packaging)}
                </span>
              </div>
            )}

            <div
              className="pt-2.5 mt-2 flex justify-between items-center"
              style={{ borderTop: "2px solid #0f172a" }}
            >
              <span className="text-sm font-extrabold uppercase tracking-wide" style={{ color: "#0f172a" }}>
                Grand Total
              </span>
              <span className="font-mono text-lg font-extrabold" style={{ color: "#0f172a" }}>
                {formatCurrency(grandTotal)}
              </span>
            </div>
          </div>

          {/* Payment Summary Box */}
          <div
            className="mt-3 p-3 rounded-xl flex items-center justify-between gap-3 text-xs"
            style={{
              backgroundColor: "#f8fafc",
              border: "1px solid #e2e8f0",
            }}
          >
            <div className="space-y-0.5">
              <p style={{ color: "#475569" }}>
                Payment Mode:{" "}
                <span className="font-extrabold" style={{ color: "#0f172a" }}>
                  {paymentDisplay}
                </span>
              </p>
              {session.payment_reference && (
                <p className="font-mono text-[11px]" style={{ color: "#64748b" }}>
                  Ref / UTR: {session.payment_reference}
                </p>
              )}
              {settlement && settlement.tendered_total > 0 && settlement.change_due > 0 && (
                <p className="font-mono text-[11px]" style={{ color: "#475569" }}>
                  Tendered: {formatCurrency(settlement.tendered_total)} · Change:{" "}
                  <strong style={{ color: "#047857" }}>{formatCurrency(settlement.change_due)}</strong>
                </p>
              )}
            </div>

            <span
              className="px-3 py-1 rounded-md font-extrabold text-[11px] uppercase tracking-wider shrink-0"
              style={
                isPaid
                  ? {
                      border: "1.5px solid #047857",
                      color: "#047857",
                      backgroundColor: "#ecfdf5",
                    }
                  : {
                      border: "1.5px solid #b45309",
                      color: "#b45309",
                      backgroundColor: "#fffbeb",
                    }
              }
            >
              {isPaid ? "PAID" : "UNPAID"}
            </span>
          </div>

          <p
            className="text-center text-[11px] font-medium mt-4 pt-3"
            style={{
              color: "#475569",
              borderTop: "1px dotted #cbd5e1",
            }}
          >
            Thank you for dining with us! Please visit again.
          </p>
        </div>

        {/* ─── ACTION BUTTONS: DOWNLOAD PDF / PRINT BILL / PRINT KOT / CLOSE ─── */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] text-[#ffffff] text-xs sm:text-sm font-bold shadow-sm cursor-pointer transition-all"
          >
            <Download className="w-4 h-4" />
            <span>Download PDF Bill</span>
          </button>

          <button
            type="button"
            onClick={handlePrintBill}
            className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-[#ffffff] text-xs sm:text-sm font-bold shadow-sm cursor-pointer transition-all"
          >
            <Printer className="w-4 h-4" />
            <span>{mode === "view_bill" || hasPrintedOnce ? "Print / Reprint" : "Print Bill"}</span>
          </button>

          {(sentToKitchen || (data.rounds && data.rounds.length > 0 && mode === "view_bill")) && (
            <button
              type="button"
              onClick={handlePrintKot}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl bg-slate-800 border border-slate-700 hover:border-[#2563eb] text-slate-200 text-xs font-bold cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Print KOT</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setHasPrintedOnce(false);
              onClose();
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{mode === "payment_success" ? "New Order" : "Close"}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
