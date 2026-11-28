// src/store/slices/sessionSlice.ts
import {
  createSlice,
  createAsyncThunk,
  type PayloadAction,
} from "@reduxjs/toolkit";
import type {
  SessionState,
  DiningSession,
  CreateSessionPayload,
  SessionLookupParams,
} from "../../types/session";
import {
  lookupSession,
  createSession as createSessionApi,
  getSessionById,
  getSessions,
  requestBill as requestBillApi,
  closeSession as closeSessionApi,
  cancelSession as cancelSessionApi,
  getActiveSessions,
} from "../../api/sessionApi";

const initialState: SessionState = {
  currentSession: null,
  sessions: [],
  isLoading: false,
  isCreating: false,
  error: null,
  isBillRequested: false,
};

// ─── Thunks ─────────────────────────────────────────────────────────────────

export const lookupOrCreateSession = createAsyncThunk(
  "session/lookupOrCreate",
  async (
    payload: {
      lookupParams: SessionLookupParams;
      createPayload: CreateSessionPayload;
    },
    { rejectWithValue }
  ) => {
    try {
      const existing = await lookupSession(payload.lookupParams);
      if (existing) return { session: existing, isNew: false };
      const newSession = await createSessionApi(payload.createPayload);
      return { session: newSession, isNew: true };
    } catch (error: unknown) {
      return rejectWithValue(
        (error as { message?: string }).message || "Failed to initialize session"
      );
    }
  }
);

export const fetchSessionById = createAsyncThunk(
  "session/fetchById",
  async (sessionId: string, { rejectWithValue }) => {
    try {
      return await getSessionById(sessionId);
    } catch (error: unknown) {
      return rejectWithValue(
        (error as { message?: string }).message || "Failed to fetch session"
      );
    }
  }
);

export const fetchAllSessions = createAsyncThunk(
  "session/fetchAll",
  async (
    filters:
      | {
          status?: string;
          table_id?: string;
          business_date?: string;
          payment_status?: string;
          search?: string;
        }
      | undefined,
    { rejectWithValue }
  ) => {
    try {
      const result = await getSessions(filters);
      // ✅ Always return an array — never undefined
      return Array.isArray(result?.sessions) ? result.sessions : [];
    } catch (error: unknown) {
      return rejectWithValue(
        (error as { message?: string }).message || "Failed to fetch sessions"
      );
    }
  }
);

export const fetchActiveSessions = createAsyncThunk(
  "session/fetchActive",
  async (_, { rejectWithValue }) => {
    try {
      const result = await getActiveSessions();
      return Array.isArray(result) ? result : [];
    } catch (error: unknown) {
      return rejectWithValue(
        (error as { message?: string }).message || "Failed to fetch active sessions"
      );
    }
  }
);

export const requestBill = createAsyncThunk(
  "session/requestBill",
  async (sessionId: string, { rejectWithValue }) => {
    try {
      return await requestBillApi(sessionId);
    } catch (error: unknown) {
      return rejectWithValue(
        (error as { message?: string }).message || "Failed to request bill"
      );
    }
  }
);

export const closeSession = createAsyncThunk(
  "session/close",
  async (sessionId: string, { rejectWithValue }) => {
    try {
      return await closeSessionApi(sessionId);
    } catch (error: unknown) {
      return rejectWithValue(
        (error as { message?: string }).message || "Failed to close session"
      );
    }
  }
);

export const cancelSession = createAsyncThunk(
  "session/cancel",
  async (
    payload: { sessionId: string; reason: string },
    { rejectWithValue }
  ) => {
    try {
      return await cancelSessionApi(payload.sessionId, payload.reason);
    } catch (error: unknown) {
      return rejectWithValue(
        (error as { message?: string }).message || "Failed to cancel session"
      );
    }
  }
);

// ─── Slice ──────────────────────────────────────────────────────────────────

const sessionSlice = createSlice({
  name: "session",
  initialState,
  reducers: {
    setCurrentSession: (state, action: PayloadAction<DiningSession | null>) => {
      state.currentSession = action.payload;
      state.isBillRequested =
        action.payload?.status === "Billed" ||
        action.payload?.status === "Closed";
    },
    updateSessionInList: (state, action: PayloadAction<DiningSession>) => {
      const index = state.sessions.findIndex((s) => s.id === action.payload.id);
      if (index >= 0) state.sessions[index] = action.payload;
      if (state.currentSession?.id === action.payload.id) {
        state.currentSession = action.payload;
      }
    },
    setBillRequested: (state, action: PayloadAction<boolean>) => {
      state.isBillRequested = action.payload;
    },
    clearCurrentSession: (state) => {
      state.currentSession = null;
      state.isBillRequested = false;
      state.error = null;
    },
    clearSessionError: (state) => {
      state.error = null;
    },
    /** ✅ NEW — hard reset for logout or manual clear */
    clearAllSessions: (state) => {
      state.sessions = [];
      state.currentSession = null;
      state.isBillRequested = false;
      state.error = null;
      state.isLoading = false;
      state.isCreating = false;
    },
  },
  extraReducers: (builder) => {
    // ─── lookupOrCreate ─────────────────────────────────────────
    builder.addCase(lookupOrCreateSession.pending, (state) => {
      state.isCreating = true;
      state.error = null;
    });
    builder.addCase(lookupOrCreateSession.fulfilled, (state, action) => {
      state.isCreating = false;
      state.currentSession = action.payload.session;
      state.isBillRequested =
        action.payload.session.status === "Billed" ||
        action.payload.session.status === "Closed";
    });
    builder.addCase(lookupOrCreateSession.rejected, (state, action) => {
      state.isCreating = false;
      state.error = action.payload as string;
    });

    // ─── fetchSessionById ──────────────────────────────────────
    builder.addCase(fetchSessionById.pending, (state) => {
      state.isLoading = true;
    });
    builder.addCase(fetchSessionById.fulfilled, (state, action) => {
      state.isLoading = false;
      state.currentSession = action.payload;
    });
    builder.addCase(fetchSessionById.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload as string;
    });

    // ─── fetchAllSessions ✅ ALWAYS REPLACE + CLEAR ON ERROR ───
    builder.addCase(fetchAllSessions.pending, (state) => {
      state.isLoading = true;
    });
    builder.addCase(fetchAllSessions.fulfilled, (state, action) => {
      state.isLoading = false;
      state.sessions = Array.isArray(action.payload) ? action.payload : [];
      state.error = null;
    });
    builder.addCase(fetchAllSessions.rejected, (state, action) => {
      state.isLoading = false;
      state.sessions = []; // ← nuke stale data on error
      state.error = action.payload as string;
    });

    // ─── fetchActiveSessions ✅ ALWAYS REPLACE + CLEAR ON ERROR ─
    builder.addCase(fetchActiveSessions.fulfilled, (state, action) => {
      state.sessions = Array.isArray(action.payload) ? action.payload : [];
      state.error = null;
    });
    builder.addCase(fetchActiveSessions.rejected, (state, action) => {
      state.sessions = []; // ← nuke stale data on error
      state.error = action.payload as string;
    });

    // ─── requestBill / close / cancel ──────────────────────────
    builder.addCase(requestBill.fulfilled, (state, action) => {
      state.currentSession = action.payload;
      state.isBillRequested = true;
    });
    builder.addCase(closeSession.fulfilled, (state, action) => {
      state.currentSession = action.payload;
      const idx = state.sessions.findIndex((s) => s.id === action.payload.id);
      if (idx >= 0) state.sessions[idx] = action.payload;
    });
    builder.addCase(cancelSession.fulfilled, (state, action) => {
      state.currentSession = action.payload;
      const idx = state.sessions.findIndex((s) => s.id === action.payload.id);
      if (idx >= 0) state.sessions[idx] = action.payload;
    });
  },
});

export const {
  setCurrentSession,
  updateSessionInList,
  setBillRequested,
  clearCurrentSession,
  clearSessionError,
  clearAllSessions, // ✅ export new action
} = sessionSlice.actions;

export default sessionSlice.reducer;