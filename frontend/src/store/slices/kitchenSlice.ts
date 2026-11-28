import {
  createSlice,
  createAsyncThunk,
  type PayloadAction,
} from "@reduxjs/toolkit";
import type { KitchenState, KitchenOrderCard, KitchenStats, KitchenFilters } from "../../types/kitchen";
import {
  getKitchenQueue,
  getKitchenStats,
  acceptRound,
  markPreparing,
  markReady,
  markServed,
} from "../../api/kitchenApi";

const initialState: KitchenState = {
  orders: [],
  stats: null,
  filters: {
    show_queue: true,
    show_preparing: true,
    show_ready: true,
    show_served: false,
  },
  isLoading: false,
  lastRefreshed: null,
  error: null,
};

// ─── Async Thunks ─────────────────────────────────────────────────────────────

export const fetchKitchenQueue = createAsyncThunk(
  "kitchen/fetchQueue",
  async (_, { rejectWithValue }) => {
    try {
      return await getKitchenQueue();
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to fetch kitchen queue");
    }
  }
);

export const fetchKitchenStats = createAsyncThunk(
  "kitchen/fetchStats",
  async (_, { rejectWithValue }) => {
    try {
      return await getKitchenStats();
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to fetch kitchen stats");
    }
  }
);

export const acceptKitchenRound = createAsyncThunk(
  "kitchen/acceptRound",
  async (roundId: string, { rejectWithValue, dispatch }) => {
    try {
      await acceptRound(roundId);
      dispatch(fetchKitchenQueue());
      dispatch(fetchKitchenStats());
      return roundId;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to accept round");
    }
  }
);

export const markRoundPreparing = createAsyncThunk(
  "kitchen/markPreparing",
  async (roundId: string, { rejectWithValue, dispatch }) => {
    try {
      await markPreparing(roundId);
      dispatch(fetchKitchenQueue());
      dispatch(fetchKitchenStats());
      return roundId;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to update status");
    }
  }
);

export const markRoundReady = createAsyncThunk(
  "kitchen/markReady",
  async (roundId: string, { rejectWithValue, dispatch }) => {
    try {
      await markReady(roundId);
      dispatch(fetchKitchenQueue());
      dispatch(fetchKitchenStats());
      return roundId;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to mark as ready");
    }
  }
);

export const markRoundServed = createAsyncThunk(
  "kitchen/markServed",
  async (roundId: string, { rejectWithValue, dispatch }) => {
    try {
      await markServed(roundId);
      dispatch(fetchKitchenQueue());
      dispatch(fetchKitchenStats());
      return roundId;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to mark as served");
    }
  }
);

// ─── Slice ────────────────────────────────────────────────────────────────────

const kitchenSlice = createSlice({
  name: "kitchen",
  initialState,
  reducers: {
    setFilters: (state, action: PayloadAction<Partial<KitchenFilters>>) => {
      state.filters = { ...state.filters, ...action.payload };
    },
    resetFilters: (state) => {
      state.filters = initialState.filters;
    },
    clearKitchenError: (state) => {
      state.error = null;
    },
    optimisticallyUpdateOrder: (
      state,
      action: PayloadAction<{ roundId: string; status: string }>
    ) => {
      const index = state.orders.findIndex(
        (o) => o.round.id === action.payload.roundId
      );
      if (index >= 0) {
        state.orders[index].round.status = action.payload.status as KitchenOrderCard["round"]["status"];
      }
    },
  },
  extraReducers: (builder) => {
    // Fetch queue
    builder.addCase(fetchKitchenQueue.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(fetchKitchenQueue.fulfilled, (state, action) => {
      state.isLoading = false;
      state.orders = action.payload;
      state.lastRefreshed = new Date().toISOString();
    });
    builder.addCase(fetchKitchenQueue.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload as string;
    });

    // Fetch stats
    builder.addCase(fetchKitchenStats.fulfilled, (state, action) => {
      state.stats = action.payload;
    });
  },
});

export const {
  setFilters,
  resetFilters,
  clearKitchenError,
  optimisticallyUpdateOrder,
} = kitchenSlice.actions;

export default kitchenSlice.reducer;