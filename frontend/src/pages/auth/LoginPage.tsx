// src/pages/auth/LoginPage.tsx
import React, { useState, useCallback, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  useAppDispatch,
  useIsAuthenticated,
  useAuthLoading,
  useCurrentUser,
  useAppSelector,
} from "../../store/hooks";
import { loginUser, clearAuthError } from "../../store/slices/authSlice";
import {
  ChefHat,
  User as UserIcon,
  Lock,
  ArrowRight,
  AlertCircle,
  Info,
  Eye,
  EyeOff,
  Utensils,
  TrendingUp,
  Smile,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { ROUTES } from "../../utils/constants";
import ThemeToggle from "../../components/common/ThemeToggle";
import type { UserRole } from "../../types/auth";

// ─── Role → Default Landing Route ───────────────────────────────────────────

const ROLE_LANDING: Partial<Record<UserRole, string>> = {
  SuperAdmin: ROUTES.SUPERADMIN_DASHBOARD,
  Admin: ROUTES.ADMIN_DASHBOARD,
  Accountant: ROUTES.ACCOUNTANT_REVIEW,
  "Kitchen Staff": ROUTES.KITCHEN_DISPLAY,
  Waiter: ROUTES.WAITER_DASHBOARD,
};

interface LocationState {
  from?: { pathname: string };
  message?: string;
  messageType?: "warning" | "info" | "error";
}

// ─── Pure Vector SVG Icons & Decorative Elements (No Photos) ────────────────

function RestroLogo({ className = "w-10 h-10 text-orange-500" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      {/* Steam lines */}
      <path d="M18 10C18 7.5 20 6.5 20 4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
      <path d="M24 9C24 6.5 26 5.5 26 3" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M30 10C30 7.5 32 6.5 32 4" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
      {/* Dome Top Knob */}
      <circle cx="24" cy="14" r="2.5" fill="currentColor" />
      {/* Cloche Dome */}
      <path d="M9 28C9 19.7 15.7 13 24 13C32.3 13 39 19.7 39 28H9Z" fill="currentColor" />
      {/* Platter Base */}
      <rect x="5" y="30" width="38" height="4" rx="2" fill="currentColor" />
      <path d="M12 34H36" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
    </svg>
  );
}

function OrangeBrushUnderline({ className = "w-36 h-3" }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 16" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      <path
        d="M4 11C42 4 102 4 136 9C104 15 36 15 4 11Z"
        fill="#f97316"
      />
    </svg>
  );
}

function ChefHatWatermark({ className = "w-52 h-52 text-orange-400/15" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z" />
      <line x1="6" y1="17" x2="18" y2="17" />
    </svg>
  );
}

function DecorativeUtensilPattern() {
  return (
    <svg className="w-full h-full opacity-[0.035] pointer-events-none" xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60">
      <path d="M30 15v10m-4-10v5m8-5v5m-4 15v10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="15" cy="45" r="4" stroke="currentColor" strokeWidth="2" fill="none" />
      <circle cx="45" cy="15" r="4" stroke="currentColor" strokeWidth="2" fill="none" />
    </svg>
  );
}

// ─── Main Component ──────────────────────────────────────────────────────────

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useIsAuthenticated();
  const isLoading = useAuthLoading();
  const user = useCurrentUser();
  const error = useAppSelector((state) => state.auth.error);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showDevHints, setShowDevHints] = useState(false);

  const state = location.state as LocationState | null;
  const [redirectMessage, setRedirectMessage] = useState<string | null>(
    state?.message ?? null
  );
  const messageType = state?.messageType ?? "info";

  // Redirect authenticated users to their role's home page
  useEffect(() => {
    if (isAuthenticated && user) {
      if (user.role === "Pending" || user.is_role_assigned === false) return;
      const destination = ROLE_LANDING[user.role] ?? ROUTES.ADMIN_DASHBOARD;
      navigate(destination, { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  useEffect(() => {
    dispatch(clearAuthError());
  }, [dispatch]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const uname = username.trim();
      if (!uname || !password) return;

      setRedirectMessage(null);

      try {
        const result = await dispatch(
          loginUser({ username: uname, password })
        ).unwrap();
        const loggedInUser = result?.user;

        if (loggedInUser) {
          const destination =
            ROLE_LANDING[loggedInUser.role as UserRole] ??
            ROUTES.ADMIN_DASHBOARD;
          navigate(destination, { replace: true });
        } else {
          navigate(ROUTES.ADMIN_DASHBOARD, { replace: true });
        }
      } catch {
        // Error already stored in Redux slice
      }
    },
    [username, password, dispatch, navigate]
  );

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row relative overflow-x-hidden bg-[#fbf8f3] dark:bg-[#120a05] font-sans antialiased select-none">
      {/* ─── Floating Theme Toggle Top Right ─── */}
      <div className="absolute top-4 right-4 z-40">
        <div className="bg-white/90 dark:bg-stone-900/90 backdrop-blur-md p-1 rounded-full border border-stone-200/80 dark:border-stone-800 shadow-md">
          <ThemeToggle />
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* LEFT PANEL: Deep Espresso & Restaurant Ambiance (Desktop)  */}
      {/* Hidden on mobile to keep form immediately accessible       */}
      {/* ═══════════════════════════════════════════════════════════ */}
      <div className="hidden lg:flex relative w-[46%] xl:w-[48%] min-h-screen flex-col justify-between p-10 xl:p-14 overflow-hidden bg-gradient-to-b from-[#1b0f08] via-[#160c06] to-[#0f0703] text-white">
        {/* Subtle Decorative Pattern Background */}
        <div className="absolute inset-0 bg-repeat pointer-events-none">
          <DecorativeUtensilPattern />
        </div>

        {/* Ambient Warm Golden & Orange Lighting Orbs */}
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-orange-600/15 blur-3xl pointer-events-none" />
        <div className="absolute top-1/2 left-1/3 w-80 h-80 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-20 -left-20 w-80 h-80 rounded-full bg-orange-700/15 blur-3xl pointer-events-none" />

        {/* ─── Top Brand Header ─── */}
        <div className="relative z-20 flex items-center gap-3.5">
          <div className="p-2.5 rounded-2xl bg-orange-500/20 border border-orange-500/35 text-orange-500 shadow-md">
            <RestroLogo className="w-8 h-8 text-orange-500" />
          </div>
          <div>
            <span className="text-2xl font-black tracking-tight text-white font-serif">
              Restro
            </span>
            <p className="text-[10px] font-bold text-orange-300/80 uppercase tracking-widest -mt-0.5">
              Restaurant Management
            </p>
          </div>
        </div>

        {/* ─── Hero Headline & Feature Highlights ─── */}
        <div className="relative z-20 my-auto py-6 max-w-lg">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-400 text-xs font-bold mb-5 tracking-wide">
            <CheckCircle2 className="w-3.5 h-3.5 text-orange-400" />
            <span>Smart POS & Restaurant Suite</span>
          </div>

          <h1 className="text-4xl xl:text-5xl font-black text-white tracking-tight leading-[1.15]">
            Welcome{" "}
            <span className="relative inline-block text-orange-500">
              Back!
              <div className="absolute -bottom-2 left-0 w-full overflow-hidden">
                <OrangeBrushUnderline className="w-full h-3 text-orange-500" />
              </div>
            </span>
          </h1>

          <p className="text-sm xl:text-base text-stone-300/90 font-normal mt-4 leading-relaxed max-w-md">
            Manage your restaurant, serve better, grow bigger with real-time floor ops, busy sync & intelligent orders.
          </p>

          {/* Three Feature Highlight Badges */}
          <div className="grid grid-cols-3 gap-3.5 mt-8">
            {/* Feature 1 */}
            <div className="group p-3.5 rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10 text-center flex flex-col items-center justify-center hover:border-orange-500/40 hover:bg-white/[0.07] transition-all duration-300 shadow-lg">
              <div className="p-2.5 rounded-xl bg-orange-500/20 text-orange-400 group-hover:scale-110 transition-transform">
                <Utensils className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-stone-200 mt-2.5 leading-tight">
                Easy
              </p>
              <p className="text-[10px] text-stone-400 font-medium">
                Management
              </p>
            </div>

            {/* Feature 2 */}
            <div className="group p-3.5 rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10 text-center flex flex-col items-center justify-center hover:border-orange-500/40 hover:bg-white/[0.07] transition-all duration-300 shadow-lg">
              <div className="p-2.5 rounded-xl bg-orange-500/20 text-orange-400 group-hover:scale-110 transition-transform">
                <TrendingUp className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-stone-200 mt-2.5 leading-tight">
                Track
              </p>
              <p className="text-[10px] text-stone-400 font-medium">
                Orders
              </p>
            </div>

            {/* Feature 3 */}
            <div className="group p-3.5 rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10 text-center flex flex-col items-center justify-center hover:border-orange-500/40 hover:bg-white/[0.07] transition-all duration-300 shadow-lg">
              <div className="p-2.5 rounded-xl bg-orange-500/20 text-orange-400 group-hover:scale-110 transition-transform">
                <Smile className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-stone-200 mt-2.5 leading-tight">
                Happy
              </p>
              <p className="text-[10px] text-stone-400 font-medium">
                Customers
              </p>
            </div>
          </div>
        </div>

        {/* ─── Bottom Status Bar ─── */}
        <div className="relative z-20 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-stone-400">
          <span className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>LAN Network Ready</span>
          </span>
          <span className="text-[11px] text-stone-500 font-mono">
            RMS v2.4 • Offline First
          </span>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* ORGANIC CURVED ORANGE WAVE SEPARATOR (Desktop Only)         */}
      {/* ═══════════════════════════════════════════════════════════ */}
      <div className="hidden lg:block absolute top-0 bottom-0 left-[46%] xl:left-[48%] -translate-x-[40%] h-full w-24 pointer-events-none z-30">
        <svg
          viewBox="0 0 100 1000"
          className="w-full h-full"
          preserveAspectRatio="none"
          fill="none"
        >
          <path
            d="M 100 0 C 15 220, 85 420, 20 680 C -25 860, 45 960, 100 1000 L 100 0 Z"
            className="fill-[#fbf8f3] dark:fill-[#120a05]"
          />
          <path
            d="M 100 0 C 15 220, 85 420, 20 680 C -25 860, 45 960, 100 1000"
            stroke="#ea580c"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* RIGHT PANEL: Pure Vector Elements & Centered Login Card     */}
      {/* ═══════════════════════════════════════════════════════════ */}
      <div className="relative flex-1 min-h-screen flex flex-col items-center justify-center p-4 sm:p-8 lg:p-12 overflow-y-auto">
        {/* Ambient Subtle Radial Glow */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-orange-100/40 via-transparent to-transparent dark:from-orange-950/20 pointer-events-none" />

        {/* Decorative Chef Hat Watermark in Top Right */}
        <div className="absolute top-6 right-8 pointer-events-none select-none opacity-30 dark:opacity-10 hidden sm:block">
          <ChefHatWatermark className="w-48 h-48 text-orange-500" />
        </div>

        {/* ─── Compact Mobile Brand Header (Visible ONLY on Mobile/Tablet) ─── */}
        <div className="lg:hidden flex flex-col items-center text-center mb-6 pt-4">
          <div className="p-2.5 rounded-2xl bg-orange-500/15 border border-orange-500/30 text-orange-500 mb-2 shadow-sm">
            <RestroLogo className="w-8 h-8 text-orange-500" />
          </div>
          <h1 className="text-xl font-black text-stone-900 dark:text-white tracking-tight font-serif">
            Restro
          </h1>
          <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">
            Restaurant Management System
          </p>
        </div>

        {/* ─── FLOATING PREMIUM LOGIN CARD ─── */}
        <div className="relative z-20 w-full max-w-[420px] rounded-[28px] bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-[0_20px_50px_-10px_rgba(40,20,10,0.12)] dark:shadow-none p-6 sm:p-8 pt-11 transition-all">
          {/* Overlapping Glowing Orange Chef Badge */}
          <div className="absolute -top-10 left-1/2 -translate-x-1/2">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-orange-400 via-orange-500 to-amber-600 ring-8 ring-[#fbf8f3] dark:ring-[#120a05] shadow-xl shadow-orange-500/35 flex items-center justify-center transition-transform hover:scale-105 duration-200">
              <ChefHat className="w-9 h-9 text-white stroke-[2.2]" />
            </div>
          </div>

          {/* Card Title & Subtitle */}
          <div className="text-center mt-2 mb-6">
            <h2 className="text-2xl font-black text-stone-900 dark:text-white tracking-tight">
              Restaurant Admin
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 font-medium mt-1">
              Sign in to continue to your dashboard
            </p>
          </div>

          {/* Redirect / Info Alerts */}
          {redirectMessage && (
            <div
              className={`mb-4 p-3 rounded-2xl border flex items-start gap-2.5 text-xs animate-in fade-in ${
                messageType === "warning"
                  ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200"
                  : messageType === "error"
                  ? "bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-700 text-red-900 dark:text-red-200"
                  : "bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-700 text-blue-900 dark:text-blue-200"
              }`}
            >
              {messageType === "warning" ? (
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <p className="leading-relaxed font-medium">{redirectMessage}</p>
              </div>
              <button
                type="button"
                onClick={() => setRedirectMessage(null)}
                className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer text-xs font-bold"
              >
                ✕
              </button>
            </div>
          )}

          {/* Redux Auth Error Banner */}
          {error && (
            <div className="mb-4 p-3 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <p className="leading-relaxed font-semibold">{error}</p>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Username Input */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-stone-700 dark:text-stone-300 mb-1.5 pl-1">
                <UserIcon className="w-3.5 h-3.5 text-stone-400" />
                <span>Username</span>
              </label>
              <div className="relative">
                <div className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none">
                  <UserIcon className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  placeholder="Enter your username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoFocus
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="w-full h-11 sm:h-12 pl-11 pr-4 rounded-full bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white text-sm font-medium placeholder:text-stone-400 focus:outline-none focus:bg-white dark:focus:bg-stone-800 focus:border-orange-500 focus:ring-4 focus:ring-orange-500/15 transition-all shadow-inner"
                />
              </div>
            </div>

            {/* Password Input */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-stone-700 dark:text-stone-300 mb-1.5 pl-1">
                <Lock className="w-3.5 h-3.5 text-stone-400" />
                <span>Password</span>
              </label>
              <div className="relative">
                <div className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full h-11 sm:h-12 pl-11 pr-11 rounded-full bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-white text-sm font-medium placeholder:text-stone-400 focus:outline-none focus:bg-white dark:focus:bg-stone-800 focus:border-orange-500 focus:ring-4 focus:ring-orange-500/15 transition-all shadow-inner"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer p-1"
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={!username.trim() || !password || isLoading}
              className="w-full h-11 sm:h-12 rounded-full bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold text-sm tracking-wide shadow-lg shadow-orange-500/30 hover:shadow-orange-500/50 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:pointer-events-none transition-all cursor-pointer flex items-center justify-center gap-2 mt-2"
            >
              {isLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <>
                  <ArrowRight className="w-4 h-4" />
                  <span>Sign In</span>
                </>
              )}
            </button>

            {/* Divider */}
            <div className="flex items-center gap-3 pt-2">
              <div className="flex-1 h-px bg-stone-200/90 dark:bg-stone-700" />
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-widest">
                OR
              </span>
              <div className="flex-1 h-px bg-stone-200/90 dark:bg-stone-700" />
            </div>

            {/* Secure & Trusted Badge */}
            <div className="rounded-2xl p-2.5 bg-amber-50/70 dark:bg-stone-800/60 border border-amber-200/60 dark:border-stone-700 flex items-center justify-center gap-2.5 shadow-2xs">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="text-left">
                <p className="text-xs font-bold text-stone-800 dark:text-stone-200 leading-tight">
                  Secure & Trusted
                </p>
                <p className="text-[10px] text-stone-500 dark:text-stone-400 leading-tight">
                  Your data is safe with us
                </p>
              </div>
            </div>

            {/* Footer */}
            <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400 text-center pt-2">
              Restaurant Management System <span className="text-stone-300 dark:text-stone-600">|</span> LAN Access Only
            </p>

            {/* Dev Quick Test Accounts Helper */}
            {import.meta.env.DEV && (
              <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-center">
                <button
                  type="button"
                  onClick={() => setShowDevHints(!showDevHints)}
                  className="text-[10px] font-semibold text-stone-400 hover:text-orange-600 transition-colors cursor-pointer"
                >
                  {showDevHints ? "▲ Hide Dev Accounts" : "▼ Quick Fill Test Accounts (admin123)"}
                </button>

                {showDevHints && (
                  <div className="grid grid-cols-2 gap-1.5 mt-2 p-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-left">
                    {[
                      { role: "Admin", uname: "agri" },
                      { role: "SuperAdmin", uname: "superadmin" },
                      { role: "Accountant", uname: "accountant" },
                      { role: "Kitchen", uname: "kitchen" },
                    ].map((cred) => (
                      <button
                        key={cred.role}
                        type="button"
                        onClick={() => {
                          setUsername(cred.uname);
                          setPassword("admin123");
                        }}
                        className="px-2 py-1 rounded-lg text-[10px] bg-white dark:bg-stone-700 border border-stone-200 dark:border-stone-600 hover:border-orange-400 hover:text-orange-600 transition-all font-medium text-stone-700 dark:text-stone-300 text-left cursor-pointer"
                      >
                        <span className="font-bold text-orange-600 dark:text-orange-400 block">{cred.role}</span>
                        <span className="font-mono text-stone-500 dark:text-stone-400">{cred.uname}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
