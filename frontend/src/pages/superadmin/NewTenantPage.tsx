// src/pages/superadmin/NewTenantPage.tsx
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Store,
  User,
  Lock,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ArrowLeft,
  Sparkles,
} from "lucide-react";
import { createTenant } from "../../api/superAdminApi";
import type { CreateTenantPayload, SubscriptionPlan, CreateTenantResponse } from "../../types/tenant";
import { ROUTES } from "../../utils/constants";
import Spinner from "../../components/common/Spinner";
import PhoneInput from "../../components/common/PhoneInput";
import {
  validatePhoneValue,
  validateEmailValue,
} from "../../utils/contactValidation";

export default function NewTenantPage() {
  const navigate = useNavigate();

  // Form State
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [isSlugManual, setIsSlugManual] = useState(false);
  const [tagline, setTagline] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [address, setAddress] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [fssaiLicense, setFssaiLicense] = useState("");

  const [plan] = useState<SubscriptionPlan>("Full Suite");
  const [price, setPrice] = useState<number>(15000);
  const [durationMonths, setDurationMonths] = useState<number>(12);
  const [maxTables, setMaxTables] = useState<number>(25);

  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("Admin@1234");
  const [notes, setNotes] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successResult, setSuccessResult] = useState<CreateTenantResponse | null>(null);
  const [copied, setCopied] = useState(false);

  // Auto-slug generator from restaurant name
  const handleNameChange = (val: string) => {
    setName(val);
    if (!isSlugManual) {
      const generated = val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      setSlug(generated);
      if (!adminUsername || adminUsername.endsWith("-admin")) {
        setAdminUsername(generated ? `${generated}-admin` : "");
      }
    }
  };

  const generateRandomPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$";
    let pass = "";
    for (let i = 0; i < 10; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setAdminPassword(pass);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Restaurant name is required.");
      return;
    }
    if (!ownerName.trim()) {
      setError("Owner name is required.");
      return;
    }
    const phoneErr = validatePhoneValue(ownerPhone, true);
    if (phoneErr) {
      setError(phoneErr);
      return;
    }
    const emailErr = validateEmailValue(ownerEmail, false);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    try {
      setLoading(true);
      const payload: CreateTenantPayload = {
        name: name.trim(),
        slug: slug.trim() || undefined,
        tagline: tagline.trim() || undefined,
        owner_name: ownerName.trim(),
        owner_phone: ownerPhone.trim(),
        owner_email: ownerEmail.trim() || undefined,
        city: city.trim() || undefined,
        state: state.trim() || undefined,
        address: address.trim() || undefined,
        gst_number: gstNumber.trim() || undefined,
        fssai_license: fssaiLicense.trim() || undefined,
        subscription_plan: plan,
        subscription_price: price,
        duration_months: durationMonths,
        max_tables: maxTables,
        admin_username: adminUsername.trim() || undefined,
        admin_password: adminPassword,
        admin_name: ownerName.trim(),
        notes: notes.trim() || undefined,
      };

      const res = await createTenant(payload);
      const created = (res as any)?.data ?? res;
      toast.success(
        created?.message || `Restaurant '${name.trim()}' created successfully!`
      );
      navigate(ROUTES.SUPERADMIN_TENANTS, { replace: true });
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError(e?.message || "Failed to onboard restaurant.");
    } finally {
      setLoading(false);
    }
  };

  const copyWhatsAppMessage = () => {
    if (!successResult) return;
    const msg = `🎉 *Welcome to ${successResult.name}!*

Your Restaurant Management Software platform has been successfully provisioned and activated:

🔗 *Admin Login Portal:* ${window.location.origin}/login
🏢 *Restaurant ID (Slug):* ${successResult.slug}
👤 *Admin Username:* ${successResult.admin_username}
🔑 *Initial Password:* ${adminPassword}

📱 *Live Customer QR Menu Link:*
${window.location.origin}/${successResult.slug}/menu

For any technical assistance or inquiries, please contact our support desk. Wishing you great business success! 🚀`;

    navigator.clipboard.writeText(msg);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Back button */}
      <div className="flex items-center justify-between">
        <Link
          to={ROUTES.SUPERADMIN_TENANTS}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-200 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Restaurants
        </Link>
        <span className="text-xs font-semibold bg-indigo-500/15 text-indigo-400 px-2.5 py-1 rounded-full border border-indigo-500/30">
          Client Onboarding Wizard
        </span>
      </div>

      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
          Onboard New Client Restaurant
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-1">
          Register a new client restaurant. The platform will automatically provision dedicated data partitioning, initial dining tables, category templates, and administrator credentials.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Success Modal / Card */}
      {successResult && (
        <div className="p-6 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-emerald-400">
                Restaurant Activated Successfully!
              </h2>
              <p className="text-xs text-slate-400">
                Account created, {successResult.table_count} default tables and menu categories provisioned.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-900 border border-slate-700/60 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Restaurant:</span>
              <span className="font-bold text-slate-100">{successResult.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Domain Slug:</span>
              <code className="font-mono font-bold text-indigo-400">/{successResult.slug}</code>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Admin Username:</span>
              <span className="font-mono font-bold text-slate-100">{successResult.admin_username}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Initial Password:</span>
              <span className="font-mono font-bold text-slate-100">{adminPassword}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={copyWhatsAppMessage}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 transition-all"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? "Copied Message!" : "Copy WhatsApp Message"}</span>
            </button>
            <Link
              to={ROUTES.SUPERADMIN_TENANTS}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 border border-slate-700/60 text-slate-300 hover:bg-slate-800 shadow-sm transition-all"
            >
              Go to Restaurants List
            </Link>
          </div>
        </div>
      )}

      {/* Main Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Restaurant Identity */}
        <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-700/60">
            <Store className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-100">
              1. Restaurant Profile & Domain Slug
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Restaurant Business Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Royal Spice Restaurant & Bar"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Domain Slug (URL identifier) *
              </label>
              <div className="flex items-center">
                <span className="text-xs px-2.5 py-2 bg-slate-800 border border-r-0 border-slate-700/60 rounded-l-xl text-slate-400 font-mono">
                  /
                </span>
                <input
                  type="text"
                  required
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-"));
                    setIsSlugManual(true);
                  }}
                  placeholder="e.g. royal-spice"
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700/60 rounded-r-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Customer menu: app.com/{slug || "slug"}/menu
              </p>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Tagline / Cuisine Speciality
              </label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g. Authentic North Indian & Tandoori Delicacies"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Owner & Location */}
        <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-700/60">
            <User className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-100">
              2. Owner & Business Contact Details
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Owner Full Name *
              </label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Mr. Rajesh Khanna"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Owner Mobile / WhatsApp *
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
                      placeholder="e.g. owner@royalspice.com"
                      className={`w-full px-3 py-2 text-xs bg-slate-950 border rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none ${
                        emailErr
                          ? "border-rose-500/70 focus:border-rose-500"
                          : ownerEmail.trim()
                          ? "border-emerald-500/50 focus:border-emerald-500"
                          : "border-slate-700/60 focus:ring-2 focus:ring-indigo-500"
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
                placeholder="e.g. Delhi / Noida"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                State
              </label>
              <input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="e.g. Uttar Pradesh"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Full Physical Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Shop 12, Sector 18"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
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
                placeholder="e.g. 07AAAAA0000A1Z5"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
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
                placeholder="e.g. 10020011000123"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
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
                placeholder="e.g. 50% advance received"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Subscription & Pricing */}
        <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-700/60">
            <CreditCard className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-100">
              3. Subscription Plan & Pricing
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Plan
              </label>
              <div className="w-full px-3 py-2 text-xs font-semibold bg-indigo-500/10 border border-indigo-500/30 rounded-xl text-indigo-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Full Suite (All Features)</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Selling Price (₹)
              </label>
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                placeholder="e.g. 15000"
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Duration
              </label>
              <select
                value={durationMonths}
                onChange={(e) => setDurationMonths(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                <option value={1}>1 Month (Monthly)</option>
                <option value={3}>3 Months (Quarterly)</option>
                <option value={6}>6 Months (Half-Yearly)</option>
                <option value={12}>1 Year (Annual)</option>
                <option value={24}>2 Years</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Max Allowed Tables
              </label>
              <input
                type="number"
                value={maxTables}
                onChange={(e) => setMaxTables(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Section 4: Initial Admin User Account */}
        <div className="bg-slate-900 rounded-2xl border border-slate-700/60 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-700/60">
            <Lock className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-100">
              4. Initial Restaurant Admin Credentials
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Admin Username *
              </label>
              <input
                type="text"
                required
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
                placeholder="e.g. royal-admin"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-300">
                  Initial Password *
                </label>
                <button
                  type="button"
                  onClick={generateRandomPassword}
                  className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" /> Generate Random
                </button>
              </div>
              <input
                type="text"
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-slate-950 border border-slate-700/60 rounded-xl text-slate-100 placeholder-slate-500 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Link
            to={ROUTES.SUPERADMIN_TENANTS}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold border border-slate-700/60 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30 transition-all disabled:opacity-50"
          >
            {loading ? <Spinner size="sm" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>Provision & Activate Restaurant</span>
          </button>
        </div>
      </form>
    </div>
  );
}
