import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { UIState, BreadcrumbItem, Theme } from "../../types";
import { getLocalStorage } from "../../utils/helpers";
import { STORAGE_KEYS } from "../../utils/constants";

const initialState: UIState = {
  sidebarOpen: getLocalStorage<boolean>(STORAGE_KEYS.SIDEBAR_STATE, true),
  theme: getLocalStorage<Theme>(STORAGE_KEYS.THEME, "dark"),
  isFullscreen: false,
  activeModal: null,
  breadcrumbs: [],
};

const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    toggleSidebar: (state) => {
      state.sidebarOpen = !state.sidebarOpen;
    },
    setSidebarOpen: (state, action: PayloadAction<boolean>) => {
      state.sidebarOpen = action.payload;
    },
    setTheme: (state, action: PayloadAction<Theme>) => {
      state.theme = action.payload;
    },
    toggleTheme: (state) => {
      state.theme = state.theme === "dark" ? "light" : "dark";
    },
    setFullscreen: (state, action: PayloadAction<boolean>) => {
      state.isFullscreen = action.payload;
    },
    openModal: (state, action: PayloadAction<string>) => {
      state.activeModal = action.payload;
    },
    closeModal: (state) => {
      state.activeModal = null;
    },
    setBreadcrumbs: (state, action: PayloadAction<BreadcrumbItem[]>) => {
      state.breadcrumbs = action.payload;
    },
    pushBreadcrumb: (state, action: PayloadAction<BreadcrumbItem>) => {
      state.breadcrumbs.push(action.payload);
    },
    popBreadcrumb: (state) => {
      state.breadcrumbs.pop();
    },
  },
});

export const {
  toggleSidebar,
  setSidebarOpen,
  setTheme,
  toggleTheme,
  setFullscreen,
  openModal,
  closeModal,
  setBreadcrumbs,
  pushBreadcrumb,
  popBreadcrumb,
} = uiSlice.actions;

export default uiSlice.reducer;