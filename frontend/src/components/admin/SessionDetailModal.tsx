// src/components/admin/SessionDetailModal.tsx
import React, { useEffect, useState, useMemo, useCallback } from "react";
import { Clock, User, MapPin, Receipt, Package, ChevronDown, ChevronUp, ClipboardList } from "lucide-react";
import { useAppDispatch, useAppSelector } from "../../store/hooks";
import type { DiningSession } from "../../types/session";
import type { OrderRound } from "../../types/round";
import type { MenuItem } from "../../types/menu";
import { getSessionRounds } from "../../api/roundApi";
import { fetchMenuItems } from "../../store/slices/menuSlice";
import {
    formatCurrency,
    formatDateTime,
    formatElapsedTime,
    getMinutesElapsed,
} from "../../utils/formatters";
import { useNow } from "../../context/TimezoneContext";
import Modal from "../common/Modal";
import Badge from "../common/Badge";
import ChefLoader from "../ChefLoader";
import EmptyState from "../common/EmptyState";
import { clsx } from "clsx";

interface Props {
    isOpen: boolean;
    session: DiningSession;
    onClose: () => void;
    onRefresh: () => void;
}

// ─── Helpers (same as BillView) ─────────────────────────────────────────────

const toNum = (v: unknown): number => {
    if (typeof v === "number") return Number.isFinite(v) ? v : 0;
    if (typeof v === "string") {
        const n = parseFloat(v);
        return Number.isFinite(n) ? n : 0;
    }
    return 0;
};

const normalizeRate = (v: unknown): number => {
    const n = toNum(v);
    if (n <= 0) return 0;
    return n < 1 ? n * 100 : n;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

// ─── Main Component ─────────────────────────────────────────────────────────

export default function SessionDetailModal({ isOpen, session, onClose }: Props) {
    const now = useNow();
    const dispatch = useAppDispatch();
    const menuItems = useAppSelector((s) => s.menu.items);

    const [rounds, setRounds] = useState<OrderRound[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    // Load rounds
    useEffect(() => {
        if (!isOpen) return;
        let mounted = true;
        setIsLoading(true);
        (async () => {
            try {
                const data = await getSessionRounds(session.id);
                if (mounted) setRounds(data ?? []);
            } catch (err) {
                console.warn("Failed to load rounds:", err);
            } finally {
                if (mounted) setIsLoading(false);
            }
        })();
        return () => {
            mounted = false;
        };
    }, [isOpen, session.id]);

    // Load menu items for enrichment
    useEffect(() => {
        if (isOpen && menuItems.length === 0) {
            dispatch(fetchMenuItems({ available_only: false }));
        }
    }, [isOpen, menuItems.length, dispatch]);

    // Menu lookup map
    const menuByBusyId = useMemo(() => {
        const map = new Map<string, MenuItem>();
        for (const m of menuItems) {
            if (m.busy_item_id) map.set(m.busy_item_id, m);
        }
        return map;
    }, [menuItems]);

    // Enrich each item with GST/Discount from menu master
    const enrichItem = useCallback(
        (it: any) => {
            const busyId = it.busy_item_id;
            const menu = busyId ? menuByBusyId.get(busyId) : undefined;

            const taxRate = normalizeRate(
                menu?.tax_rate ?? (menu as any)?.gst_rate ?? it.tax_rate
            );
            const discPct = normalizeRate(
                (menu as any)?.discount ?? it.discount_percent
            );

            const qty = toNum(it.quantity);
            const price = toNum(it.unit_price);
            const gross = qty * price;
            const discAmt = round2((gross * discPct) / 100);
            const net = gross - discAmt;
            const taxAmt = round2((net * taxRate) / 100);
            const lineTotal = round2(net + taxAmt);

            return {
                id: it.id,
                item_name: it.item_name,
                qty,
                price,
                gross: round2(gross),
                discPct,
                discAmt,
                taxRate,
                taxAmt,
                net: round2(net),
                lineTotal,
            };
        },
        [menuByBusyId]
    );

    // Compute enriched rounds + totals
    const { enrichedRounds, totals } = useMemo(() => {
        if (!rounds || rounds.length === 0) {
            return {
                enrichedRounds: [],
                totals: {
                    subtotal: 0,
                    discountTotal: 0,
                    taxTotal: 0,
                    grandTotal: 0,
                    effectiveTaxRate: 0,
                },
            };
        }

        let subtotal = 0;
        let discountTotal = 0;
        let taxTotal = 0;
        let weightedTaxSum = 0;
        let weightedTaxBase = 0;

        // Only bill non-rejected rounds
        const billable = rounds.filter(
            (r) => r.status !== "Rejected" && r.status !== "Draft"
        );

        const enriched = billable
            .sort((a, b) => toNum(b.round_number) - toNum(a.round_number))
            .map((round) => {
                const items = (round.items ?? []).map(enrichItem);

                let roundTotal = 0;
                for (const it of items) {
                    subtotal += it.gross;
                    discountTotal += it.discAmt;
                    taxTotal += it.taxAmt;
                    roundTotal += it.lineTotal;
                    if (it.net > 0) {
                        weightedTaxSum += it.taxRate * it.net;
                        weightedTaxBase += it.net;
                    }
                }

                return {
                    round_number: toNum(round.round_number),
                    round_code: round.round_code,
                    status: round.status,
                    items_count: items.length,
                    round_total: round2(roundTotal),
                    items,
                };
            });

        const grandTotal = round2(subtotal - discountTotal + taxTotal);
        const effectiveTaxRate =
            weightedTaxBase > 0 ? weightedTaxSum / weightedTaxBase : 0;

        return {
            enrichedRounds: enriched,
            totals: {
                subtotal: round2(subtotal),
                discountTotal: round2(discountTotal),
                taxTotal: round2(taxTotal),
                grandTotal,
                effectiveTaxRate: round2(effectiveTaxRate),
            },
        };
    }, [rounds, enrichItem]);

    return (
        <Modal isOpen={isOpen} onClose={onClose} size="lg" title="Session Details">
            <div className="space-y-4 max-h-[70vh] overflow-y-auto">
                {/* Session Header */}
                <div className="flex items-center gap-3 pb-4 border-b border-slate-700/40">
                    <div className="w-12 h-12 rounded-xl bg-orange-500/15 border border-orange-500/25 flex items-center justify-center shrink-0">
                        <MapPin className="w-5 h-5 text-orange-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-slate-100">
                                {session.table_name}
                            </h3>
                            <span className="text-[10px] text-slate-500 font-mono">
                                {session.session_code}
                            </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <Badge
                                variant={
                                    session.status === "Active"
                                        ? "success"
                                        : session.status === "Billed"
                                            ? "warning"
                                            : session.status === "Closed"
                                                ? "default"
                                                : "danger"
                                }
                                size="xs"
                                dot
                                dotPulse={session.status === "Active"}
                            >
                                {session.status}
                            </Badge>
                            <Badge
                                variant={
                                    session.payment_status === "Completed"
                                        ? "success"
                                        : session.payment_status === "Pending"
                                            ? "warning"
                                            : "default"
                                }
                                size="xs"
                            >
                                Payment: {session.payment_status}
                            </Badge>
                        </div>
                    </div>
                </div>

                {/* Info Grid */}
                <div className="grid grid-cols-2 gap-4 text-xs">
                    <div className="flex items-start gap-2">
                        <User className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-slate-500 uppercase text-[9px] font-semibold">
                                Customer
                            </p>
                            <p className="text-slate-200 font-medium truncate">
                                {session.customer_name}
                            </p>
                            {session.customer_phone && (
                                <p className="text-slate-500 text-[10px]">
                                    {session.customer_phone}
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="flex items-start gap-2">
                        <Clock className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-slate-500 uppercase text-[9px] font-semibold">
                                Duration
                            </p>
                            <p className="text-slate-200 font-medium">
                                {formatElapsedTime(getMinutesElapsed(session.opened_at, now))}
                            </p>
                            <p className="text-slate-500 text-[10px]">
                                Started: {formatDateTime(session.opened_at)}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Rounds */}
                <div className="pt-2">
                    <h4 className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-2 uppercase tracking-wider">
                        <Package className="w-3.5 h-3.5" />
                        Order Rounds ({enrichedRounds.length})
                    </h4>

                    {isLoading ? (
                        <div className="py-4 flex justify-center">
                            <ChefLoader variant="inline" className="!min-h-44 [&>svg]:w-44" />
                        </div>
                    ) : enrichedRounds.length === 0 ? (
                        <EmptyState
                            icon={<ClipboardList className="w-8 h-8 text-slate-400" />}
                            title="No Rounds Yet"
                            description="This session has no order rounds"
                            size="sm"
                        />
                    ) : (
                        <div className="space-y-2">
                            {enrichedRounds.map((round) => (
                                <RoundRow key={round.round_number} round={round} />
                            ))}
                        </div>
                    )}
                </div>

                {/* Totals Summary */}
                {enrichedRounds.length > 0 && (
                    <div className="pt-4 border-t border-slate-700/40 space-y-2">
                        <div className="flex items-center justify-between text-sm">
                            <span className="text-slate-400">Subtotal</span>
                            <span className="text-slate-200 font-medium">
                                {formatCurrency(totals.subtotal)}
                            </span>
                        </div>

                        {totals.discountTotal > 0 && (
                            <div className="flex items-center justify-between text-sm">
                                <span className="text-emerald-400">Discount</span>
                                <span className="text-emerald-400 font-medium">
                                    -{formatCurrency(totals.discountTotal)}
                                </span>
                            </div>
                        )}

                        {totals.taxTotal > 0 && (
                            <div className="flex items-center justify-between text-sm">
                                <span className="text-slate-400">
                                    Tax
                                    {totals.effectiveTaxRate > 0
                                        ? ` (${totals.effectiveTaxRate.toFixed(
                                            totals.effectiveTaxRate % 1 === 0 ? 0 : 2
                                        )}% GST)`
                                        : ""}
                                </span>
                                <span className="text-slate-200 font-medium">
                                    {formatCurrency(totals.taxTotal)}
                                </span>
                            </div>
                        )}

                        <div className="flex items-center justify-between pt-2 border-t border-slate-700/40">
                            <span className="text-base font-bold text-slate-100 flex items-center gap-2">
                                <Receipt className="w-4 h-4" />
                                Grand Total
                            </span>
                            <span className="text-xl font-bold text-orange-400">
                                {formatCurrency(totals.grandTotal)}
                            </span>
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}

// ─── Round Row ──────────────────────────────────────────────────────────────

function RoundRow({
    round,
}: {
    round: {
        round_number: number;
        round_code?: string;
        status: string;
        items_count: number;
        round_total: number;
        items: Array<{
            id?: string;
            item_name: string;
            qty: number;
            price: number;
            gross: number;
            discPct: number;
            discAmt: number;
            taxRate: number;
            taxAmt: number;
            net: number;
            lineTotal: number;
        }>;
    };
}) {
    const [expanded, setExpanded] = useState(false);
    const hasItems = round.items.length > 0;

    return (
        <div className="rounded-xl border border-slate-700/40 overflow-hidden">
            <button
                onClick={() => hasItems && setExpanded(!expanded)}
                disabled={!hasItems}
                className={clsx(
                    "w-full flex items-center justify-between px-3 py-2 transition-colors",
                    hasItems && "hover:bg-slate-700/30 cursor-pointer",
                    !hasItems && "cursor-default"
                )}
            >
                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-200">
                        Round {round.round_number}
                    </span>
                    <span className="text-[10px] text-slate-500">
                        ({round.items_count} {round.items_count === 1 ? "item" : "items"})
                    </span>
                    <Badge
                        variant={
                            round.status === "Rejected"
                                ? "danger"
                                : round.status === "Served"
                                    ? "success"
                                    : "warning"
                        }
                        size="xs"
                    >
                        {round.status}
                    </Badge>
                    {hasItems && (
                        expanded ? (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                        ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                        )
                    )}
                </div>
                <span className="text-xs font-semibold text-orange-400">
                    {formatCurrency(round.round_total)}
                </span>
            </button>

            {expanded && hasItems && (
                <div className="px-3 pb-3 pt-2 space-y-2 text-xs border-t border-slate-700/30 bg-slate-900/30 animate-slide-up">
                    {round.items.map((it, idx) => (
                        <div
                            key={it.id ?? `${round.round_number}-${idx}`}
                            className="border-t border-slate-700/20 pt-2 first:border-t-0 first:pt-0"
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-slate-300 font-medium">
                                    <span className="text-slate-500">x{it.qty}</span>{" "}
                                    {it.item_name}
                                </span>
                                <span className="text-slate-400">
                                    {formatCurrency(it.gross)}
                                </span>
                            </div>

                            {it.discPct > 0 && (
                                <div className="flex items-center justify-between pl-4 text-[10px] mt-0.5">
                                    <span className="text-emerald-400/80">
                                        Discount ({it.discPct}%)
                                    </span>
                                    <span className="text-emerald-400">
                                        -{formatCurrency(it.discAmt)}
                                    </span>
                                </div>
                            )}

                            {it.taxRate > 0 && (
                                <div className="flex items-center justify-between pl-4 text-[10px] mt-0.5">
                                    <span className="text-slate-500">GST ({it.taxRate}%)</span>
                                    <span className="text-slate-400">
                                        +{formatCurrency(it.taxAmt)}
                                    </span>
                                </div>
                            )}

                            <div className="flex items-center justify-between pl-4 text-[10px] mt-1 pt-1 border-t border-slate-700/20 font-semibold">
                                <span className="text-slate-400">Line Total</span>
                                <span className="text-slate-200">
                                    {formatCurrency(it.lineTotal)}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}