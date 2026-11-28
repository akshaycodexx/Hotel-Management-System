import type { UpiPaymentParams } from "../types/payment";

/**
 * Standard UPI intent URL — works with any UPI-enabled app.
 * Reference: NPCI UPI Linking Spec 1.1
 */
export function buildUpiUrl(params: UpiPaymentParams): string {
  const query = new URLSearchParams({
    pa: params.payeeVpa,
    pn: params.payeeName,
    am: params.amount.toFixed(2),
    cu: "INR",
    tn: params.transactionNote,
    tr: params.transactionRef,
  });
  return `upi://pay?${query.toString()}`;
}

export function buildAppSpecificUrl(
  app: "gpay" | "phonepe" | "paytm" | "bhim",
  params: UpiPaymentParams
): string {
  const query = buildUpiUrl(params).split("?")[1];
  switch (app) {
    case "gpay":    return `tez://upi/pay?${query}`;
    case "phonepe": return `phonepe://pay?${query}`;
    case "paytm":   return `paytmmp://pay?${query}`;
    case "bhim":    return `bhim://upi/pay?${query}`;
  }
}

/**
 * Try to open a UPI app. If not installed, fallback fires after 2s.
 */
export function launchUpiApp(url: string, onFallback?: () => void): void {
  const start = Date.now();
  window.location.href = url;

  if (onFallback) {
    setTimeout(() => {
      if (Date.now() - start < 2500 && document.visibilityState === "visible") {
        onFallback();
      }
    }, 2000);
  }
}

export function buildTransactionNote(
  sessionCode: string,
  tableName?: string
): string {
  const parts = [`Order ${sessionCode}`];
  if (tableName) parts.push(tableName);
  return parts.join(" · ").slice(0, 80);
}