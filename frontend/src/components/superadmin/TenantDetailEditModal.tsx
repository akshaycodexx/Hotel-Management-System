// src/components/superadmin/TenantDetailEditModal.tsx
import { useEffect, useState, useCallback } from "react";
import {
  Store,
  User,
  Phone,
  Mail,
  MapPin,
  FileText,
  CreditCard,
  Calendar,
  Table2,
  Users,
  ShoppingBag,
  IndianRupee,
  Pencil,
  Eye,
  Save,
  Copy,
  Check,
  KeyRound,
  AlertCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import Modal from "../common/Modal";
import Spinner from "../common/Spinner";
import ChefLoader from "../ChefLoader";
import PhoneInput from "../common/PhoneInput";
import {
  validatePhoneValue,
  validateEmailValue,
} from "../../utils/contactValidation";
import { fetchTenantDetail, updateTenant } from "../../api/superAdminApi";
import type {
  Tenant,
  TenantDetailResponse,
  TenantStatus,
} from "../../types/tenant";

export type TenantModalMode = "view" | "edit";

interface TenantDetailEditModalProps {
  tenant: Tenant | null;
  isOpen: boolean;
  initialMode?: TenantModalMode;
  onClose: () => void;
  onUpdated: () => void;
  onOpenUsers?: (tenant: Tenant) => void;
}

export default function TenantDetailEditModal({
  tenant,
  isOpen,
  initialMode = "view",
  onClose,
  onUpdated,
  onOpenUsers,
}: TenantDetailEditModalProps) {
  const [mode, setMode] = useState<TenantModalMode>(initialMode);
  const [detail, setDetail] = useState<TenantDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState(false);

  // Edit Form Fields
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [tagline, setTagline] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateVal, setStateVal] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [fssaiLicense, setFssaiLicense] = useState("");
  const [subscriptionPrice, setSubscriptionPrice] = useState<number>(0);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [maxTables, setMaxTables] = useState<number>(25);
  const [status, setStatus] = useState<TenantStatus>("active");
  const [notes, setNotes] = useState("");

  const populateForm = useCallback((t: Tenant) => {
    setName(t.name || "");
    setSlug(t.slug || "");
    setTagline(t.tagline || "");
    setOwnerName(t.owner_name || "");
    setOwnerPhone(t.owner_phone || "");
    setOwnerEmail(t.owner_email || "");
    setAddress(t.address || "");
    setCity(t.city || "");
    setStateVal(t.state || "");
    setGstNumber(t.gst_number || "");
    setFssaiLicense(t.fssai_license || "");
    setSubscriptionPrice(Number(t.subscription_price || 0));
    setStartDate(t.subscription_start_date ? String(t.subscription_start_date).slice(0, 10) : "");
    setEndDate(t.subscription_end_date ? String(t.subscription_end_date).slice(0, 10) : "");
    setMaxTables(Number(t.max_tables || 25));
    setStatus((t.status as TenantStatus) || "active");
    setNotes(t.notes || "");
    setFormError(null);
  }, []);

  const loadDetail = useCallback(async () => {
    if (!tenant) return;
    try {
      setLoading(true);
      const res = await fetchTenantDetail(tenant.id);
      setDetail(res);
      if (res?.tenant) {
        populateForm(res.tenant);
      }
    } catch (err: unknown) {
      const e = err as { message?: string };
      toast.error(e?.message || "Failed to load restaurant details");
    } finally {
      setLoading(false);
    }
  }, [tenant, populateForm]);

  useEffect(() => {
    if (isOpen && tenant) {
      setMode(initialMode);
      setFormError(null);
      populateForm(tenant);
      loadDetail();
    }
  }, [isOpen, tenant, initialMode, populateForm, loadDetail]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    setFormError(null);

    if (!name.trim()) {
      setFormError("Restaurant name is required.");
      return;
    }
    if (!ownerName.trim()) {
      setFormError("Owner name is required.");
      return;
    }

    const phoneErr = validatePhoneValue(ownerPhone, true);
    if (phoneErr) {
      setFormError(phoneErr);
      return;
    }

    const emailErr = validateEmailValue(ownerEmail, false);
    if (emailErr) {
      setFormError(emailErr);
      return;
    }

    try {
      setSaving(true);
      await updateTenant(tenant.id, {
        name: name.trim(),
        slug: slug.trim() || undefined,
        tagline: tagline.trim() || null,
        owner_name: ownerName.trim(),
        owner_phone: ownerPhone.trim(),
        owner_email: ownerEmail.trim() || null,
        address: address.trim() || null,
        city: city.trim() || null,
        state: stateVal.trim() || null,
        gst_number: gstNumber.trim() || null,
        fssai_license: fssaiLicense.trim() || null,
        subscription_price: Number(subscriptionPrice || 0),
        subscription_start_date: startDate || undefined,
        subscription_end_date: endDate || undefined,
        max_tables: Number(maxTables || 25),
        status,
        is_active: status === "active" || status === "trial",
        notes: notes.trim() || null,
      });

      toast.success(`'${name.trim()}' updated successfully`);
      await loadDetail();
      onUpdated();
      setMode("view");
    } catch (err: unknown) {
      const e = err as { message?: string };
      setFormError(e?.message || "Failed to save restaurant changes.");
    } finally {
      setSaving(false);
    }
  };

  const t = detail?.tenant ?? tenant;
  const users = detail?.users ?? [];
  const tables = detail?.tables ?? [];
  const isActive = t?.status === "active";

  const handleCopySlug = () => {
    if (!t?.slug) return;
    navigator.clipboard.writeText(t.slug);
    setCopiedSlug(true);
    setTimeout(() => setCopiedSlug(false), 2000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      title={t ? t.name : "Restaurant Details"}
      description={
        mode === "view"
          ? "Complete restaurant profile, billing details, tables, and staff summary."
          : "Update restaurant profile, owner contact, tax info, and license details."
      }
    >
      {loading && !detail ? (
        <div className="py-6">
          <ChefLoader variant="inline" className="!min-h-56 [&>svg]:w-56" />
        </div>
      ) : !t ? null : (
        <div className="space-y-5">
          {/* Top Action / Mode Switcher Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-700/60">
            <div className="flex flex-wrap items-center gap-2">
              <code className="text-xs px-2 py-1 rounded-lg bg-slate-800 font-mono text-indigo-400 border border-slate-700">
                /{t.slug}
              </code>
              <button
                type="button"
                onClick={handleCopySlug}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-700/60"
                title="Copy Slug"
              >
                {copiedSlug ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  isActive
                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                    : "bg-rose-500/15 text-rose-400 border-rose-500/30"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isActive ? "bg-emerald-400" : "bg-rose-400"
                  }`}
                />
                {isActive ? "Active" : "Deactivated"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {onOpenUsers && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUsers(t);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-amber-400 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Manage Users</span>
                </button>
              )}

              <div className="inline-flex rounded-xl bg-slate-800 border border-slate-700 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode("view");
                    setFormError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    mode === "view"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    populateForm(t);
                    setMode("edit");
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    mode === "edit"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              </div>
            </div>
          </div>

          {/* ─── VIEW MODE ──────────────────────────────────────────────── */}
          {mode === "view" ? (
            <div className="space-y-5">
              {/* 4 Live Operational Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-800/40 border border-slate-700/60">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                    <span>Tables</span>
                    <Table2 className="w-4 h-4 text-indigo-400" />
                  </div>
                  <div className="mt-1.5 text-xl font-extrabold text-slate-100">
                    {t.table_count ?? tables.length}{" "}
                    <span className="text-xs font-medium text-slate-400">
                      / {t.max_tables} max
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-800/40 border border-slate-700/60">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                    <span>Staff Accounts</span>
                    <Users className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="mt-1.5 text-xl font-extrabold text-slate-100">
                    {users.length}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-800/40 border border-slate-700/60">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                    <span>Total Orders</span>
                    <ShoppingBag className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="mt-1.5 text-xl font-extrabold text-slate-100">
                    {t.total_orders ?? 0}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-800/40 border border-slate-700/60">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                    <span>POS Revenue</span>
                    <IndianRupee className="w-4 h-4 text-purple-400" />
                  </div>
                  <div className="mt-1.5 text-xl font-extrabold text-slate-100">
                    ₹{Number(t.total_revenue || 0).toLocaleString("en-IN")}
                  </div>
                </div>
              </div>

              {/* Structured Info Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Business & Owner Contact */}
                <div className="p-4 rounded-xl bg-slate-800/30 border border-slate-700/60 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-100 pb-2 border-b border-slate-700/50">
                    <Store className="w-4 h-4 text-indigo-400" />
                    <span>Business &amp; Owner Details</span>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-[11px] text-slate-400">Restaurant Name</dt>
                      <dd className="font-semibold text-slate-100 mt-0.5">{t.name}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400">Tagline</dt>
                      <dd className="font-medium text-slate-200 mt-0.5">
                        {t.tagline || "Not set"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400 flex items-center gap-1">
                        <User className="w-3 h-3" /> Owner Name
                      </dt>
                      <dd className="font-semibold text-slate-100 mt-0.5">{t.owner_name}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Phone className="w-3 h-3" /> Phone / WhatsApp
                      </dt>
                      <dd className="font-mono font-medium text-slate-200 mt-0.5">
                        {t.owner_phone}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Mail className="w-3 h-3" /> Email
                      </dt>
                      <dd className="font-medium text-slate-200 mt-0.5 break-all">
                        {t.owner_email || "Not set"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> City / State
                      </dt>
                      <dd className="font-medium text-slate-200 mt-0.5">
                        {[t.city, t.state].filter(Boolean).join(", ") || "Not set"}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] text-slate-400">Full Address</dt>
                      <dd className="font-medium text-slate-200 mt-0.5">
                        {t.address || "Not set"}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* License, Tax & Notes */}
                <div className="p-4 rounded-xl bg-slate-800/30 border border-slate-700/60 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-100 pb-2 border-b border-slate-700/50">
                    <CreditCard className="w-4 h-4 text-indigo-400" />
                    <span>License, Tax &amp; Billing</span>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-[11px] text-slate-400">Plan</dt>
                      <dd className="font-semibold text-indigo-400 mt-0.5">
                        Full Suite
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400">Annual Fee</dt>
                      <dd className="font-bold text-slate-100 mt-0.5">
                        ₹{Number(t.subscription_price || 0).toLocaleString("en-IN")}/yr
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> Start Date
                      </dt>
                      <dd className="font-mono font-medium text-slate-200 mt-0.5">
                        {t.subscription_start_date}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Calendar className="w-3 h-3" /> Valid Till
                      </dt>
                      <dd className="font-mono font-medium text-slate-200 mt-0.5">
                        {t.subscription_end_date}{" "}
                        <span className="text-[11px] text-slate-400">
                          ({(t.days_remaining ?? 0) > 0 ? `${t.days_remaining}d left` : "Expired"})
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400 flex items-center gap-1">
                        <FileText className="w-3 h-3" /> GST Number
                      </dt>
                      <dd className="font-mono font-medium text-slate-200 mt-0.5">
                        {t.gst_number || "Not set"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400">FSSAI License</dt>
                      <dd className="font-mono font-medium text-slate-200 mt-0.5">
                        {t.fssai_license || "Not set"}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] text-slate-400">Admin Notes</dt>
                      <dd className="font-medium text-slate-200 mt-0.5">
                        {t.notes || "No notes added."}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* Staff Accounts Preview */}
              {users.length > 0 && (
                <div className="p-4 rounded-xl bg-slate-800/30 border border-slate-700/60 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-100">
                      Registered Users ({users.length})
                    </span>
                    {onOpenUsers && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenUsers(t);
                        }}
                        className="text-xs font-semibold text-indigo-400 hover:underline"
                      >
                        Edit Credentials
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {users.map((u) => (
                      <div
                        key={u.id}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700/60 text-xs"
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            u.is_active ? "bg-emerald-400" : "bg-rose-400"
                          }`}
                        />
                        <span className="font-mono font-semibold text-slate-100">
                          {u.username}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400 font-semibold">
                          {u.role}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-700/60">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    populateForm(t);
                    setMode("edit");
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/25 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Restaurant</span>
                </button>
              </div>
            </div>
          ) : (
            /* ─── EDIT MODE ──────────────────────────────────────────────── */
            <form onSubmit={handleSave} className="space-y-5">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Section 1: Business Profile */}
              <div className="p-4 rounded-xl bg-slate-800/30 border border-slate-700/60 space-y-3.5">
                <h3 className="text-xs font-bold text-slate-100 flex items-center gap-2 pb-2 border-b border-slate-700/50">
                  <Store className="w-4 h-4 text-indigo-400" />
                  <span>Restaurant Profile</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Restaurant Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Domain Slug *
                    </label>
                    <input
                      type="text"
                      required
                      value={slug}
                      onChange={(e) =>
                        setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-"))
                      }
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Tagline
                    </label>
                    <input
                      type="text"
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                      placeholder="Cuisine speciality"
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Owner, Location & Compliance */}
              <div className="p-4 rounded-xl bg-slate-800/30 border border-slate-700/60 space-y-3.5">
                <h3 className="text-xs font-bold text-slate-100 flex items-center gap-2 pb-2 border-b border-slate-700/50">
                  <User className="w-4 h-4 text-indigo-400" />
                  <span>Owner, Contact &amp; Compliance</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Owner Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Owner Phone *
                    </label>
                    <PhoneInput
                      value={ownerPhone}
                      onChange={setOwnerPhone}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Email Address
                    </label>
                    {(() => {
                      const emailErr = ownerEmail.trim()
                        ? validateEmailValue(ownerEmail, false)
                        : null;
                      return (
                        <>
                          <input
                            type="email"
                            value={ownerEmail}
                            onChange={(e) => setOwnerEmail(e.target.value)}
                            placeholder="owner@restaurant.com"
                            className={`w-full px-3 py-2 text-xs bg-slate-950 border rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none ${
                              emailErr
                                ? "border-rose-500/70 focus:border-rose-500"
                                : ownerEmail.trim()
                                ? "border-emerald-500/50 focus:border-emerald-500"
                                : "border-slate-700 focus:border-indigo-500"
                            }`}
                          />
                          {emailErr && (
                            <p className="mt-1 text-[10px] text-rose-400 font-medium">
                              {emailErr}
                            </p>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      City
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      State
                    </label>
                    <input
                      type="text"
                      value={stateVal}
                      onChange={(e) => setStateVal(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Full Address
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      GST Number
                    </label>
                    <input
                      type="text"
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      FSSAI License No.
                    </label>
                    <input
                      type="text"
                      value={fssaiLicense}
                      onChange={(e) => setFssaiLicense(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Admin Notes
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: License & Billing */}
              <div className="p-4 rounded-xl bg-slate-800/30 border border-slate-700/60 space-y-3.5">
                <h3 className="text-xs font-bold text-slate-100 flex items-center gap-2 pb-2 border-b border-slate-700/50">
                  <CreditCard className="w-4 h-4 text-indigo-400" />
                  <span>License &amp; Billing</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Annual Fee (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={subscriptionPrice}
                      onChange={(e) => setSubscriptionPrice(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Valid Till
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Max Tables
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={maxTables}
                      onChange={(e) => setMaxTables(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Account Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as TenantStatus)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700 rounded-xl text-slate-100 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="active">Active</option>
                      <option value="suspended">Deactivated</option>
                      <option value="expired">Expired</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Form Footer */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-700/60">
                <button
                  type="button"
                  onClick={() => setMode("view")}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/25 transition-all disabled:opacity-50"
                >
                  {saving ? <Spinner size="sm" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
}
