import { useState, useEffect, useMemo } from "react";
import type { DiningSession, BillSummary } from "../../types/session";
import type { PaymentRecord } from "../../types/payment";
import type { OrderRound } from "../../types/round";
import { getSessionBill } from "../../api/sessionApi";
import { getSessionRounds } from "../../api/roundApi";
import { formatCurrency, formatDate, formatTime } from "../../utils/formatters";
import {
  downloadCustomerBillPdf,
  printCustomerBillHtml,
  type CustomerBillPdfData,
} from "../../utils/customerBillPdf";
import { useRestaurantSettings } from "../../hooks/useRestaurantSettings";
import Button from "../common/Button";
import ChefLoader from "../ChefLoader";
import toast from "react-hot-toast";
import { Printer, Download } from "lucide-react";

interface PaymentReceiptProps {
  session: DiningSession;
  bill?: BillSummary;
  payment?: PaymentRecord;
  rounds?: OrderRound[];
  invoiceNumber?: string;
  restaurantName?: string;
  restaurantAddress?: string;
  restaurantPhone?: string;
  restaurantGST?: string;
  autoPrint?: boolean;
}

export default function PaymentReceipt({
  session,
  bill,
  payment,
  rounds,
  invoiceNumber,
  restaurantName,
  restaurantAddress,
  restaurantPhone,
  restaurantGST,
  autoPrint = false,
}: PaymentReceiptProps) {
  const restaurantSettings = useRestaurantSettings();
  const [liveBill, setLiveBill] = useState<BillSummary | null>(bill ?? null);
  const [liveRounds, setLiveRounds] = useState<OrderRound[]>(rounds ?? []);
  const [isLoading, setIsLoading] = useState<boolean>(!bill || !bill.items?.length);
  const [autoDownloaded, setAutoDownloaded] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;

    const fetchBillDetails = async () => {
      try {
        const [billRes, roundsRes] = await Promise.allSettled([
          getSessionBill(session.id),
          getSessionRounds(session.id),
        ]);

        if (!isMounted) return;

        if (billRes.status === "fulfilled" && billRes.value) {
          setLiveBill(billRes.value);
        }
        if (roundsRes.status === "fulfilled" && Array.isArray(roundsRes.value)) {
          setLiveRounds(roundsRes.value);
        }
      } catch (err) {
        console.error("Failed to load receipt details:", err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    if (!bill || !bill.items?.length) {
      fetchBillDetails();
    } else {
      setIsLoading(false);
    }

    return () => {
      isMounted = false;
    };
  }, [session.id, bill]);

  // Sync props when updated from parent
  useEffect(() => {
    if (rounds && rounds.length > 0) {
      setLiveRounds(rounds);
    }
  }, [rounds]);

  useEffect(() => {
    if (bill && bill.items && bill.items.length > 0) {
      setLiveBill(bill);
    }
  }, [bill]);

  // Auto-download real PDF if requested (e.g. customer clicked "Download Bill (PDF)")
  useEffect(() => {
    if (autoPrint && !isLoading && !autoDownloaded) {
      setAutoDownloaded(true);
      const timer = setTimeout(() => {
        handleDownloadPdf();
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [autoPrint, isLoading, autoDownloaded]);

  // Consolidate ordered items
  const displayItems = useMemo(() => {
    if (liveBill?.items && liveBill.items.length > 0) {
      return liveBill.items;
    }

    if (liveRounds && liveRounds.length > 0) {
      const map = new Map<
        string,
        {
          item_name: string;
          quantity: number;
          unit_price: number;
          line_total: number;
          item_notes?: string | null;
        }
      >();

      for (const r of liveRounds) {
        if (["Draft", "Rejected"].includes(r.status)) continue;
        for (const it of r.items || []) {
          const key = `${it.item_name}_${it.unit_price}`;
          const existing = map.get(key);
          if (existing) {
            existing.quantity += Number(it.quantity || 0);
            existing.line_total += Number(it.line_total || 0);
          } else {
            map.set(key, {
              item_name: it.item_name,
              quantity: Number(it.quantity || 0),
              unit_price: Number(it.unit_price || 0),
              line_total: Number(it.line_total || 0),
              item_notes: it.item_notes,
            });
          }
        }
      }
      return Array.from(map.values());
    }

    return [];
  }, [liveBill, liveRounds]);

  // Restaurant details resolution (DB bill -> session -> explicit props -> tenant public settings)
  const resName =
    liveBill?.restaurant_name ||
    (session as any)?.restaurant_name ||
    restaurantName ||
    restaurantSettings.restaurantName ||
    "Restaurant";
  const resAddress =
    liveBill?.restaurant_address ||
    (session as any)?.restaurant_address ||
    restaurantAddress ||
    restaurantSettings.restaurantAddress ||
    "";
  const resPhone =
    liveBill?.restaurant_phone ||
    (session as any)?.restaurant_phone ||
    restaurantPhone ||
    restaurantSettings.restaurantPhone ||
    "";
  const resGST =
    liveBill?.restaurant_gst ||
    (session as any)?.restaurant_gst ||
    restaurantGST ||
    restaurantSettings.restaurantGST ||
    "";

  // Financial amounts
  const subtotal = liveBill?.subtotal ?? session.subtotal ?? 0;
  const discount = liveBill?.discount_amount ?? session.discount_amount ?? 0;
  const packaging = Number((liveBill as any)?.packaging_charge ?? (session as any)?.packaging_charge ?? 0);
  const tax = liveBill?.tax_amount ?? session.tax_amount ?? 0;
  const cgst = liveBill?.cgst_amount ?? (tax > 0 ? tax / 2 : 0);
  const sgst = liveBill?.sgst_amount ?? (tax > 0 ? tax / 2 : 0);
  const grandTotal = liveBill?.grand_total ?? session.grand_total ?? 0;
  const effectiveTaxRate = Number(liveBill?.tax_rate ?? 0);

  const paymentMethod =
    payment?.payment_method ||
    liveBill?.payment_method ||
    session.payment_method ||
    "Cash";
  const paymentRef =
    payment?.payment_reference ||
    liveBill?.payment_reference ||
    session.payment_reference;
  const paymentStatus = session.payment_status || "Completed";

  const invNo =
    invoiceNumber ||
    liveBill?.session_code ||
    session.session_code ||
    `INV-${session.id.slice(0, 8).toUpperCase()}`;

  const totalQuantity = useMemo(() => {
    return displayItems.reduce((sum, item) => sum + (item.quantity || 0), 0);
  }, [displayItems]);

  const buildPdfData = (): CustomerBillPdfData => ({
    restaurantName: resName,
    restaurantAddress: resAddress,
    restaurantPhone: resPhone,
    restaurantGST: resGST,
    invoiceNo: invNo,
    tableName: session.table_name || "Counter",
    customerName: session.customer_name || "Guest",
    customerPhone: session.customer_phone,
    dateStr: formatDate(session.business_date || session.opened_at),
    timeStr: formatTime(session.payment_confirmed_at || session.closed_at || session.opened_at),
    items: displayItems.map((it) => ({
      item_name: it.item_name,
      quantity: Number(it.quantity || 0),
      unit_price: Number(it.unit_price || 0),
      line_total: Number(it.line_total || Number(it.unit_price || 0) * Number(it.quantity || 0)),
      item_notes: it.item_notes,
    })),
    subtotal: Number(subtotal),
    discount: Number(discount),
    packagingCharge: packaging,
    cgst: Number(cgst),
    sgst: Number(sgst),
    taxTotal: Number(tax),
    effectiveTaxRate: effectiveTaxRate > 0 && effectiveTaxRate < 1 ? effectiveTaxRate * 100 : effectiveTaxRate,
    grandTotal: Number(grandTotal),
    paymentMethod,
    paymentStatus,
    paymentRef: paymentRef || null,
    busyRef: session.busy_invoice_ref || session.busy_sales_order_ref || null,
  });

  const handlePrint = () => {
    printCustomerBillHtml(buildPdfData());
  };

  const handleDownloadPdf = () => {
    try {
      const filename = downloadCustomerBillPdf(buildPdfData());
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      console.error("PDF download failed:", err);
      toast.error("Could not generate PDF. Opening print dialog instead...");
      printCustomerBillHtml(buildPdfData());
    }
  };

  return (
    <div className="space-y-4">
      {/* Receipt Frame (Contrasted background so the white paper slip clearly stands out) */}
      <div className="bg-slate-950 p-3 sm:p-5 rounded-2xl border border-slate-800 shadow-inner flex justify-center">
        {/* Visual Receipt Paper (Physical Thermal Style — ALWAYS pure white paper with pure jet-black ink) */}
        <div
          className="w-full max-w-[380px] p-6 bg-white font-mono text-xs shadow-2xl rounded-lg border border-neutral-300"
          style={{
            backgroundColor: "#ffffff",
            color: "#111827",
          }}
        >
          {/* Restaurant Header */}
          <div className="text-center mb-3">
            <h2
              className="text-base font-bold tracking-tight uppercase"
              style={{ color: "#000000" }}
            >
              {resName}
            </h2>
            {resAddress && (
              <p className="text-[11px]" style={{ color: "#374151" }}>
                {resAddress}
              </p>
            )}
            {resPhone && (
              <p className="text-[11px]" style={{ color: "#374151" }}>
                Tel: {resPhone}
              </p>
            )}
            {resGST && (
              <p className="text-[11px] font-semibold" style={{ color: "#1f2937" }}>
                {resGST}
              </p>
            )}
          </div>

          <div
            className="my-2 border-t-2 border-dashed"
            style={{ borderColor: "#111827" }}
          />

          {/* Tax Invoice Banner */}
          <div
            className="text-center py-0.5 font-bold tracking-wider text-[11px] uppercase"
            style={{ color: "#000000" }}
          >
            *** TAX INVOICE ***
          </div>

          <div
            className="my-2 border-t border-dashed"
            style={{ borderColor: "#6b7280" }}
          />

          {/* Invoice Info */}
          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Invoice No:</span>
              <span className="font-bold" style={{ color: "#000000" }}>
                {invNo}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Table:</span>
              <span className="font-bold" style={{ color: "#000000" }}>
                {session.table_name || "N/A"}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Customer:</span>
              <span className="font-semibold" style={{ color: "#111827" }}>
                {session.customer_name || "Guest"}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Date:</span>
              <span style={{ color: "#111827" }}>
                {formatDate(session.business_date || session.opened_at)}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Time:</span>
              <span style={{ color: "#111827" }}>
                {formatTime(session.opened_at)} -{" "}
                {formatTime(session.closed_at || new Date().toISOString())}
              </span>
            </div>
          </div>

          <div
            className="my-2.5 border-t-2 border-dashed"
            style={{ borderColor: "#111827" }}
          />

          {/* Itemized Table Header */}
          <div
            className="flex justify-between font-bold text-[11px] pb-1 border-b"
            style={{ color: "#000000", borderColor: "#111827" }}
          >
            <span className="flex-1 text-left">ITEM</span>
            <span className="w-10 text-center">QTY</span>
            <span className="w-14 text-right">RATE</span>
            <span className="w-16 text-right">AMOUNT</span>
          </div>

          {/* Itemized Rows */}
          <div className="py-2 space-y-1.5">
            {isLoading ? (
              <div className="py-2">
                <ChefLoader variant="inline" className="!min-h-32 py-2 [&>svg]:w-32" />
              </div>
            ) : displayItems.length > 0 ? (
              displayItems.map((item, idx) => (
                <div key={idx} className="space-y-0.5">
                  <div className="flex justify-between items-start text-[11px]">
                    <span
                      className="flex-1 text-left font-medium leading-tight pr-2"
                      style={{ color: "#111827" }}
                    >
                      {item.item_name}
                    </span>
                    <span
                      className="w-10 text-center font-mono font-semibold"
                      style={{ color: "#111827" }}
                    >
                      {item.quantity}
                    </span>
                    <span
                      className="w-14 text-right font-mono"
                      style={{ color: "#374151" }}
                    >
                      {formatCurrency(item.unit_price, false)}
                    </span>
                    <span
                      className="w-16 text-right font-mono font-bold"
                      style={{ color: "#000000" }}
                    >
                      {formatCurrency(item.line_total, false)}
                    </span>
                  </div>
                  {item.item_notes && (
                    <div
                      className="text-[10px] italic pl-1"
                      style={{ color: "#6b7280" }}
                    >
                      * {item.item_notes}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div
                className="text-center py-2 italic text-[11px]"
                style={{ color: "#6b7280" }}
              >
                No items recorded
              </div>
            )}
          </div>

          <div
            className="my-2 border-t border-dashed"
            style={{ borderColor: "#6b7280" }}
          />

          {/* Totals Breakdown */}
          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Subtotal:</span>
              <span className="font-mono font-bold" style={{ color: "#000000" }}>
                {formatCurrency(subtotal, false)}
              </span>
            </div>

            {discount > 0 && (
              <div
                className="flex justify-between items-center"
                style={{ color: "#047857" }}
              >
                <span className="font-medium">Discount:</span>
                <span className="font-mono font-bold">
                  -{formatCurrency(discount, false)}
                </span>
              </div>
            )}

            <div
              className="flex justify-between items-center"
              style={{ color: "#1f2937" }}
            >
              <span>CGST (2.5%):</span>
              <span className="font-mono font-semibold">
                {formatCurrency(cgst, false)}
              </span>
            </div>

            <div
              className="flex justify-between items-center"
              style={{ color: "#1f2937" }}
            >
              <span>SGST (2.5%):</span>
              <span className="font-mono font-semibold">
                {formatCurrency(sgst, false)}
              </span>
            </div>

            <div
              className="my-2 border-t-2"
              style={{ borderColor: "#000000" }}
            />

            {/* Grand Total */}
            <div
              className="flex justify-between items-center font-bold pt-0.5"
              style={{ color: "#000000" }}
            >
              <span className="text-sm font-extrabold tracking-wide">
                GRAND TOTAL:
              </span>
              <span className="font-mono text-base font-black">
                ₹ {formatCurrency(grandTotal, false)}
              </span>
            </div>
          </div>

          <div
            className="my-2.5 border-t border-dashed"
            style={{ borderColor: "#6b7280" }}
          />

          {/* Payment & Summary Info */}
          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Total Items:</span>
              <span className="font-semibold" style={{ color: "#111827" }}>
                {displayItems.length} (Qty: {totalQuantity})
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Payment Mode:</span>
              <span className="font-bold uppercase" style={{ color: "#000000" }}>
                {paymentMethod}
              </span>
            </div>
            {paymentRef && (
              <div className="flex justify-between items-center">
                <span style={{ color: "#4b5563" }}>Ref / Tran ID:</span>
                <span className="font-mono font-semibold" style={{ color: "#111827" }}>
                  {paymentRef}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center">
              <span style={{ color: "#4b5563" }}>Payment Status:</span>
              <span
                className="font-black uppercase tracking-wide"
                style={{ color: "#047857" }}
              >
                {paymentStatus}
              </span>
            </div>
          </div>

          <div
            className="my-3 border-t-2 border-dashed"
            style={{ borderColor: "#111827" }}
          />

          {/* Footer */}
          <div className="text-center space-y-0.5">
            <p className="font-bold text-xs" style={{ color: "#111827" }}>
              Thank you for dining with us!
            </p>
            <p className="text-[11px]" style={{ color: "#4b5563" }}>
              Please visit again.
            </p>
            {session.busy_sales_order_ref && (
              <p
                className="mt-1 text-[10px] font-mono"
                style={{ color: "#6b7280" }}
              >
                BUSY Voucher Ref: {session.busy_sales_order_ref}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-3">
        <Button
          variant="primary"
          size="md"
          className="flex-1 shadow-md hover:shadow-blue-500/20"
          onClick={handleDownloadPdf}
          leftIcon={<Download className="w-4 h-4" />}
        >
          Download PDF Bill
        </Button>
        <Button
          variant="secondary"
          size="md"
          className="flex-1"
          onClick={handlePrint}
          leftIcon={<Printer className="w-4 h-4" />}
        >
          Print Receipt
        </Button>
      </div>
    </div>
  );
}
