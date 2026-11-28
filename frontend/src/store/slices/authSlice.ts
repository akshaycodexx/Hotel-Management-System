import { createSlice, createAsyncThunk, type PayloadAction } from "@reduxjs/toolkit";
import type { AuthState, LoginCredentials, User } from "../../types/auth";
import {
  login as loginApi,
  logout as logoutApi,
  getMe,
  exitImpersonationApi,
} from "../../api/authApi";
import { impersonateTenant } from "../../api/superAdminApi";
import { clearAppStorage } from "../../utils/helpers";
import {
  setBaseAuth,
  setImpersonationAuth,
  clearImpersonationAuth,
  clearAllAuth,
  getBaseAuth,
  getActiveToken,
  hasBaseSuperAdminSession,
} from "../../utils/authStorage";
import { clearRestaurantSettingsCache } from "../../hooks/useRestaurantSettings";
import { emitLiveEvent } from "../../utils/liveSync";

const initialState: AuthState = {
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,
};

// ─── Async Thunks ─────────────────────────────────────────────────────────────

export const loginUser = createAsyncThunk(
  "auth/login",
  async (credentials: LoginCredentials, { rejectWithValue }) => {
    try {
      // Clear any lingering tab-scoped impersonation before fresh login
      clearImpersonationAuth();
      clearRestaurantSettingsCache();
      const response = await loginApi(credentials);
      setBaseAuth(response.token, response.user);
      return response;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Login failed");
    }
  }
);

export const impersonateRestaurant = createAsyncThunk(
  "auth/impersonateRestaurant",
  async (tenantId: string, { rejectWithValue }) => {
    try {
      const response = await impersonateTenant(tenantId);
      // Store impersonation session ONLY in tab-scoped sessionStorage;
      // localStorage SuperAdmin session stays 100% untouched!
      setImpersonationAuth(response.token, response.user);
      clearRestaurantSettingsCache();
      return response;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to open restaurant panel");
    }
  }
);

export const exitImpersonation = createAsyncThunk(
  "auth/exitImpersonation",
  async (_, { rejectWithValue }) => {
    try {
      const response = await exitImpersonationApi();
      clearImpersonationAuth();
      setBaseAuth(response.token, response.user);
      clearRestaurantSettingsCache();
      return {
        token: response.token,
        user: response.user,
      };
    } catch (error: unknown) {
      // Graceful recovery if impersonation token already expired while base SuperAdmin token is valid
      clearImpersonationAuth();
      clearRestaurantSettingsCache();

      if (hasBaseSuperAdminSession()) {
        try {
          const base = getBaseAuth();
          const verifiedUser = await getMe();
          if (verifiedUser && verifiedUser.role === "SuperAdmin" && base.token) {
            setBaseAuth(base.token, verifiedUser);
            return {
              token: base.token,
              user: verifiedUser,
            };
          }
        } catch {
          // Base session also invalid — fall through to rejection
        }
      }

      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to exit restaurant view");
    }
  }
);

export const logoutUser = createAsyncThunk(
  "auth/logout",
  async () => {
    try {
      await logoutApi();
    } catch {
      // Still clear local state even if API call fails
    } finally {
      clearAllAuth();
      clearAppStorage();
      clearRestaurantSettingsCache();
      emitLiveEvent("AUTH_LOGOUT");
    }
  }
);

export const fetchCurrentUser = createAsyncThunk(
  "auth/fetchCurrentUser",
  async (_, { rejectWithValue }) => {
    const requestToken = getActiveToken();
    try {
      const user = await getMe();
      return { user, requestToken };
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue({
        message: err.message || "Failed to fetch user",
        requestToken,
      });
    }
  }
);

// ─── Slice ────────────────────────────────────────────────────────────────────

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setUser: (state, action: PayloadAction<User>) => {
      state.user = action.payload;
      state.isAuthenticated = true;
    },
    setToken: (state, action: PayloadAction<string>) => {
      state.token = action.payload;
    },
    commitImpersonation: (
      state,
      action: PayloadAction<{ token: string; user: User }>
    ) => {
      state.token = action.payload.token;
      state.user = action.payload.user;
      state.isAuthenticated = true;
      state.isLoading = false;
      state.error = null;
    },
    clearAuth: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.error = null;
    },
    clearAuthError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    // Login
    builder.addCase(loginUser.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(loginUser.fulfilled, (state, action) => {
      state.isLoading = false;
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.isAuthenticated = true;
      state.error = null;
    });
    builder.addCase(loginUser.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload as string;
      state.isAuthenticated = false;
    });

    // Start Impersonation
    builder.addCase(impersonateRestaurant.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(impersonateRestaurant.fulfilled, (state, action) => {
      state.isLoading = false;
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.isAuthenticated = true;
      state.error = null;
    });
    builder.addCase(impersonateRestaurant.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload as string;
    });

    // Exit Impersonation
    builder.addCase(exitImpersonation.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(exitImpersonation.fulfilled, (state, action) => {
      state.isLoading = false;
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.isAuthenticated = true;
      state.error = null;
    });
    builder.addCase(exitImpersonation.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload as string;
    });

    // Logout
    builder.addCase(logoutUser.fulfilled, (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.error = null;
    });

    // Fetch current user (guarded against stale in-flight responses across session switches!)
    builder.addCase(fetchCurrentUser.pending, (state) => {
      state.isLoading = true;
    });
    builder.addCase(fetchCurrentUser.fulfilled, (state, action) => {
      state.isLoading = false;
      // Drop stale response if active token changed while request was in flight
      if (action.payload.requestToken && state.token !== action.payload.requestToken) {
        return;
      }
      state.user = action.payload.user;
      state.isAuthenticated = true;
    });
    builder.addCase(fetchCurrentUser.rejected, (state, action) => {
      state.isLoading = false;
      const payload = action.payload as { requestToken?: string | null } | undefined;
      if (payload?.requestToken && state.token !== payload.requestToken) {
        return;
      }
      // Only un-authenticate if there is genuinely no active token in storage anymore!
      // A temporary fetch failure should NEVER abruptly log the user out.
      if (!getActiveToken()) {
        state.user = null;
        state.token = null;
        state.isAuthenticated = false;
      }
    });
  },
});

export const {
  setUser,
  setToken,
  commitImpersonation,
  clearAuth,
  clearAuthError,
} = authSlice.actions;
export default authSlice.reducer;
