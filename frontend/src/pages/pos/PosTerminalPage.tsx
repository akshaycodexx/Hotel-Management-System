import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  fetchPosBootstrap,
  syncPosMenuFromBusy,
  fetchPosLiveOrders,
  fetchPosRunningSession,
  lookupPosCustomer,
  createPosOrder,
  printPosProformaBill,
  shiftPosTable,
  settlePosSession,
  completePosSession,
  holdPosOrder,
  deletePosHeldOrder,
  generateIdempotencyKey,
  type PosBootstrapData,
  type PosMenuItem,
  type PosOrderType,
  type PosPaymentMethod,
  type PosPaymentLegInput,
  type PosSessionResponse,
  type PosHeldOrder,
  type PosLiveOrder,
  type PosTableInfo,
} from "../../api/posApi";
import { printPosKot } from "../../utils/posPrint";
import { cancelSession } from "../../api/sessionApi";
import { approveRound } from "../../api/roundApi";
import PosCheckoutModal from "../../components/pos/PosCheckoutModal";
import PosLiveOrdersPanel from "../../components/pos/PosLiveOrdersPanel";
import PosHistoryPanel from "../../components/pos/PosHistoryPanel";
import PosReceiptModal from "../../components/pos/PosReceiptModal";
import PosOrderTypeModal from "../../components/pos/PosOrderTypeModal";
import PosCustomerModal from "../../components/pos/PosCustomerModal";
import PosTableListModal from "../../components/pos/PosTableListModal";
import PosKotSuccessModal, { type KotSuccessData } from "../../components/pos/PosKotSuccessModal";
import PosOrderCompleteModal from "../../components/pos/PosOrderCompleteModal";
import PosReportsView from "../../components/pos/PosReportsView";
import PosHierarchicalMenu from "../../components/pos/PosHierarchicalMenu";
import PosFrequentlyOrderedSidebar from "../../components/pos/PosFrequentlyOrderedSidebar";
import PosMenuManagerModal from "../../components/pos/PosMenuManagerModal";
import { buildMergedHierarchy } from "../../utils/posHierarchyData";
import type {
  HierarchicalFoodItem,
  MenuItemVariant,
} from "../../types/posHierarchy";
import Modal from "../../components/common/Modal";
import ChefLoader from "../../components/ChefLoader";
import { dataCache } from "../../utils/dataCache";
import { formatCurrency } from "../../utils/formatters";
import { emitLiveEvent, onLiveEvent } from "../../utils/liveSync";
import {
  Search,
  X,
  Plus,
  Minus,
  Trash2,
  Zap,
  Utensils,
  UtensilsCrossed,
  ShoppingBag,
  PauseCircle,
  PlayCircle,
  Send,
  Printer,
  ArrowRightLeft,
  Percent,
  User,
  Phone,
  ChefHat,
  Banknote,
  Smartphone,
  CreditCard,
  RefreshCw,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Package,
  ClipboardList,
  Bell,
  Armchair,
  History,
  LayoutGrid,
  TrendingUp,
  Split,
} from "lucide-react";
import { clsx } from "clsx";

interface LocalCartItem {
  id: string;
  busy_item_id: string;
  name: string;
  portion_name?: string;
  portion_id?: string;
  price: number;
  tax_rate: number;
  discount: number;
  is_vegetarian: boolean;
  quantity: number;
  item_notes: string;
  image_url?: string;
}

type SelectedPayMode = PosPaymentMethod | "Split";
type PosTab = "terminal" | "orders" | "history" | "reports";

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function PosTerminalPage() {
  const [boot, setBoot] = useState<PosBootstrapData | null>(() => dataCache.get("pos_bootstrap") || null);
  const [liveOrders, setLiveOrders] = useState<PosLiveOrder[]>(() => dataCache.get("pos_live_orders") || []);
  const [isLoading, setIsLoading] = useState(() => !dataCache.has("pos_bootstrap"));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSyncingBusy, setIsSyncingBusy] = useState(false);

  // 4-Tab Navigation: POS Terminal | Live Orders | Order History | Reports
  const [activeTab, setActiveTab] = useState<PosTab>("terminal");

  // Screen Modals: Order Type (Screen 2), Customer (Screen 3), Tables (Screen 4), KOT Sent (Screen 7), Order Complete (Screen 11)
  const [orderTypeModalOpen, setOrderTypeModalOpen] = useState(false);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [kotSuccessModalOpen, setKotSuccessModalOpen] = useState(false);
  const [kotSuccessData, setKotSuccessData] = useState<KotSuccessData | null>(null);
  const [orderCompleteModalOpen, setOrderCompleteModalOpen] = useState(false);
  const [orderCompleteData, setOrderCompleteData] = useState<PosSessionResponse | null>(null);

  // Order Type & Optional Table
  const [orderType, setOrderType] = useState<PosOrderType>("Counter");
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [guestCount, setGuestCount] = useState<number>(2);
  const navigate = useNavigate();
  const [showFloorStrip, setShowFloorStrip] = useState(false);
  const [runningData, setRunningData] = useState<PosSessionResponse | null>(null);
  const [loadingRunning, setLoadingRunning] = useState(false);
  const [resumedHeldId, setResumedHeldId] = useState<string | null>(null);

  // Cart & Order Details
  const [cart, setCart] = useState<LocalCartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [returningVisits, setReturningVisits] = useState<number>(0);
  const [selectedItemOverride, setSelectedItemOverride] = useState<HierarchicalFoodItem | null>(null);
  const [isMenuManagerOpen, setIsMenuManagerOpen] = useState(false);

  const [showExtras, setShowExtras] = useState(false);
  const [kitchenNote, setKitchenNote] = useState("");
  const [discountType, setDiscountType] = useState<"none" | "percent" | "flat">("none");
  const [discountValue, setDiscountValue] = useState<string>("");
  const [discountReason, setDiscountReason] = useState("");
  const [packagingCharge, setPackagingCharge] = useState<string>("0");

  // Clear Kitchen Option: ON = send KOT to Kitchen; OFF = direct handover (Cold Drink / Ready Item!)
  const [sendToKitchen, setSendToKitchen] = useState(true);
  const [showRunningItems, setShowRunningItems] = useState(true);

  // Payment Mode Selector (Select Cash / UPI / Card / Split -> Pay!)
  const [selectedPayMode, setSelectedPayMode] = useState<SelectedPayMode>("Cash");
  const [inlineCashGiven, setInlineCashGiven] = useState<string>("");
  const [inlinePayRef, setInlinePayRef] = useState<string>("");

  // Modals & Action States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutInitialMode, setCheckoutInitialMode] = useState<"single" | "split">("single");
  const [livePayTarget, setLivePayTarget] = useState<PosLiveOrder | null>(null);
  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [shiftModalOpen, setShiftModalOpen] = useState(false);

  // Payment Successful + Professional Full-Detail Bill Preview Modal
  const [receiptModalData, setReceiptModalData] = useState<PosSessionResponse | null>(null);
  const [receiptModalMode, setReceiptModalMode] = useState<"payment_success" | "view_bill">(
    "payment_success"
  );

  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingIdemKeyRef = useRef<string | null>(null);

  // ─── Bootstrap & Live Refresh ─────────────────────────────────────────
  const loadBootstrap = useCallback(async (manual = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const data = await fetchPosBootstrap();
      setBoot(data);
      setLiveOrders(data.live_orders || []);
      dataCache.set("pos_bootstrap", data);
      dataCache.set("pos_live_orders", data.live_orders || []);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to load POS data");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  const refreshLiveOrdersOnly = useCallback(async () => {
    try {
      const orders = await fetchPosLiveOrders();
      setLiveOrders(orders);
    } catch {
      // Silent poll
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Poll live Kitchen / POS status every 5s and table occupancy every 15s
  useEffect(() => {
    let tick = 0;
    const timer = window.setInterval(() => {
      refreshLiveOrdersOnly();
      tick++;
      if (tick % 3 === 0) {
        loadBootstrap(false);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [refreshLiveOrdersOnly, loadBootstrap]);

  // Cross-tab instant sync
  useEffect(() => {
    const u1 = onLiveEvent("PAYMENT_COMPLETED", () => loadBootstrap(false));
    const u2 = onLiveEvent("TABLES_UPDATED", () => loadBootstrap(false));
    const u3 = onLiveEvent("SESSION_UPDATED", () => loadBootstrap(false));
    const u4 = onLiveEvent("ORDER_SUBMITTED", () => loadBootstrap(false));
    const u5 = onLiveEvent("ORDER_APPROVED", () => refreshLiveOrdersOnly());
    const u6 = onLiveEvent("ORDER_READY", () => {
      refreshLiveOrdersOnly();
      toast.success("Kitchen marked an order READY!", { icon: "🔔" });
    });
    const u7 = onLiveEvent("ORDER_SERVED", () => loadBootstrap(false));
    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
      u6();
      u7();
    };
  }, [loadBootstrap, refreshLiveOrdersOnly]);

  // ─── Load Running Session ─────────────────────────────────────────────
  const loadRunning = useCallback(async (sessionId: string) => {
    setLoadingRunning(true);
    try {
      const data = await fetchPosRunningSession(sessionId);
      setRunningData(data);
      if (data.session?.customer_name && !["Walk-in", "Walk-in Guest"].includes(data.session.customer_name)) {
        setCustomerName(data.session.customer_name);
      }
      if (data.session?.customer_phone && data.session.customer_phone !== "0000000000") {
        setCustomerPhone(data.session.customer_phone);
      }
    } catch {
      setRunningData(null);
    } finally {
      setLoadingRunning(false);
    }
  }, []);

  const handleSelectTable = (tableId: string | null, chosenPax?: number) => {
    setSelectedTableId(tableId);
    if (chosenPax) {
      setGuestCount(chosenPax);
    }
    if (!tableId) {
      setRunningData(null);
      return;
    }

    setOrderType("Dine-In");
    const tbl = boot?.tables.find((t) => t.id === tableId);
    if (!tbl) return;

    const activeSess =
      tbl.current_session ||
      (tbl.active_sessions && tbl.active_sessions[0]) ||
      (tbl.active_diners && (tbl.active_diners[0] as any)) ||
      null;

    if (activeSess) {
      loadRunning(activeSess.id);
      if (activeSess.customer_name) setCustomerName(activeSess.customer_name);
      if (activeSess.customer_phone) setCustomerPhone(activeSess.customer_phone);
      if (activeSess.guest_count) setGuestCount(activeSess.guest_count);
    } else {
      setRunningData(null);
      if (!chosenPax) {
        setGuestCount(Math.min(2, tbl.capacity || 2));
      }
      setCustomerName("");
      setCustomerPhone("");
      setReturningVisits(0);
    }
  };

  const handleResumeOccupiedTable = (tableId: string) => {
    setSelectedTableId(tableId);
    setOrderType("Dine-In");
    const tbl = boot?.tables.find((t) => t.id === tableId);
    const activeSess =
      tbl?.current_session ||
      (tbl?.active_sessions && tbl.active_sessions[0]) ||
      (tbl?.active_diners && (tbl.active_diners[0] as any)) ||
      null;
    if (activeSess) {
      loadRunning(activeSess.id);
      if (activeSess.customer_name) setCustomerName(activeSess.customer_name);
      if (activeSess.customer_phone) setCustomerPhone(activeSess.customer_phone);
      if (activeSess.guest_count) setGuestCount(activeSess.guest_count);
    }
  };

  const handleCheckInReservation = (table: PosTableInfo) => {
    setOrderType("Dine-In");
    setSelectedTableId(table.id);
    setRunningData(null);
    if (table.reservation_name) {
      setCustomerName(table.reservation_name);
    }
    if (table.reservation_phone) {
      setCustomerPhone(table.reservation_phone);
    }
    if (table.reservation_pax) {
      setGuestCount(table.reservation_pax);
    }
    toast.success(`Checked in ${table.reservation_name || "Guest"} on ${table.table_name}!`);
  };

  const handleOpenPendingOrderInTerminal = (order: PosLiveOrder) => {
    setActiveTab("terminal");
    setOrderType(order.order_type);
    setSelectedTableId(order.is_system_pos ? null : order.table_id);
    setCart([]);
    loadRunning(order.id);
  };

  // Returning guest lookup by 10-digit phone
  useEffect(() => {
    const digits = customerPhone.replace(/\D/g, "");
    if (digits.length !== 10) {
      setReturningVisits(0);
      return;
    }
    let cancelled = false;
    lookupPosCustomer(digits)
      .then((res) => {
        if (cancelled || !res) return;
        if (!customerName.trim()) {
          setCustomerName(res.customer_name);
        }
        setReturningVisits(res.visit_count || 1);
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [customerPhone]);

  // ─── Local Storage Persistence for Cart (Offline Resilient) ─────────
  useEffect(() => {
    try {
      const saved = localStorage.getItem("pos_terminal_cart");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCart(parsed);
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("pos_terminal_cart", JSON.stringify(cart));
    } catch {
      // Ignore
    }
  }, [cart]);

  // ─── Cart Operations ─────────────────────────────────────────────────
  const resetTicket = useCallback(() => {
    setCart([]);
    try {
      localStorage.removeItem("pos_terminal_cart");
    } catch {
      // Ignore
    }
    setKitchenNote("");
    setDiscountType("none");
    setDiscountValue("");
    setDiscountReason("");
    setPackagingCharge("0");
    setCustomerName("");
    setCustomerPhone("");
    setReturningVisits(0);
    setShowExtras(false);
    setResumedHeldId(null);
    setRunningData(null);
    setSelectedTableId(null);
    setInlineCashGiven("");
    setInlinePayRef("");
    pendingIdemKeyRef.current = null;
  }, []);

  const hierarchicalData = useMemo(() => {
    return buildMergedHierarchy(boot?.menu_items || []);
  }, [boot?.menu_items]);

  const handleHierarchicalAddToCart = useCallback(
    (item: HierarchicalFoodItem, variant: MenuItemVariant, qty: number) => {
      pendingIdemKeyRef.current = null;
      setCart((prev) => {
        const itemKey = `${item.id}_${variant.name}`;
        const existingIdx = prev.findIndex(
          (c) => c.id === itemKey || (c.name === item.name && c.portion_name === variant.name)
        );

        if (existingIdx >= 0) {
          const copy = [...prev];
          copy[existingIdx] = {
            ...copy[existingIdx],
            quantity: Math.min(99, copy[existingIdx].quantity + qty),
          };
          return copy;
        }

        return [
          ...prev,
          {
            id: itemKey,
            busy_item_id: item.busy_item_id || item.id,
            name: item.name,
            portion_name: variant.name,
            portion_id: variant.id,
            price: variant.price,
            tax_rate: item.tax_rate ?? 5,
            discount: item.discount ?? 0,
            is_vegetarian: item.is_vegetarian,
            quantity: qty,
            item_notes: variant.name !== "Standard" ? variant.name : "",
            image_url: item.image_url,
          },
        ];
      });
      toast.success(`Added ${qty}x ${item.name} (${variant.name})`, {
        icon: "🛒",
        duration: 2000,
      });
    },
    []
  );

  const handleQuickAddPopular = useCallback(
    (item: HierarchicalFoodItem) => {
      if (item.variants && item.variants.length > 1) {
        setSelectedItemOverride(item);
      } else {
        const defaultVar =
          item.variants[0] || {
            id: `var_${item.id}_std`,
            name: "Standard",
            price: item.price,
          };
        handleHierarchicalAddToCart(item, defaultVar, 1);
        toast.success(`Added ${item.name} to cart`);
      }
    },
    [handleHierarchicalAddToCart]
  );

  const updateQty = useCallback((itemId: string, delta: number) => {
    pendingIdemKeyRef.current = null;
    setCart((prev) =>
      prev
        .map((c) => (c.id === itemId ? { ...c, quantity: Math.min(99, c.quantity + delta) } : c))
        .filter((c) => c.quantity > 0)
    );
  }, []);

  const removeFromCart = useCallback((itemId: string) => {
    pendingIdemKeyRef.current = null;
    setCart((prev) => prev.filter((c) => c.id !== itemId));
  }, []);

  const activeLiveOrders = useMemo(
    () => liveOrders.filter((o) => o.is_active),
    [liveOrders]
  );
  const readyOrdersCount = useMemo(
    () => liveOrders.filter((o) => o.kitchen_status === "Ready").length,
    [liveOrders]
  );

  // ─── Live Preview Totals ─────────────────────────────────────────────
  const preview = useMemo(() => {
    let newSub = 0;
    let newItemDisc = 0;
    let newTax = 0;

    for (const c of cart) {
      const gross = round2(c.price * c.quantity);
      const itemDisc = round2((gross * (c.discount || 0)) / 100);
      const net = round2(gross - itemDisc);
      const taxRate = typeof c.tax_rate === "number" ? c.tax_rate : 5;
      const tax = round2((net * taxRate) / 100);
      newSub += gross;
      newItemDisc += itemDisc;
      newTax += tax;
    }

    const existingSub = Number(runningData?.bill?.subtotal ?? 0);
    const existingDisc = Number(runningData?.bill?.discount_amount ?? 0);
    const existingTax = Number(runningData?.bill?.tax_amount ?? 0);

    const combinedSub = round2(existingSub + newSub);
    const baseNet = Math.max(0, round2(combinedSub - existingDisc - newItemDisc));

    const parsedDiscVal = Math.max(0, parseFloat(discountValue) || 0);
    let manualDisc = 0;
    if (discountType === "percent" && parsedDiscVal > 0) {
      manualDisc = round2((baseNet * Math.min(100, parsedDiscVal)) / 100);
    } else if (discountType === "flat" && parsedDiscVal > 0) {
      manualDisc = Math.min(baseNet, round2(parsedDiscVal));
    }

    let combinedTax = round2(existingTax + newTax);
    if (manualDisc > 0 && baseNet > 0) {
      combinedTax = round2(combinedTax * ((baseNet - manualDisc) / baseNet));
    }

    const pack = orderType === "Dine-In" ? 0 : Math.max(0, parseFloat(packagingCharge) || 0);
    const totalDisc = round2(existingDisc + newItemDisc + manualDisc);
    const grandTotal = round2(Math.max(0, combinedSub - totalDisc + combinedTax + pack));

    return {
      subtotal: combinedSub,
      discount: totalDisc,
      manualDiscount: manualDisc,
      tax: combinedTax,
      packaging: pack,
      grandTotal,
    };
  }, [cart, runningData, discountType, discountValue, packagingCharge, orderType]);

  // ─── Validation & Event Broadcast ────────────────────────────────────
  const validateDiscountInput = (): boolean => {
    const val = parseFloat(discountValue) || 0;
    if (discountType !== "none" && val > 0) {
      if (discountReason.trim().length < 3) {
        toast.error("Please enter a discount reason (min 3 characters)");
        setShowExtras(true);
        return false;
      }
      const maxPct = boot?.pos_permissions.max_discount_pct ?? 20;
      const effectivePct =
        discountType === "percent"
          ? val
          : preview.subtotal > 0
            ? (val / preview.subtotal) * 100
            : 0;
      if (effectivePct > maxPct + 0.01) {
        toast.error(`Your role allows max ${maxPct}% discount.`);
        return false;
      }
    }
    return true;
  };

  const broadcastPosEvents = (res: PosSessionResponse, settled: boolean) => {
    emitLiveEvent("SESSION_UPDATED", { sessionId: res.session.id, session: res.session });
    emitLiveEvent("TABLES_UPDATED");
    if (res.kot && res.kot.status !== "Served") {
      emitLiveEvent("ORDER_APPROVED", { roundId: res.kot.round_id });
    }
    if (settled) {
      emitLiveEvent("PAYMENT_COMPLETED", { sessionId: res.session.id, session: res.session });
    }
  };

  // ─── Send KOT (Pay Later) ────────────────────────────────────────────
  const handleSendKot = async () => {
    if (isSubmitting) return;
    if (cart.length === 0) {
      toast.error("Add items to cart first");
      return;
    }
    if (orderType === "Dine-In" && !selectedTableId && !runningData?.session?.table_id) {
      toast.error("Please select a table first for Dine-In order");
      setTableModalOpen(true);
      return;
    }
    if (!validateDiscountInput()) return;

    setIsSubmitting(true);
    try {
      const idemKey = pendingIdemKeyRef.current || generateIdempotencyKey();
      pendingIdemKeyRef.current = idemKey;

      const res = await createPosOrder(
        {
          order_type: orderType,
          table_id: selectedTableId || undefined,
          session_id: runningData?.session?.id || undefined,
          customer_name: customerName.trim() || undefined,
          customer_phone: customerPhone.trim() || undefined,
          guest_count: orderType === "Dine-In" ? guestCount : 1,
          items: cart.map((c) => ({
            id: c.busy_item_id || c.id,
            busy_item_id: c.busy_item_id || c.id,
            name: c.name,
            price: c.price,
            quantity: c.quantity,
            item_notes: [c.portion_name, c.item_notes].filter(Boolean).join(" · ").trim() || undefined,
          })),
          special_instructions: kitchenNote.trim() || undefined,
          packaging_charge: orderType !== "Dine-In" ? parseFloat(packagingCharge) || 0 : 0,
          discount_type: discountType,
          discount_value: parseFloat(discountValue) || 0,
          discount_reason: discountReason.trim() || undefined,
          skip_kitchen: !sendToKitchen,
          settle_now: false,
          held_order_id: resumedHeldId || undefined,
        },
        idemKey
      );

      broadcastPosEvents(res, false);
      const label = res.session.token_number || res.session.table_name || orderType;

      if (sendToKitchen) {
        setKotSuccessData({
          kotNumber: res.kot?.round_number ?? 1,
          tableName: res.session.table_name || undefined,
          orderType: orderType === "Takeaway" ? "Parcel" : orderType,
          itemCount: cart.reduce((sum, i) => sum + i.quantity, 0),
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          customerName: customerName.trim() || undefined,
          sessionToken: res.session.token_number || undefined,
          rawKotData: res.kot,
        });
        setKotSuccessModalOpen(true);
      } else {
        toast.success(`Order saved (${label}) — Pay later in Live Orders`);
      }

      setCart([]);
      setKitchenNote("");
      setResumedHeldId(null);
      pendingIdemKeyRef.current = null;

      if (orderType === "Dine-In" && selectedTableId) {
        setRunningData(res);
      } else {
        resetTicket();
      }
      loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to place order");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ─── Payment Collection -> Shows "Payment Successful!" + Professional Bill Preview! ───
  const executeSettleOrOrderAndPay = async (paymentPayload: {
    payments?: PosPaymentLegInput[];
    payment_method?: PosPaymentMethod;
    amount_received?: number;
    payment_reference?: string;
  }) => {
    if (isSubmitting) return;

    // Settling an unpaid order directly from Live Orders tab
    if (livePayTarget) {
      setIsSubmitting(true);
      try {
        const res = await settlePosSession(livePayTarget.id, {
          ...paymentPayload,
          keep_table_booked: false,
        });
        broadcastPosEvents(res, true);
        setCheckoutOpen(false);
        setLivePayTarget(null);

        // Show Order Complete Celebration Modal (Screen 11)
        setOrderCompleteData(res);
        setOrderCompleteModalOpen(true);
        loadBootstrap(false);
      } catch (err: unknown) {
        const e = err as { message?: string };
        toast.error(e.message || "Payment failed");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (cart.length === 0 && !runningData?.session?.id) {
      toast.error("Add items or select a running order first");
      return;
    }
    if (orderType === "Dine-In" && !selectedTableId && !runningData?.session?.table_id) {
      toast.error("Please select a table first for Dine-In order");
      setTableModalOpen(true);
      return;
    }
    if (!validateDiscountInput()) return;

    setIsSubmitting(true);
    try {
      let res: PosSessionResponse;

      if (cart.length > 0) {
        const idemKey = pendingIdemKeyRef.current || generateIdempotencyKey();
        pendingIdemKeyRef.current = idemKey;

        res = await createPosOrder(
          {
            order_type: orderType,
            table_id: selectedTableId || undefined,
            session_id: runningData?.session?.id || undefined,
            customer_name: customerName.trim() || undefined,
            customer_phone: customerPhone.trim() || undefined,
            guest_count: orderType === "Dine-In" ? guestCount : 1,
            items: cart.map((c) => ({
              id: c.busy_item_id || c.id,
              busy_item_id: c.busy_item_id || c.id,
              name: c.name,
              price: c.price,
              quantity: c.quantity,
              item_notes: [c.portion_name, c.item_notes].filter(Boolean).join(" · ").trim() || undefined,
            })),
            special_instructions: kitchenNote.trim() || undefined,
            packaging_charge: orderType !== "Dine-In" ? parseFloat(packagingCharge) || 0 : 0,
            discount_type: discountType,
            discount_value: parseFloat(discountValue) || 0,
            discount_reason: discountReason.trim() || undefined,
            skip_kitchen: !sendToKitchen,
            settle_now: true,
            keep_table_booked: false,
            held_order_id: resumedHeldId || undefined,
            ...paymentPayload,
          },
          idemKey
        );
      } else {
        res = await settlePosSession(runningData!.session.id, {
          ...paymentPayload,
          keep_table_booked: false,
          discount_type: discountType,
          discount_value: parseFloat(discountValue) || 0,
          discount_reason: discountReason.trim() || undefined,
        });
      }

      broadcastPosEvents(res, true);
      setCheckoutOpen(false);
      resetTicket();

      // Open Order Complete Celebration Modal (Screen 11)
      setOrderCompleteData(res);
      setOrderCompleteModalOpen(true);
      loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Payment failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePrimaryPayClick = () => {
    if (!canPay || isSubmitting) return;

    if (selectedPayMode === "Split") {
      setCheckoutInitialMode("split");
      setCheckoutOpen(true);
      return;
    }

    const payload: {
      payment_method: PosPaymentMethod;
      amount_received?: number;
      payment_reference?: string;
    } = {
      payment_method: selectedPayMode,
    };

    if (selectedPayMode === "Cash" && inlineCashGiven.trim() !== "") {
      const tendered = parseFloat(inlineCashGiven);
      if (Number.isNaN(tendered) || tendered + 0.01 < preview.grandTotal) {
        toast.error(`Cash received must be at least ${formatCurrency(preview.grandTotal)}`);
        return;
      }
      payload.amount_received = tendered;
    }
    if ((selectedPayMode === "UPI" || selectedPayMode === "Card") && inlinePayRef.trim() !== "") {
      payload.payment_reference = inlinePayRef.trim();
    }

    executeSettleOrOrderAndPay(payload);
  };

  const handlePrintProforma = async () => {
    if (!runningData?.session?.id || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await printPosProformaBill(runningData.session.id);
      setRunningData(res);
      emitLiveEvent("SESSION_UPDATED", { sessionId: res.session.id, session: res.session });
      emitLiveEvent("TABLES_UPDATED");
      setReceiptModalMode("view_bill");
      setReceiptModalData(res);
      loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Could not generate proforma bill");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleShiftTable = async (targetTableId: string) => {
    if (!runningData?.session?.id || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await shiftPosTable(runningData.session.id, targetTableId);
      setShiftModalOpen(false);
      setSelectedTableId(targetTableId);
      setRunningData(res);
      emitLiveEvent("TABLES_UPDATED");
      emitLiveEvent("SESSION_UPDATED", { sessionId: res.session.id, session: res.session });
      toast.success(
        `Shifted from ${res.shift?.from_table || "old table"} to ${res.shift?.to_table || "new table"}`
      );
      loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Could not shift table");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ─── Live Orders Panel Actions ───────────────────────────────────────
  const handleLiveMarkServed = async (order: PosLiveOrder) => {
    setBusyOrderId(order.id);
    try {
      await completePosSession(order.id, { mark_served: true, free_table: false });
      emitLiveEvent("ORDER_SERVED", { sessionId: order.id });
      toast.success(`${order.token_number || order.table_name || "Order"} marked Served`);
      loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Could not mark served");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleLiveCompleteOrder = async (order: PosLiveOrder) => {
    setBusyOrderId(order.id);
    try {
      await completePosSession(order.id, { mark_served: true, free_table: true });
      emitLiveEvent("ORDER_SERVED", { sessionId: order.id });
      emitLiveEvent("SESSION_UPDATED", { sessionId: order.id });
      emitLiveEvent("TABLES_UPDATED");
      const orderLabel = order.token_number
        ? `#${order.token_number}`
        : order.table_name
          ? `${order.table_name}`
          : (order.session_code || "Order");
      toast.success(`Order ${orderLabel} completed & marked Done!`, { icon: "✅" });
      loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Could not complete order");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleLivePrintKot = (order: PosLiveOrder, targetRoundNumber?: number) => {
    if (!boot?.restaurant || order.rounds.length === 0) return;
    const targetRound = targetRoundNumber
      ? order.rounds.find((r) => r.round_number === targetRoundNumber) || order.rounds[order.rounds.length - 1]
      : order.rounds[order.rounds.length - 1];
    printPosKot(
      {
        round_id: targetRound.id,
        round_code: targetRound.round_code,
        round_number: targetRound.round_number,
        status: targetRound.status,
        order_type: order.order_type,
        token_number: order.token_number,
        table_name: order.table_name || "Counter / Takeaway",
        customer_name: order.customer_name,
        notes: targetRound.special_instructions,
        items: targetRound.items.map((it) => ({
          item_name: it.item_name,
          quantity: it.quantity,
          unit_price: it.unit_price,
          item_notes: it.item_notes,
        })),
        created_at: targetRound.created_at,
      },
      boot.restaurant.name
    );
  };

  const handleCancelLiveOrder = async (order: PosLiveOrder, reason: string) => {
    setBusyOrderId(order.id);
    try {
      await cancelSession(order.id, reason);
      emitLiveEvent("SESSION_UPDATED", { sessionId: order.id });
      emitLiveEvent("TABLES_UPDATED");
      const orderLabel = order.token_number
        ? `#${order.token_number}`
        : order.table_name
          ? `${order.table_name}`
          : (order.session_code || "Order");
      toast.success(`Order ${orderLabel} cancelled & voided.`);
      if (runningData?.session?.id === order.id) {
        resetTicket();
      }
      loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Could not cancel order");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleApproveLiveOrder = async (order: PosLiveOrder) => {
    setBusyOrderId(order.id);
    try {
      const pendingRounds = (order.rounds || []).filter(
        (r) => r.status === "Pending Approval" || r.status === "Draft" || r.status === "Locked"
      );
      if (pendingRounds.length === 0) {
        toast.error("No pending rounds to approve");
        return;
      }
      for (const pr of pendingRounds) {
        await approveRound({ round_id: pr.id });
        emitLiveEvent("ORDER_APPROVED", { roundId: pr.id });
      }
      emitLiveEvent("SESSION_UPDATED", { sessionId: order.id });
      emitLiveEvent("TABLES_UPDATED");
      const label = order.token_number || order.table_name || order.session_code;
      toast.success(`Order ${label} approved & sent to Kitchen!`, { icon: "👨‍🍳" });
      loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to approve order");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleLiveViewOrPrintReceipt = async (order: PosLiveOrder) => {
    setBusyOrderId(order.id);
    try {
      const full = await fetchPosRunningSession(order.id);
      setReceiptModalMode("view_bill");
      setReceiptModalData(full);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to load bill");
    } finally {
      setBusyOrderId(null);
    }
  };

  // ─── Hold / Resume Cart ──────────────────────────────────────────────
  const handleHoldCart = async () => {
    if (cart.length === 0 || isSubmitting) {
      toast.error("Cart is empty");
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await holdPosOrder({
        order_type: orderType,
        table_id: selectedTableId || undefined,
        customer_name: customerName.trim() || undefined,
        customer_phone: customerPhone.trim() || undefined,
        notes: kitchenNote.trim() || undefined,
        packaging_charge: parseFloat(packagingCharge) || 0,
        items: cart.map((c) => ({
          id: c.id,
          busy_item_id: c.busy_item_id,
          name: c.name,
          price: c.price,
          quantity: c.quantity,
          item_notes: c.item_notes,
          portion_id: c.portion_id,
          portion_name: c.portion_name,
          image_url: c.image_url,
          tax_rate: c.tax_rate,
        })),
      });
      setBoot((prev) => (prev ? { ...prev, held_orders: res.held_orders } : prev));
      toast.success(`Order parked (${res.label})`);
      resetTicket();
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Could not hold order");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResumeHeld = (held: PosHeldOrder) => {
    const rawItems: PosMenuItem[] = boot?.menu_items || [];
    const menuMap = new Map<string, PosMenuItem>(rawItems.map((m) => [m.id, m]));
    const restored: LocalCartItem[] = held.items.map((it) => {
      const live = menuMap.get(it.id);
      return {
        id: it.id,
        busy_item_id: live?.busy_item_id || it.busy_item_id,
        name: live?.name || it.name,
        price: it.price > 0 ? it.price : (live?.price ?? 0),
        tax_rate: typeof (it as any).tax_rate === "number" ? (it as any).tax_rate : (live?.tax_rate ?? 5),
        discount: live?.discount ?? 0,
        is_vegetarian: live?.is_vegetarian ?? true,
        quantity: it.quantity,
        portion_id: (it as any).portion_id,
        portion_name: (it as any).portion_name,
        image_url: (it as any).image_url || live?.image_url,
        item_notes: it.item_notes || "",
      };
    });
    setActiveTab("terminal");
    setOrderType(held.order_type);
    setSelectedTableId(held.table_id || null);
    setCustomerName(held.customer_name || "");
    setCustomerPhone(held.customer_phone || "");
    setKitchenNote(held.notes || "");
    setPackagingCharge(String(held.packaging_charge || 0));
    setCart(restored);
    setResumedHeldId(held.id);
    setHeldModalOpen(false);
    toast.success(`Resumed "${held.label}"`);
  };

  const handleDeleteHeld = async (id: string) => {
    try {
      const res = await deletePosHeldOrder(id);
      setBoot((prev) => (prev ? { ...prev, held_orders: res.held_orders } : prev));
      toast.success("Held order removed");
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "Failed to delete held order");
    }
  };

  const handleSyncFromBusy = async () => {
    if (isSyncingBusy) return;
    setIsSyncingBusy(true);
    try {
      const res = await syncPosMenuFromBusy();
      const count = res?.items_fetched ?? 0;
      toast.success(count > 0 ? `Synced ${count} items from BUSY!` : "BUSY menu sync triggered");
      await loadBootstrap(false);
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e.message || "BUSY sync failed");
    } finally {
      setIsSyncingBusy(false);
    }
  };

  // ─── Keyboard Shortcuts (F2 Search, F10 Pay) ───────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "F2" || (e.key === "/" && !inInput)) {
        e.preventDefault();
        setActiveTab("terminal");
        searchInputRef.current?.focus();
      } else if (e.key === "F10" && (cart.length > 0 || runningData?.session?.id) && activeTab === "terminal") {
        e.preventDefault();
        setLivePayTarget(null);
        setCheckoutOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!boot && isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[65vh]">
        <ChefLoader variant="inline" />
      </div>
    );
  }

  const selectedTable = boot.tables.find((t) => t.id === selectedTableId) || null;
  const freeTablesForShift = boot.tables.filter(
    (t) =>
      t.id !== runningData?.session?.table_id &&
      !t.current_session &&
      (!t.active_sessions || t.active_sessions.length === 0) &&
      (!t.active_diners || t.active_diners.length === 0) &&
      !["Occupied", "Ordering", "Serving", "Billing", "Reserved", "Inactive"].includes(t.status)
  );
  const canPay = cart.length > 0 || Boolean(runningData?.session?.id);
  const inlineCashNum = parseFloat(inlineCashGiven) || 0;
  const inlineChangeDue =
    selectedPayMode === "Cash" && inlineCashGiven.trim() !== ""
      ? Math.max(0, round2(inlineCashNum - preview.grandTotal))
      : 0;

  return (
    <div
      className={clsx(
        "pos-terminal-root flex flex-col gap-3 bg-[#F3F6FB] dark:bg-[#0b132b] text-[#172033] dark:text-[#f8fafc] -m-6 p-3 sm:p-4 xl:p-5 min-h-[calc(100vh-3.5rem)]",
        activeTab === "terminal"
          ? "xl:h-[calc(100vh-3.5rem)] xl:overflow-hidden"
          : "pb-12 overflow-y-visible"
      )}
      data-pos-root
    >
      {/* ─── 4-TAB TOP CONTROLS & WORKFLOW NAVIGATION BAR ─── */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 bg-[#FFFFFF] border border-[#E2E8F0] p-2 sm:p-2.5 rounded-2xl shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#F3F6FB] border border-[#E2E8F0]">
          {/* Tab 1: POS Terminal */}
          <button
            type="button"
            onClick={() => setActiveTab("terminal")}
            className={clsx(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer",
              activeTab === "terminal"
                ? "bg-[#087A24] text-white shadow-xs"
                : "text-[#64748B] hover:text-[#17212B]"
            )}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>POS Terminal</span>
          </button>

          {/* Tab 2: Live Orders */}
          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            className={clsx(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer",
              activeTab === "orders"
                ? "bg-[#087A24] text-white shadow-xs"
                : readyOrdersCount > 0
                  ? "text-[#087A24] hover:text-emerald-700 font-bold"
                  : "text-[#64748B] hover:text-[#17212B]"
            )}
          >
            {readyOrdersCount > 0 ? (
              <Bell className="w-3.5 h-3.5 animate-bounce" />
            ) : (
              <ClipboardList className="w-3.5 h-3.5" />
            )}
            <span>Live Orders</span>
            {activeLiveOrders.length > 0 && (
              <span
                className={clsx(
                  "px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums",
                  activeTab === "orders"
                    ? "bg-white/20 text-white"
                    : readyOrdersCount > 0
                      ? "bg-[#087A24] text-white"
                      : "bg-[#E9F7EB] text-[#087A24]"
                )}
              >
                {activeLiveOrders.length}
              </span>
            )}
          </button>

          {/* Tab 4: Order History */}
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={clsx(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer",
              activeTab === "history"
                ? "bg-[#087A24] text-white shadow-xs"
                : "text-[#64748B] hover:text-[#17212B]"
            )}
          >
            <History className="w-3.5 h-3.5" />
            <span>Order History</span>
          </button>

          {/* Tab 5: Reports & Analytics */}
          <button
            type="button"
            onClick={() => setActiveTab("reports")}
            className={clsx(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer",
              activeTab === "reports"
                ? "bg-[#087A24] text-white shadow-xs"
                : "text-[#64748B] hover:text-[#17212B]"
            )}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Reports</span>
          </button>
        </div>

        {/* Right Controls: + New Order (Modal) + Tables (Modal) + Sync BUSY + Held Carts + Refresh */}
        <div className="flex items-center gap-2">
          {/* Screen 2 Trigger: New Order Modal */}
          <button
            type="button"
            onClick={() => {
              resetTicket();
              setOrderTypeModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#087A24] hover:bg-[#075C1B] text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>New Order</span>
          </button>

          {/* Screen 4 Trigger: Dine-In Tables Modal */}
          <button
            type="button"
            onClick={() => setTableModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E1E7EB] text-xs font-bold text-[#17212B] hover:bg-[#F7F9FA] transition-colors cursor-pointer shadow-2xs"
          >
            <Utensils className="w-3.5 h-3.5 text-[#087A24]" />
            <span>Tables</span>
          </button>

          {/* Menu Items & Categories CRUD Manager */}
          <button
            type="button"
            onClick={() => navigate("/admin/menu")}
            title="Create, edit, and manage menu items & categories"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#E1E7EB] text-xs font-bold text-[#17212B] hover:bg-[#F7F9FA] transition-colors cursor-pointer shadow-2xs"
          >
            <UtensilsCrossed className="w-3.5 h-3.5 text-[#087A24]" />
            <span>Manage Menu</span>
          </button>

          {boot.busy_enabled && (
            <button
              type="button"
              onClick={handleSyncFromBusy}
              disabled={isSyncingBusy}
              title="Fetch latest items & prices from BUSY"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#E9F7EB] border border-[#087A24]/20 text-xs font-bold text-[#087A24] hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
            >
              <RefreshCw className={clsx("w-3.5 h-3.5", isSyncingBusy && "animate-spin")} />
              <span>{isSyncingBusy ? "Syncing..." : "Sync BUSY"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setHeldModalOpen(true)}
            className={clsx(
              "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shadow-2xs",
              boot.held_orders.length > 0
                ? "bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100"
                : "bg-[#FFFFFF] border-[#E2E8F0] text-[#172033] hover:bg-[#F3F6FB]"
            )}
          >
            <PauseCircle className="w-3.5 h-3.5 text-amber-500" />
            <span>Held ({boot.held_orders.length})</span>
          </button>

          <button
            type="button"
            onClick={() => loadBootstrap(true)}
            disabled={isRefreshing}
            title="Sync menu, kitchen status & tables"
            className="p-2 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] text-[#64748B] hover:text-[#172033] hover:bg-[#F3F6FB] cursor-pointer disabled:opacity-50 shadow-2xs"
          >
            <RefreshCw className={clsx("w-4 h-4", isRefreshing && "animate-spin text-[#2563EB]")} />
          </button>
        </div>
      </div>

      {activeTab === "orders" ? (
        /* ─── SCREEN 9: LIVE POS ORDERS & KITCHEN STATUS ─── */
        <PosLiveOrdersPanel
          orders={liveOrders}
          busyOrderId={busyOrderId}
          onPayOrder={(order) => {
            setLivePayTarget(order);
            setCheckoutInitialMode("single");
            setCheckoutOpen(true);
          }}
          onAddMoreItems={handleOpenPendingOrderInTerminal}
          onMarkServed={handleLiveMarkServed}
          onCompleteOrder={handleLiveCompleteOrder}
          onPrintKot={handleLivePrintKot}
          onPrintReceipt={handleLiveViewOrPrintReceipt}
          onCancelOrder={handleCancelLiveOrder}
          onApproveOrder={handleApproveLiveOrder}
        />
      ) : activeTab === "history" ? (
        /* ─── SCREEN 10: POS ORDER HISTORY ─── */
        <PosHistoryPanel
          onViewBill={(full) => {
            setReceiptModalMode("view_bill");
            setReceiptModalData(full);
          }}
        />
      ) : activeTab === "reports" ? (
        /* ─── SCREEN 12: REPORTS & ANALYTICS ─── */
        <PosReportsView boot={boot} />
      ) : (
        /* ─── SCREENS 5 & 6: COMMERCIAL POS BILLING TERMINAL (3-COLUMN LAYOUT) ─── */
        <>
          {/* Optional Visual Floor Strip (Only for Dine-In) */}
          {showFloorStrip && orderType === "Dine-In" && (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2E8F0] p-3 shadow-2xs">
              <div className="flex items-center justify-between mb-2 px-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  Floor Tables (Optional · {boot.tables.length})
                </p>
                <button
                  type="button"
                  onClick={() => setShowFloorStrip(false)}
                  className="text-xs font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
                >
                  Hide
                </button>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => handleSelectTable(null)}
                  className={clsx(
                    "shrink-0 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer min-w-[105px]",
                    selectedTableId === null
                      ? "bg-[#087A24] border-[#087A24] text-white shadow-2xs"
                      : "bg-[#F3F6FB] border-[#E2E8F0] text-[#172033]"
                  )}
                >
                  <span className="text-xs font-bold block">No Table</span>
                  <span className="text-[10px] opacity-80 block">Walk-in</span>
                </button>

                {boot.tables.map((t) => {
                  const activeSess =
                    t.current_session ||
                    (t.active_sessions && t.active_sessions[0]) ||
                    (t.active_diners && (t.active_diners[0] as any)) ||
                    null;
                  const isSelected = selectedTableId === t.id;
                  const isReserved = t.status === "Reserved";
                  const isPaidBooked =
                    t.is_paid_booked ||
                    activeSess?.payment_status === "Completed" ||
                    Boolean(t.active_diners && t.active_diners.some((d: any) => d.payment_status === "Completed"));
                  const isOccupied = Boolean(
                    (t.occupied_seats && t.occupied_seats > 0) ||
                    activeSess ||
                    t.current_session_id ||
                    (t.active_diners && t.active_diners.length > 0) ||
                    ["Occupied", "Ordering", "Serving", "Billing"].includes(t.status)
                  );

                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectTable(t.id)}
                      className={clsx(
                        "shrink-0 px-3 py-2 rounded-xl border text-left transition-all cursor-pointer min-w-[112px]",
                        isSelected
                          ? "bg-[#087A24] border-[#087A24] text-white shadow-2xs"
                          : isReserved
                            ? "bg-amber-50 border-amber-300 text-amber-900"
                            : isPaidBooked
                              ? "bg-violet-50 border-violet-200 text-violet-800"
                              : isOccupied
                                ? "bg-sky-50 border-sky-200 text-sky-900"
                                : "bg-[#FFFFFF] border-[#E2E8F0] text-[#172033] hover:bg-[#F3F6FB]"
                      )}
                    >
                      <span className="text-xs font-bold block truncate">{t.table_name}</span>
                      <span className="text-[10px] opacity-80 block truncate tabular-nums">
                        {isReserved
                          ? `Reserved (${t.reservation_pax || t.capacity}p)`
                          : isPaidBooked
                            ? "Booked (Paid)"
                            : isOccupied
                              ? `${t.occupied_seats ?? t.capacity}/${t.capacity} Seats`
                              : `${t.capacity} Seats Free`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ─── DEDICATED POS 3-COLUMN HIERARCHICAL LAYOUT: FAST SELLING (LEFT) | 3x3 MENU (CENTER) | BILLING (RIGHT) ─── */}
          <div className="flex-1 min-h-0 flex flex-col xl:flex-row gap-3.5 items-stretch w-full xl:overflow-hidden">
            {/* ═══ COLUMN 1 (LEFT): FREQUENTLY ORDERED DISHES (Ranked by units sold & quantity) ═══ */}
            <div className="hidden lg:flex flex-col shrink-0">
              <PosFrequentlyOrderedSidebar
                items={boot?.frequently_ordered || []}
                hierarchicalItems={hierarchicalData.items}
                onSelectItem={(item) => setSelectedItemOverride(item)}
                onQuickAddToCart={handleQuickAddPopular}
              />
            </div>

            {/* ═══ COLUMN 2 (CENTER): 3x3 HIERARCHICAL MENU BROWSING (STEPS 1 TO 4) ═══ */}
            <div className="flex-1 min-w-0 w-full xl:h-full flex flex-col">
              <PosHierarchicalMenu
                categories={hierarchicalData.categories}
                items={hierarchicalData.items}
                onAddToCart={handleHierarchicalAddToCart}
                selectedItemOverride={selectedItemOverride}
                onClearItemOverride={() => setSelectedItemOverride(null)}
              />
            </div>

            {/* ═══ COLUMN 3 (RIGHT): RIGHT-SIDE ORDER CART (~420px) ═══ */}
            <div id="pos-billing-panel" className="w-full xl:w-[410px] 2xl:w-[420px] shrink-0 xl:h-full rounded-2xl bg-[#FFFFFF] border border-[#E1E7EB] shadow-xs overflow-hidden flex flex-col">
              {/* Ticket Top: Order Type Switcher + Dine-In Table / Service Mode Info */}
              <div className="shrink-0 p-3 sm:p-3.5 border-b border-[#E1E7EB] space-y-2.5 bg-[#FFFFFF]">
                <div className="flex items-center justify-between gap-2">
                  {/* Clean Order Type Tabs (Counter, Dine-In, Parcel) */}
                  <div className="inline-flex items-center p-1 rounded-xl bg-[#F7F9FA] border border-[#E1E7EB]">
                    <button
                      type="button"
                      onClick={() => {
                        setOrderType("Counter");
                        setSelectedTableId(null);
                        setRunningData(null);
                      }}
                      className={clsx(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                        orderType === "Counter"
                          ? "bg-[#087A24] text-white shadow-2xs"
                          : "text-[#64748B] hover:text-[#17212B]"
                      )}
                    >
                      <Zap className="w-3 h-3" />
                      <span>Counter</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOrderType("Dine-In");
                        if (!selectedTableId) {
                          setTableModalOpen(true);
                        }
                      }}
                      className={clsx(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                        orderType === "Dine-In"
                          ? "bg-[#087A24] text-white shadow-2xs"
                          : "text-[#64748B] hover:text-[#17212B]"
                      )}
                    >
                      <Utensils className="w-3 h-3" />
                      <span>Dine-In</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOrderType("Takeaway");
                        setSelectedTableId(null);
                        setRunningData(null);
                      }}
                      className={clsx(
                        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                        orderType === "Takeaway"
                          ? "bg-[#087A24] text-white shadow-2xs"
                          : "text-[#64748B] hover:text-[#17212B]"
                      )}
                    >
                      <ShoppingBag className="w-3 h-3" />
                      <span>Parcel</span>
                    </button>
                  </div>

                  {/* Dine-In Shift Table button if running session on table */}
                  {orderType === "Dine-In" && runningData?.session && selectedTable && (
                    <button
                      type="button"
                      onClick={() => setShiftModalOpen(true)}
                      title="Shift table"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FFFFFF] border border-[#E1E7EB] text-xs font-semibold text-[#17212B] hover:border-[#087A24] cursor-pointer shadow-2xs"
                    >
                      <ArrowRightLeft className="w-3 h-3" />
                      <span className="text-[11px] font-bold">Shift</span>
                    </button>
                  )}
                </div>

                {/* Order # and New Order status pill (Matches Target UI Step 1 to 6) */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2 truncate">
                    <span className="text-xs sm:text-sm font-extrabold text-[#17212B]">
                      Order # {runningData?.session?.token_number ? `KOT-${runningData.session.token_number}` : "KOT-001"}
                    </span>
                    {customerName.trim() && (
                      <span className="text-xs font-bold text-[#087A24] truncate max-w-[130px]">
                        ({customerName.trim()})
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E9F7EB] text-[#087A24] border border-[#087A24]/20 shrink-0">
                      {runningData ? "Running" : "New Order"}
                    </span>
                  </div>

                  {runningData && (
                    <button
                      type="button"
                      onClick={resetTicket}
                      title="Keep this order running and start fresh for the next customer"
                      className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E9F7EB] hover:bg-[#087A24] text-[#087A24] hover:text-white border border-[#087A24]/30 text-[11px] font-bold cursor-pointer transition-colors shrink-0"
                    >
                      <Plus className="w-3 h-3 stroke-[3]" />
                      <span>Next Customer</span>
                    </button>
                  )}
                </div>

                {/* Table Picker Trigger & Dynamic Pax Selector (ONLY FOR DINE-IN) */}
                {orderType === "Dine-In" && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTableModalOpen(true)}
                      className={clsx(
                        "flex-1 flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-bold shadow-2xs cursor-pointer transition-colors",
                        selectedTable
                          ? "bg-[#E9F7EB] border-[#087A24] text-[#087A24]"
                          : "bg-amber-50 border-amber-300 hover:border-amber-500 text-amber-900"
                      )}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Armchair className="w-3.5 h-3.5 text-[#087A24] shrink-0" />
                        <span className="truncate">
                          {selectedTable
                            ? `${selectedTable.table_name} (${selectedTable.capacity} Seats)`
                            : "Select Table * (Required for Dine-In)"}
                        </span>
                      </div>
                      <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0 ml-1" />
                    </button>

                    {/* Quick Pax Counter Stepper */}
                    <div
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white border border-[#E1E7EB] shadow-2xs shrink-0"
                      title="Adjust number of seated guests (Pax)"
                    >
                      <button
                        type="button"
                        onClick={() => setGuestCount((g) => Math.max(1, g - 1))}
                        className="w-5 h-5 rounded-md bg-[#F7F9FA] hover:bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-6 text-center text-xs font-extrabold text-[#087A24]">
                        {guestCount}p
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setGuestCount((g) =>
                            Math.min(selectedTable?.capacity || 20, g + 1)
                          )
                        }
                        className="w-5 h-5 rounded-md bg-[#F7F9FA] hover:bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowFloorStrip((v) => !v)}
                      title="Show visual floor tables"
                      className={clsx(
                        "inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer shrink-0 shadow-2xs",
                        showFloorStrip
                          ? "bg-[#087A24] border-[#087A24] text-white"
                          : "bg-[#FFFFFF] border-[#E1E7EB] text-[#64748B] hover:text-[#17212B]"
                      )}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Floor</span>
                    </button>
                  </div>
                )}
              </div>

              {/* ─── Customer Details Bar: Guest Name FIRST & Mobile SECOND ─── */}
              <div className="px-3.5 py-2.5 bg-[#FFFFFF] border-b border-[#E1E7EB] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#17212B] flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#087A24]" />
                    Customer Details
                  </span>

                  <div className="flex items-center gap-1.5">
                    {returningVisits > 0 && (
                      <span className="text-[10px] font-bold text-[#087A24] bg-[#E9F7EB] border border-[#087A24]/30 px-2 py-0.5 rounded-md">
                        {returningVisits} Visits
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setCustomerModalOpen(true)}
                      title="Search registered customer directory"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#E1E7EB] text-[11px] font-bold text-[#087A24] hover:bg-[#E9F7EB] cursor-pointer shadow-2xs transition-colors"
                    >
                      <Search className="w-3 h-3" />
                      <span>Directory</span>
                    </button>

                    {(customerName || customerPhone) && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerName("");
                          setCustomerPhone("");
                          setReturningVisits(0);
                        }}
                        title="Reset customer"
                        className="p-1 rounded-md text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {/* Field 1: Guest / Person Name FIRST */}
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Customer / Guest Name"
                      className="w-full h-8 pl-8 pr-2 rounded-lg bg-[#F7F9FA] border border-[#E1E7EB] text-xs font-semibold text-[#17212B] placeholder:text-[#64748B] focus:outline-none focus:border-[#087A24] focus:bg-white shadow-2xs transition-all"
                    />
                  </div>

                  {/* Field 2: Mobile Number SECOND */}
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="tel"
                      maxLength={10}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, ""))}
                      placeholder="Mobile (Optional)"
                      className="w-full h-8 pl-8 pr-2 rounded-lg bg-[#F7F9FA] border border-[#E1E7EB] text-xs font-semibold text-[#17212B] placeholder:text-[#64748B] focus:outline-none focus:border-[#087A24] focus:bg-white shadow-2xs transition-all"
                    />
                  </div>
                </div>
              </div>

              {/* Running KOTs (if editing an existing running order) */}
              {loadingRunning ? (
                <div className="shrink-0 p-3 text-center text-xs text-[#64748B]">Loading running bill...</div>
              ) : runningData && runningData.rounds.length > 0 ? (
                <div className="shrink-0 border-b border-[#E1E7EB] bg-[#E9F7EB]/50">
                  <button
                    type="button"
                    onClick={() => setShowRunningItems((v) => !v)}
                    className="w-full px-4 py-2 flex items-center justify-between text-xs font-bold text-[#087A24] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <ChefHat className="w-3.5 h-3.5 text-[#087A24]" />
                      Running KOTs ({runningData.rounds.length} · {formatCurrency(runningData.bill.grand_total)})
                    </span>
                    {showRunningItems ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  {showRunningItems && (
                    <div className="px-4 pb-2.5 space-y-1.5 max-h-32 overflow-y-auto">
                      {runningData.rounds.map((r) => (
                        <div key={r.id} className="rounded-lg bg-[#FFFFFF] px-2.5 py-1.5 text-[11px] border border-[#E2E8F0]">
                          <div className="flex justify-between text-[#64748B] mb-0.5">
                            <span className="font-semibold">KOT #{r.round_number}</span>
                            <span>{r.status}</span>
                          </div>
                          {r.items.map((it) => (
                            <div key={it.id} className="flex justify-between text-[#172033]">
                              <span>{it.quantity}× {it.item_name}</span>
                              <span className="tabular-nums text-[#64748B]">{formatCurrency(it.line_total)}</span>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Cart Items List */}
              <div className="flex-1 min-h-[140px] xl:min-h-0 overflow-y-auto divide-y divide-[#E1E7EB] bg-[#FFFFFF] scrollbar-thin">
                {cart.length === 0 ? (
                  <div className="py-16 px-4 text-center flex flex-col items-center justify-center gap-2.5">
                    <div className="w-16 h-16 rounded-full bg-[#F7F9FA] border border-[#E1E7EB] flex items-center justify-center text-[#64748B]">
                      <ShoppingBag className="w-8 h-8 stroke-[1.5]" />
                    </div>
                    <p className="text-sm font-bold text-[#17212B]">
                      No items added yet
                    </p>
                    <p className="text-xs text-[#64748B]">
                      Select items from the menu
                    </p>
                  </div>
                ) : (
                  cart.map((c) => (
                    <div key={c.id} className="p-3 bg-[#FFFFFF] flex items-center justify-between gap-2.5">
                      {/* Dish Thumbnail Image */}
                      <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-[#E1E7EB]">
                        <img
                          src={c.image_url || "/images/food/others.jpg"}
                          alt={c.name}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      {/* Name & Portion */}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[#17212B] truncate">{c.name}</p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          {c.portion_name ? c.portion_name : (c.is_vegetarian ? "Veg" : "Non-Veg")}
                        </p>
                      </div>

                      {/* Quantity Controls [-] Qty [+] */}
                      <div className="inline-flex items-center gap-1 rounded-lg bg-[#F7F9FA] border border-[#E1E7EB] px-1 py-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateQty(c.id, -1)}
                          className="p-1 text-[#64748B] hover:text-[#17212B] cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold text-[#17212B] min-w-[16px] text-center tabular-nums">
                          {c.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(c.id, 1)}
                          className="p-1 text-[#64748B] hover:text-[#17212B] cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Line Total */}
                      <span className="text-xs font-extrabold text-[#17212B] min-w-[56px] text-right tabular-nums shrink-0">
                        {formatCurrency(c.price * c.quantity)}
                      </span>

                      {/* Remove Trash Button */}
                      <button
                        type="button"
                        onClick={() => removeFromCart(c.id)}
                        title="Remove item"
                        className="p-1 text-[#64748B] hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Kitchen Option Switch */}
              <div className="shrink-0 px-3.5 py-2 border-t border-b border-[#E2E8F0] bg-[#F3F6FB] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSendToKitchen((v) => !v)}
                    className="flex items-center gap-2.5 text-left cursor-pointer group"
                  >
                    <span
                      className={clsx(
                        "w-9 h-5 rounded-full transition-colors p-0.5 flex items-center shrink-0",
                        sendToKitchen ? "bg-[#087A24] justify-end" : "bg-slate-300 justify-start"
                      )}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-xs block" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-[#172033] leading-tight">
                        {sendToKitchen ? "Send to Kitchen (KOT)" : "No Kitchen (Direct Handover)"}
                      </p>
                      <p className="text-[10px] text-[#64748B]">
                        {sendToKitchen
                          ? "Goes to Kitchen Display for preparation"
                          : "For cold drinks, water, ready snacks"}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowExtras((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#087A24] hover:text-[#075C1B] cursor-pointer shrink-0"
                  >
                    <Percent className="w-3 h-3" />
                    <span>{showExtras ? "Hide" : "% Discount"}</span>
                  </button>
                </div>

                {showExtras && (
                  <div className="pt-1 space-y-2">
                    <input
                      type="text"
                      value={kitchenNote}
                      onChange={(e) => setKitchenNote(e.target.value)}
                      placeholder="Order / kitchen note (optional)"
                      className="w-full px-3 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-xs text-[#172033] placeholder:text-[#64748B] shadow-2xs"
                    />

                    {orderType === "Takeaway" && (
                      <div className="flex items-center gap-2">
                        <Package className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                        <span className="text-[11px] text-[#64748B]">Packaging (₹):</span>
                        <input
                          type="number"
                          min={0}
                          max={5000}
                          value={packagingCharge}
                          onChange={(e) => setPackagingCharge(e.target.value)}
                          className="w-24 px-2.5 py-1 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-xs font-bold text-[#172033] tabular-nums shadow-2xs"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={discountType}
                        onChange={(e) => setDiscountType(e.target.value as "none" | "percent" | "flat")}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-xs text-[#172033] shadow-2xs"
                      >
                        <option value="none">No Discount</option>
                        <option value="percent">% Off</option>
                        <option value="flat">Flat ₹ Off</option>
                      </select>
                      {discountType !== "none" && (
                        <>
                          <input
                            type="number"
                            min={0}
                            max={discountType === "percent" ? boot.pos_permissions.max_discount_pct : undefined}
                            value={discountValue}
                            onChange={(e) => setDiscountValue(e.target.value)}
                            placeholder={discountType === "percent" ? `Max ${boot.pos_permissions.max_discount_pct}%` : "₹ Amount"}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-xs font-bold text-[#172033] tabular-nums shadow-2xs"
                          />
                          <input
                            type="text"
                            value={discountReason}
                            onChange={(e) => setDiscountReason(e.target.value)}
                            placeholder="Reason *"
                            className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E2E8F0] text-xs text-[#172033] placeholder:text-[#64748B] shadow-2xs"
                          />
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Totals Breakdown */}
              <div className="shrink-0 px-3.5 py-2 space-y-1 text-xs bg-[#FFFFFF]">
                <div className="flex justify-between text-[#64748B]">
                  <span>Subtotal</span>
                  <span className="tabular-nums font-semibold text-[#172033]">{formatCurrency(preview.subtotal)}</span>
                </div>
                {preview.discount > 0 && (
                  <div className="flex justify-between text-[#16A34A] font-semibold">
                    <span>Discount</span>
                    <span className="tabular-nums">-{formatCurrency(preview.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#64748B]">
                  <span>GST</span>
                  <span className="tabular-nums font-semibold text-[#172033]">{formatCurrency(preview.tax)}</span>
                </div>
                {preview.packaging > 0 && (
                  <div className="flex justify-between text-[#64748B]">
                    <span>Packaging</span>
                    <span className="tabular-nums font-semibold text-[#172033]">{formatCurrency(preview.packaging)}</span>
                  </div>
                )}
                <div className="pt-2.5 mt-1 border-t border-[#E1E7EB] flex items-center justify-between">
                  <span className="text-base font-extrabold text-[#17212B]">Total</span>
                  <span className="text-2xl font-black text-[#087A24] tabular-nums">
                    {formatCurrency(preview.grandTotal)}
                  </span>
                </div>
              </div>

              {/* Payment Mode Selector + Pay Action */}
              <div className="shrink-0 mt-auto p-3 sm:p-3.5 border-t border-[#E1E7EB] bg-[#F7F9FA] space-y-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Payment Mode
                    </span>
                    {selectedPayMode === "Cash" && inlineCashGiven.trim() !== "" && (
                      <span className="text-[11px] font-bold text-[#087A24] tabular-nums">
                        Change: {formatCurrency(inlineChangeDue)}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: "Cash" as SelectedPayMode, label: "Cash", icon: <Banknote className="w-3.5 h-3.5" /> },
                        { id: "UPI" as SelectedPayMode, label: "UPI", icon: <Smartphone className="w-3.5 h-3.5" /> },
                        { id: "Card" as SelectedPayMode, label: "Card", icon: <CreditCard className="w-3.5 h-3.5" /> },
                        { id: "Split" as SelectedPayMode, label: "Split", icon: <Split className="w-3.5 h-3.5" /> },
                      ]
                    ).map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => {
                          setSelectedPayMode(pm.id);
                          if (pm.id === "Split" && canPay) {
                            setCheckoutInitialMode("split");
                            setCheckoutOpen(true);
                          }
                        }}
                        className={clsx(
                          "inline-flex items-center justify-center gap-1 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer shadow-2xs",
                          selectedPayMode === pm.id
                            ? "bg-[#087A24] border-[#087A24] text-white shadow-xs"
                            : "bg-[#FFFFFF] border-[#E1E7EB] text-[#64748B] hover:text-[#17212B] hover:bg-white"
                        )}
                      >
                        {pm.icon}
                        <span>{pm.label}</span>
                      </button>
                    ))}
                  </div>

                  {canPay && selectedPayMode === "Cash" && (
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={inlineCashGiven}
                      onChange={(e) => setInlineCashGiven(e.target.value)}
                      placeholder={`Cash received ₹ (exact ${formatCurrency(preview.grandTotal)})`}
                      className="w-full px-3 py-2 rounded-xl bg-[#FFFFFF] border border-[#E1E7EB] text-xs text-[#17212B] placeholder:text-[#64748B] tabular-nums focus:outline-none focus:border-[#087A24] shadow-2xs"
                    />
                  )}
                  {canPay && (selectedPayMode === "UPI" || selectedPayMode === "Card") && (
                    <input
                      type="text"
                      value={inlinePayRef}
                      onChange={(e) => setInlinePayRef(e.target.value)}
                      placeholder={`${selectedPayMode} Transaction / UTR Ref (optional)`}
                      className="w-full px-3 py-2 rounded-xl bg-[#FFFFFF] border border-[#E1E7EB] text-xs text-[#17212B] placeholder:text-[#64748B] focus:outline-none focus:border-[#087A24] shadow-2xs"
                    />
                  )}
                </div>

                {/* Big Clear Primary Collect CTA (Matches Target Reference) */}
                <button
                  type="button"
                  disabled={!canPay || isSubmitting}
                  onClick={handlePrimaryPayClick}
                  className={clsx(
                    "w-full inline-flex items-center justify-center gap-2 h-12 rounded-xl text-white text-sm font-extrabold shadow-sm cursor-pointer transition-all active:scale-[0.99]",
                    canPay
                      ? "bg-[#087A24] hover:bg-[#075C1B] shadow-emerald-800/10"
                      : "bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                  )}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? "Processing..."
                      : !canPay
                        ? "Add Items to Order"
                        : `Collect ${formatCurrency(preview.grandTotal)}`}
                  </span>
                </button>

                {/* Secondary Actions: Hold / Clear / Send KOT */}
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={handleHoldCart}
                    disabled={cart.length === 0 || isSubmitting}
                    className="inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] text-xs font-semibold text-[#172033] hover:border-amber-400 hover:text-amber-600 disabled:opacity-40 cursor-pointer shadow-2xs"
                  >
                    <PauseCircle className="w-3.5 h-3.5 text-amber-500" />
                    <span>Hold</span>
                  </button>

                  <button
                    type="button"
                    onClick={resetTicket}
                    disabled={(!cart.length && !runningData && !selectedTableId) || isSubmitting}
                    className="inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#FFFFFF] border border-[#E2E8F0] text-xs font-semibold text-[#172033] hover:border-rose-400 hover:text-rose-600 disabled:opacity-40 cursor-pointer shadow-2xs"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                    <span>Clear</span>
                  </button>

                  {runningData?.session && cart.length === 0 ? (
                    <button
                      type="button"
                      onClick={handlePrintProforma}
                      disabled={isSubmitting}
                      className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs disabled:opacity-40 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Proforma Bill</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSendKot}
                      disabled={cart.length === 0 || isSubmitting}
                      className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#E9F7EB] hover:bg-[#087A24] text-[#087A24] hover:text-white border border-[#087A24]/30 text-xs font-bold shadow-2xs disabled:opacity-40 cursor-pointer transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sendToKitchen ? "Send KOT (Pay Later)" : "Save (Pay Later)"}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Mobile & Tablet Floating Cart Sticky Bar (Screen < xl) */}
          {cart.length > 0 && (
            <div className="xl:hidden fixed bottom-3 left-3 right-3 z-30">
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById("pos-billing-panel");
                  el?.scrollIntoView({ behavior: "smooth" });
                }}
                className="w-full bg-[#16A34A] hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm py-3 px-4 rounded-2xl shadow-xl flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4" />
                  <span>{cart.reduce((a, b) => a + b.quantity, 0)} Items Added</span>
                </span>
                <span className="text-sm sm:text-base font-black tabular-nums">
                  {formatCurrency(preview.grandTotal)} · Pay Now →
                </span>
              </button>
            </div>
          )}
        </>
      )}

      {/* ─── PAYMENT SUCCESSFUL + FULL PROFESSIONAL RESTAURANT BILL MODAL ─── */}
      <PosReceiptModal
        isOpen={Boolean(receiptModalData)}
        onClose={() => setReceiptModalData(null)}
        data={receiptModalData}
        restaurant={boot.restaurant}
        mode={receiptModalMode}
      />

      {/* ─── CHECKOUT / SPLIT PAYMENT MODAL ─── */}
      <PosCheckoutModal
        isOpen={checkoutOpen}
        onClose={() => {
          setCheckoutOpen(false);
          setLivePayTarget(null);
        }}
        grandTotal={livePayTarget ? livePayTarget.grand_total : preview.grandTotal}
        initialMode={checkoutInitialMode}
        initialMethod={livePayTarget?.payment_status === "Awaiting Confirmation" ? "UPI" : undefined}
        initialReference={(livePayTarget as any)?.payment_reference || undefined}
        title={
          livePayTarget
            ? `Collect Payment · ${livePayTarget.token_number || livePayTarget.table_name || livePayTarget.order_type}`
            : selectedTable
              ? `Settle ${selectedTable.table_name}`
              : `Settle ${orderType} Order`
        }
        subtitle={
          livePayTarget?.session_code ||
          runningData?.session?.session_code ||
          "POS Payment Checkout"
        }
        isProcessing={isSubmitting}
        onConfirm={executeSettleOrOrderAndPay}
      />

      {/* ─── SHIFT TABLE MODAL ─── */}
      <Modal
        isOpen={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        title="Shift Running Table"
        description={`Move ${runningData?.session?.session_code || "active session"} to an available table`}
        size="md"
      >
        {freeTablesForShift.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center">No free tables available right now.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {freeTablesForShift.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={isSubmitting}
                onClick={() => handleShiftTable(t.id)}
                className="p-3 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#2563EB] hover:bg-[#EFF6FF] text-left transition-all cursor-pointer shadow-2xs"
              >
                <p className="text-sm font-bold text-[#172033]">{t.table_name}</p>
                <p className="text-[11px] text-[#16A34A] font-semibold mt-0.5">Available · {t.capacity} seats</p>
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* ─── HELD / PARKED ORDERS MODAL ─── */}
      <Modal
        isOpen={heldModalOpen}
        onClose={() => setHeldModalOpen(false)}
        title={`Held Orders (${boot.held_orders.length})`}
        description="Resume any parked cart in one click"
        size="md"
      >
        {boot.held_orders.length === 0 ? (
          <p className="text-xs text-[#64748B] py-8 text-center">No parked orders right now.</p>
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto">
            {boot.held_orders.map((h) => {
              const total = h.items.reduce((s, it) => s + it.price * it.quantity, 0);
              return (
                <div
                  key={h.id}
                  className="p-3.5 rounded-xl bg-white border border-[#E2E8F0] flex items-center justify-between gap-3 shadow-2xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-[#172033] truncate">{h.label}</p>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#2563EB]">
                        {h.order_type}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      {h.items.length} item{h.items.length > 1 ? "s" : ""} · ~{formatCurrency(total)}
                      {h.table_name ? ` · ${h.table_name}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleResumeHeld(h)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHeld(h.id)}
                      className="p-1.5 rounded-lg bg-white border border-[#E2E8F0] text-[#64748B] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* ─── SCREEN 2: ORDER TYPE SELECTION MODAL ─── */}
      <PosOrderTypeModal
        isOpen={orderTypeModalOpen}
        onClose={() => setOrderTypeModalOpen(false)}
        currentType={orderType}
        onSelectType={(type) => {
          setOrderType(type);
          if (type === "Dine-In") {
            setTableModalOpen(true);
          } else {
            setSelectedTableId(null);
            setRunningData(null);
            setCustomerModalOpen(true);
          }
        }}
      />

      {/* ─── SCREEN 3: CUSTOMER SELECTION MODAL ─── */}
      <PosCustomerModal
        isOpen={customerModalOpen}
        onClose={() => {
          setCustomerModalOpen(false);
          setActiveTab("terminal");
        }}
        selectedCustomerName={customerName}
        selectedCustomerPhone={customerPhone}
        onSelectCustomer={({ name, phone }) => {
          setCustomerName(name);
          setCustomerPhone(phone);
          setActiveTab("terminal");
        }}
      />

      {/* ─── SCREEN 4: TABLE LIST (DINE-IN) MODAL ─── */}
      <PosTableListModal
        isOpen={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
        tables={boot.tables}
        selectedTableId={selectedTableId}
        onSelectTable={(tableId, chosenPax) => {
          handleSelectTable(tableId, chosenPax);
          if (tableId) {
            setOrderType("Dine-In");
          }
          setActiveTab("terminal");
        }}
        onResumeOccupiedTable={(tableId) => {
          handleResumeOccupiedTable(tableId);
          setActiveTab("terminal");
        }}
        onRefreshTables={() => loadBootstrap(false)}
        onCheckInReservation={handleCheckInReservation}
      />

      {/* ─── SCREEN 7: KOT SENT TO KITCHEN SUCCESS MODAL ─── */}
      <PosKotSuccessModal
        isOpen={kotSuccessModalOpen}
        onClose={() => setKotSuccessModalOpen(false)}
        data={kotSuccessData}
        onPrintKot={(kotData) => {
          if (boot?.restaurant) {
            printPosKot(kotData, boot.restaurant.name || "Agri PHD Chaiwala");
          }
        }}
        onStartNewOrder={() => {
          resetTicket();
          setKotSuccessModalOpen(false);
          setOrderTypeModalOpen(true);
        }}
      />

      {/* ─── SCREEN 11: ORDER COMPLETED CELEBRATION MODAL ─── */}
      <PosOrderCompleteModal
        isOpen={orderCompleteModalOpen}
        onClose={() => setOrderCompleteModalOpen(false)}
        sessionData={orderCompleteData}
        onPrintReceipt={(session) => {
          setReceiptModalMode("payment_success");
          setReceiptModalData(session);
          setOrderCompleteModalOpen(false);
        }}
        onStartNewOrder={() => {
          resetTicket();
          setOrderCompleteModalOpen(false);
          setOrderTypeModalOpen(true);
        }}
      />

      {/* ─── MENU MANAGER MODAL: ADD / EDIT / DELETE DISHES & CATEGORIES ─── */}
      <PosMenuManagerModal
        isOpen={isMenuManagerOpen}
        onClose={() => setIsMenuManagerOpen(false)}
        categories={hierarchicalData.categories}
        items={hierarchicalData.items}
        rawMenuItems={boot.menu_items}
        onRefresh={() => loadBootstrap(true)}
      />
    </div>
  );
}
