import { useState, useMemo, useEffect } from "react";
import Modal from "../common/Modal";
import { Search, User, Phone, UserCheck, X, ArrowRight, Mail } from "lucide-react";
import { clsx } from "clsx";

export interface CustomerData {
  id: string;
  name: string;
  phone: string;
  email?: string;
  order_count: number;
}

const DEFAULT_CUSTOMERS: CustomerData[] = [
  { id: "c1", name: "Rohan Sharma", phone: "9876543210", email: "rohan@gmail.com", order_count: 7 },
  { id: "c2", name: "Priya Patel", phone: "9876543209", email: "priya@gmail.com", order_count: 5 },
  { id: "c3", name: "Amit Kumar", phone: "9876543208", email: "amit@gmail.com", order_count: 3 },
  { id: "c4", name: "Rahul Verma", phone: "9123456789", email: "rahul@gmail.com", order_count: 8 },
  { id: "c5", name: "Sneha Reddy", phone: "9876512345", email: "sneha@gmail.com", order_count: 4 },
];

interface PosCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedCustomerName?: string;
  selectedCustomerPhone?: string;
  onSelectCustomer: (customer: { name: string; phone: string }) => void;
}

export default function PosCustomerModal({
  isOpen,
  onClose,
  selectedCustomerName = "",
  selectedCustomerPhone = "",
  onSelectCustomer,
}: PosCustomerModalProps) {
  const [search, setSearch] = useState("");
  const [customers, setCustomers] = useState<CustomerData[]>(() => {
    try {
      const saved = localStorage.getItem("rms_pos_customers");
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return DEFAULT_CUSTOMERS;
  });

  // Direct New Customer fields
  const [nameInput, setNameInput] = useState(selectedCustomerName && selectedCustomerName !== "Walk-in Guest" ? selectedCustomerName : "");
  const [phoneInput, setPhoneInput] = useState(selectedCustomerPhone && selectedCustomerPhone !== "0000000000" ? selectedCustomerPhone : "");
  const [emailInput, setEmailInput] = useState("");

  useEffect(() => {
    if (isOpen) {
      setNameInput(selectedCustomerName && selectedCustomerName !== "Walk-in Guest" ? selectedCustomerName : "");
      setPhoneInput(selectedCustomerPhone && selectedCustomerPhone !== "0000000000" ? selectedCustomerPhone : "");
      setSearch("");
    }
  }, [isOpen, selectedCustomerName, selectedCustomerPhone]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.email && c.email.toLowerCase().includes(q))
    );
  }, [customers, search]);

  const handleSelect = (name: string, phone: string) => {
    onSelectCustomer({ name, phone });
    onClose();
  };

  const handleSaveAndContinue = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedName = nameInput.trim();
    const digits = phoneInput.replace(/\D/g, "");

    if (!trimmedName && !digits) {
      // If empty, proceed as Walk-in Guest
      handleSelect("Walk-in Guest", "");
      return;
    }

    const finalName = trimmedName || "Customer";
    const newCust: CustomerData = {
      id: `c_${Date.now()}`,
      name: finalName,
      phone: digits,
      email: emailInput.trim() || undefined,
      order_count: 1,
    };

    const updated = [newCust, ...customers.filter((c) => c.phone !== digits)];
    setCustomers(updated);
    try {
      localStorage.setItem("rms_pos_customers", JSON.stringify(updated));
    } catch {
      // ignore
    }

    handleSelect(finalName, digits);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Customer Details"
      description="Enter customer name & phone or choose from existing directory"
      size="xl"
    >
      <div className="pos-terminal-root space-y-4 py-1" data-pos-root>
        {/* 2-Column Layout matching Mockup: Left = Existing Directory Search | Right = Direct New Customer Form */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Left Column: Search & Existing Customers */}
          <div className="space-y-3 bg-[#F8FAFC] border border-[#E2E8F0] p-4 rounded-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-[#475569]">
                Select Existing Customer
              </span>
              <span className="text-[11px] font-bold text-[#2563EB] bg-[#EFF6FF] px-2 py-0.5 rounded-full">
                {customers.length} registered
              </span>
            </div>

            {/* Instant Search Bar */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or mobile number..."
                className="w-full h-10 pl-9 pr-8 rounded-xl bg-white border border-[#E2E8F0] text-xs font-semibold text-[#172033] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-2xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#172033] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Customers Scrollable List */}
            <div className="max-h-[260px] overflow-y-auto space-y-2 pr-1">
              {filtered.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#64748B]">
                  No matching customer found. Enter details on the right to register!
                </div>
              ) : (
                filtered.map((c) => {
                  const isCurrent =
                    selectedCustomerPhone === c.phone ||
                    (selectedCustomerName === c.name && c.name !== "Walk-in Guest");

                  return (
                    <div
                      key={c.id}
                      onClick={() => handleSelect(c.name, c.phone)}
                      className={clsx(
                        "flex items-center justify-between gap-3 p-3 rounded-xl border transition-all cursor-pointer bg-white group",
                        isCurrent
                          ? "border-[#2563EB] bg-[#EFF6FF] shadow-xs"
                          : "border-[#E2E8F0] hover:border-[#2563EB]/60 hover:bg-[#EFF6FF]/40 shadow-2xs"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[#EFF6FF] border border-[#2563EB]/20 flex items-center justify-center text-[#2563EB] shrink-0 font-black text-xs">
                          {c.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-black text-[#172033] truncate group-hover:text-[#2563EB] transition-colors">
                            {c.name}
                          </p>
                          <p className="text-[11px] text-[#64748B] font-semibold mt-0.5">
                            +91 {c.phone}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#F1F5F9] text-[#475569]">
                          {c.order_count} orders
                        </span>
                        <button
                          type="button"
                          className={clsx(
                            "px-2.5 py-1 rounded-lg text-xs font-bold transition-all",
                            isCurrent
                              ? "bg-[#2563EB] text-white"
                              : "bg-[#EFF6FF] text-[#2563EB] group-hover:bg-[#2563EB] group-hover:text-white"
                          )}
                        >
                          Select
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Direct New Customer Form */}
          <form
            onSubmit={handleSaveAndContinue}
            className="space-y-3.5 bg-white border border-[#E2E8F0] p-4 rounded-2xl flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#475569]">
                  New Customer Entry
                </span>
                <span className="text-[11px] font-bold text-[#16A34A] bg-emerald-50 px-2 py-0.5 rounded-full">
                  Quick Save
                </span>
              </div>

              {/* Mobile Number (10 Digits) */}
              <div>
                <label className="block text-xs font-bold text-[#172033] mb-1">
                  Mobile Number *
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    maxLength={10}
                    value={phoneInput}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "");
                      setPhoneInput(digits);
                      // Auto-suggest name if found in existing customers
                      const match = customers.find((c) => c.phone === digits);
                      if (match && !nameInput) {
                        setNameInput(match.name);
                      }
                    }}
                    placeholder="Enter 10-digit mobile number"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E2E8F0] text-xs font-bold text-[#172033] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-2xs"
                    autoFocus
                  />
                </div>
              </div>

              {/* Customer Full Name */}
              <div>
                <label className="block text-xs font-bold text-[#172033] mb-1">
                  Customer Full Name *
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E2E8F0] text-xs font-bold text-[#172033] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-2xs"
                  />
                </div>
              </div>

              {/* Email (Optional) */}
              <div>
                <label className="block text-xs font-bold text-[#172033] mb-1">
                  Email Address <span className="text-[#94A3B8] font-normal">(Optional)</span>
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="customer@gmail.com"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-[#E2E8F0] text-xs text-[#172033] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB] shadow-2xs"
                  />
                </div>
              </div>
            </div>

            {/* Form Submit Button */}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2 mt-2"
            >
              <span>Save & Continue to Order</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Bottom Bar: Quick Walk-in Guest Button */}
        <div className="flex items-center justify-between pt-3 border-t border-[#E2E8F0]">
          <p className="text-[11px] text-[#64748B] font-medium">
            Customer details enable SMS receipts & loyalty tracking.
          </p>

          <button
            type="button"
            onClick={() => handleSelect("Walk-in Guest", "")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#172033] text-xs font-extrabold transition-colors cursor-pointer shadow-2xs"
          >
            <UserCheck className="w-4 h-4 text-[#2563EB]" />
            <span>Skip (Walk-in Guest)</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
