import React, { useState, useCallback } from "react";
import type { DiningSession } from "../../types/session";
import type { PaymentFormData } from "../../types/payment";
import PaymentMethodSelector from "./PaymentMethodSelector";
import BillBreakdown from "./BillBreakdown";
import Button from "../common/Button";
import Input from "../common/Input";
import { validatePaymentAmount } from "../../utils/validators";
import { formatCurrency } from "../../utils/formatters";
import { CreditCard, Send, Smartphone } from "lucide-react";

interface PaymentPanelProps {
  session: DiningSession;
  onConfirmPayment: (data: PaymentFormData) => Promise<void>;
  isProcessing?: boolean;
  initialMethod?: PaymentFormData["payment_method"];
}

export default function PaymentPanel({
  session,
  onConfirmPayment,
  isProcessing = false,
  initialMethod,
}: PaymentPanelProps) {
  const [formData, setFormData] = useState<PaymentFormData>({
    amount_received: session.grand_total,
    payment_method: initialMethod || (session.payment_method as any) || "Cash",
    payment_reference: session.payment_reference || "",
    // Strip the [Customer via XXX] prefix from notes when pre-filling
    notes: (session.payment_notes || "").replace(/^\[Customer via [^\]]+\]\s*/, ""),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleMethodChange = useCallback(
    (method: PaymentFormData["payment_method"]) => {
      setFormData((prev) => ({ ...prev, payment_method: method }));
    },
    []
  );

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();

      const amountValidation = validatePaymentAmount(
        formData.amount_received,
        session.grand_total
      );

      if (!amountValidation.valid) {
        setErrors({
          amount: amountValidation.message || "Invalid amount",
        });
        return;
      }

      setErrors({});
      await onConfirmPayment(formData);
    },
    [formData, session.grand_total, onConfirmPayment]
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Customer submission banner */}
      {(session.payment_status === "Partial" || session.payment_status === "Awaiting Confirmation") && (() => {
        const match = session.payment_notes?.match(/^\[Customer via ([^\]]+)\]/);
        const customerApp = match?.[1];
        return (
          <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/25">
            <div className="flex items-start gap-2">
              <Smartphone className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-300 leading-relaxed">
                <p className="font-semibold text-blue-400 mb-0.5">
                  Customer submitted payment
                </p>
                <p className="text-slate-400">
                  Method: <span className="text-slate-200 font-medium">{session.payment_method}</span>
                  {customerApp && (
                    <> · via <span className="text-slate-200 font-medium">{customerApp}</span></>
                  )}
                  {session.payment_reference && (
                    <> · Ref: <span className="text-slate-200 font-mono">{session.payment_reference}</span></>
                  )}
                </p>
                <p className="text-[10px] text-slate-500 mt-1">
                  Verify the payment and click Confirm below.
                </p>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Bill Breakdown */}
      <BillBreakdown session={session} />
      {/* Payment Method */}
      <PaymentMethodSelector
        selected={formData.payment_method}
        onChange={handleMethodChange}
      />

      {/* Amount */}
      <Input
        label="Amount Received"
        type="number"
        value={String(formData.amount_received)}
        onChange={(e) => {
          setFormData((prev) => ({
            ...prev,
            amount_received: parseFloat(e.target.value) || 0,
          }));
          if (errors.amount) setErrors({});
        }}
        leftIcon={<span className="text-sm font-bold text-slate-400">₹</span>}
        errorText={errors.amount}
        inputSize="lg"
        helperText={`Grand total: ${formatCurrency(session.grand_total)}`}
      />

      {/* Reference */}
      {formData.payment_method !== "Cash" && (
        <Input
          label="Transaction Reference"
          placeholder="Transaction ID or reference number"
          value={formData.payment_reference}
          onChange={(e) =>
            setFormData((prev) => ({
              ...prev,
              payment_reference: e.target.value,
            }))
          }
          leftIcon={<CreditCard className="w-4 h-4" />}
        />
      )}

      {/* Notes */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          Notes (Optional)
        </label>
        <textarea
          value={formData.notes}
          onChange={(e) =>
            setFormData((prev) => ({ ...prev, notes: e.target.value }))
          }
          placeholder="Any additional notes about the payment..."
          rows={2}
          className="w-full bg-slate-800/60 border border-slate-700/60 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-orange-500/60 resize-none transition-all"
          maxLength={300}
        />
      </div>

      {/* Change Due */}
      {formData.amount_received > session.grand_total && (
        <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
          <span className="text-sm text-emerald-400 font-medium">
            Change Due
          </span>
          <span className="text-lg font-bold text-emerald-400">
            {formatCurrency(
              formData.amount_received - session.grand_total
            )}
          </span>
        </div>
      )}

      {/* Submit */}
      <Button
        type="submit"
        variant="success"
        size="lg"
        fullWidth
        isLoading={isProcessing}
        loadingText="Processing Payment..."
        leftIcon={<Send className="w-4 h-4" />}
      >
        Confirm Payment — {formatCurrency(session.grand_total)}
      </Button>
    </form>
  );
}