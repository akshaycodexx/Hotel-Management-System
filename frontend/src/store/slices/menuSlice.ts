import {
  createSlice,
  createAsyncThunk,
  type PayloadAction,
} from "@reduxjs/toolkit";
import type {
  MenuState,
  MenuFilters,
} from "../../types/menu";
import {
  getMenuItems,
  getMenuCategories,
  triggerBusyMenuSync,
} from "../../api/menuApi";

const initialState: MenuState = {
  items: [],
  categories: [],
  selectedCategory: null,
  searchQuery: "",
  isLoading: false,
  lastSyncedAt: null,
  error: null,
  isSyncing: false,
};

// ─── Async Thunks ─────────────────────────────────────────────────────────────

export const fetchMenuItems = createAsyncThunk(
  "menu/fetchItems",
  async (filters: MenuFilters | void, { rejectWithValue }) => {
    try {
      const result = await getMenuItems(filters || undefined);
      return result.items;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to fetch menu");
    }
  }
);

export const fetchMenuCategories = createAsyncThunk(
  "menu/fetchCategories",
  async (params: { table_id?: string; tenant_id?: string } | void, { rejectWithValue }) => {
    try {
      return await getMenuCategories(params || undefined);
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to fetch categories");
    }
  }
);

export const syncMenuFromBusy = createAsyncThunk(
  "menu/syncFromBusy",
  async (_, { rejectWithValue, dispatch }) => {
    try {
      const result = await triggerBusyMenuSync();
      dispatch(fetchMenuItems(undefined));
      dispatch(fetchMenuCategories());
      return result;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Menu sync failed");
    }
  }
);

// ─── Slice ────────────────────────────────────────────────────────────────────

const menuSlice = createSlice({
  name: "menu",
  initialState,
  reducers: {
    setSelectedCategory: (state, action: PayloadAction<string | null>) => {
      state.selectedCategory = action.payload;
    },
    setSearchQuery: (state, action: PayloadAction<string>) => {
      state.searchQuery = action.payload;
    },
    clearMenuFilters: (state) => {
      state.selectedCategory = null;
      state.searchQuery = "";
    },
    updateItemAvailability: (
      state,
      action: PayloadAction<{ busy_item_id: string; is_available: boolean }>
    ) => {
      const index = state.items.findIndex(
        (item) => item.busy_item_id === action.payload.busy_item_id
      );
      if (index >= 0) {
        state.items[index].is_available = action.payload.is_available;
      }
    },
    clearMenuError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(fetchMenuItems.pending, (state) => {
      state.isLoading = true;
      state.error = null;
    });
    builder.addCase(fetchMenuItems.fulfilled, (state, action) => {
      state.isLoading = false;
      state.items = action.payload;
      state.lastSyncedAt = new Date().toISOString();
    });
    builder.addCase(fetchMenuItems.rejected, (state, action) => {
      state.isLoading = false;
      state.error = action.payload as string;
    });

    builder.addCase(fetchMenuCategories.fulfilled, (state, action) => {
      state.categories = action.payload;
    });

    builder.addCase(syncMenuFromBusy.pending, (state) => {
      state.isSyncing = true;
      state.error = null;
    });
    builder.addCase(syncMenuFromBusy.fulfilled, (state, action) => {
      state.isSyncing = false;
      state.lastSyncedAt = action.payload.synced_at;
    });
    builder.addCase(syncMenuFromBusy.rejected, (state, action) => {
      state.isSyncing = false;
      state.error = action.payload as string;
    });
  },
});

export const {
  setSelectedCategory,
  setSearchQuery,
  clearMenuFilters,
  updateItemAvailability,
  clearMenuError,
} = menuSlice.actions;

export default menuSlice.reducer;