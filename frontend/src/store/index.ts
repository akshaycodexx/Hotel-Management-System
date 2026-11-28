// src/store/index.ts
import {
  configureStore,
  combineReducers,
  type Middleware,
} from "@reduxjs/toolkit";
import authReducer from "./slices/authSlice";
import cartReducer from "./slices/cartSlice";
import sessionReducer from "./slices/sessionSlice";
import menuReducer from "./slices/menuSlice";
import kitchenReducer from "./slices/kitchenSlice";
import notificationReducer from "./slices/notificationSlice";
import uiReducer from "./slices/uiSlice";
import { STORAGE_KEYS } from "../utils/constants";
import { getLocalStorage, setLocalStorage, removeLocalStorage } from "../utils/helpers";
import {
  getActiveToken,
  getActiveUser,
  setBaseAuth,
  setImpersonationAuth,
  isImpersonatingInTab,
} from "../utils/authStorage";
import type { CartState } from "../types/round";

// ─── Combined Reducer ────────────────────────────────────────────────────────
const appReducer = combineReducers({
  auth: authReducer,
  cart: cartReducer,
  session: sessionReducer,
  menu: menuReducer,
  kitchen: kitchenReducer,
  notifications: notificationReducer,
  ui: uiReducer,
});

const TENANT_RESET_ACTIONS = new Set([
  "auth/commitImpersonation",
  "auth/impersonateRestaurant/fulfilled",
  "auth/exitImpersonation/fulfilled",
  "auth/logout/fulfilled",
  "auth/login/fulfilled",
  "auth/clearAuth",
]);

/**
 * Root reducer wrapper: atomically resets all tenant-scoped slices on tenant switch,
 * impersonation enter/exit, or logout so zero stale data leaks across restaurants.
 */
const rootReducer: typeof appReducer = (state, action) => {
  if (state && TENANT_RESET_ACTIONS.has(action.type)) {
    return appReducer(
      {
        auth: state.auth,
        ui: state.ui,
        cart: undefined,
        session: undefined,
        menu: undefined,
        kitchen: undefined,
        notifications: undefined,
      },
      action
    );
  }
  return appReducer(state, action);
};

export type RootState = ReturnType<typeof appReducer>;

// ─── Preloaded State (tab-aware auth, cart, and dining session) ──────────────
function loadPreloadedState() {
  try {
    const token = getActiveToken();
    const user = getActiveUser();
    const cartItems = getLocalStorage<CartState["items"]>(STORAGE_KEYS.CART_DATA, []);
    const rawSavedSession = getLocalStorage<any>(STORAGE_KEYS.SESSION_DATA, null);
    const customerSessionToken = getLocalStorage<string | null>(
      STORAGE_KEYS.CUSTOMER_SESSION_TOKEN,
      null
    );

    // Discard orphan pre-upgrade or logged-out sessions that have no X-Session-Token
    let savedSession = rawSavedSession;
    if (rawSavedSession && !customerSessionToken) {
      removeLocalStorage(STORAGE_KEYS.SESSION_DATA);
      savedSession = null;
    }

    if (!token && !user && (!cartItems || cartItems.length === 0) && !savedSession) {
      return undefined;
    }

    return {
      auth: {
        token,
        user,
        isAuthenticated: !!token && !!user,
        isLoading: false,
        error: null,
      },
      cart: {
        items: cartItems ?? [],
        specialInstructions: "",
        isSubmitting: false,
        error: null,
      },
      session: {
        currentSession: savedSession,
        sessions: [],
        isLoading: false,
        isCreating: false,
        error: null,
        isBillRequested:
          savedSession?.status === "Billed" || savedSession?.status === "Closed",
      },
    };
  } catch {
    return undefined;
  }
}

// ─── Persistence Middleware (dual-layer: sessionStorage for impersonation, localStorage for base) ──
const localStoragePersistMiddleware: Middleware = (store) => (next) => (action) => {
  const result = next(action);
  const state = store.getState() as RootState;

  const actionType =
    typeof action === "object" && action !== null && "type" in action
      ? String((action as { type: unknown }).type)
      : "";

  if (actionType.startsWith("auth/")) {
    const { token, user } = state.auth;
    const isImp = Boolean(user?.impersonation?.active) || isImpersonatingInTab();

    if (actionType === "auth/logout/fulfilled" || actionType === "auth/clearAuth") {
      // Handled explicitly by clearAllAuth() — avoid re-writing stale keys
    } else if (isImp && token && user) {
      // Keep impersonation strictly inside tab-scoped sessionStorage; never clobber localStorage!
      setImpersonationAuth(token, user);
    } else if (!isImp && token && user) {
      setBaseAuth(token, user);
    }
  }

  if (actionType.startsWith("cart/")) {
    setLocalStorage(STORAGE_KEYS.CART_DATA, state.cart.items);
  }

  if (actionType.startsWith("session/")) {
    if (state.session.currentSession) {
      setLocalStorage(STORAGE_KEYS.SESSION_DATA, state.session.currentSession);
    } else {
      removeLocalStorage(STORAGE_KEYS.SESSION_DATA);
    }
  }

  return result;
};

// ─── Store ───────────────────────────────────────────────────────────────────
export const store = configureStore({
  reducer: rootReducer,
  preloadedState: loadPreloadedState(),
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: ["persist/PERSIST", "persist/REHYDRATE"],
      },
    }).concat(localStoragePersistMiddleware),
  devTools: import.meta.env.DEV,
});

export type AppDispatch = typeof store.dispatch;
