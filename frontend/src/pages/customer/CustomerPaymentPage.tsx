import React, { useState, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAppSelector } from "../../store/hooks";
import Button from "../../components/common/Button";
import Card from "../../components/common/Card";
import ChefLoader from "../../components/ChefLoader";
import { useNotification } from "../../hooks/useNotification";
import { submitCustomerPayment } from "../../api/paymentApi";
import type { CustomerPaymentMethod } from "../../types/payment";
import {
    buildAppSpecificUrl,
    buildTransactionNote,
    buildUpiUrl,
    launchUpiApp,
} from "../../utils/upi";
import { formatCurrency } from "../../utils/formatters";
import { useRestaurantSettings } from "../../hooks/useRestaurantSettings";
import { useDiningSession } from "../../hooks/useDiningSession";
import { useLiveSync } from "../../utils/liveSync";
import QRCode from "qrcode";
import {
    ArrowLeft, Smartphone, QrCode, CreditCard, Banknote,
    CheckCircle2, Loader2, ChevronRight, ShieldCheck, Copy, Check,
    Receipt,
} from "lucide-react";
import { clsx } from "clsx";

// TODO: fetch from app_settings later
const PAYEE_VPA = import.meta.env.VITE_PAYEE_VPA || "restaurant@paytm";
const PAYEE_NAME = import.meta.env.VITE_PAYEE_NAME || "Restaurant Name";

type Phase = "select" | "processing" | "confirm";

// ─── Type-safe method definitions ─────────────────────────────
type UpiMethod = {
    id: CustomerPaymentMethod;
    label: string;
    color: string;
    logo: string;
    group: "upi";
};

type OtherMethod = {
    id: CustomerPaymentMethod;
    label: string;
    color: string;
    icon: React.ReactNode;
    desc: string;
    group: "other";
};

type PaymentMethodConfig = UpiMethod | OtherMethod;

const METHODS: PaymentMethodConfig[] = [
    { id: "upi_gpay", label: "Google Pay", color: "bg-blue-500", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f2/Google_Pay_Logo.svg/512px-Google_Pay_Logo.svg.png", group: "upi" },
    { id: "upi_phonepe", label: "PhonePe", color: "bg-purple-600", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/7/71/PhonePe_Logo.svg/512px-PhonePe_Logo.svg.png", group: "upi" },
    { id: "upi_paytm", label: "Paytm", color: "bg-blue-400", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/2/24/Paytm_Logo_%28standalone%29.svg/512px-Paytm_Logo_%28standalone%29.svg.png", group: "upi" },
    { id: "upi_bhim", label: "BHIM", color: "bg-emerald-600", logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/5/5c/BHIM_SVG_Logo.svg/512px-BHIM_SVG_Logo.svg.png", group: "upi" },
    { id: "qr_scan", label: "Scan QR Code", color: "bg-slate-600", icon: <QrCode className="w-6 h-6" />, desc: "Scan with any UPI app", group: "other" },
    { id: "card", label: "Debit / Credit Card", color: "bg-indigo-500", icon: <CreditCard className="w-6 h-6" />, desc: "Waiter will bring POS machine", group: "other" },
    { id: "cash", label: "Cash", color: "bg-amber-600", icon: <Banknote className="w-6 h-6" />, desc: "Pay at counter or to waiter", group: "other" },
];

export default function CustomerPaymentPage() {
    const { tableId } = useParams<{ tableId: string }>();
    const navigate = useNavigate();
    const { notifySuccess, notifyError } = useNotification();

    const session = useAppSelector((s) => s.session.currentSession);
    const amount = Number(session?.grand_total ?? 0);
    const { settings, restaurantName } = useRestaurantSettings();

    const payeeName =
        (session as any)?.restaurant_name ||
        settings?.upi_payee_name ||
        restaurantName ||
        PAYEE_NAME;
    const payeeVpa = settings?.upi_id || PAYEE_VPA;
    const { refreshSession } = useDiningSession();

    // Instant sync when accountant accepts payment
    useLiveSync(["PAYMENT_COMPLETED", "SESSION_UPDATED"], (_event, payload) => {
        if (!session?.id) return;
        if (!payload?.sessionId || payload.sessionId === session.id) {
            refreshSession();
        }
    });

    // Auto-redirect to landing if logged out, or to bill page if payment is completed
    React.useEffect(() => {
        if (!session && tableId) {
            navigate(`/table/${tableId}`, { replace: true });
            return;
        }
        if (session?.payment_status === "Completed" || session?.status === "Closed") {
            navigate(`/table/${tableId}/bill`, { replace: true });
        }
    }, [session, session?.payment_status, session?.status, tableId, navigate]);

    const [selectedMethod, setSelectedMethod] = useState<CustomerPaymentMethod | null>(null);
    const [phase, setPhase] = useState<Phase>("select");
    const [qrDataUrl, setQrDataUrl] = useState<string>("");
    const [txnRef, setTxnRef] = useState("");
    const [copied, setCopied] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const upiParams = useMemo(() => ({
        payeeVpa,
        payeeName,
        amount,
        transactionNote: buildTransactionNote(
            session?.session_code ?? "N/A",
            session?.table_name
        ),
        transactionRef: session?.session_code ?? `SESSION-${Date.now()}`,
    }), [amount, session, payeeVpa, payeeName]);

    // ─── Select method ─────────────────────────────────────────
    const handleSelect = async (method: CustomerPaymentMethod) => {
        setSelectedMethod(method);

        if (method.startsWith("upi_")) {
            setPhase("processing");
            const app = method.replace("upi_", "") as "gpay" | "phonepe" | "paytm" | "bhim";
            const url = buildAppSpecificUrl(app, upiParams);

            launchUpiApp(url, () => {
                notifyError(
                    `${METHODS.find(m => m.id === method)?.label} not installed`,
                    "Please scan the QR code or pick another method."
                );
                setPhase("select");
                setSelectedMethod(null);
            });

            setTimeout(() => setPhase("confirm"), 3000);
            return;
        }

        if (method === "qr_scan") {
            const upiUrl = buildUpiUrl(upiParams);
            const qr = await QRCode.toDataURL(upiUrl, {
                width: 320,
                margin: 2,
                color: { dark: "#0f172a", light: "#ffffff" },
            });
            setQrDataUrl(qr);
            setPhase("confirm");
            return;
        }

        setPhase("confirm");
    };

    // ─── Submit to backend ─────────────────────────────────────
    const handleConfirm = async () => {
        if (!session?.id || !selectedMethod) return;
        setIsSubmitting(true);
        try {
            await submitCustomerPayment(session.id, {
                method: selectedMethod,
                amount,
                reference: txnRef.trim() || undefined,
            });
            notifySuccess(
                "Payment Submitted",
                "Waiting for billing desk verification."
            );
            navigate(`/table/${tableId}/bill`, { replace: true });
        } catch (err: any) {
            notifyError("Submission Failed", err.message || "Please try again");
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleCopyVpa = () => {
        navigator.clipboard.writeText(payeeVpa);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    };

    // ─── Guards ────────────────────────────────────────────────
    if (!session) return <ChefLoader />;

    if (session.payment_status === "Completed" || session.status === "Closed") {
        return (
            <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950">
                <Card padding="lg" className="max-w-md w-full text-center border-emerald-500/30 bg-slate-900/90 shadow-2xl">
                    <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4 shadow-inner">
                        <CheckCircle2 className="w-9 h-9 text-emerald-400" />
                    </div>
                    <h2 className="text-xl font-bold text-slate-100 mb-1">Payment Completed ✅</h2>
                    <p className="text-sm text-emerald-400 font-semibold mb-2">
                        {formatCurrency(amount)} Received & Verified
                    </p>
                    <p className="text-xs text-slate-400 mb-6">
                        Thank you for dining with us! Your tax invoice is ready.
                    </p>
                    <div className="space-y-2.5">
                        <Button
                            variant="primary"
                            fullWidth
                            size="lg"
                            onClick={() => navigate(`/table/${tableId}/bill?showReceipt=true`)}
                            leftIcon={<Receipt className="w-4 h-4" />}
                            className="!bg-emerald-600 hover:!bg-emerald-500 text-white font-semibold shadow-md shadow-emerald-600/20"
                        >
                            View & Download Bill
                        </Button>
                        <Button
                            variant="ghost"
                            fullWidth
                            size="sm"
                            onClick={() => navigate(`/table/${tableId}/menu`)}
                            className="text-slate-400 hover:text-slate-200"
                        >
                            Back to Menu
                        </Button>
                    </div>
                </Card>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-950 pb-24">
            {/* Sticky Header */}
            <div className="sticky top-0 z-30 bg-slate-950/80 backdrop-blur-xl border-b border-slate-800/60">
                <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-3">
                    <button
                        onClick={() => navigate(-1)}
                        className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-800/60"
                    >
                        <ArrowLeft className="w-4 h-4 text-slate-300" />
                    </button>
                    <div className="flex-1">
                        <h1 className="text-base font-bold text-slate-100">Payment</h1>
                        <p className="text-[10px] text-slate-500">{session.session_code}</p>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-emerald-400 px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25">
                        <ShieldCheck className="w-3 h-3" />
                        Secure
                    </div>
                </div>
            </div>

            <div className="max-w-lg mx-auto px-4 pt-6 space-y-5">
                {/* Amount Card */}
                <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-orange-500 to-amber-600 p-6 text-white shadow-xl">
                    <div className="absolute -right-10 -top-10 w-40 h-40 bg-white/10 rounded-full blur-2xl" />
                    <div className="relative">
                        <p className="text-xs uppercase tracking-widest text-white/70 font-medium mb-2">
                            Amount to Pay
                        </p>
                        <p className="text-4xl font-bold tracking-tight">
                            {formatCurrency(amount)}
                        </p>
                        <div className="mt-4 pt-4 border-t border-white/20 flex items-center justify-between">
                            <div>
                                <p className="text-[10px] text-white/60 uppercase">To</p>
                                <p className="text-sm font-semibold">{payeeName}</p>
                            </div>
                            <button
                                onClick={handleCopyVpa}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-mono transition-colors"
                            >
                                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                {payeeVpa}
                            </button>
                        </div>
                    </div>
                </div>

                {/* ═══ PHASE: SELECT ═══ */}
                {phase === "select" && (
                    <>
                        <div>
                            <div className="flex items-center gap-2 mb-3">
                                <Smartphone className="w-4 h-4 text-orange-400" />
                                <h2 className="text-sm font-bold text-slate-200">Pay with UPI App</h2>
                                <span className="text-[10px] text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20">
                                    INSTANT
                                </span>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                {METHODS.filter((m): m is UpiMethod => m.group === "upi").map((m) => (
                                    <button
                                        key={m.id}
                                        onClick={() => handleSelect(m.id)}
                                        className="group relative p-4 rounded-2xl bg-slate-900/60 border border-slate-700/40 hover:border-orange-500/40 hover:bg-slate-800/60 transition-all text-left"
                                    >
                                        <div className={clsx("w-11 h-11 rounded-xl flex items-center justify-center mb-3 overflow-hidden", m.color)}>
                                            <img
                                                src={m.logo}
                                                alt={m.label}
                                                className="w-8 h-8 object-contain"
                                                onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                                            />
                                        </div>
                                        <p className="text-sm font-semibold text-slate-100">{m.label}</p>
                                        <p className="text-[10px] text-slate-500 mt-0.5">Tap to open app</p>
                                        <ChevronRight className="absolute top-4 right-4 w-4 h-4 text-slate-600 group-hover:text-orange-400 transition-colors" />
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <div className="flex items-center gap-2 mb-3">
                                <CreditCard className="w-4 h-4 text-orange-400" />
                                <h2 className="text-sm font-bold text-slate-200">Other Methods</h2>
                            </div>
                            <div className="space-y-2">
                                {METHODS.filter((m): m is OtherMethod => m.group === "other").map((m) => (
                                    <button
                                        key={m.id}
                                        onClick={() => handleSelect(m.id)}
                                        className="group w-full flex items-center gap-4 p-4 rounded-2xl bg-slate-900/60 border border-slate-700/40 hover:border-orange-500/40 hover:bg-slate-800/60 transition-all text-left"
                                    >
                                        <div className={clsx("w-11 h-11 rounded-xl flex items-center justify-center text-white", m.color)}>
                                            {m.icon}
                                        </div>
                                        <div className="flex-1">
                                            <p className="text-sm font-semibold text-slate-100">{m.label}</p>
                                            <p className="text-[10px] text-slate-500 mt-0.5">{m.desc}</p>
                                        </div>
                                        <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-orange-400 transition-colors" />
                                    </button>
                                ))}
                            </div>
                        </div>
                    </>
                )}

                {/* ═══ PHASE: PROCESSING ═══ */}
                {phase === "processing" && (
                    <div className="py-20 text-center space-y-4">
                        <Loader2 className="w-16 h-16 text-orange-400 animate-spin mx-auto" />
                        <h3 className="text-lg font-bold text-slate-100">Opening Payment App…</h3>
                        <p className="text-xs text-slate-500 max-w-xs mx-auto">
                            Complete the payment in your app, then return here to confirm.
                        </p>
                        <Button variant="outline" size="sm" onClick={() => setPhase("select")}>
                            Cancel
                        </Button>
                    </div>
                )}

                {/* ═══ PHASE: CONFIRM ═══ */}
                {phase === "confirm" && selectedMethod && (
                    <div className="space-y-4">
                        {selectedMethod === "qr_scan" && qrDataUrl && (
                            <Card padding="lg" className="text-center">
                                <h3 className="text-sm font-bold text-slate-200 mb-1">Scan with any UPI app</h3>
                                <p className="text-[10px] text-slate-500 mb-4">GPay, PhonePe, Paytm, BHIM, or bank apps</p>
                                <div className="bg-white p-4 rounded-2xl inline-block mx-auto">
                                    <img src={qrDataUrl} alt="Payment QR" className="w-64 h-64" />
                                </div>
                                <div className="mt-4 p-3 rounded-lg bg-slate-800/40 border border-slate-700/30">
                                    <p className="text-[10px] text-slate-500 uppercase mb-1">Amount</p>
                                    <p className="text-2xl font-bold text-orange-400">{formatCurrency(amount)}</p>
                                </div>
                            </Card>
                        )}

                        {selectedMethod === "card" && (
                            <Card padding="lg">
                                <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 flex items-center justify-center mx-auto mb-4">
                                    <CreditCard className="w-7 h-7 text-indigo-400" />
                                </div>
                                <h3 className="text-lg font-bold text-slate-100 text-center mb-2">Card Payment</h3>
                                <p className="text-sm text-slate-400 text-center mb-4">
                                    Please wait — the waiter will bring the POS machine to your table.
                                </p>
                            </Card>
                        )}

                        {selectedMethod === "cash" && (
                            <Card padding="lg">
                                <div className="w-14 h-14 rounded-2xl bg-amber-500/20 flex items-center justify-center mx-auto mb-4">
                                    <Banknote className="w-7 h-7 text-amber-400" />
                                </div>
                                <h3 className="text-lg font-bold text-slate-100 text-center mb-2">Cash Payment</h3>
                                <p className="text-sm text-slate-400 text-center mb-4">
                                    Please pay <strong className="text-amber-400">{formatCurrency(amount)}</strong> at the counter or to your waiter.
                                </p>
                            </Card>
                        )}

                        {selectedMethod.startsWith("upi_") && (
                            <Card padding="lg" className="text-center">
                                <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 flex items-center justify-center mx-auto mb-4">
                                    <CheckCircle2 className="w-7 h-7 text-emerald-400" />
                                </div>
                                <h3 className="text-lg font-bold text-slate-100 mb-2">
                                    Did the payment go through?
                                </h3>
                                <p className="text-sm text-slate-400 mb-4">
                                    Once your UPI app confirms success, tap the button below.
                                </p>
                            </Card>
                        )}

                        {selectedMethod !== "cash" && (
                            <div>
                                <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2 block">
                                    Transaction ID (Optional)
                                </label>
                                <input
                                    type="text"
                                    value={txnRef}
                                    onChange={(e) => setTxnRef(e.target.value)}
                                    placeholder="e.g. UPI ref number from your app"
                                    className="w-full px-4 py-3 rounded-xl bg-slate-800/60 border border-slate-700/40 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-orange-500/40"
                                />
                                <p className="text-[10px] text-slate-500 mt-1.5">
                                    Helps billing desk verify your payment faster.
                                </p>
                            </div>
                        )}

                        <div className="space-y-2">
                            <Button
                                variant="primary"
                                size="lg"
                                fullWidth
                                onClick={handleConfirm}
                                isLoading={isSubmitting}
                                loadingText="Submitting…"
                                leftIcon={<CheckCircle2 className="w-4 h-4" />}
                            >
                                {selectedMethod === "cash" || selectedMethod === "card" ? "I'll Pay Now" : "I've Paid"}
                            </Button>
                            <Button
                                variant="ghost"
                                size="md"
                                fullWidth
                                onClick={() => {
                                    setPhase("select");
                                    setSelectedMethod(null);
                                    setTxnRef("");
                                }}
                            >
                                Choose Different Method
                            </Button>
                        </div>

                        <div className="flex items-start gap-2 p-3 rounded-xl bg-slate-800/40 border border-slate-700/30">
                            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                            <p className="text-[11px] text-slate-400 leading-relaxed">
                                Your payment is secured by UPI. We never store card or UPI credentials.
                                Billing desk will confirm shortly.
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}