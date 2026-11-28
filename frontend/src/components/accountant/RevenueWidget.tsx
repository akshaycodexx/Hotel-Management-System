import React, { useState, useEffect, useCallback } from "react";
import { getPaymentSummary } from "../../api/paymentApi";
import { formatCurrency } from "../../utils/formatters";
import { onLiveEvent } from "../../utils/liveSync";
import Card from "../common/Card";
import ChefLoader from "../ChefLoader";
import {
  DollarSign, Banknote, CreditCard, Smartphone,
} from "lucide-react";

interface RevenueWidgetProps {
  refreshTrigger?: any;
}

export default function RevenueWidget({ refreshTrigger }: RevenueWidgetProps = {}) {
  const [summary, setSummary] = useState<{
    date: string;
    total_collected: number;
    total_waived: number;
    total_refunded: number;
    by_method: Record<string, { count: number; amount: number }>;
    session_count: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchSummary = useCallback(async () => {
    try {
      const today = new Date().toLocaleDateString("sv-SE");
      const data = await getPaymentSummary(today);
      setSummary(data);
    } catch {
      console.warn("Failed to fetch revenue summary");
    } finally {
      setIsLoading(false);
    }
  }, []);

  // 1. Initial fetch & when refreshTrigger changes
  useEffect(() => {
    fetchSummary();
  }, [fetchSummary, refreshTrigger]);

  // 2. Auto-polling interval every 4 seconds for live revenue updates
  useEffect(() => {
    const timer = setInterval(() => {
      fetchSummary();
    }, 4000);
    return () => clearInterval(timer);
  }, [fetchSummary]);

  // 3. Listen to live sync events and tab focus
  useEffect(() => {
    const unsubPayment = onLiveEvent("PAYMENT_COMPLETED", fetchSummary);
    const unsubTables = onLiveEvent("TABLES_UPDATED", fetchSummary);
    const unsubSession = onLiveEvent("SESSION_UPDATED", fetchSummary);

    const handleFocus = () => fetchSummary();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchSummary();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      unsubPayment();
      unsubTables();
      unsubSession();
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchSummary]);

  if (isLoading) {
    return (
      <Card>
        <div className="flex items-center justify-center h-36">
          <ChefLoader variant="inline" className="!min-h-0 py-2 [&>svg]:w-36" />
        </div>
      </Card>
    );
  }

  if (!summary) return null;

  const methodIcons: Record<string, React.ReactNode> = {
    Cash: <Banknote className="w-3.5 h-3.5" />,
    Card: <CreditCard className="w-3.5 h-3.5" />,
    UPI: <Smartphone className="w-3.5 h-3.5" />,
  };

  return (
    <Card padding="md">
      {/* Header */}
      <Card.Header
        icon={<DollarSign className="w-4 h-4" />}
        description="Today's collection summary"
      >
        Today's Revenue
      </Card.Header>

      <Card.Body>
        {/* Total Revenue */}
        <div className="text-center py-3">
          <p className="text-3xl font-bold gradient-text">
            {formatCurrency(summary.total_collected)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            from {summary.session_count} sessions
          </p>
        </div>

        {/* Breakdown by Method */}
        <div className="space-y-2 mt-3">
          {Object.entries(summary.by_method).map(
            ([method, { count, amount }]) => (
              <div
                key={method}
                className="flex items-center justify-between p-2 rounded-lg bg-slate-700/30"
              >
                <div className="flex items-center gap-2 text-sm text-slate-300">
                  <span className="text-slate-500">
                    {methodIcons[method] || (
                      <DollarSign className="w-3.5 h-3.5" />
                    )}
                  </span>
                  {method}
                  <span className="text-[10px] text-slate-500">
                    ({count})
                  </span>
                </div>
                <span className="text-sm font-semibold text-slate-200">
                  {formatCurrency(amount)}
                </span>
              </div>
            )
          )}
        </div>

        {/* Waived & Refunded */}
        {(summary.total_waived > 0 || summary.total_refunded > 0) && (
          <div className="mt-3 pt-3 border-t border-slate-700/30 space-y-1">
            {summary.total_waived > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-purple-400">Waived</span>
                <span className="text-purple-400">
                  {formatCurrency(summary.total_waived)}
                </span>
              </div>
            )}
            {summary.total_refunded > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-red-400">Refunded</span>
                <span className="text-red-400">
                  {formatCurrency(summary.total_refunded)}
                </span>
              </div>
            )}
          </div>
        )}
      </Card.Body>
    </Card>
  );
}