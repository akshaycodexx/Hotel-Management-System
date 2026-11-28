import { contextBridge, ipcRenderer } from "electron";

/**
 * Preload script — exposes a safe API surface to the renderer process.
 * Runs in a sandboxed context with access to Node.js and Electron APIs.
 */

contextBridge.exposeInMainWorld("electronAPI", {
  // ─── App Info ─────────────────────────────────────────────────────────────
  getAppInfo: () => ipcRenderer.invoke("get-app-info"),

  // ─── Window Controls ──────────────────────────────────────────────────────
  minimize: () => ipcRenderer.invoke("window-minimize"),
  maximize: () => ipcRenderer.invoke("window-maximize"),
  close: () => ipcRenderer.invoke("window-close"),
  toggleFullscreen: () => ipcRenderer.invoke("window-toggle-fullscreen"),

  // ─── Printing ─────────────────────────────────────────────────────────────
  printReceipt: (html: string) => ipcRenderer.invoke("print-receipt", html),

  // ─── Platform Info ────────────────────────────────────────────────────────
  platform: process.platform,
  isElectron: true,
});

// ─── Type Declaration ────────────────────────────────────────────────────────
declare global {
  interface Window {
    electronAPI?: {
      getAppInfo: () => Promise<{
        name: string;
        version: string;
        platform: string;
        arch: string;
        electronVersion: string;
        nodeVersion: string;
        chromeVersion: string;
      }>;
      minimize: () => Promise<void>;
      maximize: () => Promise<void>;
      close: () => Promise<void>;
      toggleFullscreen: () => Promise<void>;
      printReceipt: (html: string) => Promise<void>;
      platform: string;
      isElectron: boolean;
    };
  }
}