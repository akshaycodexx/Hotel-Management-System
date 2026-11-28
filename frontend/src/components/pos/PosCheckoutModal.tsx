import { useState, useEffect, useMemo } from "react";
import Modal from "../common/Modal";
import type { PosPaymentMethod, PosPaymentLegInput } from "../../api/posApi";
import { formatCurrency } from "../../utils/formatters";
import { Banknote, Smartphone, CreditCard, CheckCircle2, Loader2, Split } from "lucide-react";
import { clsx } from "clsx";

interface PosCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  grandTotal: number;
  title: string;
  subtitle?: string;
  isProcessing: boolean;
  initialMode?: "single" | "split";
  initialMethod?: PosPaymentMethod;
  initialReference?: string;
  onConfirm: (payload: {
    payments?: PosPaymentLegInput[];
    payment_method?: PosPaymentMethod;
    amount_received?: number;
    payment_reference?: string;
  }) => void;
}

const METHODS: Array<{ id: PosPaymentMethod; label: string; icon: React.ReactNode }> = [
  { id: "Cash", label: "Cash", icon: <Banknote className="w-4 h-4" /> },
  { id: "UPI", label: "UPI", icon: <Smartphone className="w-4 h-4" /> },
  { id: "Card", label: "Card", icon: <CreditCard className="w-4 h-4" /> },
];

export default function PosCheckoutModal({
  isOpen,
  onClose,
  grandTotal,
  title,
  subtitle,
  isProcessing,
  initialMode = "single",
  initialMethod,
  initialReference,
  onConfirm,
}: PosCheckoutModalProps) {
  const [checkoutMode, setCheckoutMode] = useState<"single" | "split">("single");

  // Single Pay State
  const [singleMethod, setSingleMethod] = useState<PosPaymentMethod>("Cash");
  const [cashTendered, setCashTendered] = useState<string>("");
  const [reference, setReference] = useState<string>("");

  // Split Pay State (amounts allocated to each mode)
  const [splitCash, setSplitCash] = useState<string>("");
  const [splitCashTendered, setSplitCashTendered] = useState<string>("");
  const [splitUpi, setSplitUpi] = useState<string>("");
  const [splitUpiRef, setSplitUpiRef] = useState<string>("");
  const [splitCard, setSplitCard] = useState<string>("");
  const [splitCardRef, setSplitCardRef] = useState<string>("");

  useEffect(() => {
    if (isOpen) {
      setCheckoutMode(initialMode);
      setSingleMethod(initialMethod || "Cash");
      setCashTendered(grandTotal > 0 ? grandTotal.toFixed(2) : "0");
      setReference(initialReference || "");

      // Initialize split mode with full amount on cash or empty
      setSplitCash(grandTotal > 0 ? grandTotal.toFixed(2) : "");
      setSplitCashTendered(grandTotal > 0 ? grandTotal.toFixed(2) : "");
      setSplitUpi("");
      setSplitUpiRef("");
      setSplitCard("");
      setSplitCardRef("");
    }
  }, [isOpen, grandTotal, initialMode, initialMethod, initialReference]);

  // Single Pay Calculations
  const parsedSingleTender = parseFloat(cashTendered) || 0;
  const singleChangeDue =
    singleMethod === "Cash"
      ? Math.max(0, Math.round((parsedSingleTender - grandTotal) * 100) / 100)
      : 0;
  const canSubmitSingle = singleMethod === "Cash" ? parsedSingleTender + 0.01 >= grandTotal : true;

  // Split Pay Calculations
  const amtCash = Math.max(0, parseFloat(splitCash) || 0);
  const amtUpi = Math.max(0, parseFloat(splitUpi) || 0);
  const amtCard = Math.max(0, parseFloat(splitCard) || 0);
  const totalAllocated = Math.round((amtCash + amtUpi + amtCard) * 100) / 100;
  const remainingToAllocate = Math.round((grandTotal - totalAllocated) * 100) / 100;

  const parsedSplitCashTender = parseFloat(splitCashTendered) || 0;
  const splitCashChangeDue =
    amtCash > 0
      ? Math.max(0, Math.round((parsedSplitCashTender - amtCash) * 100) / 100)
      : 0;

  const canSubmitSplit =
    Math.abs(remainingToAllocate) <= 0.01 &&
    totalAllocated > 0 &&
    (amtCash === 0 || parsedSplitCashTender + 0.01 >= amtCash);

  // Quick fill remaining balance into a specific method
  const handleFillRemaining = (method: PosPaymentMethod) => {
    const curCash = method === "Cash" ? 0 : amtCash;
    const curUpi = method === "UPI" ? 0 : amtUpi;
    const curCard = method === "Card" ? 0 : amtCard;
    const needed = Math.max(0, Math.round((grandTotal - (curCash + curUpi + curCard)) * 100) / 100);
    const valStr = needed > 0 ? needed.toFixed(2) : "";

    if (method === "Cash") {
      setSplitCash(valStr);
      setSplitCashTendered(valStr);
    } else if (method === "UPI") {
      setSplitUpi(valStr);
    } else if (method === "Card") {
      setSplitCard(valStr);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing) return;

    if (checkoutMode === "single") {
      if (!canSubmitSingle) return;
      onConfirm({
        payment_method: singleMethod,
        amount_received: singleMethod === "Cash" ? parsedSingleTender : grandTotal,
        payment_reference: reference.trim() || undefined,
      });
    } else {
      if (!canSubmitSplit) return;
      const legs: PosPaymentLegInput[] = [];
      if (amtCash > 0) {
        legs.push({
          method: "Cash",
          amount: amtCash,
          reference: parsedSplitCashTender > amtCash ? `Tendered: ₹${parsedSplitCashTender}` : undefined,
        });
      }
      if (amtUpi > 0) {
        legs.push({
          method: "UPI",
          amount: amtUpi,
          reference: splitUpiRef.trim() || undefined,
        });
      }
      if (amtCard > 0) {
        legs.push({
          method: "Card",
          amount: amtCard,
          reference: splitCardRef.trim() || undefined,
        });
      }

      onConfirm({
        payments: legs,
      });
    }
  };

  const quickCashValues = useMemo(() => {
    return Array.from(
      new Set([
        Math.ceil(grandTotal),
        Math.ceil(grandTotal / 50) * 50,
        Math.ceil(grandTotal / 100) * 100,
        500,
        1000,
        2000,
      ])
    )
      .filter((v) => v >= grandTotal && v > 0)
      .sort((a, b) => a - b)
      .slice(0, 5);
  }, [grandTotal]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} description={subtitle} size="md">
      <form onSubmit={handleSubmit} className="pos-terminal-root space-y-4" data-pos-root>
        {/* Total Payable Banner */}
        <div className="rounded-2xl bg-gradient-to-br from-[#2563eb] to-[#1d4ed8] p-4 text-white shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-blue-100 font-medium">Amount Payable</p>
              <p className="text-3xl font-extrabold tracking-tight tabular-nums mt-0.5">
                {formatCurrency(grandTotal)}
              </p>
            </div>

            {/* Mode Switcher Pill */}
            <div className="inline-flex items-center p-1 rounded-xl bg-white/15 backdrop-blur-xs border border-white/20">
              <button
                type="button"
                onClick={() => setCheckoutMode("single")}
                className={clsx(
                  "px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  checkoutMode === "single"
                    ? "bg-white text-blue-700 shadow-xs"
                    : "text-white/80 hover:text-white"
                )}
              >
                Single Pay
              </button>
              <button
                type="button"
                onClick={() => setCheckoutMode("split")}
                className={clsx(
                  "inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  checkoutMode === "split"
                    ? "bg-white text-blue-700 shadow-xs"
                    : "text-white/80 hover:text-white"
                )}
              >
                <Split className="w-3 h-3" />
                <span>Split Pay</span>
              </button>
            </div>
          </div>
        </div>

        {/* Customer Mobile UPI Notification */}
        {initialReference && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <p className="font-bold">Customer Submitted Mobile UPI</p>
                <p className="text-[11px] text-blue-700">
                  Ref / Txn ID: <span className="font-mono font-bold">{initialReference}</span>
                </p>
              </div>
            </div>
            <span className="text-[10px] bg-blue-200 text-blue-950 px-2 py-0.5 rounded-full font-extrabold uppercase tracking-wide">
              Verify & Settle
            </span>
          </div>
        )}

        {/* ─── SINGLE PAYMENT MODE ─── */}
        {checkoutMode === "single" ? (
          <div className="space-y-4">
            {/* Payment Mode Selector */}
            <div className="grid grid-cols-3 gap-2.5">
              {METHODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSingleMethod(m.id)}
                  className={clsx(
                    "flex flex-col items-center justify-center gap-1.5 py-3 rounded-xl border text-xs font-bold transition-all cursor-pointer",
                    singleMethod === m.id
                      ? "bg-blue-50 border-blue-600 text-blue-600 shadow-xs ring-2 ring-blue-500/20"
                      : "bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                  )}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            {/* Cash Tender + Auto Change Calculator */}
            {singleMethod === "Cash" ? (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Cash Received from Guest (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={cashTendered}
                    onChange={(e) => setCashTendered(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-lg font-bold tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                    autoFocus
                  />
                </div>

                {quickCashValues.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {quickCashValues.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashTendered(String(amt))}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 hover:border-blue-500 hover:text-blue-600 transition-colors cursor-pointer"
                      >
                        ₹{amt}
                      </button>
                    ))}
                  </div>
                )}

                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-800">
                    Change to Return
                  </span>
                  <span className="text-lg font-extrabold text-emerald-700 tabular-nums">
                    {formatCurrency(singleChangeDue)}
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {singleMethod} Transaction / UTR Reference (Optional)
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder={singleMethod === "UPI" ? "e.g. UPI/432198..." : "Last 4 digits / auth code"}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>
            )}
          </div>
        ) : (
          /* ─── SPLIT PAYMENT MODE ─── */
          <div className="space-y-3.5">
            {/* Split Progress & Balance Warning */}
            <div
              className={clsx(
                "p-3 rounded-xl border flex items-center justify-between text-xs font-bold",
                Math.abs(remainingToAllocate) <= 0.01
                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                  : remainingToAllocate > 0
                    ? "bg-amber-50 border-amber-300 text-amber-800"
                    : "bg-rose-50 border-rose-300 text-rose-800"
              )}
            >
              <div>
                <span className="block text-[11px] font-semibold opacity-75">Allocated</span>
                <span className="text-sm font-extrabold tabular-nums">{formatCurrency(totalAllocated)}</span>
              </div>
              <div className="text-right">
                <span className="block text-[11px] font-semibold opacity-75">
                  {remainingToAllocate > 0 ? "Remaining Unpaid" : remainingToAllocate < 0 ? "Over-Allocated" : "Balanced"}
                </span>
                <span className="text-sm font-extrabold tabular-nums">
                  {Math.abs(remainingToAllocate) <= 0.01
                    ? "✓ Exact Total"
                    : formatCurrency(Math.abs(remainingToAllocate))}
                </span>
              </div>
            </div>

            {/* Cash Leg */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Banknote className="w-4 h-4 text-emerald-600" />
                  <span>Cash Amount (₹)</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleFillRemaining("Cash")}
                  className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  Fill Remaining
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="Cash part"
                    value={splitCash}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSplitCash(val);
                      setSplitCashTendered(val);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm font-bold tabular-nums focus:outline-none focus:border-blue-600"
                  />
                  <span className="text-[10px] text-slate-500 font-medium">Split Bill Amount</span>
                </div>
                <div>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="Received"
                    value={splitCashTendered}
                    onChange={(e) => setSplitCashTendered(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm font-bold tabular-nums focus:outline-none focus:border-blue-600"
                  />
                  <span className="text-[10px] text-slate-500 font-medium">
                    {splitCashChangeDue > 0 ? (
                      <span className="text-emerald-700 font-bold">Return ₹{splitCashChangeDue.toFixed(2)}</span>
                    ) : (
                      "Cash Tendered"
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* UPI Leg */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  <span>UPI Amount (₹)</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleFillRemaining("UPI")}
                  className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  Fill Remaining
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="0.00"
                    value={splitUpi}
                    onChange={(e) => setSplitUpi(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm font-bold tabular-nums focus:outline-none focus:border-blue-600"
                  />
                  <span className="text-[10px] text-slate-500 font-medium">UPI Amount</span>
                </div>
                <div>
                  <input
                    type="text"
                    placeholder="UPI Ref / UTR"
                    value={splitUpiRef}
                    onChange={(e) => setSplitUpiRef(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-blue-600"
                  />
                  <span className="text-[10px] text-slate-500 font-medium">Reference (Optional)</span>
                </div>
              </div>
            </div>

            {/* Card Leg */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <CreditCard className="w-4 h-4 text-violet-600" />
                  <span>Card / POS Machine (₹)</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleFillRemaining("Card")}
                  className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  Fill Remaining
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="0.00"
                    value={splitCard}
                    onChange={(e) => setSplitCard(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm font-bold tabular-nums focus:outline-none focus:border-blue-600"
                  />
                  <span className="text-[10px] text-slate-500 font-medium">Card Amount</span>
                </div>
                <div>
                  <input
                    type="text"
                    placeholder="Last 4 digits / Auth"
                    value={splitCardRef}
                    onChange={(e) => setSplitCardRef(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-blue-600"
                  />
                  <span className="text-[10px] text-slate-500 font-medium">Auth Code (Optional)</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={checkoutMode === "single" ? (!canSubmitSingle || isProcessing) : (!canSubmitSplit || isProcessing)}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-45 text-white text-sm font-bold shadow-md shadow-blue-600/25 transition-all cursor-pointer"
          >
            {isProcessing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>
              {checkoutMode === "single"
                ? `Collect ${formatCurrency(grandTotal)}`
                : Math.abs(remainingToAllocate) <= 0.01
                  ? `Collect Split ${formatCurrency(grandTotal)}`
                  : `Allocate Full ${formatCurrency(grandTotal)}`}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
