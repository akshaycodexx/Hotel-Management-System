import {
  createSlice,
  createAsyncThunk,
  type PayloadAction,
} from "@reduxjs/toolkit";
import { apiGet } from "../../api/axios";
import type { NotificationState, NotificationItem } from "../../types";
import { generateTempId } from "../../utils/helpers";

const initialState: NotificationState = {
  notifications: [],
  unread_count: 0,
  isLoading: false,
};

// ─── Async Thunks ─────────────────────────────────────────────────────────────

export const fetchNotifications = createAsyncThunk(
  "notifications/fetch",
  async (_, { rejectWithValue }) => {
    try {
      const response = await apiGet<any>("/notifications/unread");
      // Backend returns { success, data } — extract .data
      return (response.data ?? []) as NotificationItem[];
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Notification fetch failed");
    }
  }
);

export const markNotificationReadOnServer = createAsyncThunk(
  "notifications/markReadServer",
  async (id: string, { rejectWithValue }) => {
    try {
      const { apiPost } = await import("../../api/axios");
      await apiPost(`/notifications/${id}/read`, {});
      return id;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to mark read");
    }
  }
);

export const markAllNotificationsReadOnServer = createAsyncThunk(
  "notifications/markAllReadServer",
  async (_, { rejectWithValue }) => {
    try {
      const { apiPost } = await import("../../api/axios");
      await apiPost("/notifications/mark-all-read", {});
      return true;
    } catch (error: unknown) {
      const err = error as { message?: string };
      return rejectWithValue(err.message || "Failed to mark all read");
    }
  }
);

// ─── Slice ────────────────────────────────────────────────────────────────────

const notificationSlice = createSlice({
  name: "notifications",
  initialState,
  reducers: {
    /**
     * Push a new notification (from polling or real-time)
     */
    pushNotification: (
      state,
      action: PayloadAction<Omit<NotificationItem, "id" | "timestamp" | "is_read">>
    ) => {
      const notification: NotificationItem = {
        ...action.payload,
        id: generateTempId(),
        timestamp: new Date().toISOString(),
        is_read: false,
      };
      state.notifications.unshift(notification);
      state.unread_count += 1;

      // Keep max 100 notifications in memory
      if (state.notifications.length > 100) {
        state.notifications = state.notifications.slice(0, 100);
      }
    },

    /**
     * Mark a single notification as read
     */
    markAsRead: (state, action: PayloadAction<string>) => {
      const notification = state.notifications.find(
        (n) => n.id === action.payload
      );
      if (notification && !notification.is_read) {
        notification.is_read = true;
        state.unread_count = Math.max(0, state.unread_count - 1);
      }
    },

    /**
     * Mark all notifications as read
     */
    markAllAsRead: (state) => {
      state.notifications.forEach((n) => {
        n.is_read = true;
      });
      state.unread_count = 0;
    },

    /**
     * Remove a specific notification
     */
    removeNotification: (state, action: PayloadAction<string>) => {
      const index = state.notifications.findIndex(
        (n) => n.id === action.payload
      );
      if (index >= 0) {
        if (!state.notifications[index].is_read) {
          state.unread_count = Math.max(0, state.unread_count - 1);
        }
        state.notifications.splice(index, 1);
      }
    },

    /**
     * Clear all notifications
     */
    clearAllNotifications: (state) => {
      state.notifications = [];
      state.unread_count = 0;
    },

    /**
     * Set notifications from external source (API poll)
     */
    setNotifications: (state, action: PayloadAction<NotificationItem[]>) => {
      state.notifications = action.payload;
      state.unread_count = action.payload.filter((n) => !n.is_read).length;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(fetchNotifications.pending, (state) => {
      state.isLoading = true;
    });
    builder.addCase(fetchNotifications.fulfilled, (state, action) => {
      state.isLoading = false;
      // Merge new notifications, avoid duplicates
      const existingIds = new Set(state.notifications.map((n) => n.id));
      const newItems = action.payload.filter((n) => !existingIds.has(n.id));
      if (newItems.length > 0) {
        state.notifications = [...newItems, ...state.notifications].slice(
          0,
          100
        );
        state.unread_count = state.notifications.filter(
          (n) => !n.is_read
        ).length;
      }
    });
    builder.addCase(fetchNotifications.rejected, (state) => {
      state.isLoading = false;
    });
    builder.addCase(markNotificationReadOnServer.fulfilled, (state, action) => {
      const n = state.notifications.find((x) => x.id === action.payload);
      if (n && !n.is_read) {
        n.is_read = true;
        state.unread_count = Math.max(0, state.unread_count - 1);
      }
    });
    builder.addCase(markAllNotificationsReadOnServer.fulfilled, (state) => {
      state.notifications.forEach((n) => (n.is_read = true));
      state.unread_count = 0;
    });
  },
});

export const {
  pushNotification,
  markAsRead,
  markAllAsRead,
  removeNotification,
  clearAllNotifications,
  setNotifications,
} = notificationSlice.actions;

export default notificationSlice.reducer;