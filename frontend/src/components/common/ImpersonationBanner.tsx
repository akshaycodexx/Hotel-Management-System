import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowLeft, ShieldAlert, Clock, Store } from "lucide-react";
import {
  useAppDispatch,
  useCurrentUser,
  useIsImpersonating,
  useImpersonationMeta,
} from "../../store/hooks";
import { exitImpersonation } from "../../store/slices/authSlice";
import { ROUTES } from "../../utils/constants";
import Spinner from "./Spinner";

function formatRemaining(expiresAt?: string | null): string | null {
  if (!expiresAt) return null;
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(diffMs)) return null;
  if (diffMs <= 0) return "Expiring…";
  const mins = Math.ceil(diffMs / 60000);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs}h ${rem}m left` : `${hrs}h left`;
  }
  return `${mins}m left`;
}

/**
 * Global sticky banner shown across ALL restaurant panels (Admin, Accountant, Kitchen, Waiter)
 * whenever a SuperAdmin is inspecting a restaurant.
 *
 * Syncs its exact height into `--imp-banner-height` so full-viewport layouts (`AdminLayout`,
 * `KitchenLayout`) fit cleanly with zero double scrollbars on desktop or mobile.
 */
export default function ImpersonationBanner() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useCurrentUser();
  const isImpersonating = useIsImpersonating();
  const meta = useImpersonationMeta();
  const bannerRef = useRef<HTMLDivElement | null>(null);

  const [isExiting, setIsExiting] = useState(false);
  const [remaining, setRemaining] = useState<string | null>(() =>
    formatRemaining(meta?.expires_at)
  );

  // Never render on customer QR routes or login page
  const isHiddenRoute =
    location.pathname.startsWith("/table") ||
    location.pathname.startsWith("/menu") ||
    location.pathname.startsWith("/cart") ||
    location.pathname.startsWith("/tracking") ||
    location.pathname.startsWith("/bill") ||
    location.pathname.startsWith("/payment") ||
    location.pathname === ROUTES.LOGIN;

  const shouldShow = isImpersonating && !isHiddenRoute;

  // Keep `--imp-banner-height` CSS variable synced with actual rendered height
  useEffect(() => {
    if (!shouldShow) {
      document.documentElement.style.setProperty("--imp-banner-height", "0px");
      return;
    }

    const updateHeight = () => {
      const h = bannerRef.current?.offsetHeight ?? 44;
      document.documentElement.style.setProperty("--imp-banner-height", `${h}px`);
    };

    updateHeight();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && bannerRef.current) {
      observer = new ResizeObserver(updateHeight);
      observer.observe(bannerRef.current);
    }
    window.addEventListener("resize", updateHeight);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateHeight);
      document.documentElement.style.setProperty("--imp-banner-height", "0px");
    };
  }, [shouldShow]);

  // Refresh remaining time badge every 30s
  useEffect(() => {
    if (!shouldShow || !meta?.expires_at) return;
    setRemaining(formatRemaining(meta.expires_at));
    const timer = window.setInterval(() => {
      setRemaining(formatRemaining(meta.expires_at));
    }, 30000);
    return () => window.clearInterval(timer);
  }, [shouldShow, meta?.expires_at]);

  if (!shouldShow) return null;

  const tenantStatus = (meta?.tenant_status || user?.tenant_status || "active").toLowerCase();
  const isSuspendedOrExpired = tenantStatus === "suspended" || tenantStatus === "expired";

  const handleExit = async () => {
    if (isExiting) return;
    setIsExiting(true);
    try {
      await dispatch(exitImpersonation()).unwrap();
      toast.success("Returned to SuperAdmin Dashboard");
      navigate(ROUTES.SUPERADMIN_DASHBOARD, { replace: true });
    } catch (err: unknown) {
      const msg = typeof err === "string" ? err : "Could not restore SuperAdmin session";
      toast.error(msg);
      navigate(ROUTES.LOGIN, { replace: true });
    } finally {
      setIsExiting(false);
    }
  };

  return (
    <div
      ref={bannerRef}
      role="region"
      aria-label="SuperAdmin inspection session"
      className="sticky top-0 z-[60] w-full border-b border-indigo-400/30 bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-700 text-white shadow-md"
    >
      <div className="max-w-full mx-auto px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Left: SuperAdmin badge + Restaurant identity */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/15 border border-white/25 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider shrink-0">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
            <span>SuperAdmin</span>
          </span>

          <div className="flex items-center gap-1.5 min-w-0 text-xs sm:text-sm">
            <Store className="w-3.5 h-3.5 text-indigo-200 shrink-0 hidden sm:inline" />
            <span className="text-indigo-100 hidden md:inline shrink-0">Inspecting:</span>
            <span className="font-bold text-white truncate">
              {user?.tenant_name || "Restaurant"}
            </span>
            {user?.name && (
              <span className="text-[11px] text-indigo-200 hidden lg:inline shrink-0">
                (as {user.name})
              </span>
            )}
          </div>

          {isSuspendedOrExpired ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-500/90 text-white border border-rose-300/40 shrink-0">
              {tenantStatus}
            </span>
          ) : (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-emerald-500/25 text-emerald-100 border border-emerald-300/30 shrink-0">
              {tenantStatus}
            </span>
          )}

          {remaining && (
            <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-indigo-100/90 font-mono shrink-0">
              <Clock className="w-3 h-3" />
              {remaining}
            </span>
          )}
        </div>

        {/* Right: 1-Click Return to SuperAdmin Dashboard */}
        <button
          type="button"
          onClick={handleExit}
          disabled={isExiting}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-indigo-700 hover:bg-indigo-50 active:scale-[0.98] text-xs font-bold shadow-sm transition-all disabled:opacity-70 shrink-0 cursor-pointer"
        >
          {isExiting ? (
            <Spinner size="xs" color="current" />
          ) : (
            <ArrowLeft className="w-3.5 h-3.5" />
          )}
          <span>Back to SuperAdmin</span>
          <span className="hidden sm:inline">Dashboard</span>
        </button>
      </div>
    </div>
  );
}
