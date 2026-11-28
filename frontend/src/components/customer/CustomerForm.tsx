import React, { useState, useCallback, useEffect } from "react";
import { User, Phone, ArrowRight, ChefHat, Lock, Sparkles, Clock, CheckCircle2 } from "lucide-react";
import Input from "../common/Input";
import Button from "../common/Button";
import { validateName, validatePhone, normalizePhone } from "../../utils/validators";
import { lookupSession } from "../../api/sessionApi";
import { getCurrentBusinessDate } from "../../utils/formatters";
import type { DiningSession } from "../../types/session";
import CustomerOrderHistoryModal from "./CustomerOrderHistoryModal";

interface CustomerFormProps {
  tableId: string;
  tableName?: string;
  restaurantName?: string;
  onSubmit: (name: string, phone: string) => void;
  isLoading?: boolean;
  isReserved?: boolean;
  reservationName?: string;
  reservationTime?: string;
}

export default function CustomerForm({
  tableId,
  tableName,
  restaurantName,
  onSubmit,
  isLoading = false,
  isReserved = false,
  reservationName,
  reservationTime,
}: CustomerFormProps) {
  const [name, setName] = useState(() => localStorage.getItem("rms_last_customer_name") || "");
  const [phone, setPhone] = useState(() => localStorage.getItem("rms_last_customer_phone") || "");
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [activeSession, setActiveSession] = useState<DiningSession | null>(null);
  const [isCheckingActive, setIsCheckingActive] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  // Check if an active session exists when 10 digits are present
  useEffect(() => {
    let isMounted = true;
    if (phone.length === 10) {
      setIsCheckingActive(true);
      lookupSession({
        phone,
        table_id: tableId,
        business_date: getCurrentBusinessDate(),
      })
        .then((s) => {
          if (isMounted) {
            // ONLY offer Resume if food is actively being prepared/unpaid in the kitchen!
            const hasFoodProcessing = Boolean(
              s &&
              (s.has_processing_food || (s.active_rounds_count && s.active_rounds_count > 0)) &&
              (s.status === "Active" || s.status === "Billed") &&
              s.payment_status !== "Completed"
            );

            if (hasFoodProcessing && s) {
              setActiveSession(s);
              if (s.customer_name && !name) {
                setName(s.customer_name);
              }
            } else {
              setActiveSession(null);
            }
          }
        })
        .catch(() => {
          if (isMounted) setActiveSession(null);
        })
        .finally(() => {
          if (isMounted) setIsCheckingActive(false);
        });
    } else {
      setActiveSession(null);
    }

    return () => {
      isMounted = false;
    };
  }, [phone, tableId]);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();

      const nameResult = validateName(name);
      const phoneResult = validatePhone(phone);

      if (!nameResult.valid || !phoneResult.valid) {
        setErrors({
          name: nameResult.message,
          phone: phoneResult.message,
        });
        return;
      }

      setErrors({});
      const normalizedPhone = normalizePhone(phone);
      localStorage.setItem("rms_last_customer_phone", normalizedPhone);
      localStorage.setItem("rms_last_customer_name", name.trim());
      onSubmit(name.trim(), normalizedPhone);
    },
    [name, phone, onSubmit]
  );

  return (
    <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] px-4">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center mx-auto mb-4 shadow-xl shadow-orange-500/25">
          <ChefHat className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-2xl font-bold text-slate-100 mb-2">
          {restaurantName ? `Welcome to ${restaurantName}!` : "Welcome!"}
        </h1>
        <p className="text-sm text-slate-400">
          You are at{" "}
          <span className="text-orange-400 font-semibold">
            {tableName || `Table ${tableId}`}
          </span>
        </p>
        <p className="text-xs text-slate-500 mt-1">
          {isReserved ? "Please verify your reservation details to proceed" : "Enter your details to start ordering"}
        </p>

        {isReserved && (
          <div className="mt-4 p-4 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 text-left max-w-sm mx-auto shadow-lg shadow-indigo-950/20">
            <div className="flex items-center gap-2 font-bold text-sm text-indigo-300 mb-1">
              <Lock className="w-4 h-4 text-indigo-300 shrink-0" />
              <span>Reserved Table</span>
            </div>
            <p className="text-xs text-indigo-200/90 leading-relaxed">
              This table is reserved for <strong className="text-white font-bold">{reservationName || "a registered guest"}</strong>
              {reservationTime ? ` at ${reservationTime}` : ""}.
            </p>
            <p className="text-[11px] text-indigo-300/80 mt-1.5">
              If this is your booking, enter your name and registered 10-digit mobile number below to claim the table.
            </p>
          </div>
        )}
      </div>

      {/* Form */}
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-5"
      >
        <Input
          label="Your Name"
          placeholder="Enter your full name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
          }}
          leftIcon={<User className="w-4 h-4" />}
          errorText={errors.name}
          isRequired
          inputSize="lg"
          autoFocus
          autoComplete="name"
        />

        <Input
          label="Phone Number"
          placeholder="10-digit mobile number"
          value={phone}
          onChange={(e) => {
            let val = e.target.value.replace(/\D/g, "");
            // Handle paste with +91 or leading 0
            if (val.length > 10 && val.startsWith("91")) {
              val = val.slice(2);
            } else if (val.length > 10 && val.startsWith("0")) {
              val = val.slice(1);
            }
            // Strict 10-digit limit
            val = val.slice(0, 10);
            setPhone(val);
            if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
          }}
          leftIcon={<Phone className="w-4 h-4" />}
          rightElement={
            phone.length > 0 ? (
              <span
                className={`text-[11px] font-mono font-medium px-1.5 py-0.5 rounded ${phone.length === 10
                    ? "text-emerald-500 font-bold bg-emerald-500/10"
                    : "text-slate-400 bg-slate-700/40"
                  }`}
              >
                {phone.length}/10
              </span>
            ) : undefined
          }
          errorText={errors.phone}
          isRequired
          inputSize="lg"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          maxLength={10}
        />

        {/* Active Session Notification Card */}
        {activeSession && (
          <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 shadow-lg shadow-emerald-950/20 text-left space-y-1.5 animate-fadeIn">
            <div className="flex items-center gap-2 font-bold text-xs text-emerald-300">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Food Cooking in Kitchen!</span>
            </div>
            <p className="text-xs text-slate-200">
              Table: <strong className="text-white font-bold">{activeSession.table_name || `Table ${activeSession.table_id}`}</strong>
              {" · "}Code: <span className="font-mono text-emerald-300">{activeSession.session_code}</span>
            </p>
            <p className="text-[11px] text-emerald-300/90 leading-relaxed">
              You have an active ongoing order in preparation. Click &quot;Resume Active Order&quot; below to continue your meal without losing items!
            </p>
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isLoading}
          loadingText={
            isReserved
              ? "Verifying reservation..."
              : activeSession
              ? "Resuming your order..."
              : "Setting up your session..."
          }
          rightIcon={<ArrowRight className="w-4 h-4" />}
        >
          {isReserved
            ? "Claim Table & Start Ordering"
            : activeSession
            ? "Resume Active Order"
            : "Start Ordering"}
        </Button>

        {/* View Past Orders Button */}
        <button
          type="button"
          onClick={() => setIsHistoryModalOpen(true)}
          className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Clock className="w-3.5 h-3.5 text-orange-400" />
          <span>View Past Orders & History</span>
        </button>

        <p className="text-[11px] text-slate-500 text-center leading-relaxed">
          Your details are used to manage your dining session.
          We do not share your information.
        </p>
      </form>

      {/* Customer Order History Modal */}
      <CustomerOrderHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        phone={phone}
        tableId={tableId}
        onSelectActiveSession={(_sid, targetTid) => {
          setIsHistoryModalOpen(false);
          const normalizedPhone = normalizePhone(phone);
          if (name.trim() && normalizedPhone) {
            onSubmit(name.trim(), normalizedPhone);
          }
        }}
      />
    </div>
  );
}